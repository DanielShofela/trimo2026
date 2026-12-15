import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  canEditAcademicProfileMetadata,
  getDeletionEligibility,
  getInitials,
  resolveEffectiveTheme,
  splitDisplayName,
} from '../src/domain/profileSettingsHelpers.ts';

const ROOT = process.cwd();

test('1. Main workspace in App.tsx no longer renders ParentWorkspaceBar or StudentParentsBar', () => {
  const appTsx = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
  assert.doesNotMatch(appTsx, /<ParentWorkspaceBar/);
  assert.doesNotMatch(appTsx, /<StudentParentsBar/);
  assert.doesNotMatch(appTsx, /import ParentWorkspaceBar/);
  assert.doesNotMatch(appTsx, /import StudentParentsBar/);
  assert.match(appTsx, /ProfileSettingsWorkspace/);
  assert.match(appTsx, /UserAvatarBadge/);
});

test('2. Global entry points exist in App.tsx, SpaceSelectionScreen.tsx, and SuperAdminConsole.tsx', () => {
  const appTsx = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
  const spaceSel = fs.readFileSync(path.join(ROOT, 'components/SpaceSelectionScreen.tsx'), 'utf8');
  const superAdmin = fs.readFileSync(
    path.join(ROOT, 'components/superadmin/SuperAdminConsole.tsx'),
    'utf8'
  );

  assert.match(appTsx, /openProfileSettings\('personal'/);
  assert.match(spaceSel, /onOpenProfileSettings\('personal'\)/);
  assert.match(superAdmin, /onOpenProfileSettings\?\.\('personal'\)/);
  assert.match(superAdmin, /UserAvatarBadge/);
});

test('3. resolveEffectiveTheme resolves light, dark, and system themes accurately', () => {
  assert.equal(resolveEffectiveTheme('light', true), 'light');
  assert.equal(resolveEffectiveTheme('dark', false), 'dark');
  assert.equal(resolveEffectiveTheme('system', true), 'dark');
  assert.equal(resolveEffectiveTheme('system', false), 'light');
});

test('4. canEditAcademicProfileMetadata respects school read-only vs family/student ownership', () => {
  const schoolChild = {
    id: 'p1',
    firstName: 'Lina',
    lastName: 'Kouyaté',
    managementOwnerType: 'school',
    managementOwnerId: 'sch_1',
    status: 'active',
    createdByUid: 'admin_1',
  };
  assert.equal(
    canEditAcademicProfileMetadata({
      profile: schoolChild,
      uid: 'parent_1',
      familyRole: 'parent_owner',
      studentLinkAccessMode: 'manage',
    }),
    false
  );

  const familyChild = {
    id: 'p2',
    firstName: 'Adam',
    lastName: 'Diallo',
    managementOwnerType: 'family',
    managementOwnerId: 'fam_1',
    status: 'active',
    createdByUid: 'parent_1',
  };
  assert.equal(
    canEditAcademicProfileMetadata({
      profile: familyChild,
      uid: 'parent_1',
      familyRole: 'parent_owner',
    }),
    true
  );
  assert.equal(
    canEditAcademicProfileMetadata({
      profile: familyChild,
      uid: 'parent_2',
      familyRole: 'parent_reader',
    }),
    false
  );

  const autonomousStudent = {
    id: 'p3',
    firstName: 'Maya',
    lastName: 'Benali',
    managementOwnerType: 'student',
    managementOwnerId: 'stu_1',
    status: 'active',
    createdByUid: 'stu_1',
  };
  assert.equal(
    canEditAcademicProfileMetadata({ profile: autonomousStudent, uid: 'stu_1' }),
    true
  );
  assert.equal(
    canEditAcademicProfileMetadata({
      profile: autonomousStudent,
      uid: 'parent_1',
      studentLinkAccessMode: 'read_only',
    }),
    false
  );
  assert.equal(
    canEditAcademicProfileMetadata({
      profile: autonomousStudent,
      uid: 'parent_1',
      studentLinkAccessMode: 'manage',
    }),
    true
  );
});

test('5. getDeletionEligibility protects school, family-owner, and operator retention records', () => {
  assert.deepEqual(
    getDeletionEligibility({
      schoolLinks: [],
      familyLinks: [],
      studentOwnProfiles: [],
      isPlatformOperator: false,
    }),
    { canSelfDelete: true, blockers: [] }
  );

  const blocked = getDeletionEligibility({
    schoolLinks: [{ schoolId: 's1', schoolName: 'Lycée', role: 'teacher' }],
    familyLinks: [{ familyId: 'f1', familyName: 'Famille', role: 'parent_owner' }],
    studentOwnProfiles: [
      {
        id: 'p1',
        firstName: 'A',
        lastName: 'B',
        managementOwnerType: 'school',
        managementOwnerId: 's1',
        status: 'active',
        createdByUid: 'admin',
      },
    ],
    isPlatformOperator: true,
  });
  assert.equal(blocked.canSelfDelete, false);
  assert.deepEqual(blocked.blockers, [
    'platform_operator',
    'school_member',
    'school_student_record',
    'family_owner',
  ]);
});

test('6. Name and initials helpers handle edge cases cleanly', () => {
  assert.equal(getInitials('Amina Sow', 'amina@example.com'), 'AS');
  assert.equal(getInitials('', 'daniel@example.com'), 'DA');
  assert.deepEqual(splitDisplayName('Jean-Luc Moreau'), {
    firstName: 'Jean-Luc',
    lastName: 'Moreau',
  });
  assert.deepEqual(splitDisplayName('Amina'), {
    firstName: 'Amina',
    lastName: '',
  });
});
