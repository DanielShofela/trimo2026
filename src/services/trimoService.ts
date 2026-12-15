import { deleteUser, updateProfile, User } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  AcademicProfile,
  AcademicRegulationRecord,
  AcademicYearRecord,
  AccessMode,
  AccountDirectoryEntry,
  AccountFamilyLink,
  AccountPrivatePii,
  AccountProfile,
  AccountSchoolLink,
  ConsentStatus,
  DirectAccessGrantResult,
  EvaluationType,
  ExamSession,
  FamilyMember,
  FamilyRole,
  FamilySchoolLink,
  FamilyStudentLink,
  Grade,
  Invitation,
  InvitationPreview,
  InvitationRole,
  InvitationTargetType,
  Language,
  PedagogicalMode,
  PendingEmailGrant,
  Period,
  RegistrationRequest,
  School,
  SchoolClass,
  SchoolMember,
  SchoolPeriodTemplate,
  SchoolRole,
  SchoolSubjectTemplate,
  Simulation,
  Subject,
  SubjectComponent,
  TeachingUnit,
  Theme,
} from '../../types';
import { generateId, generateInviteCode, hashInviteCode } from '../domain/academicEngine';
import {
  buildInviteAcceptanceUrl,
  canAccountClaimInvitation,
  DEFAULT_INVITATION_VALIDITY_HOURS,
  generateInviteToken,
  getEffectiveInvitationStatus,
  hashEmailForDirectory,
  hashInviteSecret,
  isValidEmailAddress,
  normalizeEmail,
} from '../domain/securityHelpers';
import { auth, db } from '../firebase/client';
import { handleFirestoreError, OperationType } from '../firebase/errorHandling';

export interface LocalStorageSnapshot {
  periods: Period[];
  subjects: Subject[];
  grades: Grade[];
  hasData: boolean;
}

export function readLegacyLocalStorage(): LocalStorageSnapshot {
  try {
    const rawPeriods = localStorage.getItem('periods');
    const rawSubjects = localStorage.getItem('subjects');
    const rawGrades = localStorage.getItem('grades');
    const periods: Period[] = rawPeriods ? JSON.parse(rawPeriods) : [];
    const subjects: Subject[] = rawSubjects ? JSON.parse(rawSubjects) : [];
    const grades: Grade[] = rawGrades ? JSON.parse(rawGrades) : [];
    return {
      periods: Array.isArray(periods) ? periods : [],
      subjects: Array.isArray(subjects) ? subjects : [],
      grades: Array.isArray(grades) ? grades : [],
      hasData: periods.length > 0 || subjects.length > 0 || grades.length > 0,
    };
  } catch {
    return { periods: [], subjects: [], grades: [], hasData: false };
  }
}

export async function syncAccountDirectoryEntry(
  user: User,
  displayName: string,
  accountStatus: AccountProfile['accountStatus'] = 'active'
): Promise<void> {
  if (!user?.uid || !user.email || !user.emailVerified) return;
  const cleanEmail = normalizeEmail(user.email);
  if (!isValidEmailAddress(cleanEmail)) return;
  try {
    const emailHash = await hashEmailForDirectory(cleanEmail);
    const cleanName =
      (displayName && displayName.trim().slice(0, 120)) ||
      (cleanEmail.split('@')[0] || 'Utilisateur Trimo').slice(0, 120);
    await setDoc(doc(db, 'accountDirectory', emailHash), {
      uid: user.uid,
      displayName: cleanName,
      emailHash,
      accountStatus: accountStatus || 'active',
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Non-fatal directory backfill
  }
}

export async function ensureAccountDocuments(
  user: User,
  defaults: { language: Language; theme: Theme; consentStatus: ConsentStatus }
): Promise<AccountProfile> {
  const accountRef = doc(db, 'accounts', user.uid);
  const piiRef = doc(db, 'accounts', user.uid, 'private', 'pii');

  try {
    const snap = await getDoc(accountRef);
    if (snap.exists()) {
      let data = snap.data() as AccountProfile;
      if (data.accountStatus === 'pending_validation' && !data.suspensionReason) {
        try {
          await updateDoc(accountRef, {
            accountStatus: 'active',
            updatedAt: serverTimestamp(),
          });
          data = { ...data, accountStatus: 'active' };
        } catch {
          // non-fatal if offline; rules permit activation once online
        }
      }
      // Ensure PII doc exists too
      const piiSnap = await getDoc(piiRef);
      if (!piiSnap.exists()) {
        await setDoc(piiRef, {
          email: user.email || 'unknown@trimo.app',
          consentStatus: defaults.consentStatus,
          updatedAt: serverTimestamp(),
        });
      }
      await syncAccountDirectoryEntry(user, data.displayName, data.accountStatus || 'active');
      return data;
    }

    const initialAccountStatus = 'active' as const;

    const displayName =
      (user.displayName && user.displayName.trim().slice(0, 120)) ||
      (user.email ? user.email.split('@')[0].slice(0, 120) : 'Utilisateur Trimo');

    const newAccount = {
      uid: user.uid,
      displayName,
      preferredLanguage: defaults.language,
      theme: defaults.theme,
      onboardingComplete: false,
      hasMigratedLocal: false,
      accountStatus: initialAccountStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const batch = writeBatch(db);
    batch.set(accountRef, newAccount);
    batch.set(piiRef, {
      email: user.email || 'unknown@trimo.app',
      consentStatus: defaults.consentStatus,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    await syncAccountDirectoryEntry(user, displayName, initialAccountStatus);

    return {
      uid: user.uid,
      displayName,
      preferredLanguage: defaults.language,
      theme: defaults.theme,
      onboardingComplete: newAccount.onboardingComplete,
      hasMigratedLocal: false,
      accountStatus: initialAccountStatus,
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `accounts/${user.uid}`);
  }
}

export function subscribeAccountProfile(
  uid: string,
  onAccount: (acc: AccountProfile | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'accounts', uid),
    (snap) => {
      onAccount(snap.exists() ? (snap.data() as AccountProfile) : null);
    },
    (error) => handleFirestoreError(auth, error, OperationType.GET, `accounts/${uid}`)
  );
}

export async function updateAccountPreferences(
  uid: string,
  patch: Partial<Pick<AccountProfile, 'displayName' | 'preferredLanguage' | 'theme' | 'onboardingComplete' | 'hasMigratedLocal'>>
): Promise<void> {
  const path = `accounts/${uid}`;
  try {
    await updateDoc(doc(db, 'accounts', uid), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function updateAccountConsent(uid: string, consentStatus: ConsentStatus): Promise<void> {
  const path = `accounts/${uid}/private/pii`;
  try {
    await updateDoc(doc(db, 'accounts', uid, 'private', 'pii'), {
      consentStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export function subscribeAccountLinks(
  uid: string,
  onSchoolLinks: (links: AccountSchoolLink[]) => void,
  onFamilyLinks: (links: AccountFamilyLink[]) => void,
  onStudentLinks: (links: FamilyStudentLink[]) => void
): Unsubscribe {
  const unsubSchool = onSnapshot(
    query(collection(db, 'accounts', uid, 'schoolLinks'), limit(25)),
    (snap) => {
      onSchoolLinks(snap.docs.map((d) => d.data() as AccountSchoolLink));
    },
    (error) => handleFirestoreError(auth, error, OperationType.LIST, `accounts/${uid}/schoolLinks`)
  );

  const unsubFamily = onSnapshot(
    query(collection(db, 'accounts', uid, 'familyLinks'), limit(25)),
    (snap) => {
      onFamilyLinks(snap.docs.map((d) => d.data() as AccountFamilyLink));
    },
    (error) => handleFirestoreError(auth, error, OperationType.LIST, `accounts/${uid}/familyLinks`)
  );

  const unsubStudentLinks = onSnapshot(
    query(
      collection(db, 'familyStudentLinks'),
      where('parentUid', '==', uid),
      where('status', '==', 'active'),
      limit(50)
    ),
    (snap) => {
      onStudentLinks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyStudentLink, 'id'>) })));
    },
    (error) => handleFirestoreError(auth, error, OperationType.LIST, 'familyStudentLinks')
  );

  return () => {
    unsubSchool();
    unsubFamily();
    unsubStudentLinks();
  };
}

export async function syncFamilyChildrenIndex(
  uid: string,
  familyId: string,
  childProfileIds: string[]
): Promise<void> {
  const uniqueIds = Array.from(new Set(childProfileIds.filter(Boolean)));
  if (!familyId || uniqueIds.length === 0) return;
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'families', familyId, 'children'), limit(60))
    );
    const existingIds = new Set(existingSnap.docs.map((d) => d.id));
    const missing = uniqueIds.filter((id) => !existingIds.has(id));
    if (missing.length === 0) return;

    const batch = writeBatch(db);
    missing.forEach((profileId) => {
      batch.set(doc(db, 'families', familyId, 'children', profileId), {
        profileId,
        familyId,
        createdByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch {
    // Non-fatal best-effort index backfill
  }
}

export async function loadAccessibleAcademicProfiles(
  uid: string,
  studentLinks: FamilyStudentLink[],
  familyLinks: AccountFamilyLink[] = []
): Promise<AcademicProfile[]> {
  const profileMap = new Map<string, AcademicProfile>();
  const discoveredFamilyChildIds = new Set<string>();

  // 1. Profiles where user is linked studentAccountUid
  try {
    const studentQuery = query(
      collection(db, 'academicProfiles'),
      where('studentAccountUid', '==', uid),
      limit(20)
    );
    const studentSnap = await getDocs(studentQuery);
    studentSnap.docs.forEach((d) => {
      profileMap.set(d.id, { id: d.id, ...(d.data() as Omit<AcademicProfile, 'id'>) });
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.LIST, 'academicProfiles');
  }

  // 2. Profiles managed by families where the user is an active member (via safe bound subcollection + fallback)
  if (familyLinks.length > 0) {
    await Promise.all(
      familyLinks.map(async (fl) => {
        try {
          const childIdxSnap = await getDocs(
            query(collection(db, 'families', fl.familyId, 'children'), limit(50))
          );
          childIdxSnap.docs.forEach((d) => discoveredFamilyChildIds.add(d.id));
        } catch {
          // Non-fatal fallback below
        }

        try {
          const famProfilesQuery = query(
            collection(db, 'academicProfiles'),
            where('managementOwnerType', '==', 'family'),
            where('managementOwnerId', '==', fl.familyId),
            limit(30)
          );
          const famSnap = await getDocs(famProfilesQuery);
          famSnap.docs.forEach((d) => {
            profileMap.set(d.id, { id: d.id, ...(d.data() as Omit<AcademicProfile, 'id'>) });
          });
        } catch {
          // Fallback silently to families/{familyId}/children + direct studentLinks below
        }
      })
    );
  }

  // 3. Profiles referenced via active familyStudentLinks or families/{familyId}/children
  const missingIds = Array.from(
    new Set([
      ...studentLinks.map((l) => l.profileId),
      ...Array.from(discoveredFamilyChildIds),
    ])
  ).filter((id) => id && !profileMap.has(id));

  await Promise.all(
    missingIds.map(async (profileId) => {
      try {
        const snap = await getDoc(doc(db, 'academicProfiles', profileId));
        if (snap.exists()) {
          profileMap.set(snap.id, { id: snap.id, ...(snap.data() as Omit<AcademicProfile, 'id'>) });
        }
      } catch (error) {
        handleFirestoreError(auth, error, OperationType.GET, `academicProfiles/${profileId}`);
      }
    })
  );

  return Array.from(profileMap.values());
}

export async function createAutonomousStudentProfile(
  uid: string,
  firstName: string,
  lastName: string
): Promise<AcademicProfile> {
  const profileId = generateId('prof');
  try {
    const payload = {
      firstName: firstName.trim().slice(0, 80) || 'Élève',
      lastName: lastName.trim().slice(0, 80) || 'Trimo',
      managementOwnerType: 'student' as const,
      managementOwnerId: uid,
      studentAccountUid: uid,
      schoolId: null,
      classId: null,
      className: null,
      status: 'active' as const,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'academicProfiles', profileId), payload);
    return {
      id: profileId,
      firstName: payload.firstName,
      lastName: payload.lastName,
      managementOwnerType: 'student',
      managementOwnerId: uid,
      studentAccountUid: uid,
      schoolId: null,
      classId: null,
      className: null,
      status: 'active',
      createdByUid: uid,
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `academicProfiles/${profileId}`);
  }
}

export async function createFamilyAndChild(
  uid: string,
  parentDisplayName: string,
  familyName: string,
  childFirstName: string,
  childLastName: string,
  existingFamilyId?: string
): Promise<{ familyId: string; profile: AcademicProfile }> {
  const familyId = existingFamilyId || generateId('fam');
  const profileId = generateId('prof');
  const linkId = `${uid}_${profileId}`;

  try {
    let activeMembers: FamilyMember[] = [];
    if (existingFamilyId) {
      const membersSnap = await getDocs(
        query(
          collection(db, 'families', existingFamilyId, 'members'),
          where('status', '==', 'active'),
          limit(30)
        )
      );
      activeMembers = membersSnap.docs.map((d) => d.data() as FamilyMember);
    }

    const batch = writeBatch(db);

    if (!existingFamilyId) {
      batch.set(doc(db, 'families', familyId), {
        name: familyName.trim().slice(0, 120) || 'Ma Famille',
        primaryParentUid: uid,
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'families', familyId, 'members', uid), {
        uid,
        displayName: parentDisplayName.trim().slice(0, 120) || 'Parent',
        role: 'parent_owner',
        status: 'active',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'accounts', uid, 'familyLinks', familyId), {
        familyId,
        familyName: familyName.trim().slice(0, 160) || 'Ma Famille',
        role: 'parent_owner',
        createdAt: serverTimestamp(),
      });
    }

    const firstName = childFirstName.trim().slice(0, 80) || 'Enfant';
    const lastName = childLastName.trim().slice(0, 80) || 'Trimo';

    batch.set(doc(db, 'academicProfiles', profileId), {
      firstName,
      lastName,
      managementOwnerType: 'family',
      managementOwnerId: familyId,
      studentAccountUid: null,
      schoolId: null,
      classId: null,
      className: null,
      status: 'active',
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'families', familyId, 'children', profileId), {
      profileId,
      familyId,
      createdByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const currentMember = activeMembers.find((m) => m.uid === uid);
    const currentAccessMode: AccessMode =
      currentMember?.role === 'parent_reader' ? 'read_only' : 'manage';

    batch.set(doc(db, 'familyStudentLinks', linkId), {
      parentUid: uid,
      profileId,
      familyId,
      schoolId: null,
      parentLabel: (currentMember?.displayName || parentDisplayName || 'Parent').slice(0, 120),
      accessMode: currentAccessMode,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Auto-link all other active co-parents/readers of the shared family to the new child
    activeMembers
      .filter((m) => m.uid !== uid && m.status === 'active')
      .forEach((member) => {
        const memberAccess: AccessMode =
          member.role === 'parent_reader' ? 'read_only' : 'manage';
        batch.set(doc(db, 'familyStudentLinks', `${member.uid}_${profileId}`), {
          parentUid: member.uid,
          profileId,
          familyId,
          schoolId: null,
          parentLabel: (member.displayName || 'Co-parent').slice(0, 120),
          accessMode: memberAccess,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      });

    await batch.commit();

    return {
      familyId,
      profile: {
        id: profileId,
        firstName,
        lastName,
        managementOwnerType: 'family',
        managementOwnerId: familyId,
        studentAccountUid: null,
        schoolId: null,
        classId: null,
        className: null,
        status: 'active',
        createdByUid: uid,
      },
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `families/${familyId}`);
  }
}

export async function createSchoolWorkspace(
  uid: string,
  adminDisplayName: string,
  schoolName: string,
  academicYear: string
): Promise<School> {
  const schoolId = generateId('sch');
  try {
    let requireApproval = false;
    try {
      const globalSnap = await getDoc(doc(db, 'platformConfig', 'global'));
      requireApproval = globalSnap.exists() && globalSnap.data()?.requireSchoolApproval === true;
    } catch {
      requireApproval = false;
    }

    const initialStatus = requireApproval ? 'pending_approval' : 'active';
    const cleanName = schoolName.trim().slice(0, 160);
    const cleanYear = academicYear.trim().slice(0, 20) || '2025-2026';
    const batch = writeBatch(db);

    batch.set(doc(db, 'schools', schoolId), {
      name: cleanName,
      academicYear: cleanYear,
      ownerUid: uid,
      status: initialStatus,
      planTier: 'free',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'schools', schoolId, 'members', uid), {
      uid,
      displayName: adminDisplayName.trim().slice(0, 120) || 'Administrateur',
      role: 'school_admin',
      assignedClassIds: [],
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'accounts', uid, 'schoolLinks', schoolId), {
      schoolId,
      schoolName: cleanName,
      role: 'school_admin',
      createdAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: schoolId,
      name: cleanName,
      academicYear: cleanYear,
      ownerUid: uid,
      status: initialStatus,
      planTier: 'free',
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `schools/${schoolId}`);
  }
}

// =============================================================================
// ACADEMIC SUBCOLLECTIONS SUBSCRIPTIONS & CRUD
// =============================================================================
export interface ExtendedProfileSubscriptions {
  onAcademicYears?: (items: AcademicYearRecord[]) => void;
  onSubjectComponents?: (items: SubjectComponent[]) => void;
  onTeachingUnits?: (items: TeachingUnit[]) => void;
  onExamSessions?: (items: ExamSession[]) => void;
  onRegulation?: (reg: AcademicRegulationRecord | null) => void;
}

export function subscribeAcademicProfileData(
  profileId: string,
  uid: string,
  onPeriods: (items: Period[]) => void,
  onSubjects: (items: Subject[]) => void,
  onGrades: (items: Grade[]) => void,
  onSimulations: (items: Simulation[]) => void,
  extended?: ExtendedProfileSubscriptions
): Unsubscribe {
  const unsubPeriods = onSnapshot(
    query(collection(db, 'academicProfiles', profileId, 'periods'), limit(100)),
    (snap) => {
      onPeriods(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Period, 'id'>) })));
    },
    (error) =>
      handleFirestoreError(auth, error, OperationType.LIST, `academicProfiles/${profileId}/periods`)
  );

  const unsubSubjects = onSnapshot(
    query(collection(db, 'academicProfiles', profileId, 'subjects'), limit(150)),
    (snap) => {
      onSubjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Subject, 'id'>) })));
    },
    (error) =>
      handleFirestoreError(auth, error, OperationType.LIST, `academicProfiles/${profileId}/subjects`)
  );

  const unsubGrades = onSnapshot(
    query(collection(db, 'academicProfiles', profileId, 'grades'), limit(500)),
    (snap) => {
      onGrades(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Grade, 'id'>) })));
    },
    (error) =>
      handleFirestoreError(auth, error, OperationType.LIST, `academicProfiles/${profileId}/grades`)
  );

  const unsubSims = onSnapshot(
    query(
      collection(db, 'academicProfiles', profileId, 'simulations'),
      where('ownerUid', '==', uid),
      limit(100)
    ),
    (snap) => {
      onSimulations(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Simulation, 'id'>) })));
    },
    (error) =>
      handleFirestoreError(
        auth,
        error,
        OperationType.LIST,
        `academicProfiles/${profileId}/simulations`
      )
  );

  const extraUnsubs: Unsubscribe[] = [];

  if (extended?.onAcademicYears) {
    const cb = extended.onAcademicYears;
    extraUnsubs.push(
      onSnapshot(
        query(collection(db, 'academicProfiles', profileId, 'academicYears'), limit(50)),
        (snap) =>
          cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicYearRecord, 'id'>) }))),
        (error) =>
          handleFirestoreError(
            auth,
            error,
            OperationType.LIST,
            `academicProfiles/${profileId}/academicYears`
          )
      )
    );
  }

  if (extended?.onSubjectComponents) {
    const cb = extended.onSubjectComponents;
    extraUnsubs.push(
      onSnapshot(
        query(collection(db, 'academicProfiles', profileId, 'subjectComponents'), limit(250)),
        (snap) =>
          cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SubjectComponent, 'id'>) }))),
        (error) =>
          handleFirestoreError(
            auth,
            error,
            OperationType.LIST,
            `academicProfiles/${profileId}/subjectComponents`
          )
      )
    );
  }

  if (extended?.onTeachingUnits) {
    const cb = extended.onTeachingUnits;
    extraUnsubs.push(
      onSnapshot(
        query(collection(db, 'academicProfiles', profileId, 'teachingUnits'), limit(100)),
        (snap) =>
          cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<TeachingUnit, 'id'>) }))),
        (error) =>
          handleFirestoreError(
            auth,
            error,
            OperationType.LIST,
            `academicProfiles/${profileId}/teachingUnits`
          )
      )
    );
  }

  if (extended?.onExamSessions) {
    const cb = extended.onExamSessions;
    extraUnsubs.push(
      onSnapshot(
        query(collection(db, 'academicProfiles', profileId, 'examSessions'), limit(250)),
        (snap) =>
          cb(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExamSession, 'id'>) }))),
        (error) =>
          handleFirestoreError(
            auth,
            error,
            OperationType.LIST,
            `academicProfiles/${profileId}/examSessions`
          )
      )
    );
  }

  if (extended?.onRegulation) {
    const cb = extended.onRegulation;
    extraUnsubs.push(
      onSnapshot(
        doc(db, 'academicProfiles', profileId, 'academicRecords', 'default'),
        (snap) =>
          cb(
            snap.exists()
              ? ({ id: snap.id, ...(snap.data() as Omit<AcademicRegulationRecord, 'id'>) })
              : null
          ),
        (error) =>
          handleFirestoreError(
            auth,
            error,
            OperationType.GET,
            `academicProfiles/${profileId}/academicRecords/default`
          )
      )
    );
  }

  return () => {
    unsubPeriods();
    unsubSubjects();
    unsubGrades();
    unsubSims();
    extraUnsubs.forEach((u) => u());
  };
}

export async function addPeriodDoc(
  profileId: string,
  periodData: Omit<Period, 'id'>,
  originType: 'student' | 'family' | 'school'
): Promise<string> {
  const periodId = generateId('per');
  const path = `academicProfiles/${profileId}/periods/${periodId}`;
  try {
    const payload: Record<string, unknown> = {
      name: periodData.name.trim().slice(0, 100),
      startDate: periodData.startDate,
      endDate: periodData.endDate,
      originType,
      isArchived: Boolean(periodData.isArchived),
      periodCategory: periodData.periodCategory || 'trimester',
      recordMode: periodData.recordMode || 'detailed',
      annualWeight:
        typeof periodData.annualWeight === 'number' && !isNaN(periodData.annualWeight)
          ? periodData.annualWeight
          : 1,
      status: periodData.status || 'active',
      source: periodData.source || (periodData.recordMode === 'summary' ? 'manual' : 'calculated'),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof periodData.goal === 'number' && !isNaN(periodData.goal)) {
      payload.goal = periodData.goal;
    }
    if (typeof periodData.periodAverage === 'number' && !isNaN(periodData.periodAverage)) {
      payload.periodAverage = periodData.periodAverage;
    }
    if (periodData.academicYearId) payload.academicYearId = periodData.academicYearId;
    if (periodData.academicYearLabel) {
      payload.academicYearLabel = periodData.academicYearLabel.trim().slice(0, 40);
    }
    if (periodData.comment) payload.comment = periodData.comment.trim().slice(0, 500);
    if (periodData.schoolPeriodId) {
      payload.schoolPeriodId = periodData.schoolPeriodId;
    }
    await setDoc(doc(db, 'academicProfiles', profileId, 'periods', periodId), payload);
    return periodId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function updatePeriodDoc(profileId: string, period: Period): Promise<void> {
  const path = `academicProfiles/${profileId}/periods/${period.id}`;
  try {
    await updateDoc(doc(db, 'academicProfiles', profileId, 'periods', period.id), {
      name: period.name.trim().slice(0, 100),
      startDate: period.startDate,
      endDate: period.endDate,
      goal: typeof period.goal === 'number' && !isNaN(period.goal) ? period.goal : null,
      isArchived: Boolean(period.isArchived),
      academicYearId: period.academicYearId || null,
      academicYearLabel: period.academicYearLabel ? period.academicYearLabel.trim().slice(0, 40) : null,
      periodCategory: period.periodCategory || 'trimester',
      recordMode: period.recordMode || 'detailed',
      periodAverage:
        typeof period.periodAverage === 'number' && !isNaN(period.periodAverage)
          ? period.periodAverage
          : null,
      annualWeight:
        typeof period.annualWeight === 'number' && !isNaN(period.annualWeight)
          ? period.annualWeight
          : 1,
      status: period.status || 'active',
      source: period.source || (period.recordMode === 'summary' ? 'manual' : 'calculated'),
      comment: period.comment ? period.comment.trim().slice(0, 500) : null,
      manualSummarySnapshot: period.manualSummarySnapshot || null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function convertSummaryPeriodToDetailed(
  profileId: string,
  period: Period
): Promise<void> {
  const path = `academicProfiles/${profileId}/periods/${period.id}`;
  try {
    const snapshot =
      typeof period.periodAverage === 'number'
        ? {
            periodAverage: period.periodAverage,
            comment: period.comment || null,
            convertedAt: new Date().toISOString(),
          }
        : period.manualSummarySnapshot || null;

    await updateDoc(doc(db, 'academicProfiles', profileId, 'periods', period.id), {
      recordMode: 'detailed',
      source: 'calculated',
      manualSummarySnapshot: snapshot,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function deletePeriodDoc(
  profileId: string,
  periodId: string,
  gradesInPeriod: Grade[]
): Promise<void> {
  const path = `academicProfiles/${profileId}/periods/${periodId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'academicProfiles', profileId, 'periods', periodId));
    gradesInPeriod.forEach((g) => {
      batch.delete(doc(db, 'academicProfiles', profileId, 'grades', g.id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, path);
  }
}

export async function addSubjectDoc(
  profileId: string,
  subjectData: Omit<Subject, 'id'>,
  originType: 'student' | 'family' | 'school'
): Promise<string> {
  const subjectId = generateId('sub');
  const path = `academicProfiles/${profileId}/subjects/${subjectId}`;
  try {
    const payload: Record<string, unknown> = {
      name: subjectData.name.trim().slice(0, 100),
      coefficient: subjectData.coefficient,
      color: /^#[0-9a-fA-F]{6}$/.test(subjectData.color) ? subjectData.color : '#3b82f6',
      goal: subjectData.goal,
      icon: (subjectData.icon || 'Book').slice(0, 40),
      originType,
      subjectKind: subjectData.subjectKind || 'simple',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (subjectData.schoolSubjectId) payload.schoolSubjectId = subjectData.schoolSubjectId;
    if (subjectData.teachingUnitId) payload.teachingUnitId = subjectData.teachingUnitId;
    if (typeof subjectData.ecueCredits === 'number') payload.ecueCredits = subjectData.ecueCredits;
    if (subjectData.calculationMethod) payload.calculationMethod = subjectData.calculationMethod;
    if (typeof subjectData.ccWeightPercent === 'number') {
      payload.ccWeightPercent = subjectData.ccWeightPercent;
    }
    if (typeof subjectData.terminalWeightPercent === 'number') {
      payload.terminalWeightPercent = subjectData.terminalWeightPercent;
    }
    if (subjectData.retakeRule) payload.retakeRule = subjectData.retakeRule;
    if (typeof subjectData.validationThreshold === 'number') {
      payload.validationThreshold = subjectData.validationThreshold;
    }
    if (typeof subjectData.eliminatoryThreshold === 'number') {
      payload.eliminatoryThreshold = subjectData.eliminatoryThreshold;
    }
    if (typeof subjectData.compensationEnabled === 'boolean') {
      payload.compensationEnabled = subjectData.compensationEnabled;
    }
    if (typeof subjectData.countUnjustifiedAbsenceAsZero === 'boolean') {
      payload.countUnjustifiedAbsenceAsZero = subjectData.countUnjustifiedAbsenceAsZero;
    }
    await setDoc(doc(db, 'academicProfiles', profileId, 'subjects', subjectId), payload);
    return subjectId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function updateSubjectDoc(profileId: string, subject: Subject): Promise<void> {
  const path = `academicProfiles/${profileId}/subjects/${subject.id}`;
  try {
    const patch: Record<string, unknown> = {
      name: subject.name.trim().slice(0, 100),
      coefficient: subject.coefficient,
      color: /^#[0-9a-fA-F]{6}$/.test(subject.color) ? subject.color : '#3b82f6',
      goal: subject.goal,
      icon: (subject.icon || 'Book').slice(0, 40),
      subjectKind: subject.subjectKind || 'simple',
      teachingUnitId: subject.teachingUnitId || null,
      ecueCredits: typeof subject.ecueCredits === 'number' ? subject.ecueCredits : null,
      calculationMethod: subject.calculationMethod || null,
      ccWeightPercent: typeof subject.ccWeightPercent === 'number' ? subject.ccWeightPercent : null,
      terminalWeightPercent:
        typeof subject.terminalWeightPercent === 'number' ? subject.terminalWeightPercent : null,
      retakeRule: subject.retakeRule || null,
      validationThreshold:
        typeof subject.validationThreshold === 'number' ? subject.validationThreshold : null,
      eliminatoryThreshold:
        typeof subject.eliminatoryThreshold === 'number' ? subject.eliminatoryThreshold : null,
      compensationEnabled:
        typeof subject.compensationEnabled === 'boolean' ? subject.compensationEnabled : null,
      countUnjustifiedAbsenceAsZero:
        typeof subject.countUnjustifiedAbsenceAsZero === 'boolean'
          ? subject.countUnjustifiedAbsenceAsZero
          : null,
      updatedAt: serverTimestamp(),
    };
    await updateDoc(doc(db, 'academicProfiles', profileId, 'subjects', subject.id), patch);
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function deleteSubjectDoc(
  profileId: string,
  subjectId: string,
  gradesInSubject: Grade[],
  componentsInSubject: SubjectComponent[] = []
): Promise<void> {
  const path = `academicProfiles/${profileId}/subjects/${subjectId}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'academicProfiles', profileId, 'subjects', subjectId));
    gradesInSubject.forEach((g) => {
      batch.delete(doc(db, 'academicProfiles', profileId, 'grades', g.id));
    });
    componentsInSubject.forEach((c) => {
      batch.delete(doc(db, 'academicProfiles', profileId, 'subjectComponents', c.id));
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, path);
  }
}

export async function addSubjectComponentDoc(
  profileId: string,
  comp: Omit<SubjectComponent, 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const componentId = generateId('comp');
  const path = `academicProfiles/${profileId}/subjectComponents/${componentId}`;
  try {
    const payload: Record<string, unknown> = {
      subjectId: comp.subjectId,
      name: comp.name.trim().slice(0, 100),
      internalCoefficient: Math.max(0.01, Number(comp.internalCoefficient) || 1),
      order: Number(comp.order) || 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof comp.goal === 'number' && !isNaN(comp.goal)) payload.goal = comp.goal;
    if (comp.color && /^#[0-9a-fA-F]{6}$/.test(comp.color)) payload.color = comp.color;
    await setDoc(doc(db, 'academicProfiles', profileId, 'subjectComponents', componentId), payload);
    return componentId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function updateSubjectComponentDoc(
  profileId: string,
  comp: SubjectComponent
): Promise<void> {
  const path = `academicProfiles/${profileId}/subjectComponents/${comp.id}`;
  try {
    await updateDoc(doc(db, 'academicProfiles', profileId, 'subjectComponents', comp.id), {
      name: comp.name.trim().slice(0, 100),
      internalCoefficient: Math.max(0.01, Number(comp.internalCoefficient) || 1),
      order: Number(comp.order) || 0,
      goal: typeof comp.goal === 'number' && !isNaN(comp.goal) ? comp.goal : null,
      color: comp.color && /^#[0-9a-fA-F]{6}$/.test(comp.color) ? comp.color : null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function deleteSubjectComponentDoc(
  profileId: string,
  componentId: string
): Promise<void> {
  const path = `academicProfiles/${profileId}/subjectComponents/${componentId}`;
  try {
    await deleteDoc(doc(db, 'academicProfiles', profileId, 'subjectComponents', componentId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, path);
  }
}

/**
 * Safely converts an existing simple subject into a composite subject without losing existing grades:
 * creates the initial component and reassigns uncomponentized grades on this subject to that component.
 */
export async function convertSimpleSubjectToComposite(
  profileId: string,
  subject: Subject,
  initialComponentName: string,
  internalCoefficient: number,
  existingGradesForSubject: Grade[]
): Promise<string> {
  const componentId = generateId('comp');
  const path = `academicProfiles/${profileId}/subjects/${subject.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'academicProfiles', profileId, 'subjects', subject.id), {
      subjectKind: 'composite',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'academicProfiles', profileId, 'subjectComponents', componentId), {
      subjectId: subject.id,
      name: initialComponentName.trim().slice(0, 100) || 'Composante principale',
      internalCoefficient: Math.max(0.01, internalCoefficient || 1),
      order: 0,
      color: subject.color,
      goal: subject.goal,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    existingGradesForSubject
      .filter((g) => g.subjectId === subject.id && !g.componentId)
      .forEach((g) => {
        batch.update(doc(db, 'academicProfiles', profileId, 'grades', g.id), {
          componentId,
          updatedAt: serverTimestamp(),
        });
      });

    await batch.commit();
    return componentId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, path);
  }
}

export async function addGradeDoc(
  profileId: string,
  uid: string,
  gradeData: Omit<Grade, 'id' | 'date'>,
  isOfficial: boolean
): Promise<string> {
  const gradeId = generateId('grd');
  const path = `academicProfiles/${profileId}/grades/${gradeId}`;
  try {
    const payload: Record<string, unknown> = {
      subjectId: gradeData.subjectId,
      periodId: gradeData.periodId,
      maxGrade: gradeData.maxGrade,
      type: gradeData.type,
      date: new Date().toISOString(),
      isOfficial,
      enteredByUid: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (gradeData.name) payload.name = gradeData.name.trim().slice(0, 120);
    if (typeof gradeData.grade === 'number' && !isNaN(gradeData.grade)) payload.grade = gradeData.grade;
    if (gradeData.comment) payload.comment = gradeData.comment.trim().slice(0, 500);
    if (typeof gradeData.bonus === 'number' && !isNaN(gradeData.bonus)) payload.bonus = gradeData.bonus;
    if (gradeData.customTypeLabel) payload.customTypeLabel = gradeData.customTypeLabel.trim().slice(0, 60);
    if (gradeData.componentId) payload.componentId = gradeData.componentId;
    if (gradeData.examSessionId) payload.examSessionId = gradeData.examSessionId;
    if (gradeData.sessionType) payload.sessionType = gradeData.sessionType;
    if (gradeData.attendanceStatus) payload.attendanceStatus = gradeData.attendanceStatus;

    await setDoc(doc(db, 'academicProfiles', profileId, 'grades', gradeId), payload);
    return gradeId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function updateGradeDoc(profileId: string, uid: string, grade: Grade): Promise<void> {
  const path = `academicProfiles/${profileId}/grades/${grade.id}`;
  try {
    await updateDoc(doc(db, 'academicProfiles', profileId, 'grades', grade.id), {
      subjectId: grade.subjectId,
      periodId: grade.periodId,
      name: grade.name ? grade.name.trim().slice(0, 120) : null,
      grade: typeof grade.grade === 'number' && !isNaN(grade.grade) ? grade.grade : null,
      maxGrade: grade.maxGrade,
      type: grade.type,
      customTypeLabel: grade.customTypeLabel ? grade.customTypeLabel.trim().slice(0, 60) : null,
      date: grade.date,
      comment: grade.comment ? grade.comment.trim().slice(0, 500) : null,
      bonus: typeof grade.bonus === 'number' && !isNaN(grade.bonus) ? grade.bonus : null,
      componentId: grade.componentId || null,
      examSessionId: grade.examSessionId || null,
      sessionType: grade.sessionType || null,
      attendanceStatus: grade.attendanceStatus || null,
      enteredByUid: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function deleteGradeDoc(profileId: string, gradeId: string): Promise<void> {
  const path = `academicProfiles/${profileId}/grades/${gradeId}`;
  try {
    await deleteDoc(doc(db, 'academicProfiles', profileId, 'grades', gradeId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, path);
  }
}

export async function addSimulationDoc(
  profileId: string,
  uid: string,
  sim: { subjectId: string; periodId: string; name: string; maxGrade: number; type: EvaluationType }
): Promise<void> {
  const simId = generateId('sim');
  const path = `academicProfiles/${profileId}/simulations/${simId}`;
  try {
    await setDoc(doc(db, 'academicProfiles', profileId, 'simulations', simId), {
      ownerUid: uid,
      subjectId: sim.subjectId,
      periodId: sim.periodId,
      name: sim.name.trim().slice(0, 120),
      maxGrade: sim.maxGrade,
      type: sim.type,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function deleteSimulationDoc(profileId: string, simId: string): Promise<void> {
  const path = `academicProfiles/${profileId}/simulations/${simId}`;
  try {
    await deleteDoc(doc(db, 'academicProfiles', profileId, 'simulations', simId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, path);
  }
}

// =============================================================================
// ACADEMIC YEARS, LMD TEACHING UNITS, EXAM SESSIONS & REGULATIONS
// =============================================================================
export async function addAcademicYearDoc(
  profileId: string,
  uid: string,
  data: { label: string; startDate: string; endDate: string; pedagogicalMode: PedagogicalMode }
): Promise<string> {
  const yearId = generateId('yr');
  const path = `academicProfiles/${profileId}/academicYears/${yearId}`;
  try {
    await setDoc(doc(db, 'academicProfiles', profileId, 'academicYears', yearId), {
      label: data.label.trim().slice(0, 40),
      startDate: data.startDate,
      endDate: data.endDate,
      pedagogicalMode: data.pedagogicalMode,
      createdBy: uid,
      ownerId: profileId,
      studentId: profileId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return yearId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function addTeachingUnitDoc(
  profileId: string,
  uid: string,
  ue: Omit<TeachingUnit, 'id' | 'createdBy' | 'ownerId' | 'studentId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const ueId = generateId('ue');
  const path = `academicProfiles/${profileId}/teachingUnits/${ueId}`;
  try {
    await setDoc(doc(db, 'academicProfiles', profileId, 'teachingUnits', ueId), {
      name: ue.name.trim().slice(0, 120),
      code: ue.code ? ue.code.trim().slice(0, 30) : null,
      periodId: ue.periodId,
      academicYearId: ue.academicYearId || null,
      credits: Math.max(0, Number(ue.credits) || 0),
      coefficient: Math.max(0.1, Number(ue.coefficient) || 1),
      compensationEnabled: Boolean(ue.compensationEnabled),
      validationThreshold: Number(ue.validationThreshold) || 10,
      eliminatoryThreshold:
        typeof ue.eliminatoryThreshold === 'number' ? ue.eliminatoryThreshold : null,
      ecueSubjectIds: ue.ecueSubjectIds || [],
      createdBy: uid,
      ownerId: profileId,
      studentId: profileId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ueId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function updateTeachingUnitDoc(
  profileId: string,
  ue: TeachingUnit
): Promise<void> {
  const path = `academicProfiles/${profileId}/teachingUnits/${ue.id}`;
  try {
    await updateDoc(doc(db, 'academicProfiles', profileId, 'teachingUnits', ue.id), {
      name: ue.name.trim().slice(0, 120),
      code: ue.code ? ue.code.trim().slice(0, 30) : null,
      periodId: ue.periodId,
      academicYearId: ue.academicYearId || null,
      credits: Math.max(0, Number(ue.credits) || 0),
      coefficient: Math.max(0.1, Number(ue.coefficient) || 1),
      compensationEnabled: Boolean(ue.compensationEnabled),
      validationThreshold: Number(ue.validationThreshold) || 10,
      eliminatoryThreshold:
        typeof ue.eliminatoryThreshold === 'number' ? ue.eliminatoryThreshold : null,
      ecueSubjectIds: ue.ecueSubjectIds || [],
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function deleteTeachingUnitDoc(profileId: string, ueId: string): Promise<void> {
  const path = `academicProfiles/${profileId}/teachingUnits/${ueId}`;
  try {
    await deleteDoc(doc(db, 'academicProfiles', profileId, 'teachingUnits', ueId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, path);
  }
}

export async function addExamSessionDoc(
  profileId: string,
  uid: string,
  exam: Omit<
    ExamSession,
    'id' | 'createdBy' | 'ownerId' | 'studentId' | 'createdAt' | 'updatedAt'
  >
): Promise<string> {
  const examId = generateId('exm');
  const path = `academicProfiles/${profileId}/examSessions/${examId}`;
  try {
    const payload: Record<string, unknown> = {
      title: exam.title.trim().slice(0, 140),
      examType: exam.examType,
      customTypeLabel: exam.customTypeLabel ? exam.customTypeLabel.trim().slice(0, 60) : null,
      description: exam.description ? exam.description.trim().slice(0, 600) : null,
      subjectId: exam.subjectId,
      componentId: exam.componentId || null,
      teachingUnitId: exam.teachingUnitId || null,
      periodId: exam.periodId,
      academicYearId: exam.academicYearId || null,
      schoolId: exam.schoolId || null,
      date: exam.date,
      startTime: exam.startTime,
      endTime: exam.endTime || null,
      durationMinutes:
        typeof exam.durationMinutes === 'number' ? exam.durationMinutes : null,
      room: exam.room ? exam.room.trim().slice(0, 80) : null,
      additionalInfo: exam.additionalInfo ? exam.additionalInfo.trim().slice(0, 300) : null,
      maxGrade: Math.max(0.1, Number(exam.maxGrade) || 20),
      gradingScaleLabel: exam.gradingScaleLabel || null,
      coefficient: Math.max(0.1, Number(exam.coefficient) || 1),
      finalWeightPercent:
        typeof exam.finalWeightPercent === 'number' ? exam.finalWeightPercent : null,
      targetScore: typeof exam.targetScore === 'number' ? exam.targetScore : null,
      sessionType: exam.sessionType || 'normal',
      status: exam.status || 'PLANNED',
      attendanceStatus: exam.attendanceStatus || 'pending_result',
      linkedGradeId: exam.linkedGradeId || null,
      originalExamId: exam.originalExamId || null,
      reminderMinutesBefore:
        typeof exam.reminderMinutesBefore === 'number' ? exam.reminderMinutesBefore : null,
      publishedAt: exam.publishedAt || null,
      createdBy: uid,
      ownerId: profileId,
      studentId: profileId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(doc(db, 'academicProfiles', profileId, 'examSessions', examId), payload);
    return examId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function updateExamSessionDoc(
  profileId: string,
  exam: ExamSession
): Promise<void> {
  const path = `academicProfiles/${profileId}/examSessions/${exam.id}`;
  try {
    await updateDoc(doc(db, 'academicProfiles', profileId, 'examSessions', exam.id), {
      title: exam.title.trim().slice(0, 140),
      examType: exam.examType,
      customTypeLabel: exam.customTypeLabel ? exam.customTypeLabel.trim().slice(0, 60) : null,
      description: exam.description ? exam.description.trim().slice(0, 600) : null,
      subjectId: exam.subjectId,
      componentId: exam.componentId || null,
      teachingUnitId: exam.teachingUnitId || null,
      periodId: exam.periodId,
      date: exam.date,
      startTime: exam.startTime,
      endTime: exam.endTime || null,
      durationMinutes:
        typeof exam.durationMinutes === 'number' ? exam.durationMinutes : null,
      room: exam.room ? exam.room.trim().slice(0, 80) : null,
      additionalInfo: exam.additionalInfo ? exam.additionalInfo.trim().slice(0, 300) : null,
      maxGrade: Math.max(0.1, Number(exam.maxGrade) || 20),
      gradingScaleLabel: exam.gradingScaleLabel || null,
      coefficient: Math.max(0.1, Number(exam.coefficient) || 1),
      finalWeightPercent:
        typeof exam.finalWeightPercent === 'number' ? exam.finalWeightPercent : null,
      targetScore: typeof exam.targetScore === 'number' ? exam.targetScore : null,
      sessionType: exam.sessionType || 'normal',
      status: exam.status,
      attendanceStatus: exam.attendanceStatus,
      linkedGradeId: exam.linkedGradeId || null,
      originalExamId: exam.originalExamId || null,
      reminderMinutesBefore:
        typeof exam.reminderMinutesBefore === 'number' ? exam.reminderMinutesBefore : null,
      publishedAt: exam.publishedAt || null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function deleteExamSessionDoc(profileId: string, examId: string): Promise<void> {
  const path = `academicProfiles/${profileId}/examSessions/${examId}`;
  try {
    await deleteDoc(doc(db, 'academicProfiles', profileId, 'examSessions', examId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, path);
  }
}

/**
 * Publishes or updates the grade associated with an ExamSession atomically.
 * Avoids duplicate grades by updating `linkedGradeId` if present, otherwise creates one.
 */
export async function publishExamResultAtomic(params: {
  profileId: string;
  uid: string;
  exam: ExamSession;
  score: number | null;
  bonus?: number | null;
  attendanceStatus: ExamSession['attendanceStatus'];
  comment?: string;
  isOfficial: boolean;
}): Promise<string> {
  const { profileId, uid, exam, score, bonus, attendanceStatus, comment, isOfficial } = params;
  const gradeId = exam.linkedGradeId || generateId('grd');
  const nowIso = new Date().toISOString();

  try {
    const batch = writeBatch(db);
    const gradeRef = doc(db, 'academicProfiles', profileId, 'grades', gradeId);

    const gradePayload: Record<string, unknown> = {
      subjectId: exam.subjectId,
      periodId: exam.periodId,
      name: exam.title.slice(0, 120),
      maxGrade: exam.maxGrade,
      type: exam.examType,
      customTypeLabel: exam.customTypeLabel || null,
      date: exam.date ? new Date(`${exam.date}T${exam.startTime || '09:00'}`).toISOString() : nowIso,
      comment: comment ? comment.trim().slice(0, 500) : null,
      bonus: typeof bonus === 'number' && !isNaN(bonus) ? bonus : null,
      componentId: exam.componentId || null,
      examSessionId: exam.id,
      sessionType: exam.sessionType,
      attendanceStatus,
      isOfficial,
      enteredByUid: uid,
      updatedAt: serverTimestamp(),
    };

    if (typeof score === 'number' && !isNaN(score)) {
      gradePayload.grade = score;
    } else {
      gradePayload.grade = null;
    }

    if (exam.linkedGradeId) {
      batch.update(gradeRef, gradePayload);
    } else {
      gradePayload.createdAt = serverTimestamp();
      batch.set(gradeRef, gradePayload);
    }

    const nextStatus: ExamSession['status'] =
      typeof score === 'number' && !isNaN(score)
        ? 'GRADE_PUBLISHED'
        : attendanceStatus === 'pending_result'
        ? 'RESULT_PENDING'
        : 'COMPLETED';

    batch.update(doc(db, 'academicProfiles', profileId, 'examSessions', exam.id), {
      status: nextStatus,
      attendanceStatus,
      linkedGradeId: gradeId,
      publishedAt: nextStatus === 'GRADE_PUBLISHED' ? nowIso : exam.publishedAt || null,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return gradeId;
  } catch (error) {
    handleFirestoreError(
      auth,
      error,
      OperationType.WRITE,
      `academicProfiles/${profileId}/examSessions/${exam.id}`
    );
  }
}

export async function saveProfileAcademicRegulation(
  profileId: string,
  uid: string,
  reg: Omit<AcademicRegulationRecord, 'id' | 'scopeType' | 'scopeId' | 'updatedBy' | 'updatedAt'>
): Promise<void> {
  const path = `academicProfiles/${profileId}/academicRecords/default`;
  try {
    await setDoc(doc(db, 'academicProfiles', profileId, 'academicRecords', 'default'), {
      scopeType: 'profile',
      scopeId: profileId,
      pedagogicalMode: reg.pedagogicalMode,
      defaultCalculationMethod: reg.defaultCalculationMethod,
      defaultCcWeightPercent: Number(reg.defaultCcWeightPercent) || 40,
      defaultTerminalWeightPercent: Number(reg.defaultTerminalWeightPercent) || 60,
      defaultValidationThreshold: Number(reg.defaultValidationThreshold) || 10,
      defaultEliminatoryThreshold:
        typeof reg.defaultEliminatoryThreshold === 'number' ? reg.defaultEliminatoryThreshold : null,
      compensationEnabled: Boolean(reg.compensationEnabled),
      defaultRetakeRule: reg.defaultRetakeRule,
      countUnjustifiedAbsenceAsZero: Boolean(reg.countUnjustifiedAbsenceAsZero),
      updatedBy: uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, path);
  }
}

// =============================================================================
// SCHOOL MANAGEMENT
// =============================================================================
export function subscribeSchoolData(
  schoolId: string,
  onSchool: (school: School | null) => void,
  onMembers: (members: SchoolMember[]) => void,
  onClasses: (classes: SchoolClass[]) => void,
  onPeriods: (periods: SchoolPeriodTemplate[]) => void,
  onSubjects: (subjects: SchoolSubjectTemplate[]) => void,
  onStudents: (students: AcademicProfile[]) => void,
  onFamilyLinks: (links: FamilySchoolLink[]) => void,
  onInvitations: (invites: Invitation[]) => void
): Unsubscribe {
  const unsubSchool = onSnapshot(
    doc(db, 'schools', schoolId),
    (snap) => {
      onSchool(snap.exists() ? ({ id: snap.id, ...(snap.data() as Omit<School, 'id'>) }) : null);
    },
    (error) => handleFirestoreError(auth, error, OperationType.GET, `schools/${schoolId}`)
  );

  const unsubMembers = onSnapshot(
    query(collection(db, 'schools', schoolId, 'members'), limit(100)),
    (snap) => onMembers(snap.docs.map((d) => d.data() as SchoolMember)),
    (error) => handleFirestoreError(auth, error, OperationType.LIST, `schools/${schoolId}/members`)
  );

  const unsubClasses = onSnapshot(
    query(collection(db, 'schools', schoolId, 'classes'), limit(100)),
    (snap) => onClasses(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolClass, 'id'>) }))),
    (error) => handleFirestoreError(auth, error, OperationType.LIST, `schools/${schoolId}/classes`)
  );

  const unsubPeriods = onSnapshot(
    query(collection(db, 'schools', schoolId, 'periods'), limit(50)),
    (snap) => onPeriods(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolPeriodTemplate, 'id'>) }))),
    (error) => handleFirestoreError(auth, error, OperationType.LIST, `schools/${schoolId}/periods`)
  );

  const unsubSubjects = onSnapshot(
    query(collection(db, 'schools', schoolId, 'subjects'), limit(100)),
    (snap) => onSubjects(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolSubjectTemplate, 'id'>) }))),
    (error) => handleFirestoreError(auth, error, OperationType.LIST, `schools/${schoolId}/subjects`)
  );

  const unsubStudents = onSnapshot(
    query(collection(db, 'academicProfiles'), where('schoolId', '==', schoolId), limit(200)),
    (snap) => onStudents(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicProfile, 'id'>) }))),
    (error) => handleFirestoreError(auth, error, OperationType.LIST, 'academicProfiles')
  );

  const unsubFamilyLinks = onSnapshot(
    query(collection(db, 'familySchoolLinks'), where('schoolId', '==', schoolId), limit(200)),
    (snap) => onFamilyLinks(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FamilySchoolLink, 'id'>) }))),
    (error) => handleFirestoreError(auth, error, OperationType.LIST, 'familySchoolLinks')
  );

  const unsubInvites = onSnapshot(
    query(collection(db, 'invitations'), where('schoolId', '==', schoolId), limit(100)),
    (snap) => onInvitations(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }))),
    (error) => handleFirestoreError(auth, error, OperationType.LIST, 'invitations')
  );

  return () => {
    unsubSchool();
    unsubMembers();
    unsubClasses();
    unsubPeriods();
    unsubSubjects();
    unsubStudents();
    unsubFamilyLinks();
    unsubInvites();
  };
}

export async function createSchoolClass(
  schoolId: string,
  data: { name: string; level: string; academicYear: string }
): Promise<string> {
  const classId = generateId('cls');
  const path = `schools/${schoolId}/classes/${classId}`;
  try {
    await setDoc(doc(db, 'schools', schoolId, 'classes', classId), {
      name: data.name.trim().slice(0, 100),
      level: data.level.trim().slice(0, 60),
      academicYear: data.academicYear.trim().slice(0, 20),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return classId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function deleteSchoolClass(schoolId: string, classId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'classes', classId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, `schools/${schoolId}/classes/${classId}`);
  }
}

export async function createSchoolPeriodTemplate(
  schoolId: string,
  data: { name: string; startDate: string; endDate: string; goal?: number }
): Promise<string> {
  const periodId = generateId('sper');
  const path = `schools/${schoolId}/periods/${periodId}`;
  try {
    const payload: Record<string, unknown> = {
      name: data.name.trim().slice(0, 100),
      startDate: data.startDate,
      endDate: data.endDate,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (typeof data.goal === 'number' && !isNaN(data.goal)) {
      payload.goal = data.goal;
    }
    await setDoc(doc(db, 'schools', schoolId, 'periods', periodId), payload);
    return periodId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function deleteSchoolPeriodTemplate(schoolId: string, periodId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'periods', periodId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, `schools/${schoolId}/periods/${periodId}`);
  }
}

export async function createSchoolSubjectTemplate(
  schoolId: string,
  data: { name: string; coefficient: number; color: string; goal: number; icon?: string }
): Promise<string> {
  const subjectId = generateId('ssub');
  const path = `schools/${schoolId}/subjects/${subjectId}`;
  try {
    await setDoc(doc(db, 'schools', schoolId, 'subjects', subjectId), {
      name: data.name.trim().slice(0, 100),
      coefficient: data.coefficient,
      color: /^#[0-9a-fA-F]{6}$/.test(data.color) ? data.color : '#2563eb',
      goal: data.goal,
      icon: (data.icon || 'Book').slice(0, 40),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return subjectId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, path);
  }
}

export async function deleteSchoolSubjectTemplate(schoolId: string, subjectId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'subjects', subjectId));
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, `schools/${schoolId}/subjects/${subjectId}`);
  }
}

export async function schoolCreateStudentAndFamily(params: {
  uid: string;
  schoolId: string;
  schoolName: string;
  firstName: string;
  lastName: string;
  schoolClass: SchoolClass;
  parentLabel?: string;
  parentEmail?: string;
  studentEmail?: string;
  periodTemplates: SchoolPeriodTemplate[];
  subjectTemplates: SchoolSubjectTemplate[];
}): Promise<{
  profileId: string;
  studentOutcome?: DirectAccessGrantResult;
  parentOutcome?: DirectAccessGrantResult;
}> {
  const profileId = generateId('prof');
  const fullName = `${params.firstName.trim()} ${params.lastName.trim()}`.slice(0, 160);

  try {
    const batch = writeBatch(db);

    batch.set(doc(db, 'academicProfiles', profileId), {
      firstName: params.firstName.trim().slice(0, 80),
      lastName: params.lastName.trim().slice(0, 80),
      managementOwnerType: 'school',
      managementOwnerId: params.schoolId,
      studentAccountUid: null,
      schoolId: params.schoolId,
      classId: params.schoolClass.id,
      className: params.schoolClass.name.slice(0, 100),
      status: 'active',
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Provision official school period & subject templates onto the new student profile
    params.periodTemplates.forEach((p) => {
      const pId = generateId('per');
      const pPayload: Record<string, unknown> = {
        name: p.name,
        startDate: p.startDate,
        endDate: p.endDate,
        originType: 'school',
        isArchived: false,
        schoolPeriodId: p.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof p.goal === 'number') pPayload.goal = p.goal;
      batch.set(doc(db, 'academicProfiles', profileId, 'periods', pId), pPayload);
    });

    params.subjectTemplates.forEach((s) => {
      const sId = generateId('sub');
      batch.set(doc(db, 'academicProfiles', profileId, 'subjects', sId), {
        name: s.name,
        coefficient: s.coefficient,
        color: s.color,
        goal: s.goal,
        icon: s.icon || 'Book',
        originType: 'school',
        schoolSubjectId: s.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await batch.commit();

    let studentOutcome: DirectAccessGrantResult | undefined;
    let parentOutcome: DirectAccessGrantResult | undefined;

    if (params.studentEmail?.trim() && isValidEmailAddress(params.studentEmail)) {
      studentOutcome = await directGrantAccessByEmail({
        actorUid: params.uid,
        actorName: params.schoolName,
        targetEmail: params.studentEmail,
        targetType: 'school_student',
        roleToGrant: 'student_affiliated',
        schoolId: params.schoolId,
        schoolName: params.schoolName,
        profileId,
        profileLabel: fullName,
      });
    }

    if (params.parentEmail?.trim() && isValidEmailAddress(params.parentEmail)) {
      const cleanParentLabel = (params.parentLabel?.trim() || 'Parent / Tuteur').slice(0, 120);
      parentOutcome = await directGrantAccessByEmail({
        actorUid: params.uid,
        actorName: params.schoolName,
        targetEmail: params.parentEmail,
        targetType: 'school_parent',
        roleToGrant: 'parent_affiliated',
        accessMode: 'read_only',
        relationLabel: cleanParentLabel,
        schoolId: params.schoolId,
        schoolName: params.schoolName,
        profileId,
        profileLabel: `${fullName} (${cleanParentLabel})`.slice(0, 160),
      });
    }

    return { profileId, studentOutcome, parentOutcome };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `schools/${params.schoolId}/students`);
  }
}

export async function syncTemplatesToStudentProfile(
  profileId: string,
  existingPeriods: Period[],
  existingSubjects: Subject[],
  periodTemplates: SchoolPeriodTemplate[],
  subjectTemplates: SchoolSubjectTemplate[]
): Promise<number> {
  try {
    const batch = writeBatch(db);
    let added = 0;

    const existingPeriodRefs = new Set(existingPeriods.map((p) => p.schoolPeriodId).filter(Boolean));
    periodTemplates.forEach((p) => {
      if (!existingPeriodRefs.has(p.id)) {
        const pId = generateId('per');
        const payload: Record<string, unknown> = {
          name: p.name,
          startDate: p.startDate,
          endDate: p.endDate,
          originType: 'school',
          isArchived: false,
          schoolPeriodId: p.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (typeof p.goal === 'number') payload.goal = p.goal;
        batch.set(doc(db, 'academicProfiles', profileId, 'periods', pId), payload);
        added++;
      }
    });

    const existingSubjectRefs = new Set(existingSubjects.map((s) => s.schoolSubjectId).filter(Boolean));
    subjectTemplates.forEach((s) => {
      if (!existingSubjectRefs.has(s.id)) {
        const sId = generateId('sub');
        batch.set(doc(db, 'academicProfiles', profileId, 'subjects', sId), {
          name: s.name,
          coefficient: s.coefficient,
          color: s.color,
          goal: s.goal,
          icon: s.icon || 'Book',
          originType: 'school',
          schoolSubjectId: s.id,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        added++;
      }
    });

    if (added > 0) {
      await batch.commit();
    }
    return added;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `academicProfiles/${profileId}`);
  }
}

export async function updateSchoolMemberRole(
  schoolId: string,
  memberUid: string,
  role: SchoolRole,
  assignedClassIds: string[]
): Promise<void> {
  try {
    await updateDoc(doc(db, 'schools', schoolId, 'members', memberUid), {
      role,
      assignedClassIds: assignedClassIds.slice(0, 50),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `schools/${schoolId}/members/${memberUid}`);
  }
}

export async function updateSchoolMemberStatus(
  schoolId: string,
  memberUid: string,
  status: 'active' | 'suspended'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'schools', schoolId, 'members', memberUid), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `schools/${schoolId}/members/${memberUid}`);
  }
}

export async function removeSchoolMember(schoolId: string, memberUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'schools', schoolId, 'members', memberUid));
    await deleteDoc(doc(db, 'accounts', memberUid, 'schoolLinks', schoolId)).catch(() => null);
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, `schools/${schoolId}/members/${memberUid}`);
  }
}

export async function issueSchoolParentInvitation(params: {
  uid: string;
  schoolId: string;
  schoolName: string;
  profileId: string;
  studentName: string;
  parentLabel: string;
  parentEmail?: string;
  inviterName?: string;
  validityHours?: number;
}): Promise<{ inviteId: string; code: string; token: string; inviteUrl: string }> {
  const code = generateInviteCode();
  const token = generateInviteToken();
  const inviteId = await hashInviteCode(code);
  const tokenHash = await hashInviteSecret(token, 'token');
  const hours = Math.min(Math.max(Number(params.validityHours || DEFAULT_INVITATION_VALIDITY_HOURS), 1), 8760);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + hours * 60 * 60 * 1000));
  const cleanLabel = params.parentLabel.trim().slice(0, 120) || 'Parent / Tuteur';
  const cleanEmail = params.parentEmail?.trim() ? params.parentEmail.trim().toLowerCase() : null;

  try {
    const batch = writeBatch(db);
    const invitePayload: Record<string, unknown> = {
      targetType: 'school_parent',
      schoolId: params.schoolId,
      schoolName: params.schoolName.slice(0, 160),
      profileId: params.profileId,
      profileLabel: `${params.studentName} (${cleanLabel})`.slice(0, 160),
      roleToGrant: 'parent_affiliated',
      relationLabel: cleanLabel,
      tokenHash,
      inviterName: (params.inviterName || params.schoolName).trim().slice(0, 120),
      status: 'pending',
      usedCount: 0,
      expiresAt,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (cleanEmail) {
      invitePayload.targetEmail = cleanEmail;
    }

    batch.set(doc(db, 'invitations', inviteId), invitePayload);
    batch.set(doc(db, 'inviteTokenIndex', tokenHash), {
      inviteId,
      schoolId: params.schoolId,
      targetEmail: cleanEmail,
      createdByUid: params.uid,
      expiresAt,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'familySchoolLinks', `${params.schoolId}_${inviteId}`), {
      schoolId: params.schoolId,
      profileId: params.profileId,
      parentLabel: cleanLabel,
      parentUid: null,
      claimInviteId: inviteId,
      status: 'pending',
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    const inviteUrl = buildInviteAcceptanceUrl(token);
    storeGeneratedInviteSecrets(inviteId, { code, token, inviteUrl });
    return { inviteId, code, token, inviteUrl };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `familySchoolLinks/${params.schoolId}_${inviteId}`);
  }
}

export async function revokeSchoolParentLink(
  schoolId: string,
  fsLink: FamilySchoolLink
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'familySchoolLinks', fsLink.id), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });

    if (fsLink.parentUid) {
      const fslRef = doc(db, 'familyStudentLinks', `${fsLink.parentUid}_${fsLink.profileId}`);
      const fslSnap = await getDoc(fslRef).catch(() => null);
      if (fslSnap?.exists() && fslSnap.data()?.schoolId === schoolId) {
        batch.update(fslRef, {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
      }
    }

    if (fsLink.claimInviteId && fsLink.status === 'pending') {
      const invRef = doc(db, 'invitations', fsLink.claimInviteId);
      const invSnap = await getDoc(invRef).catch(() => null);
      if (invSnap?.exists() && invSnap.data()?.status === 'pending') {
        batch.update(invRef, {
          status: 'revoked',
          revokedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        if (invSnap.data()?.tokenHash) {
          const tokenIdxRef = doc(db, 'inviteTokenIndex', invSnap.data()!.tokenHash);
          const tokenIdxSnap = await getDoc(tokenIdxRef).catch(() => null);
          if (tokenIdxSnap?.exists()) {
            batch.delete(tokenIdxRef);
          }
        }
      }
    }

    if (fsLink.pendingGrantId && fsLink.status === 'pending') {
      const grantRef = doc(db, 'pendingEmailGrants', fsLink.pendingGrantId);
      const grantSnap = await getDoc(grantRef).catch(() => null);
      if (grantSnap?.exists() && grantSnap.data()?.status === 'pending') {
        batch.update(grantRef, {
          status: 'revoked',
          revokedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `familySchoolLinks/${fsLink.id}`);
  }
}

// =============================================================================
// INVITATIONS, EPHEMERAL SECRET CACHE, VERIFICATION PREVIEW & ATOMIC CLAIMING
// =============================================================================
export interface GeneratedInviteSecrets {
  code: string;
  token: string;
  inviteUrl: string;
}

const EPHEMERAL_INVITE_SECRETS = new Map<string, GeneratedInviteSecrets>();
const SESSION_INVITE_SECRETS_KEY = 'trimo_ephemeral_invite_secrets_v1';

export function storeGeneratedInviteSecrets(inviteId: string, secrets: GeneratedInviteSecrets): void {
  EPHEMERAL_INVITE_SECRETS.set(inviteId, secrets);
  try {
    const raw = sessionStorage.getItem(SESSION_INVITE_SECRETS_KEY);
    const parsed: Record<string, GeneratedInviteSecrets> = raw ? JSON.parse(raw) : {};
    parsed[inviteId] = secrets;
    sessionStorage.setItem(SESSION_INVITE_SECRETS_KEY, JSON.stringify(parsed));
  } catch {
    // Ignore storage quota issues
  }
}

export function getGeneratedInviteSecrets(inviteId: string): GeneratedInviteSecrets | null {
  const inMem = EPHEMERAL_INVITE_SECRETS.get(inviteId);
  if (inMem) return inMem;
  try {
    const raw = sessionStorage.getItem(SESSION_INVITE_SECRETS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, GeneratedInviteSecrets>;
    if (parsed[inviteId]) {
      EPHEMERAL_INVITE_SECRETS.set(inviteId, parsed[inviteId]);
      return parsed[inviteId];
    }
  } catch {
    return null;
  }
  return null;
}

const KNOWN_INVITE_ERRORS = new Set([
  'INVITE_NOT_FOUND',
  'INVITE_EXPIRED',
  'INVITE_ALREADY_USED',
  'INVITE_REVOKED',
  'INVITE_EMAIL_MISMATCH',
  'INVITE_RATE_LIMITED',
  'ACCOUNT_BLOCKED',
  'REGISTRATION_APPROVAL_REQUIRED',
  'SCHOOL_NOT_ACTIVE',
  'INVITE_NEEDS_AUTONOMOUS_PROFILE',
]);

function extractKnownCallableError(err: any): string | null {
  const candidates = [String(err?.message || ''), String(err?.details || '')];
  for (const text of candidates) {
    for (const code of KNOWN_INVITE_ERRORS) {
      if (text.includes(code)) return code;
    }
  }
  return null;
}

async function resolveInviteIdClientSide(input: { code?: string; token?: string }): Promise<string> {
  const token = input.token?.trim();
  if (token) {
    const tokenHash = await hashInviteSecret(token, 'token');
    try {
      const idxSnap = await getDoc(doc(db, 'inviteTokenIndex', tokenHash));
      if (!idxSnap.exists()) {
        throw new Error('INVITE_NOT_FOUND');
      }
      return String(idxSnap.data()?.inviteId || '');
    } catch (err: any) {
      if (err?.message === 'INVITE_NOT_FOUND') throw err;
      throw new Error('INVITE_EMAIL_MISMATCH');
    }
  }
  const code = input.code?.trim();
  if (!code) {
    throw new Error('INVITE_NOT_FOUND');
  }
  return hashInviteCode(code);
}

async function checkClientRateLimit(uid: string): Promise<void> {
  try {
    const snap = await getDoc(doc(db, 'inviteAttempts', uid));
    if (snap.exists()) {
      const data = snap.data();
      if (typeof data?.blockedUntilMs === 'number' && data.blockedUntilMs > Date.now()) {
        throw new Error('INVITE_RATE_LIMITED');
      }
    }
  } catch (err: any) {
    if (err?.message === 'INVITE_RATE_LIMITED') throw err;
  }
}

async function recordClientFailedAttempt(uid: string): Promise<void> {
  try {
    const ref = doc(db, 'inviteAttempts', uid);
    const snap = await getDoc(ref);
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    let failedCount = 1;
    let windowStartMs = now;
    if (snap.exists()) {
      const d = snap.data();
      if (typeof d?.windowStartMs === 'number' && now - d.windowStartMs < windowMs) {
        failedCount = Number(d.failedCount || 0) + 1;
        windowStartMs = d.windowStartMs;
      }
    }
    const blockedUntilMs = failedCount >= 5 ? now + 10 * 60 * 1000 : 0;
    await setDoc(ref, {
      uid,
      failedCount,
      windowStartMs,
      blockedUntilMs,
      lastAttemptAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

async function resetClientInviteAttempts(uid: string): Promise<void> {
  try {
    await setDoc(doc(db, 'inviteAttempts', uid), {
      uid,
      failedCount: 0,
      windowStartMs: Date.now(),
      blockedUntilMs: 0,
      lastAttemptAt: serverTimestamp(),
    });
  } catch {
    // non-fatal
  }
}

export async function verifyInvitationPreview(
  user: User,
  input: { code?: string; token?: string },
  context?: { account?: AccountProfile | null; latestRequest?: RegistrationRequest | null }
): Promise<InvitationPreview> {
  if (context?.account) {
    const elig = canAccountClaimInvitation({
      accountStatus: context.account.accountStatus,
      activeRegistrationRequestId: context.account.activeRegistrationRequestId,
      latestRegistrationStatus: context.latestRequest?.status || null,
    });
    if (!elig.allowed && elig.reasonCode) {
      throw new Error(elig.reasonCode);
    }
  }

  try {
    const fn = httpsCallable<
      { code?: string; token?: string },
      InvitationPreview
    >(getFunctions(), 'verifyInvitation');
    const res = await fn({ code: input.code, token: input.token });
    return res.data;
  } catch (fnErr: any) {
    const known = extractKnownCallableError(fnErr);
    if (known) throw new Error(known);
  }

  await checkClientRateLimit(user.uid);

  let inviteId = '';
  try {
    inviteId = await resolveInviteIdClientSide(input);
  } catch (err: any) {
    if (err?.message === 'INVITE_NOT_FOUND') {
      await recordClientFailedAttempt(user.uid);
    }
    throw err;
  }

  let snap;
  try {
    snap = await getDoc(doc(db, 'invitations', inviteId));
  } catch {
    // Firestore rule denies get if targetEmail mismatches when status is pending!
    await recordClientFailedAttempt(user.uid);
    throw new Error('INVITE_NOT_FOUND');
  }

  if (!snap.exists()) {
    await recordClientFailedAttempt(user.uid);
    throw new Error('INVITE_NOT_FOUND');
  }

  const invite = { id: snap.id, ...(snap.data() as Omit<Invitation, 'id'>) };
  const effStatus = getEffectiveInvitationStatus(invite);
  if (effStatus === 'revoked') throw new Error('INVITE_REVOKED');
  if (effStatus === 'claimed' || invite.usedCount > 0) throw new Error('INVITE_ALREADY_USED');
  if (effStatus === 'expired') throw new Error('INVITE_EXPIRED');

  if (invite.targetEmail && user.email?.toLowerCase() !== invite.targetEmail.toLowerCase()) {
    throw new Error('INVITE_EMAIL_MISMATCH');
  }

  if (invite.schoolId) {
    try {
      const schSnap = await getDoc(doc(db, 'schools', invite.schoolId));
      if (schSnap.exists() && schSnap.data()?.status !== 'active') {
        throw new Error('SCHOOL_NOT_ACTIVE');
      }
    } catch (e: any) {
      if (e?.message === 'SCHOOL_NOT_ACTIVE') throw e;
    }
  }

  await resetClientInviteAttempts(user.uid);

  const expMs =
    typeof invite.expiresAt?.toMillis === 'function'
      ? invite.expiresAt.toMillis()
      : Date.parse(String(invite.expiresAt || '')) || Date.now();

  return {
    inviteId,
    targetType: invite.targetType,
    roleToGrant: invite.roleToGrant,
    accessMode: invite.accessMode || null,
    relationLabel: invite.relationLabel || null,
    organizationName: invite.schoolName || invite.familyName || (invite.familyId ? 'Espace Famille' : 'TRIMO'),
    profileLabel: invite.profileLabel || invite.roleToGrant,
    inviterName: invite.inviterName || 'Administrateur TRIMO',
    targetEmail: invite.targetEmail || null,
    expiresAtMs: expMs,
    schoolId: invite.schoolId || null,
    familyId: invite.familyId || null,
    profileId: invite.profileId || null,
    needsAutonomousProfile:
      !invite.profileId && (invite.targetType === 'school_student' || invite.targetType === 'family_student'),
  };
}

export async function issueInvitation(params: {
  uid: string;
  inviterName?: string;
  targetType: InvitationTargetType;
  roleToGrant: InvitationRole;
  schoolId?: string;
  schoolName?: string;
  familyId?: string;
  familyName?: string;
  profileId?: string;
  profileLabel?: string;
  accessMode?: AccessMode;
  relationLabel?: string;
  targetEmail?: string;
  validityHours?: number;
}): Promise<{ inviteId: string; code: string; token: string; inviteUrl: string }> {
  try {
    const fn = httpsCallable<any, { inviteId: string; code: string; token: string }>(
      getFunctions(),
      'issueInvitation'
    );
    const res = await fn({
      targetType: params.targetType,
      roleToGrant: params.roleToGrant,
      schoolId: params.schoolId,
      schoolName: params.schoolName,
      familyId: params.familyId,
      familyName: params.familyName,
      profileId: params.profileId,
      profileLabel: params.profileLabel,
      accessMode: params.accessMode,
      relationLabel: params.relationLabel,
      targetEmail: params.targetEmail,
      inviterName: params.inviterName,
    });
    const inviteUrl = buildInviteAcceptanceUrl(res.data.token);
    const out = { ...res.data, inviteUrl };
    storeGeneratedInviteSecrets(out.inviteId, { code: out.code, token: out.token, inviteUrl });
    return out;
  } catch (err: any) {
    const known = extractKnownCallableError(err);
    if (known) throw new Error(known);
  }

  const code = generateInviteCode();
  const token = generateInviteToken();
  const inviteId = await hashInviteCode(code);
  const tokenHash = await hashInviteSecret(token, 'token');
  const hours = Math.min(Math.max(Number(params.validityHours || DEFAULT_INVITATION_VALIDITY_HOURS), 1), 8760);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + hours * 60 * 60 * 1000));
  const cleanEmail = params.targetEmail?.trim() ? params.targetEmail.trim().toLowerCase() : null;

  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      targetType: params.targetType,
      roleToGrant: params.roleToGrant,
      tokenHash,
      inviterName: (params.inviterName || 'Administrateur TRIMO').trim().slice(0, 120),
      status: 'pending',
      usedCount: 0,
      expiresAt,
      createdByUid: params.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.schoolId) payload.schoolId = params.schoolId;
    if (params.schoolName) payload.schoolName = params.schoolName.slice(0, 160);
    if (params.familyId) payload.familyId = params.familyId;
    if (params.familyName) payload.familyName = params.familyName.slice(0, 160);
    if (params.profileId) payload.profileId = params.profileId;
    if (params.profileLabel) payload.profileLabel = params.profileLabel.slice(0, 160);
    if (params.accessMode) payload.accessMode = params.accessMode;
    if (params.relationLabel?.trim()) payload.relationLabel = params.relationLabel.trim().slice(0, 120);
    if (cleanEmail) payload.targetEmail = cleanEmail;

    batch.set(doc(db, 'invitations', inviteId), payload);
    batch.set(doc(db, 'inviteTokenIndex', tokenHash), {
      inviteId,
      schoolId: params.schoolId || null,
      familyId: params.familyId || null,
      targetEmail: cleanEmail,
      createdByUid: params.uid,
      expiresAt,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    const inviteUrl = buildInviteAcceptanceUrl(token);
    storeGeneratedInviteSecrets(inviteId, { code, token, inviteUrl });
    return { inviteId, code, token, inviteUrl };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `invitations/${inviteId}`);
  }
}

export async function revokeInvitation(inviteId: string, tokenHash?: string | null, reason?: string): Promise<void> {
  try {
    const fn = httpsCallable(getFunctions(), 'revokeInvitation');
    await fn({ inviteId, reason });
    return;
  } catch {
    // fallback to direct Firestore rules
  }

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invitations', inviteId), {
      status: 'revoked',
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (tokenHash) {
      const tokenIdxRef = doc(db, 'inviteTokenIndex', tokenHash);
      const tokenIdxSnap = await getDoc(tokenIdxRef).catch(() => null);
      if (tokenIdxSnap?.exists()) {
        batch.delete(tokenIdxRef);
      }
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `invitations/${inviteId}`);
  }
}

export async function regenerateInvitation(
  oldInvite: Invitation,
  actorUid: string,
  inviterName: string,
  validityHours = DEFAULT_INVITATION_VALIDITY_HOURS
): Promise<{ inviteId: string; code: string; token: string; inviteUrl: string }> {
  try {
    const fn = httpsCallable<any, { inviteId: string; code: string; token: string }>(
      getFunctions(),
      'regenerateInvitation'
    );
    const res = await fn({ inviteId: oldInvite.id });
    const inviteUrl = buildInviteAcceptanceUrl(res.data.token);
    const out = { ...res.data, inviteUrl };
    storeGeneratedInviteSecrets(out.inviteId, { code: out.code, token: out.token, inviteUrl });
    return out;
  } catch {
    // fallback to direct Firestore batch
  }

  const code = generateInviteCode();
  const token = generateInviteToken();
  const newInviteId = await hashInviteCode(code);
  const newTokenHash = await hashInviteSecret(token, 'token');
  const hours = Math.min(Math.max(Number(validityHours || DEFAULT_INVITATION_VALIDITY_HOURS), 1), 8760);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + hours * 60 * 60 * 1000));

  try {
    const batch = writeBatch(db);
    if (oldInvite.status === 'pending') {
      batch.update(doc(db, 'invitations', oldInvite.id), {
        status: 'revoked',
        revokedAt: serverTimestamp(),
        replacedByInviteId: newInviteId,
        updatedAt: serverTimestamp(),
      });
    }
    if (oldInvite.tokenHash && oldInvite.status === 'pending') {
      const oldTokenIdxRef = doc(db, 'inviteTokenIndex', oldInvite.tokenHash);
      const oldTokenIdxSnap = await getDoc(oldTokenIdxRef).catch(() => null);
      if (oldTokenIdxSnap?.exists()) {
        batch.delete(oldTokenIdxRef);
      }
    }

    batch.set(doc(db, 'invitations', newInviteId), {
      targetType: oldInvite.targetType,
      schoolId: oldInvite.schoolId || null,
      schoolName: oldInvite.schoolName || null,
      familyId: oldInvite.familyId || null,
      familyName: oldInvite.familyName || null,
      profileId: oldInvite.profileId || null,
      profileLabel: oldInvite.profileLabel || null,
      roleToGrant: oldInvite.roleToGrant,
      accessMode: oldInvite.accessMode || null,
      relationLabel: oldInvite.relationLabel || null,
      targetEmail: oldInvite.targetEmail || null,
      tokenHash: newTokenHash,
      inviterName: (oldInvite.inviterName || inviterName || 'Administrateur TRIMO').trim().slice(0, 120),
      status: 'pending',
      usedCount: 0,
      expiresAt,
      createdByUid: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'inviteTokenIndex', newTokenHash), {
      inviteId: newInviteId,
      schoolId: oldInvite.schoolId || null,
      familyId: oldInvite.familyId || null,
      targetEmail: oldInvite.targetEmail || null,
      createdByUid: actorUid,
      expiresAt,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
    const inviteUrl = buildInviteAcceptanceUrl(token);
    storeGeneratedInviteSecrets(newInviteId, { code, token, inviteUrl });
    return { inviteId: newInviteId, code, token, inviteUrl };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `invitations/${oldInvite.id}`);
  }
}

export async function sendInvitationEmailDispatch(params: {
  inviteId: string;
  recipientEmail: string;
  organizationName: string;
  code: string;
  inviteUrl: string;
}): Promise<{
  emailDeliveryStatus: 'sent' | 'failed' | 'skipped_unconfigured';
  mailtoUrl: string;
  emailError?: string;
}> {
  const subject = `[TRIMO] Invitation à rejoindre ${params.organizationName}`;
  const body = `Bonjour,\n\nVous avez reçu une invitation pour rejoindre ${params.organizationName} sur TRIMO.\n\n1. Connectez-vous d'abord à votre compte TRIMO.\n2. Ouvrez ce lien : ${params.inviteUrl}\nOu saisissez ce code dans « Choisissez votre espace » : ${params.code}`;
  const mailtoUrl = `mailto:${encodeURIComponent(params.recipientEmail)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  try {
    const fn = httpsCallable<
      any,
      { emailDeliveryStatus: 'sent' | 'failed' | 'skipped_unconfigured'; emailError?: string }
    >(getFunctions(), 'sendInvitationEmail');
    const res = await fn(params);
    return {
      emailDeliveryStatus: res.data.emailDeliveryStatus,
      emailError: res.data.emailError,
      mailtoUrl,
    };
  } catch {
    return {
      emailDeliveryStatus: 'skipped_unconfigured',
      mailtoUrl,
    };
  }
}

export function subscribeSchoolInvitations(
  schoolId: string,
  onInvitations: (items: Invitation[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'invitations'), where('schoolId', '==', schoolId), limit(150)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }))
        .sort((a, b) => {
          const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bm - am;
        });
      onInvitations(items);
    },
    () => onInvitations([])
  );
}

export function subscribeFamilyInvitations(
  familyId: string,
  onInvitations: (items: Invitation[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'invitations'), where('familyId', '==', familyId), limit(100)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }))
        .sort((a, b) => {
          const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bm - am;
        });
      onInvitations(items);
    },
    () => onInvitations([])
  );
}

export function subscribeAllPlatformInvitations(
  onInvitations: (items: Invitation[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'invitations'), limit(250)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }))
        .sort((a, b) => {
          const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bm - am;
        });
      onInvitations(items);
    },
    () => onInvitations([])
  );
}

export async function claimInvitationByCodeOrToken(
  user: User,
  input: { code?: string; token?: string },
  autonomousProfileToTransfer?: AcademicProfile | null,
  eligibilityContext?: { account?: AccountProfile | null; latestRequest?: RegistrationRequest | null }
): Promise<{ targetType: InvitationTargetType; profileId?: string; schoolId?: string; familyId?: string }> {
  if (eligibilityContext?.account) {
    const elig = canAccountClaimInvitation({
      accountStatus: eligibilityContext.account.accountStatus,
      activeRegistrationRequestId: eligibilityContext.account.activeRegistrationRequestId,
      latestRegistrationStatus: eligibilityContext.latestRequest?.status || null,
    });
    if (!elig.allowed && elig.reasonCode) {
      throw new Error(elig.reasonCode);
    }
  }

  try {
    const fn = httpsCallable<
      { code?: string; token?: string; autonomousProfileId?: string | null },
      { targetType: InvitationTargetType; profileId?: string; schoolId?: string; familyId?: string }
    >(getFunctions(), 'claimInvitation');
    const res = await fn({
      code: input.code,
      token: input.token,
      autonomousProfileId: autonomousProfileToTransfer?.id || null,
    });
    return res.data;
  } catch (fnErr: any) {
    const known = extractKnownCallableError(fnErr);
    if (known) throw new Error(known);
  }

  await checkClientRateLimit(user.uid);
  const inviteId = await resolveInviteIdClientSide(input);
  const inviteRef = doc(db, 'invitations', inviteId);

  try {
    let snap;
    try {
      snap = await getDoc(inviteRef);
    } catch {
      await recordClientFailedAttempt(user.uid);
      throw new Error('INVITE_NOT_FOUND');
    }

    if (!snap.exists()) {
      await recordClientFailedAttempt(user.uid);
      throw new Error('INVITE_NOT_FOUND');
    }

    const invite = { id: snap.id, ...(snap.data() as Omit<Invitation, 'id'>) };
    const effStatus = getEffectiveInvitationStatus(invite);
    if (effStatus === 'revoked') throw new Error('INVITE_REVOKED');
    if (effStatus === 'claimed' || invite.usedCount > 0) throw new Error('INVITE_ALREADY_USED');
    if (effStatus === 'expired') throw new Error('INVITE_EXPIRED');

    if (invite.targetEmail && user.email?.toLowerCase() !== invite.targetEmail.toLowerCase()) {
      throw new Error('INVITE_EMAIL_MISMATCH');
    }

    const batch = writeBatch(db);

    batch.update(inviteRef, {
      status: 'claimed',
      usedCount: 1,
      claimedByUid: user.uid,
      claimedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    const freshAccountSnap = await getDoc(doc(db, 'accounts', user.uid)).catch(() => null);
    if (freshAccountSnap?.exists() && freshAccountSnap.data()?.accountStatus === 'pending_validation') {
      const spaceHint =
        invite.targetType === 'school_staff'
          ? 'school'
          : ['school_parent', 'family_parent', 'student_parent'].includes(invite.targetType)
            ? 'family'
            : 'student';
      batch.update(doc(db, 'accounts', user.uid), {
        accountStatus: 'active',
        onboardingComplete: true,
        primarySpaceHint: spaceHint,
        lastClaimedInviteId: inviteId,
        updatedAt: serverTimestamp(),
      });
    }

    let resolvedProfileId = invite.profileId || autonomousProfileToTransfer?.id;
    let pendingFamilyLinkSync: { familyId: string; familyName: string; role: FamilyRole } | null = null;
    let pendingSchoolLinkSync: { schoolId: string; schoolName: string; role: SchoolRole } | null = null;

    if (invite.targetType === 'school_parent' && invite.schoolId && invite.profileId) {
      const linkId = `${user.uid}_${invite.profileId}`;
      const fslRef = doc(db, 'familyStudentLinks', linkId);
      const existingFsl = await getDoc(fslRef).catch(() => null);
      const parentLabel = (invite.relationLabel || user.displayName || user.email || 'Parent').slice(0, 120);

      if (existingFsl?.exists() && existingFsl.data()?.status === 'revoked') {
        batch.update(fslRef, {
          accessMode: 'read_only',
          claimInviteId: inviteId,
          parentLabel,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } else if (!existingFsl?.exists()) {
        batch.set(fslRef, {
          parentUid: user.uid,
          profileId: invite.profileId,
          schoolId: invite.schoolId,
          parentLabel,
          accessMode: 'read_only',
          claimInviteId: inviteId,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const perInviteFsRef = doc(db, 'familySchoolLinks', `${invite.schoolId}_${inviteId}`);
      const perInviteFsSnap = await getDoc(perInviteFsRef).catch(() => null);
      if (perInviteFsSnap?.exists() && perInviteFsSnap.data()?.status === 'pending') {
        batch.update(perInviteFsRef, {
          parentUid: user.uid,
          claimInviteId: inviteId,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } else {
        const legacyFsRef = doc(db, 'familySchoolLinks', `${invite.schoolId}_${invite.profileId}`);
        const legacyFsSnap = await getDoc(legacyFsRef).catch(() => null);
        if (legacyFsSnap?.exists() && legacyFsSnap.data()?.status === 'pending') {
          batch.update(legacyFsRef, {
            parentUid: user.uid,
            claimInviteId: inviteId,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          const fsId = `${invite.schoolId}_${user.uid}_${inviteId.slice(0, 24)}`;
          batch.set(doc(db, 'familySchoolLinks', fsId), {
            schoolId: invite.schoolId,
            profileId: invite.profileId,
            parentLabel,
            parentUid: user.uid,
            claimInviteId: inviteId,
            status: 'active',
            createdByUid: user.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    } else if (invite.targetType === 'school_student' && invite.schoolId) {
      if (invite.profileId) {
        batch.update(doc(db, 'academicProfiles', invite.profileId), {
          studentAccountUid: user.uid,
          claimInviteId: inviteId,
          updatedAt: serverTimestamp(),
        });
      } else if (
        autonomousProfileToTransfer &&
        autonomousProfileToTransfer.managementOwnerType === 'student' &&
        autonomousProfileToTransfer.managementOwnerId === user.uid
      ) {
        const prevPeriodsSnap = await getDocs(
          query(collection(db, 'academicProfiles', autonomousProfileToTransfer.id, 'periods'), limit(50))
        );
        prevPeriodsSnap.docs.forEach((pDoc) => {
          batch.update(pDoc.ref, {
            isArchived: true,
            updatedAt: serverTimestamp(),
          });
        });

        batch.update(doc(db, 'academicProfiles', autonomousProfileToTransfer.id), {
          managementOwnerType: 'school',
          managementOwnerId: invite.schoolId,
          schoolId: invite.schoolId,
          claimInviteId: inviteId,
          updatedAt: serverTimestamp(),
        });
      } else {
        throw new Error('INVITE_NEEDS_AUTONOMOUS_PROFILE');
      }
    } else if (invite.targetType === 'family_student' && invite.familyId) {
      if (invite.profileId) {
        batch.update(doc(db, 'academicProfiles', invite.profileId), {
          studentAccountUid: user.uid,
          claimInviteId: inviteId,
          updatedAt: serverTimestamp(),
        });
      } else if (
        autonomousProfileToTransfer &&
        autonomousProfileToTransfer.managementOwnerType === 'student' &&
        autonomousProfileToTransfer.managementOwnerId === user.uid
      ) {
        const prevPeriodsSnap = await getDocs(
          query(collection(db, 'academicProfiles', autonomousProfileToTransfer.id, 'periods'), limit(50))
        );
        prevPeriodsSnap.docs.forEach((pDoc) => {
          batch.update(pDoc.ref, {
            isArchived: true,
            updatedAt: serverTimestamp(),
          });
        });

        batch.update(doc(db, 'academicProfiles', autonomousProfileToTransfer.id), {
          managementOwnerType: 'family',
          managementOwnerId: invite.familyId,
          schoolId: null,
          claimInviteId: inviteId,
          updatedAt: serverTimestamp(),
        });
      } else {
        throw new Error('INVITE_NEEDS_AUTONOMOUS_PROFILE');
      }
    } else if (invite.targetType === 'family_parent' && invite.familyId) {
      const grantedRole: FamilyRole =
        invite.roleToGrant === 'parent_owner' ||
        invite.roleToGrant === 'co_parent' ||
        invite.roleToGrant === 'parent_reader'
          ? invite.roleToGrant
          : 'co_parent';
      const displayName = (invite.relationLabel || user.displayName || user.email || 'Co-parent').slice(0, 120);
      const resolvedFamilyName = (invite.familyName || 'Espace Famille').slice(0, 160);

      const memberRef = doc(db, 'families', invite.familyId, 'members', user.uid);
      const memberSnap = await getDoc(memberRef).catch(() => null);
      if (memberSnap?.exists()) {
        batch.update(memberRef, {
          displayName,
          role: grantedRole,
          status: 'active',
          claimInviteId: inviteId,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(memberRef, {
          uid: user.uid,
          displayName,
          role: grantedRole,
          claimInviteId: inviteId,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      pendingFamilyLinkSync = {
        familyId: invite.familyId,
        familyName: resolvedFamilyName,
        role: grantedRole,
      };
    } else if (invite.targetType === 'student_parent' && invite.profileId) {
      const accessMode: AccessMode = invite.accessMode === 'read_only' ? 'read_only' : 'manage';
      const parentLabel = (invite.relationLabel || user.displayName || user.email || 'Parent').slice(0, 120);
      const fslRef = doc(db, 'familyStudentLinks', `${user.uid}_${invite.profileId}`);
      const existingFsl = await getDoc(fslRef).catch(() => null);
      if (existingFsl?.exists()) {
        batch.update(fslRef, {
          accessMode,
          claimInviteId: inviteId,
          parentLabel,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(fslRef, {
          parentUid: user.uid,
          profileId: invite.profileId,
          familyId: null,
          schoolId: null,
          parentLabel,
          accessMode,
          claimInviteId: inviteId,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } else if (invite.targetType === 'school_staff' && invite.schoolId) {
      const role: SchoolRole =
        invite.roleToGrant === 'school_admin' ||
        invite.roleToGrant === 'staff' ||
        invite.roleToGrant === 'teacher'
          ? invite.roleToGrant
          : 'teacher';
      const staffDisplayName = (user.displayName || user.email || 'Membre École').slice(0, 120);
      const schoolMemberRef = doc(db, 'schools', invite.schoolId, 'members', user.uid);
      const schoolMemberSnap = await getDoc(schoolMemberRef).catch(() => null);
      if (schoolMemberSnap?.exists()) {
        batch.update(schoolMemberRef, {
          displayName: staffDisplayName,
          role,
          assignedClassIds: Array.isArray(schoolMemberSnap.data()?.assignedClassIds)
            ? schoolMemberSnap.data()!.assignedClassIds
            : [],
          claimInviteId: inviteId,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(schoolMemberRef, {
          uid: user.uid,
          displayName: staffDisplayName,
          role,
          assignedClassIds: [],
          claimInviteId: inviteId,
          status: 'active',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      pendingSchoolLinkSync = {
        schoolId: invite.schoolId,
        schoolName: (invite.schoolName || 'École').slice(0, 160),
        role,
      };
    }

    await batch.commit();

    // Best-effort cleanup of single-use token index after atomic claim succeeds
    if (invite.tokenHash) {
      await deleteDoc(doc(db, 'inviteTokenIndex', invite.tokenHash)).catch(() => null);
    }

    // Sync personal account family/school link index after membership is active
    if (pendingFamilyLinkSync) {
      const accFamPath = `accounts/${user.uid}/familyLinks/${pendingFamilyLinkSync.familyId}`;
      try {
        const accFamRef = doc(db, 'accounts', user.uid, 'familyLinks', pendingFamilyLinkSync.familyId);
        const accFamSnap = await getDoc(accFamRef).catch(() => null);
        if (accFamSnap?.exists()) {
          await updateDoc(accFamRef, {
            familyName: pendingFamilyLinkSync.familyName,
            role: pendingFamilyLinkSync.role,
          });
        } else {
          await setDoc(accFamRef, {
            familyId: pendingFamilyLinkSync.familyId,
            familyName: pendingFamilyLinkSync.familyName,
            role: pendingFamilyLinkSync.role,
            createdAt: serverTimestamp(),
          });
        }
      } catch (linkErr) {
        handleFirestoreError(auth, linkErr, OperationType.WRITE, accFamPath);
      }
    }

    if (pendingSchoolLinkSync) {
      const accSchPath = `accounts/${user.uid}/schoolLinks/${pendingSchoolLinkSync.schoolId}`;
      try {
        const accSchoolRef = doc(db, 'accounts', user.uid, 'schoolLinks', pendingSchoolLinkSync.schoolId);
        const accSchoolSnap = await getDoc(accSchoolRef).catch(() => null);
        if (accSchoolSnap?.exists()) {
          await updateDoc(accSchoolRef, {
            schoolName: pendingSchoolLinkSync.schoolName,
            role: pendingSchoolLinkSync.role,
          });
        } else {
          await setDoc(accSchoolRef, {
            schoolId: pendingSchoolLinkSync.schoolId,
            schoolName: pendingSchoolLinkSync.schoolName,
            role: pendingSchoolLinkSync.role,
            createdAt: serverTimestamp(),
          });
        }
      } catch (linkErr) {
        handleFirestoreError(auth, linkErr, OperationType.WRITE, accSchPath);
      }
    }

    // Step B for family_parent: now that membership is active, backfill familyStudentLinks for existing family children
    if (invite.targetType === 'family_parent' && invite.familyId) {
      try {
        const grantedRole: FamilyRole =
          invite.roleToGrant === 'parent_owner' ||
          invite.roleToGrant === 'co_parent' ||
          invite.roleToGrant === 'parent_reader'
            ? invite.roleToGrant
            : 'co_parent';
        const accessMode: AccessMode = grantedRole === 'parent_reader' ? 'read_only' : 'manage';
        const parentLabel = (invite.relationLabel || user.displayName || user.email || 'Co-parent').slice(0, 120);

        const discoveredChildIds = new Set<string>();
        try {
          const idxSnap = await getDocs(
            query(collection(db, 'families', invite.familyId, 'children'), limit(50))
          );
          idxSnap.docs.forEach((d) => discoveredChildIds.add(d.id));
        } catch {
          // non-fatal
        }

        if (discoveredChildIds.size === 0) {
          try {
            const childrenSnap = await getDocs(
              query(
                collection(db, 'academicProfiles'),
                where('managementOwnerType', '==', 'family'),
                where('managementOwnerId', '==', invite.familyId),
                limit(30)
              )
            );
            childrenSnap.docs.forEach((d) => discoveredChildIds.add(d.id));
          } catch {
            // Firestore query rules on academicProfiles list are bypassed via families/{familyId}/children
          }
        }

        const childIds = Array.from(discoveredChildIds);
        if (childIds.length > 0) {
          if (!resolvedProfileId) {
            resolvedProfileId = childIds[0];
          }
          const linkBatch = writeBatch(db);
          let opsCount = 0;
          for (const childId of childIds) {
            const linkRef = doc(db, 'familyStudentLinks', `${user.uid}_${childId}`);
            const existingSnap = await getDoc(linkRef).catch(() => null);
            if (!existingSnap?.exists()) {
              linkBatch.set(linkRef, {
                parentUid: user.uid,
                profileId: childId,
                familyId: invite.familyId,
                schoolId: null,
                parentLabel,
                accessMode,
                claimInviteId: inviteId,
                status: 'active',
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
              opsCount++;
            } else if (
              existingSnap.data()?.status === 'revoked' ||
              existingSnap.data()?.accessMode !== accessMode
            ) {
              linkBatch.update(linkRef, {
                accessMode,
                claimInviteId: inviteId,
                status: 'active',
                updatedAt: serverTimestamp(),
              });
              opsCount++;
            }
          }
          if (opsCount > 0) {
            await linkBatch.commit();
          }
        }
      } catch (stepBErr) {
        console.warn('Non-fatal family child link backfill skipped:', stepBErr);
      }
    }

    await resetClientInviteAttempts(user.uid);

    return {
      targetType: invite.targetType,
      profileId: resolvedProfileId,
      schoolId: invite.schoolId || undefined,
      familyId: invite.familyId || undefined,
    };
  } catch (error) {
    if (error instanceof Error && KNOWN_INVITE_ERRORS.has(error.message)) {
      throw error;
    }
    handleFirestoreError(auth, error, OperationType.WRITE, `invitations/${inviteId}`);
  }
}

export async function claimInvitationByCode(
  user: User,
  rawCode: string,
  autonomousProfileToTransfer?: AcademicProfile | null,
  eligibilityContext?: { account?: AccountProfile | null; latestRequest?: RegistrationRequest | null }
): Promise<{ targetType: InvitationTargetType; profileId?: string; schoolId?: string; familyId?: string }> {
  return claimInvitationByCodeOrToken(user, { code: rawCode }, autonomousProfileToTransfer, eligibilityContext);
}

// =============================================================================
// LOCALSTORAGE MIGRATION (IDEMPOTENT)
// =============================================================================
export async function migrateLocalStorageToProfile(
  uid: string,
  profileId: string,
  originType: 'student' | 'family'
): Promise<{ importedPeriods: number; importedSubjects: number; importedGrades: number }> {
  const snapshot = readLegacyLocalStorage();
  if (!snapshot.hasData) {
    await updateAccountPreferences(uid, { hasMigratedLocal: true });
    return { importedPeriods: 0, importedSubjects: 0, importedGrades: 0 };
  }

  try {
    const batch = writeBatch(db);
    const periodMap = new Map<string, string>();
    const subjectMap = new Map<string, string>();

    snapshot.periods.forEach((p) => {
      const newId = generateId('per');
      periodMap.set(p.id, newId);
      const payload: Record<string, unknown> = {
        name: (p.name || 'Période').slice(0, 100),
        startDate: p.startDate,
        endDate: p.endDate,
        originType,
        isArchived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (typeof p.goal === 'number' && !isNaN(p.goal)) payload.goal = p.goal;
      batch.set(doc(db, 'academicProfiles', profileId, 'periods', newId), payload);
    });

    snapshot.subjects.forEach((s) => {
      const newId = generateId('sub');
      subjectMap.set(s.id, newId);
      batch.set(doc(db, 'academicProfiles', profileId, 'subjects', newId), {
        name: (s.name || 'Matière').slice(0, 100),
        coefficient: Math.max(1, Math.min(10, Number(s.coefficient) || 1)),
        color: /^#[0-9a-fA-F]{6}$/.test(s.color) ? s.color : '#3b82f6',
        goal: Math.max(0, Math.min(20, Number(s.goal) || 12)),
        icon: (s.icon || 'Book').slice(0, 40),
        originType,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    let importedGrades = 0;
    snapshot.grades.forEach((g) => {
      const mappedSubjectId = subjectMap.get(g.subjectId);
      const mappedPeriodId = periodMap.get(g.periodId);
      if (!mappedSubjectId || !mappedPeriodId) return;
      const newId = generateId('grd');
      const payload: Record<string, unknown> = {
        subjectId: mappedSubjectId,
        periodId: mappedPeriodId,
        maxGrade: Math.max(0.01, Number(g.maxGrade) || 20),
        type: g.type || 'Control',
        date: g.date || new Date().toISOString(),
        isOfficial: false,
        enteredByUid: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (g.name) payload.name = g.name.slice(0, 120);
      if (typeof g.grade === 'number' && !isNaN(g.grade)) payload.grade = g.grade;
      if (g.comment) payload.comment = g.comment.slice(0, 500);
      if (typeof g.bonus === 'number' && !isNaN(g.bonus)) payload.bonus = g.bonus;
      batch.set(doc(db, 'academicProfiles', profileId, 'grades', newId), payload);
      importedGrades++;
    });

    batch.update(doc(db, 'accounts', uid), {
      hasMigratedLocal: true,
      onboardingComplete:
        snapshot.periods.length > 0 && snapshot.subjects.length > 0 && importedGrades > 0,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    // Preserve a backup copy before clearing legacy keys
    localStorage.setItem(
      'trimo_migrated_backup',
      JSON.stringify({
        migratedAt: new Date().toISOString(),
        profileId,
        periods: snapshot.periods,
        subjects: snapshot.subjects,
        grades: snapshot.grades,
      })
    );
    localStorage.removeItem('periods');
    localStorage.removeItem('subjects');
    localStorage.removeItem('grades');
    localStorage.removeItem('activePeriodId');

    return {
      importedPeriods: snapshot.periods.length,
      importedSubjects: snapshot.subjects.length,
      importedGrades,
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `academicProfiles/${profileId}`);
  }
}

// =============================================================================
// MULTI-PARENT FAMILY & AUTONOMOUS STUDENT CO-MANAGEMENT
// =============================================================================
export function subscribeFamilyMembers(
  familyId: string,
  onMembers: (members: FamilyMember[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'families', familyId, 'members'), limit(40)),
    (snap) => {
      onMembers(
        snap.docs
          .map((d) => d.data() as FamilyMember)
          .filter((m) => m.status === 'active')
      );
    },
    (error) => handleFirestoreError(auth, error, OperationType.LIST, `families/${familyId}/members`)
  );
}

export async function updateFamilyMemberRole(
  familyId: string,
  memberUid: string,
  role: FamilyRole,
  childProfileIds: string[]
): Promise<void> {
  const accessMode: AccessMode = role === 'parent_reader' ? 'read_only' : 'manage';
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', familyId, 'members', memberUid), {
      role,
      updatedAt: serverTimestamp(),
    });

    for (const profileId of childProfileIds) {
      const fslRef = doc(db, 'familyStudentLinks', `${memberUid}_${profileId}`);
      const fslSnap = await getDoc(fslRef).catch(() => null);
      if (fslSnap?.exists() && fslSnap.data()?.familyId === familyId) {
        batch.update(fslRef, {
          accessMode,
          status: 'active',
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    // Best-effort sync of member's personal familyLink metadata
    await updateDoc(doc(db, 'accounts', memberUid, 'familyLinks', familyId), { role }).catch(
      () => null
    );
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `families/${familyId}/members/${memberUid}`);
  }
}

export async function revokeFamilyMember(
  familyId: string,
  memberUid: string,
  childProfileIds: string[]
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'families', familyId, 'members', memberUid), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });

    for (const profileId of childProfileIds) {
      const fslRef = doc(db, 'familyStudentLinks', `${memberUid}_${profileId}`);
      const fslSnap = await getDoc(fslRef).catch(() => null);
      if (fslSnap?.exists() && fslSnap.data()?.familyId === familyId) {
        batch.update(fslRef, {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    await deleteDoc(doc(db, 'accounts', memberUid, 'familyLinks', familyId)).catch(() => null);
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `families/${familyId}/members/${memberUid}`);
  }
}

export function subscribeProfileParentLinks(
  profileId: string,
  onLinks: (links: FamilyStudentLink[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'familyStudentLinks'), where('profileId', '==', profileId), limit(40)),
    (snap) => {
      onLinks(
        snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<FamilyStudentLink, 'id'>) }))
          .filter((l) => l.status === 'active')
      );
    },
    (error) => handleFirestoreError(auth, error, OperationType.LIST, 'familyStudentLinks')
  );
}

export function subscribeProfileInvitations(
  profileId: string,
  onInvites: (invites: Invitation[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'invitations'), where('profileId', '==', profileId), limit(50)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Invitation, 'id'>) }))
        .sort((a, b) => {
          const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bm - am;
        });
      onInvites(items);
    },
    () => onInvites([])
  );
}

export async function updateStudentParentAccessMode(
  parentUid: string,
  profileId: string,
  accessMode: AccessMode
): Promise<void> {
  const linkId = `${parentUid}_${profileId}`;
  try {
    await updateDoc(doc(db, 'familyStudentLinks', linkId), {
      accessMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `familyStudentLinks/${linkId}`);
  }
}

export async function revokeStudentParentLink(
  parentUid: string,
  profileId: string
): Promise<void> {
  const linkId = `${parentUid}_${profileId}`;
  try {
    await updateDoc(doc(db, 'familyStudentLinks', linkId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `familyStudentLinks/${linkId}`);
  }
}

// =============================================================================
// DIRECT IMMEDIATE ADDITION BY EMAIL & ZERO-CODE AUTO-ACTIVATION
// =============================================================================
export async function lookupAccountDirectoryByEmail(
  email: string
): Promise<AccountDirectoryEntry | null> {
  const cleanEmail = normalizeEmail(email);
  if (!isValidEmailAddress(cleanEmail)) return null;
  const emailHash = await hashEmailForDirectory(cleanEmail);
  try {
    const snap = await getDoc(doc(db, 'accountDirectory', emailHash));
    return snap.exists() ? (snap.data() as AccountDirectoryEntry) : null;
  } catch {
    return null;
  }
}

async function discoverFamilyChildIds(
  familyId: string,
  seedChildIds: string[] = []
): Promise<string[]> {
  const ids = new Set<string>(seedChildIds.filter(Boolean));
  try {
    const idxSnap = await getDocs(query(collection(db, 'families', familyId, 'children'), limit(60)));
    idxSnap.docs.forEach((d) => ids.add(d.id));
  } catch {
    // fallback below
  }
  if (ids.size === 0) {
    try {
      const profSnap = await getDocs(
        query(
          collection(db, 'academicProfiles'),
          where('managementOwnerType', '==', 'family'),
          where('managementOwnerId', '==', familyId),
          limit(40)
        )
      );
      profSnap.docs.forEach((d) => ids.add(d.id));
    } catch {
      // ignore
    }
  }
  return Array.from(ids);
}

export async function directGrantAccessByEmail(params: {
  actorUid: string;
  actorName?: string;
  targetEmail: string;
  targetType: InvitationTargetType;
  roleToGrant: InvitationRole;
  schoolId?: string;
  schoolName?: string;
  familyId?: string;
  familyName?: string;
  profileId?: string;
  profileLabel?: string;
  accessMode?: AccessMode;
  relationLabel?: string;
  childProfileIds?: string[];
  assignedClassIds?: string[];
}): Promise<DirectAccessGrantResult> {
  const cleanEmail = normalizeEmail(params.targetEmail);
  if (!isValidEmailAddress(cleanEmail)) {
    throw new Error('INVALID_EMAIL');
  }
  const emailHash = await hashEmailForDirectory(cleanEmail);
  const directoryEntry = await lookupAccountDirectoryByEmail(cleanEmail);

  if (directoryEntry) {
    if (
      directoryEntry.accountStatus === 'suspended' ||
      directoryEntry.accountStatus === 'rejected'
    ) {
      throw new Error('ACCOUNT_BLOCKED');
    }

    const targetUid = directoryEntry.uid;
    const resolvedDisplayName = directoryEntry.displayName || cleanEmail;

    if (params.targetType === 'family_parent' && params.familyId) {
      const grantedRole: FamilyRole =
        params.roleToGrant === 'parent_owner' || params.roleToGrant === 'parent_reader'
          ? params.roleToGrant
          : 'co_parent';
      const accessMode: AccessMode = grantedRole === 'parent_reader' ? 'read_only' : 'manage';
      const memberLabel = (params.relationLabel?.trim() || resolvedDisplayName).slice(0, 120);
      const memberRef = doc(db, 'families', params.familyId, 'members', targetUid);

      try {
        const memberSnap = await getDoc(memberRef).catch(() => null);
        if (memberSnap?.exists()) {
          await updateDoc(memberRef, {
            displayName: memberLabel,
            role: grantedRole,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memberRef, {
            uid: targetUid,
            displayName: memberLabel,
            role: grantedRole,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const accFamRef = doc(db, 'accounts', targetUid, 'familyLinks', params.familyId);
        const accFamSnap = await getDoc(accFamRef).catch(() => null);
        const cleanFamilyName = (params.familyName || 'Espace Famille').slice(0, 160);
        if (accFamSnap?.exists()) {
          await updateDoc(accFamRef, {
            familyName: cleanFamilyName,
            role: grantedRole,
          });
        } else {
          await setDoc(accFamRef, {
            familyId: params.familyId,
            familyName: cleanFamilyName,
            role: grantedRole,
            createdAt: serverTimestamp(),
          });
        }

        const childIds = await discoverFamilyChildIds(params.familyId, params.childProfileIds);
        for (const childId of childIds) {
          const fslRef = doc(db, 'familyStudentLinks', `${targetUid}_${childId}`);
          const fslSnap = await getDoc(fslRef).catch(() => null);
          if (fslSnap?.exists()) {
            await updateDoc(fslRef, {
              accessMode,
              parentLabel: memberLabel,
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(fslRef, {
              parentUid: targetUid,
              profileId: childId,
              familyId: params.familyId,
              schoolId: null,
              parentLabel: memberLabel,
              accessMode,
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        // Best-effort mark any prior pending grants for same family + email as activated
        try {
          const oldSnap = await getDocs(
            query(
              collection(db, 'pendingEmailGrants'),
              where('familyId', '==', params.familyId),
              where('status', '==', 'pending'),
              limit(40)
            )
          );
          for (const d of oldSnap.docs) {
            if (d.data()?.targetEmail === cleanEmail && d.data()?.targetType === 'family_parent') {
              await updateDoc(d.ref, {
                status: 'activated',
                activatedByUid: targetUid,
                activatedAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }).catch(() => null);
            }
          }
        } catch {
          // non-fatal
        }

        return {
          outcome: 'added_immediately',
          targetEmail: cleanEmail,
          targetUid,
          targetDisplayName: resolvedDisplayName,
        };
      } catch (error) {
        handleFirestoreError(auth, error, OperationType.WRITE, `families/${params.familyId}/members/${targetUid}`);
      }
    } else if (params.targetType === 'student_parent' && params.profileId) {
      const accessMode: AccessMode = params.accessMode === 'read_only' ? 'read_only' : 'manage';
      const parentLabel = (params.relationLabel?.trim() || resolvedDisplayName).slice(0, 120);
      const linkId = `${targetUid}_${params.profileId}`;
      const fslRef = doc(db, 'familyStudentLinks', linkId);
      try {
        const fslSnap = await getDoc(fslRef).catch(() => null);
        if (fslSnap?.exists()) {
          await updateDoc(fslRef, {
            accessMode,
            parentLabel,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(fslRef, {
            parentUid: targetUid,
            profileId: params.profileId,
            familyId: null,
            schoolId: null,
            parentLabel,
            accessMode,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        return {
          outcome: 'added_immediately',
          targetEmail: cleanEmail,
          targetUid,
          targetDisplayName: resolvedDisplayName,
        };
      } catch (error) {
        handleFirestoreError(auth, error, OperationType.WRITE, `familyStudentLinks/${linkId}`);
      }
    } else if (
      (params.targetType === 'family_student' || params.targetType === 'school_student') &&
      params.profileId
    ) {
      try {
        await updateDoc(doc(db, 'academicProfiles', params.profileId), {
          studentAccountUid: targetUid,
          updatedAt: serverTimestamp(),
        });
        return {
          outcome: 'added_immediately',
          targetEmail: cleanEmail,
          targetUid,
          targetDisplayName: resolvedDisplayName,
        };
      } catch (error) {
        handleFirestoreError(auth, error, OperationType.UPDATE, `academicProfiles/${params.profileId}`);
      }
    } else if (params.targetType === 'school_staff' && params.schoolId) {
      const role: SchoolRole =
        params.roleToGrant === 'school_admin' || params.roleToGrant === 'staff'
          ? params.roleToGrant
          : 'teacher';
      const staffName = (params.relationLabel?.trim() || resolvedDisplayName).slice(0, 120);
      const memberRef = doc(db, 'schools', params.schoolId, 'members', targetUid);
      try {
        const memberSnap = await getDoc(memberRef).catch(() => null);
        if (memberSnap?.exists()) {
          await updateDoc(memberRef, {
            displayName: staffName,
            role,
            assignedClassIds: Array.isArray(params.assignedClassIds)
              ? params.assignedClassIds.slice(0, 50)
              : Array.isArray(memberSnap.data()?.assignedClassIds)
                ? memberSnap.data()!.assignedClassIds
                : [],
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memberRef, {
            uid: targetUid,
            displayName: staffName,
            role,
            assignedClassIds: Array.isArray(params.assignedClassIds)
              ? params.assignedClassIds.slice(0, 50)
              : [],
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const accSchoolRef = doc(db, 'accounts', targetUid, 'schoolLinks', params.schoolId);
        const accSchoolSnap = await getDoc(accSchoolRef).catch(() => null);
        const cleanSchoolName = (params.schoolName || 'Établissement').slice(0, 160);
        if (accSchoolSnap?.exists()) {
          await updateDoc(accSchoolRef, {
            schoolName: cleanSchoolName,
            role,
          });
        } else {
          await setDoc(accSchoolRef, {
            schoolId: params.schoolId,
            schoolName: cleanSchoolName,
            role,
            createdAt: serverTimestamp(),
          });
        }

        return {
          outcome: 'added_immediately',
          targetEmail: cleanEmail,
          targetUid,
          targetDisplayName: resolvedDisplayName,
        };
      } catch (error) {
        handleFirestoreError(auth, error, OperationType.WRITE, `schools/${params.schoolId}/members/${targetUid}`);
      }
    } else if (params.targetType === 'school_parent' && params.schoolId && params.profileId) {
      const parentLabel = (params.relationLabel?.trim() || resolvedDisplayName).slice(0, 120);
      const fslId = `${targetUid}_${params.profileId}`;
      const fslRef = doc(db, 'familyStudentLinks', fslId);
      const fsId = `${params.schoolId}_${targetUid}_${params.profileId}`;
      const fsRef = doc(db, 'familySchoolLinks', fsId);

      try {
        const fslSnap = await getDoc(fslRef).catch(() => null);
        if (fslSnap?.exists()) {
          await updateDoc(fslRef, {
            parentLabel,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(fslRef, {
            parentUid: targetUid,
            profileId: params.profileId,
            schoolId: params.schoolId,
            familyId: null,
            parentLabel,
            accessMode: 'read_only',
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const fsSnap = await getDoc(fsRef).catch(() => null);
        if (fsSnap?.exists()) {
          await updateDoc(fsRef, {
            parentLabel,
            parentUid: targetUid,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(fsRef, {
            schoolId: params.schoolId,
            profileId: params.profileId,
            parentLabel,
            parentUid: targetUid,
            status: 'active',
            createdByUid: params.actorUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        return {
          outcome: 'added_immediately',
          targetEmail: cleanEmail,
          targetUid,
          targetDisplayName: resolvedDisplayName,
        };
      } catch (error) {
        handleFirestoreError(auth, error, OperationType.WRITE, `familySchoolLinks/${fsId}`);
      }
    }
  }

  // Path B: User has not registered on TRIMO yet -> create a zero-code pendingEmailGrant
  const grantId = generateId('peg');
  try {
    const payload: Record<string, unknown> = {
      targetType: params.targetType,
      targetEmail: cleanEmail,
      emailHash,
      roleToGrant: params.roleToGrant,
      inviterName: (params.actorName || params.schoolName || params.familyName || 'Administrateur TRIMO')
        .trim()
        .slice(0, 120),
      status: 'pending',
      createdByUid: params.actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.schoolId) payload.schoolId = params.schoolId;
    if (params.schoolName) payload.schoolName = params.schoolName.slice(0, 160);
    if (params.familyId) payload.familyId = params.familyId;
    if (params.familyName) payload.familyName = params.familyName.slice(0, 160);
    if (params.profileId) payload.profileId = params.profileId;
    if (params.profileLabel) payload.profileLabel = params.profileLabel.slice(0, 160);
    if (params.accessMode) payload.accessMode = params.accessMode;
    if (params.relationLabel?.trim()) payload.relationLabel = params.relationLabel.trim().slice(0, 120);

    await setDoc(doc(db, 'pendingEmailGrants', grantId), payload);

    if (params.targetType === 'school_parent' && params.schoolId && params.profileId) {
      const cleanParentLabel = (params.relationLabel?.trim() || 'Parent / Tuteur').slice(0, 120);
      await setDoc(doc(db, 'familySchoolLinks', `${params.schoolId}_${grantId}`), {
        schoolId: params.schoolId,
        profileId: params.profileId,
        parentLabel: cleanParentLabel,
        parentUid: null,
        pendingGrantId: grantId,
        status: 'pending',
        createdByUid: params.actorUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return {
      outcome: 'pending_first_login',
      targetEmail: cleanEmail,
      grantId,
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `pendingEmailGrants/${grantId}`);
  }
}

export async function revokePendingEmailGrant(
  grantId: string,
  schoolId?: string | null
): Promise<void> {
  try {
    await updateDoc(doc(db, 'pendingEmailGrants', grantId), {
      status: 'revoked',
      revokedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    if (schoolId) {
      const fsRef = doc(db, 'familySchoolLinks', `${schoolId}_${grantId}`);
      const fsSnap = await getDoc(fsRef).catch(() => null);
      if (fsSnap?.exists() && fsSnap.data()?.status === 'pending') {
        await updateDoc(fsRef, {
          status: 'revoked',
          updatedAt: serverTimestamp(),
        }).catch(() => null);
      }
    }
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `pendingEmailGrants/${grantId}`);
  }
}

export function subscribeFamilyPendingGrants(
  familyId: string,
  onGrants: (grants: PendingEmailGrant[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'pendingEmailGrants'), where('familyId', '==', familyId), limit(60)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PendingEmailGrant, 'id'>) }))
        .sort((a, b) => {
          const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bm - am;
        });
      onGrants(items);
    },
    () => onGrants([])
  );
}

export function subscribeProfilePendingGrants(
  profileId: string,
  onGrants: (grants: PendingEmailGrant[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'pendingEmailGrants'), where('profileId', '==', profileId), limit(60)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PendingEmailGrant, 'id'>) }))
        .sort((a, b) => {
          const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bm - am;
        });
      onGrants(items);
    },
    () => onGrants([])
  );
}

export function subscribeSchoolPendingGrants(
  schoolId: string,
  onGrants: (grants: PendingEmailGrant[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'pendingEmailGrants'), where('schoolId', '==', schoolId), limit(120)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<PendingEmailGrant, 'id'>) }))
        .sort((a, b) => {
          const am = typeof a.createdAt?.toMillis === 'function' ? a.createdAt.toMillis() : 0;
          const bm = typeof b.createdAt?.toMillis === 'function' ? b.createdAt.toMillis() : 0;
          return bm - am;
        });
      onGrants(items);
    },
    () => onGrants([])
  );
}

export async function activatePendingEmailGrantsForUser(
  user: User
): Promise<{ activatedCount: number; activatedGrants: PendingEmailGrant[] }> {
  if (!user?.uid || !user.email || !user.emailVerified) {
    return { activatedCount: 0, activatedGrants: [] };
  }
  const cleanEmail = normalizeEmail(user.email);
  if (!isValidEmailAddress(cleanEmail)) {
    return { activatedCount: 0, activatedGrants: [] };
  }

  let snap;
  try {
    snap = await getDocs(
      query(
        collection(db, 'pendingEmailGrants'),
        where('targetEmail', '==', cleanEmail),
        where('status', '==', 'pending'),
        limit(40)
      )
    );
  } catch {
    return { activatedCount: 0, activatedGrants: [] };
  }

  if (snap.empty) {
    return { activatedCount: 0, activatedGrants: [] };
  }

  const activatedGrants: PendingEmailGrant[] = [];

  for (const grantDoc of snap.docs) {
    const grant: PendingEmailGrant = {
      id: grantDoc.id,
      ...(grantDoc.data() as Omit<PendingEmailGrant, 'id'>),
    };

    try {
      if (grant.targetType === 'family_parent' && grant.familyId) {
        const grantedRole: FamilyRole =
          grant.roleToGrant === 'parent_owner' || grant.roleToGrant === 'parent_reader'
            ? grant.roleToGrant
            : 'co_parent';
        const accessMode: AccessMode = grantedRole === 'parent_reader' ? 'read_only' : 'manage';
        const displayName = (grant.relationLabel || user.displayName || cleanEmail).slice(0, 120);
        const memberRef = doc(db, 'families', grant.familyId, 'members', user.uid);
        const memberSnap = await getDoc(memberRef).catch(() => null);
        if (memberSnap?.exists()) {
          await updateDoc(memberRef, {
            displayName,
            role: grantedRole,
            status: 'active',
            pendingGrantId: grant.id,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memberRef, {
            uid: user.uid,
            displayName,
            role: grantedRole,
            pendingGrantId: grant.id,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const accFamRef = doc(db, 'accounts', user.uid, 'familyLinks', grant.familyId);
        const accFamSnap = await getDoc(accFamRef).catch(() => null);
        const familyName = (grant.familyName || 'Espace Famille').slice(0, 160);
        if (accFamSnap?.exists()) {
          await updateDoc(accFamRef, { familyName, role: grantedRole });
        } else {
          await setDoc(accFamRef, {
            familyId: grant.familyId,
            familyName,
            role: grantedRole,
            createdAt: serverTimestamp(),
          });
        }

        const childIds = await discoverFamilyChildIds(grant.familyId);
        for (const childId of childIds) {
          const fslRef = doc(db, 'familyStudentLinks', `${user.uid}_${childId}`);
          const fslSnap = await getDoc(fslRef).catch(() => null);
          if (fslSnap?.exists()) {
            await updateDoc(fslRef, {
              accessMode,
              pendingGrantId: grant.id,
              status: 'active',
              updatedAt: serverTimestamp(),
            });
          } else {
            await setDoc(fslRef, {
              parentUid: user.uid,
              profileId: childId,
              familyId: grant.familyId,
              schoolId: null,
              parentLabel: displayName,
              accessMode,
              pendingGrantId: grant.id,
              status: 'active',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } else if (grant.targetType === 'student_parent' && grant.profileId) {
        const accessMode: AccessMode = grant.accessMode === 'read_only' ? 'read_only' : 'manage';
        const parentLabel = (grant.relationLabel || user.displayName || cleanEmail).slice(0, 120);
        const fslRef = doc(db, 'familyStudentLinks', `${user.uid}_${grant.profileId}`);
        const fslSnap = await getDoc(fslRef).catch(() => null);
        if (fslSnap?.exists()) {
          await updateDoc(fslRef, {
            accessMode,
            parentLabel,
            pendingGrantId: grant.id,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(fslRef, {
            parentUid: user.uid,
            profileId: grant.profileId,
            familyId: null,
            schoolId: null,
            parentLabel,
            accessMode,
            pendingGrantId: grant.id,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } else if (grant.targetType === 'school_staff' && grant.schoolId) {
        const role: SchoolRole =
          grant.roleToGrant === 'school_admin' || grant.roleToGrant === 'staff'
            ? grant.roleToGrant
            : 'teacher';
        const staffName = (grant.relationLabel || user.displayName || cleanEmail).slice(0, 120);
        const memberRef = doc(db, 'schools', grant.schoolId, 'members', user.uid);
        const memberSnap = await getDoc(memberRef).catch(() => null);
        if (memberSnap?.exists()) {
          await updateDoc(memberRef, {
            displayName: staffName,
            role,
            assignedClassIds: Array.isArray(memberSnap.data()?.assignedClassIds)
              ? memberSnap.data()!.assignedClassIds
              : [],
            pendingGrantId: grant.id,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(memberRef, {
            uid: user.uid,
            displayName: staffName,
            role,
            assignedClassIds: [],
            pendingGrantId: grant.id,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const accSchRef = doc(db, 'accounts', user.uid, 'schoolLinks', grant.schoolId);
        const accSchSnap = await getDoc(accSchRef).catch(() => null);
        const schoolName = (grant.schoolName || 'Établissement').slice(0, 160);
        if (accSchSnap?.exists()) {
          await updateDoc(accSchRef, { schoolName, role });
        } else {
          await setDoc(accSchRef, {
            schoolId: grant.schoolId,
            schoolName,
            role,
            createdAt: serverTimestamp(),
          });
        }
      } else if (grant.targetType === 'school_parent' && grant.schoolId && grant.profileId) {
        const parentLabel = (grant.relationLabel || user.displayName || cleanEmail).slice(0, 120);
        const fslRef = doc(db, 'familyStudentLinks', `${user.uid}_${grant.profileId}`);
        const fslSnap = await getDoc(fslRef).catch(() => null);
        if (fslSnap?.exists()) {
          await updateDoc(fslRef, {
            accessMode: 'read_only',
            parentLabel,
            pendingGrantId: grant.id,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(fslRef, {
            parentUid: user.uid,
            profileId: grant.profileId,
            schoolId: grant.schoolId,
            familyId: null,
            parentLabel,
            accessMode: 'read_only',
            pendingGrantId: grant.id,
            status: 'active',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }

        const pendingFsRef = doc(db, 'familySchoolLinks', `${grant.schoolId}_${grant.id}`);
        const pendingFsSnap = await getDoc(pendingFsRef).catch(() => null);
        if (pendingFsSnap?.exists() && pendingFsSnap.data()?.status === 'pending') {
          await updateDoc(pendingFsRef, {
            parentUid: user.uid,
            pendingGrantId: grant.id,
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        } else {
          const directFsRef = doc(
            db,
            'familySchoolLinks',
            `${grant.schoolId}_${user.uid}_${grant.profileId}`
          );
          const directFsSnap = await getDoc(directFsRef).catch(() => null);
          if (!directFsSnap?.exists()) {
            await setDoc(directFsRef, {
              schoolId: grant.schoolId,
              profileId: grant.profileId,
              parentLabel,
              parentUid: user.uid,
              pendingGrantId: grant.id,
              status: 'active',
              createdByUid: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } else if (
        (grant.targetType === 'school_student' || grant.targetType === 'family_student') &&
        grant.profileId
      ) {
        await updateDoc(doc(db, 'academicProfiles', grant.profileId), {
          studentAccountUid: user.uid,
          pendingGrantId: grant.id,
          updatedAt: serverTimestamp(),
        });
      }

      await updateDoc(doc(db, 'pendingEmailGrants', grant.id), {
        status: 'activated',
        activatedByUid: user.uid,
        activatedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      activatedGrants.push({ ...grant, status: 'activated', activatedByUid: user.uid });
    } catch {
      // Leave grant pending if transient error or school inactive; next login/refresh will retry
    }
  }

  return {
    activatedCount: activatedGrants.length,
    activatedGrants,
  };
}

export function subscribePendingEmailGrantsForUser(
  user: User,
  onPendingIds: (grantIds: string[]) => void
): Unsubscribe {
  if (!user?.uid || !user.email || !user.emailVerified) {
    return () => {};
  }
  const cleanEmail = normalizeEmail(user.email);
  if (!isValidEmailAddress(cleanEmail)) {
    return () => {};
  }

  return onSnapshot(
    query(
      collection(db, 'pendingEmailGrants'),
      where('targetEmail', '==', cleanEmail),
      where('status', '==', 'pending'),
      limit(40)
    ),
    (snap) => {
      if (!snap.empty) {
        onPendingIds(snap.docs.map((d) => d.id));
      }
    },
    () => {
      // Non-fatal: fallback initial activation already runs on sign-in
    }
  );
}

export function subscribeStudentOwnProfileChanges(
  uid: string,
  onChange: () => void
): Unsubscribe {
  if (!uid) return () => {};
  let firstSnapshot = true;
  return onSnapshot(
    query(
      collection(db, 'academicProfiles'),
      where('studentAccountUid', '==', uid),
      limit(20)
    ),
    () => {
      if (firstSnapshot) {
        firstSnapshot = false;
        return;
      }
      onChange();
    },
    () => {
      // Non-fatal fallback
    }
  );
}

export function subscribeFamilyChildrenChanges(
  familyIds: string[],
  onChange: () => void
): Unsubscribe {
  const cleanIds = Array.from(new Set(familyIds.filter(Boolean))).slice(0, 20);
  if (cleanIds.length === 0) return () => {};
  const unsubs = cleanIds.map((familyId) => {
    let firstSnapshot = true;
    return onSnapshot(
      query(collection(db, 'families', familyId, 'children'), limit(50)),
      () => {
        if (firstSnapshot) {
          firstSnapshot = false;
          return;
        }
        onChange();
      },
      () => {
        // Non-fatal fallback
      }
    );
  });
  return () => {
    unsubs.forEach((u) => u());
  };
}

// =============================================================================
// PROFILE & SETTINGS MANAGEMENT
// =============================================================================
export function subscribeAccountPrivatePii(
  uid: string,
  onPii: (pii: AccountPrivatePii | null) => void
): Unsubscribe {
  if (!uid) return () => {};
  return onSnapshot(
    doc(db, 'accounts', uid, 'private', 'pii'),
    (snap) => {
      onPii(snap.exists() ? (snap.data() as AccountPrivatePii) : null);
    },
    () => {
      onPii(null);
    }
  );
}

export async function updateAccountPrivatePii(
  uid: string,
  patch: { phone?: string; consentStatus?: ConsentStatus }
): Promise<void> {
  const path = `accounts/${uid}/private/pii`;
  const cleanPatch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.phone === 'string') {
    cleanPatch.phone = patch.phone.trim().slice(0, 32);
  }
  if (patch.consentStatus) {
    cleanPatch.consentStatus = patch.consentStatus;
  }
  try {
    await updateDoc(doc(db, 'accounts', uid, 'private', 'pii'), cleanPatch);
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, path);
  }
}

export async function updateSelfDisplayName(
  user: User,
  displayName: string,
  accountStatus: AccountProfile['accountStatus'] = 'active'
): Promise<string> {
  const clean = displayName.trim().slice(0, 120);
  if (!clean) {
    throw new Error('INVALID_DISPLAY_NAME');
  }
  await updateProfile(user, { displayName: clean }).catch(() => null);
  await updateAccountPreferences(user.uid, { displayName: clean });
  await syncAccountDirectoryEntry(user, clean, accountStatus);
  return clean;
}

export async function updateAcademicProfileMetadata(
  profileId: string,
  patch: { firstName?: string; lastName?: string; className?: string | null }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.firstName === 'string') {
    const cleanFirst = patch.firstName.trim().slice(0, 80);
    if (!cleanFirst) throw new Error('INVALID_NAME');
    payload.firstName = cleanFirst;
  }
  if (typeof patch.lastName === 'string') {
    const cleanLast = patch.lastName.trim().slice(0, 80);
    if (!cleanLast) throw new Error('INVALID_NAME');
    payload.lastName = cleanLast;
  }
  if (patch.className !== undefined) {
    payload.className = patch.className ? patch.className.trim().slice(0, 100) : null;
  }
  try {
    await updateDoc(doc(db, 'academicProfiles', profileId), payload);
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `academicProfiles/${profileId}`);
  }
}

export async function updateFamilyName(
  uid: string,
  familyId: string,
  familyName: string
): Promise<void> {
  const clean = familyName.trim().slice(0, 160);
  if (!clean) throw new Error('INVALID_NAME');
  try {
    await updateDoc(doc(db, 'families', familyId), {
      name: clean,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'accounts', uid, 'familyLinks', familyId), {
      familyName: clean,
    }).catch(() => null);
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `families/${familyId}`);
  }
}

export async function updateSchoolProfileDetails(
  uid: string,
  schoolId: string,
  patch: { name?: string; academicYear?: string; pedagogicalMode?: PedagogicalMode }
): Promise<void> {
  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (typeof patch.name === 'string') {
    const cleanName = patch.name.trim().slice(0, 160);
    if (!cleanName) throw new Error('INVALID_NAME');
    payload.name = cleanName;
  }
  if (typeof patch.academicYear === 'string') {
    const cleanYear = patch.academicYear.trim().slice(0, 30);
    if (!cleanYear) throw new Error('INVALID_YEAR');
    payload.academicYear = cleanYear;
  }
  if (patch.pedagogicalMode) {
    payload.pedagogicalMode = patch.pedagogicalMode;
  }
  try {
    await updateDoc(doc(db, 'schools', schoolId), payload);
    if (typeof payload.name === 'string') {
      await updateDoc(doc(db, 'accounts', uid, 'schoolLinks', schoolId), {
        schoolName: payload.name,
      }).catch(() => null);
    }
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `schools/${schoolId}`);
  }
}

export function subscribeSchoolProfileOverview(
  schoolId: string,
  onSchool: (school: School | null) => void,
  onMembers: (members: SchoolMember[]) => void,
  onPendingGrants: (grants: PendingEmailGrant[]) => void
): Unsubscribe {
  const unsubSchool = onSnapshot(
    doc(db, 'schools', schoolId),
    (snap) => {
      onSchool(snap.exists() ? ({ id: snap.id, ...(snap.data() as Omit<School, 'id'>) }) : null);
    },
    () => onSchool(null)
  );
  const unsubMembers = onSnapshot(
    query(collection(db, 'schools', schoolId, 'members'), limit(100)),
    (snap) => {
      onMembers(snap.docs.map((d) => d.data() as SchoolMember));
    },
    () => onMembers([])
  );
  const unsubGrants = subscribeSchoolPendingGrants(schoolId, onPendingGrants);
  return () => {
    unsubSchool();
    unsubMembers();
    unsubGrants();
  };
}

export async function executeSelfAccountDeletion(
  user: User,
  autonomousProfileIds: string[] = []
): Promise<void> {
  if (user.email) {
    const cleanEmail = normalizeEmail(user.email);
    if (isValidEmailAddress(cleanEmail)) {
      const emailHash = await hashEmailForDirectory(cleanEmail);
      await deleteDoc(doc(db, 'accountDirectory', emailHash)).catch(() => null);
    }
  }
  for (const profileId of autonomousProfileIds) {
    await deleteDoc(doc(db, 'academicProfiles', profileId)).catch(() => null);
  }
  await deleteUser(user);
}


