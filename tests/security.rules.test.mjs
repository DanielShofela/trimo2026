import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const rootDir = process.cwd();
const rulesText = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf8');
const blueprint = JSON.parse(fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf8'));

test('1. Global deny-all fallback and verified-user gates exist', () => {
  assert.match(rulesText, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);
  assert.match(rulesText, /function isVerifiedUser\(\) \{\s*return isSignedIn\(\) && request\.auth\.token\.email_verified == true;/);
  assert.match(rulesText, /function isActiveAccount\(\)/);
});

test('2. Root Owner is uniquely bound, non-escalatable from client, and protected from deletion/suspension', () => {
  assert.match(rulesText, /function isRootOwner\(\)/);
  assert.match(rulesText, /platformRole == 'root_owner'/);
  assert.match(rulesText, /rootLockPath\(\)/);
  // Delegated admins and support can ONLY be created/updated/deleted by isRootOwner() and never for themselves
  assert.match(rulesText, /match \/platformAdmins\/\{adminUid\}[\s\S]*allow create:[\s\S]*isRootOwner\(\)[\s\S]*adminUid != request\.auth\.uid/);
  assert.match(rulesText, /match \/platformAdmins\/\{adminUid\}[\s\S]*allow delete:[\s\S]*isRootOwner\(\) && adminUid != request\.auth\.uid/);
  // Root owner cannot be suspended via accounts update
  assert.match(rulesText, /uid != get\(rootLockPath\(\)\)\.data\.ownerUid/);
  // rootLock cannot be updated or deleted from client
  assert.match(rulesText, /match \/platformConfig\/\{configId\}[\s\S]*allow update:[\s\S]*configId == 'global'[\s\S]*allow delete: if false;/);
});

test('3. Delegated platform permissions are strictly enforced and exclude root_owner role', () => {
  const expectedPerms = [
    'view_schools',
    'manage_schools',
    'view_users',
    'manage_users',
    'view_statistics',
    'manage_support',
    'manage_announcements',
    'manage_global_settings',
  ];
  for (const perm of expectedPerms) {
    assert.ok(rulesText.includes(`'${perm}'`), `Missing permission check for ${perm}`);
  }
  assert.match(rulesText, /data\.role in \['platform_admin', 'platform_support'\]/);
});

test('4. Audit Logs are strictly append-only (no update or delete even by root_owner)', () => {
  assert.match(
    rulesText,
    /match \/auditLogs\/\{logId\}[\s\S]*allow create:[\s\S]*incoming\(\)\.actorUid == request\.auth\.uid[\s\S]*incoming\(\)\.createdAt == request\.time[\s\S]*allow update, delete: if false;/
  );
});

test('5. Break-glass support grants enforce read_only mode, max 1h expiry, mandatory reason, and zero write escalation', () => {
  assert.match(rulesText, /function hasActiveSupportGrant\(targetUid\)/);
  assert.match(rulesText, /mode == 'read_only'/);
  assert.match(rulesText, /duration\.value\(3600, 's'\)/);
  assert.match(rulesText, /data\.reason\.size\(\) >= 5/);
  // Ensure hasActiveSupportGrant is never called inside canWriteOfficialProfileData
  const writeFnMatch = rulesText.match(/function canWriteOfficialProfileData\(profileId\) \{[\s\S]*?\n    \}/);
  assert.ok(writeFnMatch, 'canWriteOfficialProfileData must exist');
  assert.equal(writeFnMatch[0].includes('hasActiveSupportGrant'), false);
});

test('6. School suspension and pending_approval block official writes without deleting school data', () => {
  assert.match(rulesText, /function isSchoolActive\(schoolId\)/);
  assert.match(rulesText, /function schoolRequiresApproval\(\)/);
  // School admin cannot transition pending_approval/suspended to active
  assert.match(rulesText, /incoming\(\)\.status == existing\(\)\.status \|\| \(existing\(\)\.status == 'active' && incoming\(\)\.status == 'archived'\)/);
  // Official profile writes require active school
  assert.match(rulesText, /isSchoolActive\(get\(profilePath\(profileId\)\)\.data\.schoolId\)/);
});

test('7. Single academic profile & strict PII isolation remain intact', () => {
  assert.ok(blueprint.entities.AcademicProfile, 'AcademicProfile schema missing');
  assert.ok(blueprint.entities.AccountPrivatePii, 'AccountPrivatePii schema missing');
  assert.ok(blueprint.entities.PlatformAdmin, 'PlatformAdmin schema missing');
  assert.ok(blueprint.entities.AuditLog, 'AuditLog schema missing');
  assert.ok(blueprint.entities.SupportSession, 'SupportSession schema missing');
  assert.match(rulesText, /match \/private\/\{docId\}[\s\S]*docId == 'pii'/);
});

test('8. Part 1 Registration requests enforce verified PENDING submission, applicant isolation, and mandatory rejection reason', () => {
  assert.ok(blueprint.entities.RegistrationRequest, 'RegistrationRequest schema missing');
  assert.match(
    rulesText,
    /match \/registrationRequests\/\{requestId\}[\s\S]*incoming\(\)\.applicantUid == request\.auth\.uid[\s\S]*incoming\(\)\.status == 'PENDING'[\s\S]*incoming\(\)\.emailVerified == true[\s\S]*incoming\(\)\.termsAccepted == true/
  );
  // Applicant can only submit additional info when status is ADDITIONAL_INFO_REQUIRED
  assert.match(rulesText, /existing\(\)\.status == 'ADDITIONAL_INFO_REQUIRED'/);
  // Rejection strictly requires non-trivial reason and never allows client deletion
  assert.match(rulesText, /incoming\(\)\.status != 'REJECTED' \|\| \('rejectionReason' in incoming\(\) && incoming\(\)\.rejectionReason is string && incoming\(\)\.rejectionReason\.size\(\) >= 3\)/);
  assert.match(rulesText, /match \/registrationRequests\/\{requestId\}[\s\S]*allow delete: if false;/);
});

test('9. Accounts allow automatic active account creation by verified owner while preventing suspension/admin tampering', () => {
  assert.match(rulesText, /\(isOwner\(uid\)[\s\S]*\(!\('accountStatus' in incoming\(\)\) \|\| incoming\(\)\.accountStatus == 'active'\)\)/);
  assert.match(
    rulesText,
    /hasSameOptionalField\('accountStatus'\)[\s\S]*incoming\(\)\.diff\(existing\(\)\)\.affectedKeys\(\)\.hasOnly\(\['displayName', 'preferredLanguage', 'theme', 'onboardingComplete', 'hasMigratedLocal', 'primarySpaceHint', 'activeRegistrationRequestId', 'updatedAt'\]\)/
  );
});

test('10. Storage rules lock registration attachments to owner applicant and Root Owner with 25 MB & HEIC/HEIF type/size caps', () => {
  const storageRules = fs.readFileSync(path.join(rootDir, 'storage.rules'), 'utf8');
  assert.match(storageRules, /allow read, write: if false;/);
  assert.match(storageRules, /match \/registrations\/\{applicantUid\}\/\{requestId\}\/\{fileName\}/);
  assert.match(storageRules, /match \/tempRegistrations\/\{applicantUid\}\/\{draftId\}\/\{fileName\}/);
  assert.match(storageRules, /request\.auth\.uid == applicantUid/);
  assert.match(storageRules, /25 \* 1024 \* 1024/);
  assert.match(storageRules, /application\/pdf\|image\/\(jpeg\|jpg\|png\|webp\|heic\|heif\)/);
});

test('11. Platform notifications restrict reads/creates and preserve honest emailDeliveryStatus', () => {
  assert.ok(blueprint.entities.PlatformNotification, 'PlatformNotification schema missing');
  assert.match(rulesText, /match \/notifications\/\{notificationId\}/);
  assert.match(rulesText, /data\.emailDeliveryStatus in \['sent', 'failed', 'skipped_unconfigured'\]/);
});

test('12. Part 2-4 subcollections (components, exams, teachingUnits, years, regulations) enforce profile ownership rules', () => {
  for (const entity of ['AcademicYearRecord', 'SubjectComponent', 'TeachingUnit', 'ExamSession', 'AcademicRecord']) {
    assert.ok(blueprint.entities[entity], `${entity} schema missing in blueprint`);
  }
  for (const sub of ['academicYears', 'subjectComponents', 'teachingUnits', 'examSessions', 'academicRecords']) {
    const matcher = new RegExp(`match \\/${sub}\\/\\{[^}]+\\}[\\s\\S]*canReadProfileById\\(profileId\\)[\\s\\S]*canWriteOfficialProfileData\\(profileId\\)`);
    assert.match(rulesText, matcher, `Missing profile read/write isolation on ${sub}`);
  }
});

test('13. Invitation and token index rules enforce non-listable tokens, case-insensitive email match, and active school', () => {
  assert.match(rulesText, /match \/inviteTokenIndex\/\{tokenHash\}[\s\S]*allow list: if false;/);
  assert.match(rulesText, /existing\(\)\.targetEmail\.lower\(\) == request\.auth\.token\.email\.lower\(\)/);
  assert.match(rulesText, /match \/invitations\/\{inviteId\}[\s\S]*isSchoolActive\(existing\(\)\.schoolId\)/);
  assert.match(rulesText, /isAccountEligibleForInviteClaim\(\)/);
});

test('14. Multi-parent Family Co-Management allows co_parent writes while locking parent_reader and protecting primaryParentUid', () => {
  assert.match(rulesText, /function isFamilyManager\(familyId\)/);
  assert.match(rulesText, /role in \['parent_owner', 'co_parent'\]/);
  assert.match(rulesText, /isValidClaimTransition\(incoming\(\)\.claimInviteId, 'family_parent'\)/);
  assert.match(rulesText, /primaryParentUid/);
  assert.match(rulesText, /match \/children\/\{profileId\}[\s\S]*isFamilyMember\(familyId\)[\s\S]*isFamilyManagerAfter\(familyId\)/);
  assert.ok(blueprint.entities.FamilyChildRef, 'FamilyChildRef schema missing');
  assert.ok(blueprint.entities.FamilyMember.properties.role.enum.includes('parent_reader'));
  assert.ok(blueprint.entities.Invitation.properties.targetType.enum.includes('family_parent'));
});

test('15. Autonomous Student multi-parent invites enforce student ownership and accessMode boundaries', () => {
  assert.match(rulesText, /function isManagingParentOfProfile\(profileId\)/);
  assert.match(rulesText, /accessMode == 'manage'/);
  assert.match(rulesText, /isValidClaimTransition\(incoming\(\)\.claimInviteId, 'student_parent'\)/);
  assert.ok(blueprint.entities.Invitation.properties.targetType.enum.includes('student_parent'));
  assert.ok(blueprint.entities.Invitation.properties.accessMode.enum.includes('manage'));
});

test('16. School profiles never invoke isManagingParentOfProfile inside canWriteOfficialProfileData', () => {
  const writeFnMatch = rulesText.match(/function canWriteOfficialProfileData\(profileId\) \{[\s\S]*?\n    \}/);
  assert.ok(writeFnMatch, 'canWriteOfficialProfileData must exist');
  const schoolBranch = writeFnMatch[0].split("managementOwnerType == 'school'")[1] || '';
  assert.equal(schoolBranch.includes('isManagingParentOfProfile'), false);
  assert.equal(schoolBranch.includes('isFamilyManager'), false);
});

test('17. Account directory enforces non-listable hashed lookup and verified self-only email hash writes', () => {
  assert.ok(blueprint.entities.AccountDirectoryEntry, 'AccountDirectoryEntry schema missing');
  assert.match(rulesText, /match \/accountDirectory\/\{emailHash\}[\s\S]*allow get: if isValidId\(emailHash\) && isVerifiedUser\(\);/);
  assert.match(rulesText, /match \/accountDirectory\/\{emailHash\}[\s\S]*allow list: if false;/);
  assert.match(
    rulesText,
    /match \/accountDirectory\/\{emailHash\}[\s\S]*emailHash == hashing\.sha256\(request\.auth\.token\.email\.lower\(\)\)\.toHexString\(\)\.lower\(\)[\s\S]*incoming\(\)\.uid == request\.auth\.uid/
  );
});

test('18. Pending email grants restrict reads/writes to authorized managers or matching targetEmail and forbid co-parent creating parent_owner', () => {
  assert.ok(blueprint.entities.PendingEmailGrant, 'PendingEmailGrant schema missing');
  assert.match(rulesText, /function isValidPendingGrantForSelf\(grantId, expectedType\)/);
  assert.match(rulesText, /match \/pendingEmailGrants\/\{grantId\}[\s\S]*isSchoolActive\(incoming\(\)\.schoolId\)[\s\S]*isSchoolAdmin\(incoming\(\)\.schoolId\)/);
  assert.match(
    rulesText,
    /match \/pendingEmailGrants\/\{grantId\}[\s\S]*incoming\(\)\.targetType == 'family_parent'[\s\S]*incoming\(\)\.roleToGrant in \['co_parent', 'parent_reader'\]\s*\|\|\s*\(incoming\(\)\.roleToGrant == 'parent_owner' && isFamilyOwner\(incoming\(\)\.familyId\)\)/
  );
  assert.match(
    rulesText,
    /match \/pendingEmailGrants\/\{grantId\}[\s\S]*existing\(\)\.targetEmail == request\.auth\.token\.email\.lower\(\)[\s\S]*incoming\(\)\.status == 'activated'/
  );
});

test('19. Direct zero-code additions enforce manager authorization across Family, Student, and School spaces', () => {
  // Family manager directly adding co_parent/parent_reader while protecting primaryParentUid
  assert.match(rulesText, /match \/members\/\{memberUid\}[\s\S]*isFamilyManager\(familyId\)[\s\S]*incoming\(\)\.role in \['co_parent', 'parent_reader'\] \|\| isFamilyOwner\(familyId\)/);
  assert.match(rulesText, /memberUid != get\(familyPath\(familyId\)\)\.data\.primaryParentUid/);
  // Autonomous student owner directly adding a parent by email without invite code
  assert.match(rulesText, /match \/familyStudentLinks\/\{linkId\}[\s\S]*isAutonomousStudentOwner\(incoming\(\)\.profileId\)/);
  // Family manager or school admin/staff directly linking studentAccountUid on academicProfile
  assert.match(rulesText, /match \/academicProfiles\/\{profileId\}[\s\S]*Action 1b:[\s\S]*isFamilyManager\(existing\(\)\.managementOwnerId\)[\s\S]*isSchoolAdminOrStaff\(existing\(\)\.schoolId\)/);
  // School admin directly adding staff/teacher
  assert.match(rulesText, /match \/schools\/\{schoolId\}[\s\S]*match \/members\/\{memberUid\}[\s\S]*isSchoolAdmin\(schoolId\) && isSchoolActive\(schoolId\)/);
});




