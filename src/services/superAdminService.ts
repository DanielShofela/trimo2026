import { getIdTokenResult, multiFactor, User } from 'firebase/auth';
import { getFunctions, httpsCallable } from 'firebase/functions';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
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
  AccountFamilyLink,
  AccountPrivatePii,
  AccountProfile,
  AccountSchoolLink,
  AuditLogEntry,
  Family,
  FamilySchoolLink,
  FamilyStudentLink,
  Invitation,
  PlatformAdminRecord,
  PlatformGlobalConfig,
  PlatformPermission,
  PlatformRole,
  School,
  SchoolClass,
  SchoolMember,
  SchoolPeriodTemplate,
  SchoolStatus,
  SchoolSubjectTemplate,
  SupportMessage,
  SupportSession,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus,
  SystemAnnouncement,
} from '../../types';
import { generateId } from '../domain/academicEngine';
import { auth, db } from '../firebase/client';
import { handleFirestoreError, OperationType } from '../firebase/errorHandling';

export const BOOTSTRAP_ROOT_OWNER_EMAIL = 'digitalsoutien@gmail.com';

export const ALL_PLATFORM_PERMISSIONS: PlatformPermission[] = [
  'view_schools',
  'manage_schools',
  'view_users',
  'manage_users',
  'view_statistics',
  'manage_support',
  'manage_announcements',
  'manage_global_settings',
];

import {
  DEFAULT_ALLOWED_DOCUMENT_TYPES,
  DEFAULT_INVITATION_VALIDITY_HOURS,
  DEFAULT_MAX_DOCUMENT_SIZE_MB,
  DEFAULT_MAX_DOCUMENTS_PER_REQUEST,
  DEFAULT_MAX_REGISTRATION_UPLOAD_SIZE_MB,
  DEFAULT_TEMP_DOCUMENT_RETENTION_HOURS,
} from '../domain/securityHelpers';

export const DEFAULT_PLATFORM_CONFIG: PlatformGlobalConfig = {
  platformName: 'TRIMO',
  tagline: 'Suivi académique multi-espaces pour Écoles, Parents et Élèves',
  brandColor: '#2563eb',
  logoMarkUrl: null,
  availableLanguages: ['fr', 'en'],
  requireSchoolApproval: false,
  allowAutonomousRegistration: true,
  enableFutureSubscriptionsModule: false,
  maintenanceMode: false,
  maintenanceMessage: 'Maintenance technique en cours. L’accès standard reprendra très prochainement.',
  platformVersion: '2.5.0',
  registrationContactEmail: null,
  registrationDocumentRules: [],
  defaultRetakeRule: 'keep_best',
  maxDocumentSizeMB: DEFAULT_MAX_DOCUMENT_SIZE_MB,
  maxRegistrationUploadSizeMB: DEFAULT_MAX_REGISTRATION_UPLOAD_SIZE_MB,
  allowedDocumentTypes: [...DEFAULT_ALLOWED_DOCUMENT_TYPES],
  maxDocumentsPerRequest: DEFAULT_MAX_DOCUMENTS_PER_REQUEST,
  invitationValidityHours: DEFAULT_INVITATION_VALIDITY_HOURS,
  tempDocumentRetentionHours: DEFAULT_TEMP_DOCUMENT_RETENTION_HOURS,
};

export interface ResolvedOperatorPrivilege {
  isOperator: boolean;
  role: PlatformRole | null;
  permissions: PlatformPermission[];
  adminRecord: PlatformAdminRecord | null;
  rootLockOwnerUid: string | null;
  hasCustomClaim: boolean;
  hasMfaEnrolled: boolean;
}

export async function resolvePlatformPrivilege(user: User): Promise<ResolvedOperatorPrivilege> {
  if (!user || !user.emailVerified) {
    return {
      isOperator: false,
      role: null,
      permissions: [],
      adminRecord: null,
      rootLockOwnerUid: null,
      hasCustomClaim: false,
      hasMfaEnrolled: false,
    };
  }

  let claimRole: string | undefined;
  try {
    const tokenRes = await getIdTokenResult(user, false);
    if (typeof tokenRes.claims?.platformRole === 'string') {
      claimRole = tokenRes.claims.platformRole;
    }
  } catch {
    claimRole = undefined;
  }

  let rootLockOwnerUid: string | null = null;
  try {
    const lockSnap = await getDoc(doc(db, 'platformConfig', 'rootLock'));
    if (lockSnap.exists()) {
      rootLockOwnerUid = String(lockSnap.data()?.ownerUid || '');
    }
  } catch {
    rootLockOwnerUid = null;
  }

  const emailLower = (user.email || '').toLowerCase();
  const isRootCandidate =
    claimRole === 'root_owner' || emailLower === BOOTSTRAP_ROOT_OWNER_EMAIL;
  const rootMatchesLock = !rootLockOwnerUid || rootLockOwnerUid === user.uid;

  let hasMfaEnrolled = false;
  try {
    hasMfaEnrolled = (multiFactor(user).enrolledFactors?.length || 0) > 0;
  } catch {
    hasMfaEnrolled = false;
  }

  if (isRootCandidate && rootMatchesLock) {
    return {
      isOperator: true,
      role: 'root_owner',
      permissions: [...ALL_PLATFORM_PERMISSIONS],
      adminRecord: null,
      rootLockOwnerUid,
      hasCustomClaim: claimRole === 'root_owner',
      hasMfaEnrolled,
    };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'platformAdmins', user.uid));
    if (adminSnap.exists()) {
      const rec = adminSnap.data() as PlatformAdminRecord;
      if (rec.status === 'active' && rec.role === 'platform_admin') {
        return {
          isOperator: true,
          role: 'platform_admin',
          permissions: Array.isArray(rec.permissions) ? rec.permissions : [],
          adminRecord: rec,
          rootLockOwnerUid,
          hasCustomClaim: claimRole === 'platform_admin',
          hasMfaEnrolled,
        };
      }
      if (rec.status === 'active' && rec.role === 'platform_support') {
        return {
          isOperator: true,
          role: 'platform_support',
          permissions: ['manage_support'],
          adminRecord: rec,
          rootLockOwnerUid,
          hasCustomClaim: claimRole === 'platform_support',
          hasMfaEnrolled,
        };
      }
    }
  } catch {
    // Ordinary user: platformAdmins read denied by rules
  }

  return {
    isOperator: false,
    role: null,
    permissions: [],
    adminRecord: null,
    rootLockOwnerUid,
    hasCustomClaim: false,
    hasMfaEnrolled,
  };
}

export async function ensureRootOwnerLock(user: User): Promise<void> {
  const lockRef = doc(db, 'platformConfig', 'rootLock');
  const snap = await getDoc(lockRef);
  if (snap.exists()) return;
  await setDoc(lockRef, {
    ownerUid: user.uid,
    email: user.email || BOOTSTRAP_ROOT_OWNER_EMAIL,
    createdAt: serverTimestamp(),
  });
}

export async function recordAuditEvent(params: {
  actorUid: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reason?: string | null;
  result?: 'success' | 'denied' | 'error';
  details?: string | null;
}): Promise<void> {
  const logId = generateId('aud');
  try {
    await setDoc(doc(db, 'auditLogs', logId), {
      actorUid: params.actorUid,
      actorRole: params.actorRole.slice(0, 60),
      action: params.action.slice(0, 100),
      resourceType: params.resourceType.slice(0, 80),
      resourceId: params.resourceId.slice(0, 128),
      reason: params.reason ? params.reason.trim().slice(0, 400) : null,
      result: params.result || 'success',
      details: params.details ? params.details.trim().slice(0, 600) : null,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `auditLogs/${logId}`);
  }
}

// =============================================================================
// GLOBAL CONFIG & ANNOUNCEMENTS
// =============================================================================
export function subscribeGlobalConfig(
  onConfig: (config: PlatformGlobalConfig) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'platformConfig', 'global'),
    (snap) => {
      if (snap.exists()) {
        onConfig({
          ...DEFAULT_PLATFORM_CONFIG,
          ...(snap.data() as Partial<PlatformGlobalConfig>),
        });
      } else {
        onConfig(DEFAULT_PLATFORM_CONFIG);
      }
    },
    () => {
      onConfig(DEFAULT_PLATFORM_CONFIG);
    }
  );
}

export async function saveGlobalConfig(
  actorUid: string,
  actorRole: string,
  config: PlatformGlobalConfig
): Promise<void> {
  const maxDocumentSizeMB = Math.min(Math.max(Number(config.maxDocumentSizeMB || DEFAULT_MAX_DOCUMENT_SIZE_MB), 1), 50);
  const maxRegistrationUploadSizeMB = Math.min(
    Math.max(Number(config.maxRegistrationUploadSizeMB || DEFAULT_MAX_REGISTRATION_UPLOAD_SIZE_MB), 5),
    500
  );
  const maxDocumentsPerRequest = Math.min(
    Math.max(Number(config.maxDocumentsPerRequest || DEFAULT_MAX_DOCUMENTS_PER_REQUEST), 1),
    50
  );
  const invitationValidityHours = Math.min(
    Math.max(Number(config.invitationValidityHours || DEFAULT_INVITATION_VALIDITY_HOURS), 1),
    8760
  );
  const tempDocumentRetentionHours = Math.min(
    Math.max(Number(config.tempDocumentRetentionHours || DEFAULT_TEMP_DOCUMENT_RETENTION_HOURS), 1),
    720
  );
  const allowedDocumentTypes =
    Array.isArray(config.allowedDocumentTypes) && config.allowedDocumentTypes.length > 0
      ? config.allowedDocumentTypes.slice(0, 12)
      : [...DEFAULT_ALLOWED_DOCUMENT_TYPES];

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'platformConfig', 'global'), {
      platformName: config.platformName.trim().slice(0, 80) || 'TRIMO',
      tagline: config.tagline.trim().slice(0, 200) || DEFAULT_PLATFORM_CONFIG.tagline,
      brandColor: /^#[0-9a-fA-F]{6}$/.test(config.brandColor) ? config.brandColor : '#2563eb',
      logoMarkUrl: config.logoMarkUrl?.trim() ? config.logoMarkUrl.trim().slice(0, 500) : null,
      availableLanguages:
        config.availableLanguages.length > 0 ? config.availableLanguages : ['fr', 'en'],
      requireSchoolApproval: Boolean(config.requireSchoolApproval),
      allowAutonomousRegistration: Boolean(config.allowAutonomousRegistration),
      enableFutureSubscriptionsModule: Boolean(config.enableFutureSubscriptionsModule),
      maintenanceMode: Boolean(config.maintenanceMode),
      maintenanceMessage: config.maintenanceMessage.trim().slice(0, 500),
      platformVersion: config.platformVersion.trim().slice(0, 40) || '2.5.0',
      registrationContactEmail: config.registrationContactEmail?.trim()
        ? config.registrationContactEmail.trim().slice(0, 254)
        : null,
      registrationDocumentRules: Array.isArray(config.registrationDocumentRules)
        ? config.registrationDocumentRules.slice(0, 50)
        : [],
      defaultRetakeRule: config.defaultRetakeRule || 'keep_best',
      maxDocumentSizeMB,
      maxRegistrationUploadSizeMB,
      allowedDocumentTypes,
      maxDocumentsPerRequest,
      invitationValidityHours,
      tempDocumentRetentionHours,
      updatedByUid: actorUid,
      updatedAt: serverTimestamp(),
    });

    const logId = generateId('aud');
    batch.set(doc(db, 'auditLogs', logId), {
      actorUid,
      actorRole,
      action: 'update_global_config',
      resourceType: 'platformConfig',
      resourceId: 'global',
      reason: config.maintenanceMode ? 'Maintenance mode enabled' : null,
      result: 'success',
      details: `requireSchoolApproval=${config.requireSchoolApproval};maintenance=${config.maintenanceMode};maxDocMB=${maxDocumentSizeMB};maxTotalMB=${maxRegistrationUploadSizeMB}`,
      createdAt: serverTimestamp(),
    });

    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, 'platformConfig/global');
  }
}

export async function triggerCleanupExpiredTempDocuments(): Promise<{
  ok: boolean;
  deletedCount: number;
  unavailable?: boolean;
}> {
  try {
    const fn = httpsCallable<undefined, { ok: boolean; deletedCount: number }>(
      getFunctions(),
      'cleanupExpiredTempDocuments'
    );
    const res = await fn();
    return res.data;
  } catch {
    return { ok: false, deletedCount: 0, unavailable: true };
  }
}

export function subscribeAnnouncements(
  onList: (items: SystemAnnouncement[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'announcements'), orderBy('createdAt', 'desc'), limit(50)),
    (snap) => {
      onList(
        snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SystemAnnouncement, 'id'>),
        }))
      );
    },
    () => {
      onList([]);
    }
  );
}

export async function createSystemAnnouncement(
  actorUid: string,
  actorRole: string,
  data: {
    title: string;
    message: string;
    audience: 'all' | 'schools' | 'parents' | 'students';
    severity: 'info' | 'warning' | 'maintenance';
    active: boolean;
  }
): Promise<string> {
  const announcementId = generateId('ann');
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'announcements', announcementId), {
      title: data.title.trim().slice(0, 140),
      message: data.message.trim().slice(0, 1000),
      audience: data.audience,
      severity: data.severity,
      active: Boolean(data.active),
      createdByUid: actorUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid,
      actorRole,
      action: 'create_announcement',
      resourceType: 'announcement',
      resourceId: announcementId,
      reason: null,
      result: 'success',
      details: `${data.severity}/${data.audience}: ${data.title.trim().slice(0, 80)}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return announcementId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `announcements/${announcementId}`);
  }
}

export async function toggleSystemAnnouncement(
  actorUid: string,
  actorRole: string,
  announcementId: string,
  active: boolean
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'announcements', announcementId), {
      active,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid,
      actorRole,
      action: active ? 'activate_announcement' : 'deactivate_announcement',
      resourceType: 'announcement',
      resourceId: announcementId,
      reason: null,
      result: 'success',
      details: null,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `announcements/${announcementId}`);
  }
}

export async function deleteSystemAnnouncement(
  actorUid: string,
  actorRole: string,
  announcementId: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'announcements', announcementId));
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid,
      actorRole,
      action: 'delete_announcement',
      resourceType: 'announcement',
      resourceId: announcementId,
      reason: null,
      result: 'success',
      details: null,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, `announcements/${announcementId}`);
  }
}

// =============================================================================
// DIRECTORY & ECOSYSTEM DATA LOADING (REAL DATA ONLY)
// =============================================================================
export interface PlatformUserDirectoryEntry {
  account: AccountProfile;
  email: string;
  consentStatus?: string;
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  studentLinkCount: number;
  platformRole?: PlatformRole;
}

export interface PlatformSnapshot {
  accounts: AccountProfile[];
  userDirectory: PlatformUserDirectoryEntry[];
  schools: School[];
  families: Family[];
  profiles: AcademicProfile[];
  familyStudentLinks: FamilyStudentLink[];
  familySchoolLinks: FamilySchoolLink[];
  invitations: Invitation[];
  platformAdmins: PlatformAdminRecord[];
  supportTickets: SupportTicket[];
  supportSessions: SupportSession[];
  auditLogs: AuditLogEntry[];
}

export function timestampToMillis(ts: any): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts?.toMillis === 'function') return ts.toMillis();
  if (typeof ts?.seconds === 'number') return ts.seconds * 1000;
  const parsed = Date.parse(String(ts));
  return isNaN(parsed) ? 0 : parsed;
}

export async function loadPlatformSnapshot(
  privilege: ResolvedOperatorPrivilege
): Promise<PlatformSnapshot> {
  const canViewUsers =
    privilege.role === 'root_owner' ||
    privilege.permissions.includes('view_users') ||
    privilege.permissions.includes('manage_users');
  const canViewSchools =
    privilege.role === 'root_owner' ||
    privilege.permissions.includes('view_schools') ||
    privilege.permissions.includes('manage_schools');
  const canViewStats =
    privilege.role === 'root_owner' || privilege.permissions.includes('view_statistics');
  const canSupport =
    privilege.role === 'root_owner' ||
    privilege.role === 'platform_support' ||
    privilege.permissions.includes('manage_support');

  const safeDocs = async <T>(
    allowed: boolean,
    q: any
  ): Promise<Array<T & { id: string }>> => {
    if (!allowed) return [];
    try {
      const snap = await getDocs(q);
      return snap.docs.map((d) => ({ id: d.id, ...(d.data() as T) }));
    } catch {
      return [];
    }
  };

  const [
    accounts,
    schools,
    families,
    profiles,
    familyStudentLinks,
    familySchoolLinks,
    invitations,
    platformAdmins,
    supportTickets,
    supportSessions,
    auditLogs,
  ] = await Promise.all([
    safeDocs<AccountProfile>(
      canViewUsers || canViewStats,
      query(collection(db, 'accounts'), limit(300))
    ),
    safeDocs<Omit<School, 'id'>>(
      canViewSchools || canViewStats,
      query(collection(db, 'schools'), limit(200))
    ),
    safeDocs<Omit<Family, 'id'>>(
      canViewUsers,
      query(collection(db, 'families'), limit(200))
    ),
    safeDocs<Omit<AcademicProfile, 'id'>>(
      canViewUsers || canViewStats,
      query(collection(db, 'academicProfiles'), limit(400))
    ),
    safeDocs<Omit<FamilyStudentLink, 'id'>>(
      canViewUsers,
      query(collection(db, 'familyStudentLinks'), limit(400))
    ),
    safeDocs<Omit<FamilySchoolLink, 'id'>>(
      canViewUsers,
      query(collection(db, 'familySchoolLinks'), limit(400))
    ),
    safeDocs<Omit<Invitation, 'id'>>(
      canViewUsers,
      query(collection(db, 'invitations'), limit(200))
    ),
    safeDocs<PlatformAdminRecord>(
      privilege.role === 'root_owner' || canViewUsers,
      query(collection(db, 'platformAdmins'), limit(100))
    ),
    safeDocs<Omit<SupportTicket, 'id'>>(
      canSupport,
      query(collection(db, 'supportTickets'), orderBy('updatedAt', 'desc'), limit(200))
    ),
    safeDocs<Omit<SupportSession, 'id'>>(
      canSupport,
      query(collection(db, 'supportSessions'), orderBy('createdAt', 'desc'), limit(100))
    ),
    safeDocs<Omit<AuditLogEntry, 'id'>>(
      privilege.role === 'root_owner' || canViewStats || canSupport,
      query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(250))
    ),
  ]);

  let userDirectory: PlatformUserDirectoryEntry[] = [];
  if (canViewUsers && accounts.length > 0) {
    const adminMap = new Map<string, PlatformAdminRecord>();
    platformAdmins.forEach((a) => adminMap.set(a.uid, a));

    userDirectory = await Promise.all(
      accounts.map(async (acc) => {
        let email = '';
        let consentStatus: string | undefined;
        let schoolLinks: AccountSchoolLink[] = [];
        let familyLinks: AccountFamilyLink[] = [];

        try {
          const piiSnap = await getDoc(doc(db, 'accounts', acc.uid, 'private', 'pii'));
          if (piiSnap.exists()) {
            const pii = piiSnap.data() as AccountPrivatePii;
            email = pii.email || '';
            consentStatus = pii.consentStatus;
          }
        } catch {
          email = '';
        }

        try {
          const [sSnap, fSnap] = await Promise.all([
            getDocs(collection(db, 'accounts', acc.uid, 'schoolLinks')),
            getDocs(collection(db, 'accounts', acc.uid, 'familyLinks')),
          ]);
          schoolLinks = sSnap.docs.map((d) => d.data() as AccountSchoolLink);
          familyLinks = fSnap.docs.map((d) => d.data() as AccountFamilyLink);
        } catch {
          // ignore
        }

        const op = adminMap.get(acc.uid);
        let platformRole: PlatformRole | undefined;
        if (privilege.rootLockOwnerUid === acc.uid || email.toLowerCase() === BOOTSTRAP_ROOT_OWNER_EMAIL) {
          platformRole = 'root_owner';
        } else if (op && op.status === 'active') {
          platformRole = op.role;
        }

        const studentLinkCount = familyStudentLinks.filter(
          (l) => l.parentUid === acc.uid && l.status === 'active'
        ).length;

        return {
          account: acc,
          email,
          consentStatus,
          schoolLinks,
          familyLinks,
          studentLinkCount,
          platformRole,
        };
      })
    );
  }

  return {
    accounts,
    userDirectory,
    schools,
    families,
    profiles,
    familyStudentLinks,
    familySchoolLinks,
    invitations,
    platformAdmins,
    supportTickets,
    supportSessions,
    auditLogs,
  };
}

// =============================================================================
// SCHOOL LIFECYCLE & INSPECTION
// =============================================================================
export interface SchoolInspectionDetail {
  members: SchoolMember[];
  classes: SchoolClass[];
  periods: SchoolPeriodTemplate[];
  subjects: SchoolSubjectTemplate[];
  students: AcademicProfile[];
}

export async function inspectSchoolDetail(schoolId: string): Promise<SchoolInspectionDetail> {
  try {
    const [mSnap, cSnap, pSnap, sSnap, stSnap] = await Promise.all([
      getDocs(collection(db, 'schools', schoolId, 'members')),
      getDocs(collection(db, 'schools', schoolId, 'classes')),
      getDocs(collection(db, 'schools', schoolId, 'periods')),
      getDocs(collection(db, 'schools', schoolId, 'subjects')),
      getDocs(query(collection(db, 'academicProfiles'), where('schoolId', '==', schoolId), limit(250))),
    ]);

    return {
      members: mSnap.docs.map((d) => d.data() as SchoolMember),
      classes: cSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolClass, 'id'>) })),
      periods: pSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolPeriodTemplate, 'id'>) })),
      subjects: sSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SchoolSubjectTemplate, 'id'>) })),
      students: stSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<AcademicProfile, 'id'>) })),
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.LIST, `schools/${schoolId}`);
  }
}

export async function updateSchoolLifecycleStatus(params: {
  actorUid: string;
  actorRole: string;
  schoolId: string;
  status: SchoolStatus;
  reason: string;
  planTier?: 'free' | 'standard' | 'enterprise';
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    const patch: Record<string, unknown> = {
      status: params.status,
      statusReason: params.reason.trim().slice(0, 300) || null,
      reviewedByUid: params.actorUid,
      updatedAt: serverTimestamp(),
    };
    if (params.planTier) {
      patch.planTier = params.planTier;
    }
    batch.update(doc(db, 'schools', params.schoolId), patch);

    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: `school_status_${params.status}`,
      resourceType: 'school',
      resourceId: params.schoolId,
      reason: params.reason.trim().slice(0, 400) || null,
      result: 'success',
      details: params.planTier ? `planTier=${params.planTier}` : null,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `schools/${params.schoolId}`);
  }
}

// =============================================================================
// USER SUSPENSION, ACCESS REVOCATION & INVITATIONS
// =============================================================================
export async function updateAccountSuspensionStatus(params: {
  actorUid: string;
  actorRole: string;
  targetUid: string;
  suspend: boolean;
  reason: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'accounts', params.targetUid), {
      accountStatus: params.suspend ? 'suspended' : 'active',
      suspensionReason: params.suspend ? params.reason.trim().slice(0, 300) || 'Compte suspendu' : null,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: params.suspend ? 'suspend_user_account' : 'reactivate_user_account',
      resourceType: 'account',
      resourceId: params.targetUid,
      reason: params.reason.trim().slice(0, 400) || null,
      result: 'success',
      details: null,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `accounts/${params.targetUid}`);
  }
}

export async function revokeAccountAccessFromSpace(params: {
  actorUid: string;
  actorRole: string;
  targetUid: string;
  spaceType: 'school' | 'family';
  spaceId: string;
  reason: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    if (params.spaceType === 'school') {
      batch.delete(doc(db, 'accounts', params.targetUid, 'schoolLinks', params.spaceId));
      batch.delete(doc(db, 'schools', params.spaceId, 'members', params.targetUid));
    } else {
      batch.delete(doc(db, 'accounts', params.targetUid, 'familyLinks', params.spaceId));
    }
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: `revoke_${params.spaceType}_access`,
      resourceType: params.spaceType,
      resourceId: `${params.spaceId}:${params.targetUid}`,
      reason: params.reason.trim().slice(0, 400) || null,
      result: 'success',
      details: null,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, `accounts/${params.targetUid}`);
  }
}

export async function revokePlatformInvitation(
  actorUid: string,
  actorRole: string,
  inviteId: string,
  reason?: string
): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'invitations', inviteId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid,
      actorRole,
      action: 'revoke_invitation',
      resourceType: 'invitation',
      resourceId: inviteId,
      reason: reason?.trim().slice(0, 400) || null,
      result: 'success',
      details: null,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `invitations/${inviteId}`);
  }
}

// =============================================================================
// AFFILIATION SUPERVISION & AUDITED REPAIR
// =============================================================================
export async function repairAcademicAffiliation(params: {
  actorUid: string;
  actorRole: string;
  profileId: string;
  managementOwnerType: 'student' | 'family' | 'school';
  managementOwnerId: string;
  schoolId: string | null;
  classId: string | null;
  className: string | null;
  studentAccountUid: string | null;
  status: 'active' | 'archived';
  reason: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'academicProfiles', params.profileId), {
      managementOwnerType: params.managementOwnerType,
      managementOwnerId: params.managementOwnerId.trim(),
      schoolId: params.schoolId?.trim() || null,
      classId: params.classId?.trim() || null,
      className: params.className?.trim() || null,
      studentAccountUid: params.studentAccountUid?.trim() || null,
      status: params.status,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: 'repair_profile_affiliation',
      resourceType: 'academicProfile',
      resourceId: params.profileId,
      reason: params.reason.trim().slice(0, 400),
      result: 'success',
      details: `owner=${params.managementOwnerType}:${params.managementOwnerId};school=${params.schoolId || 'none'}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `academicProfiles/${params.profileId}`);
  }
}

export async function updateFamilyStudentAccessLink(params: {
  actorUid: string;
  actorRole: string;
  linkId: string;
  status: 'active' | 'revoked';
  accessMode: 'manage' | 'read_only';
  reason: string;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'familyStudentLinks', params.linkId), {
      status: params.status,
      accessMode: params.accessMode,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: 'update_family_student_link',
      resourceType: 'familyStudentLink',
      resourceId: params.linkId,
      reason: params.reason.trim().slice(0, 400),
      result: 'success',
      details: `status=${params.status};accessMode=${params.accessMode}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `familyStudentLinks/${params.linkId}`);
  }
}

// =============================================================================
// DELEGATED PLATFORM ADMINS & SUPPORT STAFF (ROOT OWNER ONLY)
// =============================================================================
export async function upsertPlatformOperator(params: {
  rootUid: string;
  targetUid: string;
  email: string;
  displayName: string;
  role: 'platform_admin' | 'platform_support';
  permissions: PlatformPermission[];
  scopeNotes?: string;
  status: 'active' | 'revoked';
}): Promise<void> {
  try {
    const existingSnap = await getDoc(doc(db, 'platformAdmins', params.targetUid));
    const batch = writeBatch(db);
    const effectivePermissions: PlatformPermission[] =
      params.role === 'platform_support'
        ? ['manage_support']
        : params.permissions.filter((p) => ALL_PLATFORM_PERMISSIONS.includes(p));

    if (existingSnap.exists()) {
      batch.update(doc(db, 'platformAdmins', params.targetUid), {
        email: params.email.trim().toLowerCase().slice(0, 254),
        displayName: params.displayName.trim().slice(0, 120),
        role: params.role,
        permissions: effectivePermissions,
        scopeNotes: params.scopeNotes?.trim().slice(0, 300) || null,
        status: params.status,
        assignedByUid: params.rootUid,
        updatedAt: serverTimestamp(),
      });
    } else {
      batch.set(doc(db, 'platformAdmins', params.targetUid), {
        uid: params.targetUid,
        email: params.email.trim().toLowerCase().slice(0, 254),
        displayName: params.displayName.trim().slice(0, 120),
        role: params.role,
        permissions: effectivePermissions,
        scopeNotes: params.scopeNotes?.trim().slice(0, 300) || null,
        status: params.status,
        assignedByUid: params.rootUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.rootUid,
      actorRole: 'root_owner',
      action: params.status === 'revoked' ? 'revoke_platform_operator' : 'assign_platform_operator',
      resourceType: 'platformAdmin',
      resourceId: params.targetUid,
      reason: params.scopeNotes?.trim().slice(0, 400) || null,
      result: 'success',
      details: `role=${params.role};perms=${effectivePermissions.join(',')};status=${params.status}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.WRITE, `platformAdmins/${params.targetUid}`);
  }
}

export async function deletePlatformOperator(rootUid: string, targetUid: string): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'platformAdmins', targetUid));
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: rootUid,
      actorRole: 'root_owner',
      action: 'delete_platform_operator',
      resourceType: 'platformAdmin',
      resourceId: targetUid,
      reason: null,
      result: 'success',
      details: null,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.DELETE, `platformAdmins/${targetUid}`);
  }
}

// =============================================================================
// SUPPORT TICKETS & BREAK-GLASS AUDITED SUPPORT SESSIONS
// =============================================================================
export function subscribeUserSupportTickets(
  uid: string,
  onTickets: (tickets: SupportTicket[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'supportTickets'), where('authorUid', '==', uid), limit(50)),
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SupportTicket, 'id'>) }))
        .sort((a, b) => timestampToMillis(b.updatedAt) - timestampToMillis(a.updatedAt));
      onTickets(items);
    },
    () => onTickets([])
  );
}

export function subscribeTargetSupportSessions(
  uid: string,
  onSessions: (sessions: SupportSession[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'supportSessions'), where('targetUid', '==', uid), limit(20)),
    (snap) => {
      const now = Date.now();
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<SupportSession, 'id'>) }))
        .filter((s) => s.status === 'active' && timestampToMillis(s.expiresAt) > now);
      onSessions(items);
    },
    () => onSessions([])
  );
}

export async function createUserSupportTicket(params: {
  authorUid: string;
  authorDisplayName: string;
  authorEmail?: string | null;
  profileContext: 'school' | 'family' | 'student' | 'platform';
  subject: string;
  description: string;
  priority: SupportTicketPriority;
}): Promise<string> {
  const ticketId = generateId('tkt');
  try {
    await setDoc(doc(db, 'supportTickets', ticketId), {
      authorUid: params.authorUid,
      authorDisplayName: params.authorDisplayName.trim().slice(0, 120) || 'Utilisateur',
      authorEmail: params.authorEmail ? params.authorEmail.trim().slice(0, 254) : null,
      profileContext: params.profileContext,
      subject: params.subject.trim().slice(0, 160),
      description: params.description.trim().slice(0, 2000),
      status: 'open',
      priority: params.priority,
      assignedToUid: null,
      assignedToName: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ticketId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `supportTickets/${ticketId}`);
  }
}

export function subscribeTicketMessages(
  ticketId: string,
  onMessages: (messages: SupportMessage[]) => void
): Unsubscribe {
  return onSnapshot(
    query(collection(db, 'supportTickets', ticketId, 'messages'), orderBy('createdAt', 'asc'), limit(100)),
    (snap) => {
      onMessages(
        snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupportMessage, 'id'>) }))
      );
    },
    () => onMessages([])
  );
}

export async function sendSupportTicketMessage(params: {
  ticketId: string;
  senderUid: string;
  senderName: string;
  senderRole: 'user' | 'support' | 'admin';
  body: string;
}): Promise<void> {
  const msgId = generateId('msg');
  try {
    await setDoc(doc(db, 'supportTickets', params.ticketId, 'messages', msgId), {
      senderUid: params.senderUid,
      senderName: params.senderName.trim().slice(0, 120) || 'Utilisateur',
      senderRole: params.senderRole,
      body: params.body.trim().slice(0, 2000),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(
      auth,
      error,
      OperationType.CREATE,
      `supportTickets/${params.ticketId}/messages/${msgId}`
    );
  }
}

export async function updateSupportTicketAdmin(params: {
  actorUid: string;
  actorRole: string;
  ticketId: string;
  status: SupportTicketStatus;
  priority: SupportTicketPriority;
  assignedToUid: string | null;
  assignedToName: string | null;
}): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'supportTickets', params.ticketId), {
      status: params.status,
      priority: params.priority,
      assignedToUid: params.assignedToUid,
      assignedToName: params.assignedToName,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: 'update_support_ticket',
      resourceType: 'supportTicket',
      resourceId: params.ticketId,
      reason: null,
      result: 'success',
      details: `status=${params.status};priority=${params.priority};assigned=${params.assignedToUid || 'unassigned'}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `supportTickets/${params.ticketId}`);
  }
}

export async function closeTicketByAuthor(ticketId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'supportTickets', ticketId), {
      status: 'closed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `supportTickets/${ticketId}`);
  }
}

export async function startAuditedSupportSession(params: {
  actorUid: string;
  actorRole: string;
  actorName: string;
  targetUid: string;
  targetName: string;
  ticketId: string | null;
  reason: string;
  durationMinutes: number;
}): Promise<string> {
  const sessionId = generateId('sup');
  const grantId = `${params.actorUid}_${params.targetUid}`;
  const clampedMinutes = Math.min(Math.max(params.durationMinutes, 5), 60);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + clampedMinutes * 60 * 1000));

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'supportSessions', sessionId), {
      actorUid: params.actorUid,
      actorName: params.actorName.trim().slice(0, 120) || 'Support',
      targetUid: params.targetUid,
      targetName: params.targetName.trim().slice(0, 120) || 'Utilisateur',
      ticketId: params.ticketId || null,
      reason: params.reason.trim().slice(0, 400),
      mode: 'read_only',
      status: 'active',
      expiresAt,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'supportGrants', grantId), {
      sessionId,
      actorUid: params.actorUid,
      targetUid: params.targetUid,
      mode: 'read_only',
      status: 'active',
      expiresAt,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'auditLogs', generateId('aud')), {
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: 'start_break_glass_support',
      resourceType: 'supportSession',
      resourceId: sessionId,
      reason: params.reason.trim().slice(0, 400),
      result: 'success',
      details: `targetUid=${params.targetUid};minutes=${clampedMinutes};ticketId=${params.ticketId || 'none'}`,
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return sessionId;
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.CREATE, `supportSessions/${sessionId}`);
  }
}

export async function revokeAuditedSupportSession(params: {
  session: SupportSession;
  actorUid: string;
  actorRole?: string;
}): Promise<void> {
  const grantId = `${params.session.actorUid}_${params.session.targetUid}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'supportSessions', params.session.id), {
      status: 'revoked',
      revokedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'supportGrants', grantId), {
      status: 'revoked',
      updatedAt: serverTimestamp(),
    });
    if (params.actorRole && params.actorRole !== 'user') {
      batch.set(doc(db, 'auditLogs', generateId('aud')), {
        actorUid: params.actorUid,
        actorRole: params.actorRole,
        action: 'revoke_break_glass_support',
        resourceType: 'supportSession',
        resourceId: params.session.id,
        reason: null,
        result: 'success',
        details: `targetUid=${params.session.targetUid}`,
        createdAt: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.UPDATE, `supportSessions/${params.session.id}`);
  }
}

export interface ReadOnlySupportInspection {
  account: AccountProfile | null;
  email: string;
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  profiles: AcademicProfile[];
}

export async function inspectAccountReadOnly(params: {
  actorUid: string;
  actorRole: string;
  targetUid: string;
  sessionId: string;
}): Promise<ReadOnlySupportInspection> {
  try {
    const [accSnap, piiSnap, schSnap, famSnap, ownProfSnap, createdProfSnap] = await Promise.all([
      getDoc(doc(db, 'accounts', params.targetUid)),
      getDoc(doc(db, 'accounts', params.targetUid, 'private', 'pii')).catch(() => null),
      getDocs(collection(db, 'accounts', params.targetUid, 'schoolLinks')).catch(() => null),
      getDocs(collection(db, 'accounts', params.targetUid, 'familyLinks')).catch(() => null),
      getDocs(
        query(collection(db, 'academicProfiles'), where('studentAccountUid', '==', params.targetUid), limit(25))
      ).catch(() => null),
      getDocs(
        query(collection(db, 'academicProfiles'), where('createdByUid', '==', params.targetUid), limit(25))
      ).catch(() => null),
    ]);

    const mergedProfiles = new Map<string, AcademicProfile>();
    ownProfSnap?.docs.forEach((d) =>
      mergedProfiles.set(d.id, { id: d.id, ...(d.data() as Omit<AcademicProfile, 'id'>) })
    );
    createdProfSnap?.docs.forEach((d) =>
      mergedProfiles.set(d.id, { id: d.id, ...(d.data() as Omit<AcademicProfile, 'id'>) })
    );

    await recordAuditEvent({
      actorUid: params.actorUid,
      actorRole: params.actorRole,
      action: 'inspect_user_readonly',
      resourceType: 'account',
      resourceId: params.targetUid,
      reason: `Session ${params.sessionId}`,
      result: 'success',
      details: `profilesViewed=${mergedProfiles.size}`,
    });

    return {
      account: accSnap.exists() ? (accSnap.data() as AccountProfile) : null,
      email: piiSnap && piiSnap.exists() ? (piiSnap.data() as AccountPrivatePii).email : '',
      schoolLinks: schSnap ? schSnap.docs.map((d) => d.data() as AccountSchoolLink) : [],
      familyLinks: famSnap ? famSnap.docs.map((d) => d.data() as AccountFamilyLink) : [],
      profiles: Array.from(mergedProfiles.values()),
    };
  } catch (error) {
    handleFirestoreError(auth, error, OperationType.GET, `accounts/${params.targetUid}`);
  }
}
