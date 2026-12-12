# Security Specification & Payload-First TDD — TRIMO Multi-Tenant + Super Admin

## 1. Data Invariants
1. **Identity vs. Academic Profile**: An `accounts/{uid}` document stores only non-PII preferences and platform suspension status (`accountStatus`); `email` and `consentStatus` live exclusively in `accounts/{uid}/private/pii`.
2. **Single Academic Profile & Delegated Parent Co-Management**: Every `academicProfiles/{profileId}` has one `managementOwnerType` (`student | family | school`) and `managementOwnerId`. For `school`, ONLY active school staff/teachers can write official `periods`, `subjects`, `grades`, and `exams`. For `family`, active `parent_owner` and `co_parent` members ("aux commandes") may manage official child data and invite additional parents, while `parent_reader` remains read-only. For `student`, the autonomous student AND any active parent explicitly linked with `accessMode == 'manage'` (`student_parent` invite) may co-manage official data; parents linked with `accessMode == 'read_only'` remain strictly read-only.
3. **Affiliated Read-Only Lock**: When `managementOwnerType == 'school'`, neither the linked student (`studentAccountUid`) nor any affiliated parent (`familyStudentLinks`, always `accessMode == 'read_only'`) can mutate official `periods`, `subjects`, or `grades`. They may only read them and manage their own private `simulations` documents (`ownerUid == request.auth.uid`).
4. **Invitation Integrity**: An `invitations/{inviteId}` document is keyed by the SHA-256 hash of its secret token, starts `status: 'pending'` with `usedCount: 0`, and can only transition once to `claimed` or `revoked`. Claiming must atomically update the corresponding membership (`school`, `family`), `familyStudentLink`, or `academicProfile` via `getAfter()`/`existsAfter()`.
5. **Verified Users & Anti-Spoofing**: All writes require `request.auth != null && request.auth.token.email_verified == true`. Client-supplied timestamps are rejected (`createdAt == request.time`, `updatedAt == request.time`).
6. **Root Owner Exclusivity & Non-Escalation**: `root_owner` is unique, anchored by Custom Claim (`platformRole == 'root_owner'`) and/or immutable `platformConfig/rootLock` bound to the verified root email. No user, delegated `platform_admin`, or `platform_support` may assign `root_owner`, modify `rootLock`, or delete the `root_owner`.
7. **Delegated Permission Granularity**: Every `platform_admin` action checks the specific permission string inside `platformAdmins/{uid}.permissions` (`view_schools`, `manage_schools`, `view_users`, `manage_users`, `view_statistics`, `manage_support`, `manage_announcements`, `manage_global_settings`) and `status == 'active'`.
8. **Immutable Append-Only Audit Logs**: `auditLogs/{logId}` entries require `actorUid == request.auth.uid` and `createdAt == request.time` on `create`, and forbid ALL `update` and `delete` operations even for `root_owner` or delegated admins.
9. **Break-Glass Read-Only Support Sessions**: Exceptional support access via `supportGrants/{actorUid}_{targetUid}` is strictly `mode == 'read_only'`, requires an explicit `reason`, expires automatically (`expiresAt > request.time`), and is visible to the target user in `supportSessions`.

## 2. The "Dirty Dozen" + Multi-Parent & Super Admin Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Email Write**: Authenticated user with `email_verified: false` attempts to create `academicProfiles/prof1` -> DENIED.
2. **Shadow Field Injection**: Autonomous student creates `grades/g1` with extra ghost key `isVerified: true` -> DENIED by `keys().hasOnly(...)`.
3. **Affiliated Student Official Grade Tampering**: Student linked to `academicProfiles/p_school` (`managementOwnerType: 'school'`) attempts `update` or `create` on `academicProfiles/p_school/grades/g1` -> DENIED.
4. **Affiliated Parent Official Grade Tampering**: Parent with `familyStudentLinks` (`accessMode: 'read_only'`) attempts `create`/`update` on `academicProfiles/p_school/grades/g1` or `academicProfiles/p_stu/grades/g1` -> DENIED.
5. **Parent-Managed Student Official Write**: Student linked to `academicProfiles/p_fam` (`managementOwnerType: 'family'`) attempts `delete` on `academicProfiles/p_fam/grades/g1` -> DENIED.
6. **Direct Ownership Self-Elevation**: Autonomous student updates `academicProfiles/p_stu` changing `managementOwnerType` to `'school'` without a valid `claimed` invitation -> DENIED.
7. **PII Blanket Read**: Ordinary user B attempts `get` on `accounts/userA/private/pii` -> DENIED.
8. **Unscoped List Query Scraping**: Ordinary user B attempts `list` on `academicProfiles` or `accounts` without ownership/platform admin permissions -> DENIED.
9. **Double-Claim Replay Attack**: User C attempts to claim an `invitations/{inviteId}` whose `status` is already `'claimed'` -> DENIED (terminal state lock).
10. **Forged School / Family Membership Without Invite**: Non-member User C attempts `create` on `schools/school1/members/userC` or `families/fam1/members/userC` without a valid `claimed` invitation -> DENIED.
11. **Path ID Poisoning**: User attempts `create` on `academicProfiles/` with a 500-char or invalid-character ID `bad$$id` -> DENIED by `isValidId()`.
12. **Timestamp Backdating / Tampering**: User submits `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> DENIED.
13. **Student / Parent Platform Admin Self-Creation**: Student or Parent attempts `set` on `platformAdmins/{myUid}` -> DENIED.
14. **Delegated Admin Escalation to Root Owner**: `platform_admin` attempts to create or update `platformAdmins/{uid}` or `platformConfig/rootLock` -> DENIED.
15. **School Admin Cross-Tenant Snooping**: `school_admin` of `school_A` attempts `get` or `list` on `schools/school_B` or `academicProfiles` of `school_B` -> DENIED.
16. **Audit Log Tampering**: `platform_admin` or `root_owner` attempts `update` or `delete` on `auditLogs/{logId}` -> DENIED.
17. **Self-Unsuspension / Self-Approval**: Suspended account attempts to set `accountStatus: 'active'` on `accounts/{uid}` OR `school_admin` attempts to change `schools/{schoolId}.status` from `'pending_approval'` or `'suspended'` to `'active'` -> DENIED.
18. **Support Write Escalation**: `platform_support` with an active read-only `supportGrant` attempts to write a grade on the target student's profile -> DENIED.
19. **Parent Reader & Access Mode Escalation**: `parent_reader` in a family or `read_only` parent on `student_parent` attempts to write a grade, issue an invitation, or escalate their own `familyStudentLink.accessMode` to `'manage'` -> DENIED.
20. **Primary Parent Lockout / Cross-Student Parent Invite**: `co_parent` attempts to delete or revoke `families/{familyId}.primaryParentUid`, or non-owner attempts to issue a `student_parent` invitation for another student's profile -> DENIED.

