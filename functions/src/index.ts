import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore';
import { getStorage } from 'firebase-admin/storage';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { createHash, randomBytes } from 'node:crypto';

initializeApp();

const DATABASE_ID =
  process.env.TRIMO_FIRESTORE_DATABASE_ID || 'ai-studio-remixremixtrimo-4c36c06e-cfc7-4dbc-b41d-4910091182e9';
const db = getFirestore(DATABASE_ID);
const adminAuth = getAuth();

type PlatformPermission =
  | 'view_schools'
  | 'manage_schools'
  | 'view_users'
  | 'manage_users'
  | 'view_statistics'
  | 'manage_support'
  | 'manage_announcements'
  | 'manage_global_settings';

const ALLOWED_PERMISSIONS: PlatformPermission[] = [
  'view_schools',
  'manage_schools',
  'view_users',
  'manage_users',
  'view_statistics',
  'manage_support',
  'manage_announcements',
  'manage_global_settings',
];

function sha256Hex(raw: string): string {
  return createHash('sha256').update(raw.trim().toUpperCase()).digest('hex');
}

function sha256TokenHex(raw: string): string {
  return createHash('sha256').update(raw.trim()).digest('hex');
}

function makeCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const buf = randomBytes(8);
  const p1 = Array.from(buf.subarray(0, 4), (b) => chars[b % chars.length]).join('');
  const p2 = Array.from(buf.subarray(4, 8), (b) => chars[b % chars.length]).join('');
  return `TRIMO-${p1}-${p2}`;
}

function makeInviteToken(): string {
  return randomBytes(32).toString('hex');
}

interface VerifiedAuthContext {
  uid: string;
  token: {
    email?: string;
    email_verified?: boolean;
    platformRole?: string;
  };
}

function assertVerified(auth?: VerifiedAuthContext) {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication required.');
  }
  if (!auth.token.email_verified) {
    throw new HttpsError('permission-denied', 'Verified email required.');
  }
  return auth;
}

async function resolveOperator(auth: VerifiedAuthContext): Promise<{
  role: 'root_owner' | 'platform_admin' | 'platform_support';
  permissions: PlatformPermission[];
}> {
  const rootLockSnap = await db.doc('platformConfig/rootLock').get();
  const rootUid = rootLockSnap.exists ? rootLockSnap.data()?.ownerUid : null;

  if (auth.token.platformRole === 'root_owner' && (!rootUid || rootUid === auth.uid)) {
    return { role: 'root_owner', permissions: ALLOWED_PERMISSIONS };
  }

  const adminSnap = await db.doc(`platformAdmins/${auth.uid}`).get();
  if (adminSnap.exists) {
    const data = adminSnap.data()!;
    if (data.status === 'active' && data.role === 'platform_admin') {
      return {
        role: 'platform_admin',
        permissions: Array.isArray(data.permissions) ? data.permissions : [],
      };
    }
    if (data.status === 'active' && data.role === 'platform_support') {
      return { role: 'platform_support', permissions: ['manage_support'] };
    }
  }

  throw new HttpsError('permission-denied', 'Platform operator privilege required.');
}

async function assertRootOwner(auth: VerifiedAuthContext) {
  const op = await resolveOperator(auth);
  if (op.role !== 'root_owner') {
    throw new HttpsError('permission-denied', 'Root owner authority required.');
  }
  return op;
}

async function assertPlatformPermission(auth: VerifiedAuthContext, permission: PlatformPermission) {
  const op = await resolveOperator(auth);
  if (op.role === 'root_owner') return op;
  if (op.role === 'platform_admin' && op.permissions.includes(permission)) return op;
  if (op.role === 'platform_support' && permission === 'manage_support') return op;
  throw new HttpsError('permission-denied', `Missing permission: ${permission}`);
}

async function writeAuditLog(entry: {
  actorUid: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  reason?: string;
  result: 'success' | 'denied' | 'error';
  details?: string;
}) {
  await db.collection('auditLogs').add({
    actorUid: entry.actorUid,
    actorRole: entry.actorRole,
    action: entry.action,
    resourceType: entry.resourceType,
    resourceId: entry.resourceId,
    reason: entry.reason ? entry.reason.slice(0, 400) : null,
    result: entry.result,
    details: entry.details ? entry.details.slice(0, 600) : null,
    createdAt: FieldValue.serverTimestamp(),
  });
}

// ============================================================================
// EXISTING TENANT & INVITATION CALLABLES
// ============================================================================
export const createSchoolWorkspace = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const name = String(request.data?.name || '').trim();
  const academicYear = String(request.data?.academicYear || '2025-2026').trim();
  if (name.length < 2 || name.length > 160) {
    throw new HttpsError('invalid-argument', 'Invalid school name.');
  }

  const globalSnap = await db.doc('platformConfig/global').get();
  const requireApproval = globalSnap.exists && globalSnap.data()?.requireSchoolApproval === true;
  const initialStatus = requireApproval ? 'pending_approval' : 'active';

  const schoolRef = db.collection('schools').doc();
  const batch = db.batch();
  batch.set(schoolRef, {
    name,
    academicYear,
    ownerUid: auth.uid,
    status: initialStatus,
    planTier: 'free',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(schoolRef.collection('members').doc(auth.uid), {
    uid: auth.uid,
    displayName: String(request.data?.displayName || auth.token.email || 'Admin'),
    role: 'school_admin',
    assignedClassIds: [],
    status: 'active',
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.doc(`accounts/${auth.uid}/schoolLinks/${schoolRef.id}`), {
    schoolId: schoolRef.id,
    schoolName: name,
    role: 'school_admin',
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return { schoolId: schoolRef.id, status: initialStatus };
});

async function assertInvitationClaimEligibility(uid: string): Promise<{
  accountStatus: string;
  wasPendingValidation: boolean;
}> {
  const accSnap = await db.doc(`accounts/${uid}`).get();
  if (!accSnap.exists) {
    return { accountStatus: 'active', wasPendingValidation: true };
  }
  const acc = accSnap.data()!;
  const status = String(acc.accountStatus || 'active');
  if (status === 'suspended' || status === 'rejected') {
    throw new HttpsError('permission-denied', 'ACCOUNT_BLOCKED');
  }
  return { accountStatus: status, wasPendingValidation: status === 'pending_validation' };
}

async function resolveInviteIdFromInput(rawCode?: string, rawToken?: string): Promise<string> {
  const code = String(rawCode || '').trim();
  const token = String(rawToken || '').trim();
  if (token) {
    const tokenHash = sha256TokenHex(token);
    const idxSnap = await db.doc(`inviteTokenIndex/${tokenHash}`).get();
    if (!idxSnap.exists) {
      throw new HttpsError('not-found', 'INVITE_NOT_FOUND');
    }
    return String(idxSnap.data()!.inviteId);
  }
  if (!code) {
    throw new HttpsError('invalid-argument', 'Invitation code or token is required.');
  }
  return sha256Hex(code);
}

async function enforceInviteRateLimit(uid: string): Promise<void> {
  const ref = db.doc(`inviteAttempts/${uid}`);
  const snap = await ref.get();
  const now = Date.now();
  if (snap.exists) {
    const d = snap.data()!;
    if (typeof d.blockedUntilMs === 'number' && d.blockedUntilMs > now) {
      throw new HttpsError('resource-exhausted', 'INVITE_RATE_LIMITED');
    }
  }
}

async function recordInviteFailedAttempt(uid: string): Promise<void> {
  const ref = db.doc(`inviteAttempts/${uid}`);
  const snap = await ref.get();
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  let failedCount = 1;
  let windowStartMs = now;
  if (snap.exists) {
    const d = snap.data()!;
    if (typeof d.windowStartMs === 'number' && now - d.windowStartMs < windowMs) {
      failedCount = Number(d.failedCount || 0) + 1;
      windowStartMs = d.windowStartMs;
    }
  }
  const blockedUntilMs = failedCount >= 5 ? now + 10 * 60 * 1000 : 0;
  await ref.set({
    uid,
    failedCount,
    windowStartMs,
    blockedUntilMs,
    lastAttemptAt: FieldValue.serverTimestamp(),
  });
}

async function resetInviteAttempts(uid: string): Promise<void> {
  await db.doc(`inviteAttempts/${uid}`).set({
    uid,
    failedCount: 0,
    windowStartMs: Date.now(),
    blockedUntilMs: 0,
    lastAttemptAt: FieldValue.serverTimestamp(),
  });
}

export const issueInvitation = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const {
    targetType,
    schoolId,
    schoolName,
    familyId,
    familyName,
    profileId,
    profileLabel,
    roleToGrant,
    accessMode,
    relationLabel,
    targetEmail,
    inviterName,
  } = request.data || {};
  if (!targetType || !roleToGrant) {
    throw new HttpsError('invalid-argument', 'Missing invitation metadata.');
  }

  let isPlatformOp = false;
  try {
    await assertPlatformPermission(auth, 'manage_users');
    isPlatformOp = true;
  } catch {
    isPlatformOp = false;
  }

  let resolvedSchoolName = schoolName ? String(schoolName).trim().slice(0, 160) : null;
  let resolvedFamilyName = familyName ? String(familyName).trim().slice(0, 160) : null;
  let resolvedProfileLabel = profileLabel ? String(profileLabel).trim().slice(0, 160) : null;
  const cleanAccessMode =
    accessMode === 'manage' || accessMode === 'read_only' ? accessMode : null;
  const cleanRelationLabel = relationLabel ? String(relationLabel).trim().slice(0, 120) : null;

  if (['school_parent', 'school_student', 'school_staff'].includes(targetType)) {
    const schoolSnap = await db.doc(`schools/${schoolId}`).get();
    if (!schoolSnap.exists || schoolSnap.data()?.status !== 'active') {
      throw new HttpsError('failed-precondition', 'School must be active to issue invitations.');
    }
    resolvedSchoolName = resolvedSchoolName || String(schoolSnap.data()?.name || 'Établissement').slice(0, 160);
    if (!isPlatformOp) {
      const memberSnap = await db.doc(`schools/${schoolId}/members/${auth.uid}`).get();
      if (!memberSnap.exists || !['school_admin', 'staff'].includes(memberSnap.data()?.role)) {
        throw new HttpsError('permission-denied', 'School admin or staff role required.');
      }
    }
  } else if (targetType === 'family_student' || targetType === 'family_parent') {
    if (!familyId) {
      throw new HttpsError('invalid-argument', 'familyId is required.');
    }
    const familySnap = await db.doc(`families/${familyId}`).get();
    resolvedFamilyName = resolvedFamilyName || String(familySnap.data()?.name || 'Espace Famille').slice(0, 160);
    if (!isPlatformOp) {
      const famSnap = await db.doc(`families/${familyId}/members/${auth.uid}`).get();
      const memberRole = famSnap.data()?.role;
      const memberStatus = famSnap.data()?.status;
      if (!famSnap.exists || memberStatus !== 'active' || !['parent_owner', 'co_parent'].includes(memberRole)) {
        throw new HttpsError('permission-denied', 'Family manager role required.');
      }
      if (targetType === 'family_parent') {
        if (!['parent_owner', 'co_parent', 'parent_reader'].includes(roleToGrant)) {
          throw new HttpsError('invalid-argument', 'Invalid family parent role.');
        }
        if (roleToGrant === 'parent_owner' && memberRole !== 'parent_owner') {
          throw new HttpsError('permission-denied', 'Only parent_owner can invite another parent_owner.');
        }
      }
    }
  } else if (targetType === 'student_parent') {
    if (!profileId) {
      throw new HttpsError('invalid-argument', 'profileId is required.');
    }
    const profSnap = await db.doc(`academicProfiles/${profileId}`).get();
    if (!profSnap.exists || profSnap.data()?.managementOwnerType !== 'student') {
      throw new HttpsError('failed-precondition', 'Autonomous student profile required.');
    }
    if (!isPlatformOp && profSnap.data()?.managementOwnerId !== auth.uid) {
      throw new HttpsError('permission-denied', 'Only the student owner can invite a parent.');
    }
    const profData = profSnap.data()!;
    resolvedProfileLabel =
      resolvedProfileLabel ||
      `${profData.firstName || ''} ${profData.lastName || ''}`.trim().slice(0, 160) ||
      'Élève autonome';
  } else {
    throw new HttpsError('invalid-argument', 'Unsupported targetType.');
  }

  const globalSnap = await db.doc('platformConfig/global').get();
  const configuredHours = Number(globalSnap.data()?.invitationValidityHours || 168);
  const validityHours = Math.min(Math.max(isNaN(configuredHours) ? 168 : configuredHours, 1), 8760);

  const code = makeCode();
  const token = makeInviteToken();
  const inviteId = sha256Hex(code);
  const tokenHash = sha256TokenHex(token);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + validityHours * 60 * 60 * 1000));
  const cleanTargetEmail = targetEmail ? String(targetEmail).trim().toLowerCase().slice(0, 254) : null;
  const cleanInviterName = String(inviterName || auth.token.email || 'Administrateur TRIMO').trim().slice(0, 120);

  const batch = db.batch();
  batch.set(db.doc(`invitations/${inviteId}`), {
    targetType,
    schoolId: schoolId || null,
    schoolName: resolvedSchoolName,
    familyId: familyId || null,
    familyName: resolvedFamilyName,
    profileId: profileId || null,
    profileLabel: resolvedProfileLabel,
    roleToGrant,
    accessMode: cleanAccessMode,
    relationLabel: cleanRelationLabel,
    targetEmail: cleanTargetEmail,
    tokenHash,
    inviterName: cleanInviterName,
    status: 'pending',
    usedCount: 0,
    expiresAt,
    createdByUid: auth.uid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.doc(`inviteTokenIndex/${tokenHash}`), {
    inviteId,
    schoolId: schoolId || null,
    familyId: familyId || null,
    targetEmail: cleanTargetEmail,
    createdByUid: auth.uid,
    expiresAt,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return { inviteId, code, token };
});

export const verifyInvitation = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  await enforceInviteRateLimit(auth.uid);
  await assertInvitationClaimEligibility(auth.uid);

  let inviteId = '';
  try {
    inviteId = await resolveInviteIdFromInput(request.data?.code, request.data?.token);
  } catch (err) {
    if (err instanceof HttpsError && err.code === 'not-found') {
      await recordInviteFailedAttempt(auth.uid);
    }
    throw err;
  }

  const inviteSnap = await db.doc(`invitations/${inviteId}`).get();
  if (!inviteSnap.exists) {
    await recordInviteFailedAttempt(auth.uid);
    throw new HttpsError('not-found', 'INVITE_NOT_FOUND');
  }

  const invite = inviteSnap.data()!;
  if (invite.status === 'revoked') {
    throw new HttpsError('failed-precondition', 'INVITE_REVOKED');
  }
  if (invite.status !== 'pending' || invite.usedCount > 0) {
    throw new HttpsError('failed-precondition', 'INVITE_ALREADY_USED');
  }
  if (invite.expiresAt.toMillis() < Date.now()) {
    throw new HttpsError('deadline-exceeded', 'INVITE_EXPIRED');
  }
  if (invite.schoolId) {
    const schSnap = await db.doc(`schools/${invite.schoolId}`).get();
    if (!schSnap.exists || schSnap.data()?.status !== 'active') {
      throw new HttpsError('failed-precondition', 'SCHOOL_NOT_ACTIVE');
    }
  }
  if (invite.targetEmail && auth.token.email?.toLowerCase() !== String(invite.targetEmail).toLowerCase()) {
    throw new HttpsError('permission-denied', 'INVITE_EMAIL_MISMATCH');
  }

  await resetInviteAttempts(auth.uid);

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
    expiresAtMs: invite.expiresAt.toMillis(),
    schoolId: invite.schoolId || null,
    familyId: invite.familyId || null,
    profileId: invite.profileId || null,
    needsAutonomousProfile: !invite.profileId && (invite.targetType === 'school_student' || invite.targetType === 'family_student'),
  };
});

export const claimInvitation = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  await enforceInviteRateLimit(auth.uid);
  const eligibility = await assertInvitationClaimEligibility(auth.uid);

  const autonomousProfileId = request.data?.autonomousProfileId ? String(request.data.autonomousProfileId) : null;
  let inviteId = '';
  try {
    inviteId = await resolveInviteIdFromInput(request.data?.code, request.data?.token);
  } catch (err) {
    if (err instanceof HttpsError && err.code === 'not-found') {
      await recordInviteFailedAttempt(auth.uid);
    }
    throw err;
  }

  const inviteRef = db.doc(`invitations/${inviteId}`);

  const result = await db.runTransaction(async (tx) => {
    const inviteSnap = await tx.get(inviteRef);
    if (!inviteSnap.exists) {
      throw new HttpsError('not-found', 'INVITE_NOT_FOUND');
    }
    const invite = inviteSnap.data()!;
    if (invite.status === 'revoked') {
      throw new HttpsError('failed-precondition', 'INVITE_REVOKED');
    }
    if (invite.status !== 'pending' || invite.usedCount > 0) {
      throw new HttpsError('failed-precondition', 'INVITE_ALREADY_USED');
    }
    if (invite.expiresAt.toMillis() < Date.now()) {
      throw new HttpsError('deadline-exceeded', 'INVITE_EXPIRED');
    }
    if (invite.schoolId) {
      const schSnap = await tx.get(db.doc(`schools/${invite.schoolId}`));
      if (!schSnap.exists || schSnap.data()?.status !== 'active') {
        throw new HttpsError('failed-precondition', 'SCHOOL_NOT_ACTIVE');
      }
    }
    if (invite.targetEmail && auth.token.email?.toLowerCase() !== String(invite.targetEmail).toLowerCase()) {
      throw new HttpsError('permission-denied', 'INVITE_EMAIL_MISMATCH');
    }

    // Pre-fetch family children & family metadata before transaction writes if claiming family_parent
    let familySnapForClaim: FirebaseFirestore.DocumentSnapshot | null = null;
    let familyChildrenSnap: FirebaseFirestore.QuerySnapshot | null = null;
    if (invite.targetType === 'family_parent' && invite.familyId) {
      familySnapForClaim = await tx.get(db.doc(`families/${invite.familyId}`));
      familyChildrenSnap = await tx.get(
        db
          .collection('academicProfiles')
          .where('managementOwnerType', '==', 'family')
          .where('managementOwnerId', '==', invite.familyId)
      );
    }

    let pendingFsSnap: FirebaseFirestore.DocumentSnapshot | null = null;
    let pendingFsRef: FirebaseFirestore.DocumentReference | null = null;
    if (invite.targetType === 'school_parent' && invite.schoolId && invite.profileId) {
      const perInviteFsRef = db.doc(`familySchoolLinks/${invite.schoolId}_${inviteId}`);
      const perInviteFsSnap = await tx.get(perInviteFsRef);
      if (perInviteFsSnap.exists && perInviteFsSnap.data()?.status === 'pending') {
        pendingFsRef = perInviteFsRef;
        pendingFsSnap = perInviteFsSnap;
      } else {
        const legacyFsRef = db.doc(`familySchoolLinks/${invite.schoolId}_${invite.profileId}`);
        const legacyFsSnap = await tx.get(legacyFsRef);
        if (legacyFsSnap.exists && legacyFsSnap.data()?.status === 'pending') {
          pendingFsRef = legacyFsRef;
          pendingFsSnap = legacyFsSnap;
        }
      }
    }

    tx.update(inviteRef, {
      status: 'claimed',
      usedCount: 1,
      claimedByUid: auth.uid,
      claimedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    if (invite.tokenHash) {
      tx.delete(db.doc(`inviteTokenIndex/${invite.tokenHash}`));
    }

    if (eligibility.wasPendingValidation) {
      const spaceHint =
        invite.targetType === 'school_staff'
          ? 'school'
          : ['school_parent', 'family_parent', 'student_parent'].includes(invite.targetType)
            ? 'family'
            : 'student';
      tx.set(
        db.doc(`accounts/${auth.uid}`),
        {
          accountStatus: 'active',
          onboardingComplete: true,
          primarySpaceHint: spaceHint,
          lastClaimedInviteId: inviteId,
          updatedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    }

    let resolvedProfileId = invite.profileId || autonomousProfileId;

    if (invite.targetType === 'school_parent' && invite.schoolId && invite.profileId) {
      tx.set(db.doc(`familyStudentLinks/${auth.uid}_${invite.profileId}`), {
        parentUid: auth.uid,
        profileId: invite.profileId,
        schoolId: invite.schoolId,
        parentLabel: invite.relationLabel || auth.token.email || 'Parent',
        accessMode: 'read_only',
        claimInviteId: inviteId,
        status: 'active',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      if (pendingFsRef && pendingFsSnap) {
        tx.update(pendingFsRef, {
          parentUid: auth.uid,
          claimInviteId: inviteId,
          status: 'active',
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.set(db.doc(`familySchoolLinks/${invite.schoolId}_${auth.uid}_${inviteId.slice(0, 24)}`), {
          schoolId: invite.schoolId,
          profileId: invite.profileId,
          parentLabel: invite.relationLabel || auth.token.email || 'Parent',
          parentUid: auth.uid,
          claimInviteId: inviteId,
          status: 'active',
          createdByUid: auth.uid,
          createdAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    } else if (invite.targetType === 'school_student' && invite.schoolId) {
      const targetProfileId = invite.profileId || autonomousProfileId;
      if (!targetProfileId) {
        throw new HttpsError('failed-precondition', 'INVITE_NEEDS_AUTONOMOUS_PROFILE');
      }
      if (invite.profileId) {
        tx.update(db.doc(`academicProfiles/${invite.profileId}`), {
          studentAccountUid: auth.uid,
          claimInviteId: inviteId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.update(db.doc(`academicProfiles/${targetProfileId}`), {
          managementOwnerType: 'school',
          managementOwnerId: invite.schoolId,
          schoolId: invite.schoolId,
          claimInviteId: inviteId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    } else if (invite.targetType === 'family_student' && invite.familyId) {
      const targetProfileId = invite.profileId || autonomousProfileId;
      if (!targetProfileId) {
        throw new HttpsError('failed-precondition', 'INVITE_NEEDS_AUTONOMOUS_PROFILE');
      }
      if (invite.profileId) {
        tx.update(db.doc(`academicProfiles/${invite.profileId}`), {
          studentAccountUid: auth.uid,
          claimInviteId: inviteId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        tx.update(db.doc(`academicProfiles/${targetProfileId}`), {
          managementOwnerType: 'family',
          managementOwnerId: invite.familyId,
          schoolId: null,
          claimInviteId: inviteId,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
    } else if (invite.targetType === 'family_parent' && invite.familyId) {
      const grantedRole = ['parent_owner', 'co_parent', 'parent_reader'].includes(invite.roleToGrant)
        ? invite.roleToGrant
        : 'co_parent';
      const accessMode = grantedRole === 'parent_reader' ? 'read_only' : 'manage';
      const resolvedFamilyName = String(
        invite.familyName || familySnapForClaim?.data()?.name || 'Espace Famille'
      ).slice(0, 160);
      const memberDisplayName = String(
        invite.relationLabel || auth.token.email || 'Co-parent'
      ).slice(0, 120);

      tx.set(db.doc(`families/${invite.familyId}/members/${auth.uid}`), {
        uid: auth.uid,
        displayName: memberDisplayName,
        role: grantedRole,
        claimInviteId: inviteId,
        status: 'active',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(db.doc(`accounts/${auth.uid}/familyLinks/${invite.familyId}`), {
        familyId: invite.familyId,
        familyName: resolvedFamilyName,
        role: grantedRole,
        createdAt: FieldValue.serverTimestamp(),
      });

      if (familyChildrenSnap && !familyChildrenSnap.empty) {
        if (!resolvedProfileId) {
          resolvedProfileId = familyChildrenSnap.docs[0].id;
        }
        familyChildrenSnap.docs.forEach((childDoc) => {
          tx.set(db.doc(`familyStudentLinks/${auth.uid}_${childDoc.id}`), {
            parentUid: auth.uid,
            profileId: childDoc.id,
            familyId: invite.familyId,
            schoolId: null,
            parentLabel: invite.relationLabel || memberDisplayName,
            accessMode,
            claimInviteId: inviteId,
            status: 'active',
            createdAt: FieldValue.serverTimestamp(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        });
      }
    } else if (invite.targetType === 'student_parent' && invite.profileId) {
      const accessMode = invite.accessMode === 'read_only' ? 'read_only' : 'manage';
      tx.set(db.doc(`familyStudentLinks/${auth.uid}_${invite.profileId}`), {
        parentUid: auth.uid,
        profileId: invite.profileId,
        familyId: null,
        schoolId: null,
        parentLabel: invite.relationLabel || auth.token.email || 'Parent',
        accessMode,
        claimInviteId: inviteId,
        status: 'active',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (invite.targetType === 'school_staff' && invite.schoolId) {
      tx.set(db.doc(`schools/${invite.schoolId}/members/${auth.uid}`), {
        uid: auth.uid,
        displayName: auth.token.email || 'Membre',
        role: invite.roleToGrant,
        assignedClassIds: [],
        claimInviteId: inviteId,
        status: 'active',
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(db.doc(`accounts/${auth.uid}/schoolLinks/${invite.schoolId}`), {
        schoolId: invite.schoolId,
        schoolName: invite.schoolName || 'Établissement',
        role: invite.roleToGrant,
        createdAt: FieldValue.serverTimestamp(),
      });
    }

    return {
      targetType: invite.targetType,
      profileId: resolvedProfileId,
      schoolId: invite.schoolId || null,
      familyId: invite.familyId || null,
    };
  });

  await resetInviteAttempts(auth.uid);
  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: 'user',
    action: 'claim_invitation',
    resourceType: 'invitation',
    resourceId: inviteId,
    result: 'success',
    details: `targetType=${result.targetType}`,
  });

  return result;
});

export const revokeInvitation = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const inviteId = String(request.data?.inviteId || '').trim();
  const reason = request.data?.reason ? String(request.data.reason).trim().slice(0, 300) : undefined;
  if (!inviteId) {
    throw new HttpsError('invalid-argument', 'inviteId required.');
  }

  const ref = db.doc(`invitations/${inviteId}`);
  const snap = await ref.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Invitation not found.');
  }
  const inv = snap.data()!;
  let authorized = inv.createdByUid === auth.uid;
  let actorRole = 'user';
  if (!authorized && inv.schoolId) {
    const memberSnap = await db.doc(`schools/${inv.schoolId}/members/${auth.uid}`).get();
    authorized = memberSnap.exists && ['school_admin', 'staff'].includes(memberSnap.data()?.role);
    if (authorized) actorRole = 'school_admin';
  }
  if (!authorized && inv.familyId) {
    const famSnap = await db.doc(`families/${inv.familyId}/members/${auth.uid}`).get();
    authorized =
      famSnap.exists &&
      famSnap.data()?.status === 'active' &&
      ['parent_owner', 'co_parent'].includes(famSnap.data()?.role);
    if (authorized) actorRole = String(famSnap.data()?.role);
  }
  if (!authorized && inv.profileId) {
    const profSnap = await db.doc(`academicProfiles/${inv.profileId}`).get();
    authorized =
      profSnap.exists &&
      profSnap.data()?.managementOwnerType === 'student' &&
      profSnap.data()?.managementOwnerId === auth.uid;
    if (authorized) actorRole = 'student';
  }
  if (!authorized) {
    const op = await assertPlatformPermission(auth, 'manage_users');
    actorRole = op.role;
    authorized = true;
  }

  const batch = db.batch();
  batch.update(ref, {
    status: 'revoked',
    revokedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  if (inv.tokenHash) {
    batch.delete(db.doc(`inviteTokenIndex/${inv.tokenHash}`));
  }
  await batch.commit();

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole,
    action: 'revoke_invitation',
    resourceType: 'invitation',
    resourceId: inviteId,
    reason,
    result: 'success',
  });

  return { ok: true, inviteId };
});

export const regenerateInvitation = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const oldInviteId = String(request.data?.inviteId || '').trim();
  if (!oldInviteId) {
    throw new HttpsError('invalid-argument', 'inviteId required.');
  }

  const oldRef = db.doc(`invitations/${oldInviteId}`);
  const oldSnap = await oldRef.get();
  if (!oldSnap.exists) {
    throw new HttpsError('not-found', 'Invitation not found.');
  }
  const inv = oldSnap.data()!;

  let authorized = inv.createdByUid === auth.uid;
  if (!authorized && inv.schoolId) {
    const memberSnap = await db.doc(`schools/${inv.schoolId}/members/${auth.uid}`).get();
    authorized = memberSnap.exists && ['school_admin', 'staff'].includes(memberSnap.data()?.role);
  }
  if (!authorized && inv.familyId) {
    const famSnap = await db.doc(`families/${inv.familyId}/members/${auth.uid}`).get();
    authorized =
      famSnap.exists &&
      famSnap.data()?.status === 'active' &&
      ['parent_owner', 'co_parent'].includes(famSnap.data()?.role);
  }
  if (!authorized && inv.profileId) {
    const profSnap = await db.doc(`academicProfiles/${inv.profileId}`).get();
    authorized =
      profSnap.exists &&
      profSnap.data()?.managementOwnerType === 'student' &&
      profSnap.data()?.managementOwnerId === auth.uid;
  }
  if (!authorized) {
    await assertPlatformPermission(auth, 'manage_users');
  }

  const globalSnap = await db.doc('platformConfig/global').get();
  const configuredHours = Number(globalSnap.data()?.invitationValidityHours || 168);
  const validityHours = Math.min(Math.max(isNaN(configuredHours) ? 168 : configuredHours, 1), 8760);

  const code = makeCode();
  const token = makeInviteToken();
  const newInviteId = sha256Hex(code);
  const tokenHash = sha256TokenHex(token);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + validityHours * 60 * 60 * 1000));

  const batch = db.batch();
  if (inv.status === 'pending') {
    batch.update(oldRef, {
      status: 'revoked',
      revokedAt: FieldValue.serverTimestamp(),
      replacedByInviteId: newInviteId,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
  if (inv.tokenHash) {
    batch.delete(db.doc(`inviteTokenIndex/${inv.tokenHash}`));
  }

  batch.set(db.doc(`invitations/${newInviteId}`), {
    targetType: inv.targetType,
    schoolId: inv.schoolId || null,
    schoolName: inv.schoolName || null,
    familyId: inv.familyId || null,
    familyName: inv.familyName || null,
    profileId: inv.profileId || null,
    profileLabel: inv.profileLabel || null,
    roleToGrant: inv.roleToGrant,
    accessMode: inv.accessMode || null,
    relationLabel: inv.relationLabel || null,
    targetEmail: inv.targetEmail || null,
    tokenHash,
    inviterName: inv.inviterName || auth.token.email || 'Administrateur TRIMO',
    status: 'pending',
    usedCount: 0,
    expiresAt,
    createdByUid: auth.uid,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.set(db.doc(`inviteTokenIndex/${tokenHash}`), {
    inviteId: newInviteId,
    schoolId: inv.schoolId || null,
    familyId: inv.familyId || null,
    targetEmail: inv.targetEmail || null,
    createdByUid: auth.uid,
    expiresAt,
    createdAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  return { inviteId: newInviteId, code, token };
});

export const sendInvitationEmail = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const recipientEmail = String(request.data?.recipientEmail || '').trim().toLowerCase();
  const inviteUrl = String(request.data?.inviteUrl || '').trim().slice(0, 500);
  const code = String(request.data?.code || '').trim().slice(0, 40);
  const organizationName = String(request.data?.organizationName || 'TRIMO').trim().slice(0, 160);
  const inviteId = String(request.data?.inviteId || '').trim().slice(0, 128);

  if (!recipientEmail || !recipientEmail.includes('@')) {
    throw new HttpsError('invalid-argument', 'Valid recipientEmail is required.');
  }

  const webhookUrl = process.env.TRIMO_EMAIL_WEBHOOK_URL;
  const subject = `[TRIMO] Invitation à rejoindre ${organizationName}`;
  const body = `Vous avez reçu une invitation pour rejoindre ${organizationName} sur TRIMO.\n\n1. Connectez-vous d'abord à votre compte TRIMO.\n2. Ouvrez ce lien : ${inviteUrl}\nOu saisissez le code dans "Choisissez votre espace" : ${code}`;

  if (!webhookUrl) {
    return { emailDeliveryStatus: 'skipped_unconfigured', mailtoSubject: subject, mailtoBody: body, inviteId };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.TRIMO_EMAIL_WEBHOOK_BEARER
          ? { Authorization: `Bearer ${process.env.TRIMO_EMAIL_WEBHOOK_BEARER}` }
          : {}),
      },
      body: JSON.stringify({ to: recipientEmail, subject, text: body }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return { emailDeliveryStatus: 'sent', inviteId };
  } catch (err: any) {
    return { emailDeliveryStatus: 'failed', emailError: String(err?.message || 'Relay failure'), inviteId };
  }
});

// ============================================================================
// TRIMO SUPER ADMIN GOVERNANCE CALLABLES (Admin SDK + Immutable Audit)
// ============================================================================
export const managePlatformAdmin = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  await assertRootOwner(auth);

  const targetUid = String(request.data?.targetUid || '').trim();
  const role = String(request.data?.role || '');
  const status = String(request.data?.status || 'active');
  const displayName = String(request.data?.displayName || '').trim().slice(0, 120);
  const email = String(request.data?.email || '').trim().toLowerCase().slice(0, 254);
  const scopeNotes = request.data?.scopeNotes ? String(request.data.scopeNotes).trim().slice(0, 300) : null;
  const rawPerms: unknown[] = Array.isArray(request.data?.permissions) ? request.data.permissions : [];
  const permissions = rawPerms.filter((p): p is PlatformPermission =>
    ALLOWED_PERMISSIONS.includes(p as PlatformPermission)
  );

  if (!targetUid || targetUid === auth.uid) {
    throw new HttpsError('failed-precondition', 'Cannot modify or delete the root owner account.');
  }
  const rootLockSnap = await db.doc('platformConfig/rootLock').get();
  if (rootLockSnap.exists && rootLockSnap.data()?.ownerUid === targetUid) {
    throw new HttpsError('failed-precondition', 'Last root owner account is protected.');
  }
  if (!['platform_admin', 'platform_support'].includes(role)) {
    throw new HttpsError('invalid-argument', 'Role must be platform_admin or platform_support.');
  }
  if (!['active', 'revoked'].includes(status)) {
    throw new HttpsError('invalid-argument', 'Invalid operator status.');
  }

  const adminRef = db.doc(`platformAdmins/${targetUid}`);
  const existing = await adminRef.get();
  await adminRef.set(
    {
      uid: targetUid,
      email: email || existing.data()?.email || 'operator@trimo.app',
      displayName: displayName || existing.data()?.displayName || 'Opérateur TRIMO',
      role,
      permissions: role === 'platform_support' ? ['manage_support'] : permissions,
      scopeNotes,
      status,
      assignedByUid: auth.uid,
      createdAt: existing.exists ? existing.data()!.createdAt : FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  if (status === 'active') {
    await adminAuth.setCustomUserClaims(targetUid, { platformRole: role });
  } else {
    await adminAuth.setCustomUserClaims(targetUid, { platformRole: null });
    await adminAuth.revokeRefreshTokens(targetUid);
  }

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: 'root_owner',
    action: status === 'revoked' ? 'revoke_platform_operator' : 'upsert_platform_operator',
    resourceType: 'platformAdmin',
    resourceId: targetUid,
    reason: scopeNotes || undefined,
    result: 'success',
    details: `role=${role};status=${status};perms=${permissions.join(',')}`,
  });

  return { ok: true, targetUid, role, status };
});

export const reviewOrSuspendSchool = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_schools');

  const schoolId = String(request.data?.schoolId || '').trim();
  const status = String(request.data?.status || '');
  const reason = String(request.data?.reason || '').trim().slice(0, 300);
  const planTier = request.data?.planTier ? String(request.data.planTier) : undefined;

  if (!schoolId || !['pending_approval', 'active', 'suspended', 'rejected', 'archived'].includes(status)) {
    throw new HttpsError('invalid-argument', 'Invalid school status payload.');
  }

  const patch: Record<string, unknown> = {
    status,
    statusReason: reason || null,
    reviewedByUid: auth.uid,
    updatedAt: FieldValue.serverTimestamp(),
  };
  if (planTier && ['free', 'standard', 'enterprise'].includes(planTier)) {
    patch.planTier = planTier;
  }

  await db.doc(`schools/${schoolId}`).update(patch);

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: `school_status_${status}`,
    resourceType: 'school',
    resourceId: schoolId,
    reason: reason || undefined,
    result: 'success',
    details: planTier ? `planTier=${planTier}` : undefined,
  });

  return { ok: true, schoolId, status };
});

export const setAccountSuspension = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_users');

  const targetUid = String(request.data?.targetUid || '').trim();
  const status = String(request.data?.status || '');
  const reason = String(request.data?.reason || '').trim().slice(0, 300);

  if (!targetUid || !['active', 'suspended'].includes(status)) {
    throw new HttpsError('invalid-argument', 'Invalid account status payload.');
  }

  const rootLockSnap = await db.doc('platformConfig/rootLock').get();
  if ((rootLockSnap.exists && rootLockSnap.data()?.ownerUid === targetUid) || targetUid === auth.uid) {
    throw new HttpsError('failed-precondition', 'Cannot suspend root_owner or current operator.');
  }

  await db.doc(`accounts/${targetUid}`).update({
    accountStatus: status,
    suspensionReason: status === 'suspended' ? reason || 'Compte suspendu par la plateforme' : null,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await adminAuth.updateUser(targetUid, { disabled: status === 'suspended' });
  if (status === 'suspended') {
    await adminAuth.revokeRefreshTokens(targetUid);
  }

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: status === 'suspended' ? 'suspend_user_account' : 'reactivate_user_account',
    resourceType: 'account',
    resourceId: targetUid,
    reason: reason || undefined,
    result: 'success',
  });

  return { ok: true, targetUid, status };
});

export const revokeUserSessions = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_users');

  const targetUid = String(request.data?.targetUid || '').trim();
  const reason = String(request.data?.reason || 'Révocation de sécurité').trim().slice(0, 300);
  if (!targetUid) {
    throw new HttpsError('invalid-argument', 'targetUid is required.');
  }

  await adminAuth.revokeRefreshTokens(targetUid);

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: 'revoke_user_sessions',
    resourceType: 'account',
    resourceId: targetUid,
    reason,
    result: 'success',
  });

  return { ok: true, targetUid };
});

export const repairAffiliationLink = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_users');

  const profileId = String(request.data?.profileId || '').trim();
  const managementOwnerType = String(request.data?.managementOwnerType || '');
  const managementOwnerId = String(request.data?.managementOwnerId || '').trim();
  const schoolId = request.data?.schoolId ? String(request.data.schoolId).trim() : null;
  const classId = request.data?.classId ? String(request.data.classId).trim() : null;
  const className = request.data?.className ? String(request.data.className).trim() : null;
  const studentAccountUid = request.data?.studentAccountUid ? String(request.data.studentAccountUid).trim() : null;
  const reason = String(request.data?.reason || '').trim().slice(0, 300);

  if (!profileId || !['student', 'family', 'school'].includes(managementOwnerType) || !managementOwnerId || reason.length < 3) {
    throw new HttpsError('invalid-argument', 'Valid profileId, owner, and mandatory reason are required.');
  }

  await db.doc(`academicProfiles/${profileId}`).update({
    managementOwnerType,
    managementOwnerId,
    schoolId,
    classId,
    className,
    studentAccountUid,
    updatedAt: FieldValue.serverTimestamp(),
  });

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: 'repair_profile_affiliation',
    resourceType: 'academicProfile',
    resourceId: profileId,
    reason,
    result: 'success',
    details: `owner=${managementOwnerType}:${managementOwnerId};schoolId=${schoolId || 'none'}`,
  });

  return { ok: true, profileId };
});

export const startBreakGlassSupportSession = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_support');

  const targetUid = String(request.data?.targetUid || '').trim();
  const targetName = String(request.data?.targetName || 'Utilisateur').trim().slice(0, 120);
  const ticketId = request.data?.ticketId ? String(request.data.ticketId).trim() : null;
  const reason = String(request.data?.reason || '').trim().slice(0, 400);
  const minutes = Math.min(Math.max(Number(request.data?.durationMinutes || 30), 5), 60);

  if (!targetUid || reason.length < 5) {
    throw new HttpsError('invalid-argument', 'targetUid and a detailed reason (>= 5 chars) are required.');
  }
  if (op.role !== 'root_owner' && !ticketId) {
    throw new HttpsError('failed-precondition', 'A support ticket reference is required for delegated support access.');
  }

  const sessionRef = db.collection('supportSessions').doc();
  const grantRef = db.doc(`supportGrants/${auth.uid}_${targetUid}`);
  const expiresAt = Timestamp.fromDate(new Date(Date.now() + minutes * 60 * 1000));

  const batch = db.batch();
  batch.set(sessionRef, {
    actorUid: auth.uid,
    actorName: auth.token.email || 'Support TRIMO',
    targetUid,
    targetName,
    ticketId,
    reason,
    mode: 'read_only',
    status: 'active',
    expiresAt,
    createdAt: FieldValue.serverTimestamp(),
  });
  batch.set(grantRef, {
    sessionId: sessionRef.id,
    actorUid: auth.uid,
    targetUid,
    mode: 'read_only',
    status: 'active',
    expiresAt,
    updatedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: 'start_break_glass_support',
    resourceType: 'supportSession',
    resourceId: sessionRef.id,
    reason,
    result: 'success',
    details: `targetUid=${targetUid};durationMin=${minutes};ticketId=${ticketId || 'direct'}`,
  });

  return { sessionId: sessionRef.id, expiresAt: expiresAt.toMillis() };
});

export const revokeSupportSession = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const sessionId = String(request.data?.sessionId || '').trim();
  if (!sessionId) {
    throw new HttpsError('invalid-argument', 'sessionId is required.');
  }

  const sessionRef = db.doc(`supportSessions/${sessionId}`);
  const snap = await sessionRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Support session not found.');
  }
  const s = snap.data()!;
  let actorRole = 'user';
  if (s.targetUid !== auth.uid && s.actorUid !== auth.uid) {
    const op = await assertPlatformPermission(auth, 'manage_support');
    actorRole = op.role;
  }

  const batch = db.batch();
  batch.update(sessionRef, {
    status: 'revoked',
    revokedAt: FieldValue.serverTimestamp(),
  });
  batch.update(db.doc(`supportGrants/${s.actorUid}_${s.targetUid}`), {
    status: 'revoked',
    updatedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  if (actorRole !== 'user') {
    await writeAuditLog({
      actorUid: auth.uid,
      actorRole,
      action: 'revoke_break_glass_support',
      resourceType: 'supportSession',
      resourceId: sessionId,
      result: 'success',
    });
  }

  return { ok: true, sessionId };
});

export const updateGlobalSettings = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_global_settings');
  const payload = request.data?.config;
  if (!payload || typeof payload !== 'object') {
    throw new HttpsError('invalid-argument', 'Missing global config object.');
  }

  const maxDocumentSizeMB = Math.min(Math.max(Number(payload.maxDocumentSizeMB || 25), 1), 50);
  const maxRegistrationUploadSizeMB = Math.min(Math.max(Number(payload.maxRegistrationUploadSizeMB || 100), 5), 500);
  const maxDocumentsPerRequest = Math.min(Math.max(Number(payload.maxDocumentsPerRequest || 20), 1), 50);
  const invitationValidityHours = Math.min(Math.max(Number(payload.invitationValidityHours || 168), 1), 8760);
  const tempDocumentRetentionHours = Math.min(Math.max(Number(payload.tempDocumentRetentionHours || 48), 1), 720);
  const allowedDocumentTypes = Array.isArray(payload.allowedDocumentTypes) && payload.allowedDocumentTypes.length > 0
    ? payload.allowedDocumentTypes.slice(0, 12).map((t: unknown) => String(t).trim().toLowerCase())
    : ['application/pdf', 'image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];

  await db.doc('platformConfig/global').set(
    {
      platformName: String(payload.platformName || 'TRIMO').trim().slice(0, 80),
      tagline: String(payload.tagline || 'Suivi académique multi-espaces').trim().slice(0, 200),
      brandColor: /^#[0-9a-fA-F]{6}$/.test(String(payload.brandColor)) ? payload.brandColor : '#2563eb',
      logoMarkUrl: payload.logoMarkUrl ? String(payload.logoMarkUrl).trim().slice(0, 500) : null,
      availableLanguages: Array.isArray(payload.availableLanguages) ? payload.availableLanguages : ['fr', 'en'],
      requireSchoolApproval: Boolean(payload.requireSchoolApproval),
      allowAutonomousRegistration: payload.allowAutonomousRegistration !== false,
      enableFutureSubscriptionsModule: Boolean(payload.enableFutureSubscriptionsModule),
      maintenanceMode: Boolean(payload.maintenanceMode),
      maintenanceMessage: String(payload.maintenanceMessage || '').trim().slice(0, 500),
      platformVersion: String(payload.platformVersion || '2.5.0').trim().slice(0, 40),
      registrationContactEmail: payload.registrationContactEmail
        ? String(payload.registrationContactEmail).trim().slice(0, 254)
        : null,
      registrationDocumentRules: Array.isArray(payload.registrationDocumentRules)
        ? payload.registrationDocumentRules.slice(0, 50)
        : [],
      defaultRetakeRule: ['keep_best', 'replace_with_retake', 'cap_at_pass'].includes(
        String(payload.defaultRetakeRule)
      )
        ? payload.defaultRetakeRule
        : 'keep_best',
      maxDocumentSizeMB,
      maxRegistrationUploadSizeMB,
      allowedDocumentTypes,
      maxDocumentsPerRequest,
      invitationValidityHours,
      tempDocumentRetentionHours,
      updatedByUid: auth.uid,
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: 'update_global_config',
    resourceType: 'platformConfig',
    resourceId: 'global',
    result: 'success',
    details: `maintenanceMode=${Boolean(payload.maintenanceMode)};maxDocMB=${maxDocumentSizeMB};maxTotalMB=${maxRegistrationUploadSizeMB};inviteHours=${invitationValidityHours}`,
  });

  return { ok: true };
});

export const cleanupExpiredTempDocuments = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_global_settings');

  const globalSnap = await db.doc('platformConfig/global').get();
  const retentionHours = Math.min(
    Math.max(Number(globalSnap.data()?.tempDocumentRetentionHours || 48), 1),
    720
  );
  const cutoffMs = Date.now() - retentionHours * 60 * 60 * 1000;

  const bucket = getStorage().bucket('gen-lang-client-0915672318.firebasestorage.app');
  const [files] = await bucket.getFiles({ prefix: 'tempRegistrations/' });
  let deletedCount = 0;

  for (const file of files) {
    const updatedStr = file.metadata?.updated || file.metadata?.timeCreated;
    const updatedMs = updatedStr ? Date.parse(updatedStr) : 0;
    if (updatedMs > 0 && updatedMs < cutoffMs) {
      await file.delete().catch(() => null);
      deletedCount++;
    }
  }

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: 'cleanup_temp_documents',
    resourceType: 'storage',
    resourceId: 'tempRegistrations',
    result: 'success',
    details: `deletedCount=${deletedCount};retentionHours=${retentionHours}`,
  });

  return { ok: true, deletedCount };
});

export const logAdminLoginAudit = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await resolveOperator(auth);

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: 'super_admin_console_login',
    resourceType: 'session',
    resourceId: auth.uid,
    result: 'success',
    details: `email=${auth.token.email || 'unknown'}`,
  });

  return { ok: true, role: op.role };
});

// ============================================================================
// PARTIE 1 — REGISTRATION VALIDATION & HONEST NOTIFICATION DISPATCH
// ============================================================================
export const dispatchRegistrationNotification = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  await resolveOperator(auth);

  const notificationId = String(request.data?.notificationId || '').trim();
  const recipientEmail = String(request.data?.recipientEmail || '').trim();
  const subject = String(request.data?.subject || '').trim().slice(0, 180);
  const body = String(request.data?.body || '').trim().slice(0, 2000);

  if (!notificationId || !recipientEmail || !subject) {
    throw new HttpsError('invalid-argument', 'Missing notification dispatch metadata.');
  }

  const webhookUrl = process.env.TRIMO_EMAIL_WEBHOOK_URL;
  if (!webhookUrl) {
    await db.doc(`notifications/${notificationId}`).set(
      {
        emailDeliveryStatus: 'skipped_unconfigured',
        emailError: null,
      },
      { merge: true }
    );
    return { emailDeliveryStatus: 'skipped_unconfigured' };
  }

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.TRIMO_EMAIL_WEBHOOK_BEARER
          ? { Authorization: `Bearer ${process.env.TRIMO_EMAIL_WEBHOOK_BEARER}` }
          : {}),
      },
      body: JSON.stringify({ to: recipientEmail, subject, text: body }),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    await db.doc(`notifications/${notificationId}`).set(
      {
        emailDeliveryStatus: 'sent',
        emailError: null,
      },
      { merge: true }
    );
    return { emailDeliveryStatus: 'sent' };
  } catch (err: any) {
    const errMsg = String(err?.message || 'Email relay failure').slice(0, 350);
    await db.doc(`notifications/${notificationId}`).set(
      {
        emailDeliveryStatus: 'failed',
        emailError: errMsg,
      },
      { merge: true }
    );
    return { emailDeliveryStatus: 'failed', emailError: errMsg };
  }
});

export const rejectRegistrationRequestAdmin = onCall(async (request) => {
  const auth = assertVerified(request.auth as VerifiedAuthContext);
  const op = await assertPlatformPermission(auth, 'manage_users');

  const requestId = String(request.data?.requestId || '').trim();
  const rejectionReason = String(request.data?.rejectionReason || '').trim().slice(0, 600);
  if (!requestId || rejectionReason.length < 3) {
    throw new HttpsError('invalid-argument', 'requestId and rejectionReason (>= 3 chars) are required.');
  }

  const reqRef = db.doc(`registrationRequests/${requestId}`);
  const snap = await reqRef.get();
  if (!snap.exists) {
    throw new HttpsError('not-found', 'Registration request not found.');
  }
  const reqData = snap.data()!;
  const nowIso = new Date().toISOString();
  const history = Array.isArray(reqData.decisionHistory) ? reqData.decisionHistory : [];

  const batch = db.batch();
  batch.update(reqRef, {
    status: 'REJECTED',
    rejectionReason,
    reviewedByUid: auth.uid,
    decisionHistory: [
      ...history,
      {
        id: `dec_${Date.now()}`,
        action: 'rejected',
        fromStatus: reqData.status,
        toStatus: 'REJECTED',
        actorUid: auth.uid,
        actorName: auth.token.email || 'Admin TRIMO',
        comment: null,
        reason: rejectionReason,
        createdAt: nowIso,
      },
    ],
    updatedAt: FieldValue.serverTimestamp(),
  });
  batch.update(db.doc(`accounts/${reqData.applicantUid}`), {
    accountStatus: 'rejected',
    suspensionReason: rejectionReason.slice(0, 300),
    updatedAt: FieldValue.serverTimestamp(),
  });
  await batch.commit();

  await writeAuditLog({
    actorUid: auth.uid,
    actorRole: op.role,
    action: 'reject_registration_request',
    resourceType: 'registrationRequest',
    resourceId: requestId,
    reason: rejectionReason.slice(0, 350),
    result: 'success',
  });

  return { ok: true, requestId, status: 'REJECTED' };
});

