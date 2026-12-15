import type {
  AcademicProfile,
  AccountFamilyLink,
  AccountSchoolLink,
  FamilyRole,
  Language,
  ManagementOwnerType,
  SchoolRole,
  Theme,
  ThemePreference,
} from '../../types';

export interface DeletionEligibility {
  canSelfDelete: boolean;
  blockers: Array<
    'platform_operator' | 'school_member' | 'school_student_record' | 'family_owner'
  >;
}

export function resolveEffectiveTheme(
  preference: ThemePreference,
  systemPrefersDark: boolean
): Theme {
  if (preference === 'system') {
    return systemPrefersDark ? 'dark' : 'light';
  }
  return preference === 'dark' ? 'dark' : 'light';
}

export function canEditAcademicProfileMetadata(params: {
  profile: AcademicProfile;
  uid: string;
  familyRole?: FamilyRole | null;
  studentLinkAccessMode?: 'manage' | 'read_only' | null;
}): boolean {
  const { profile, uid, familyRole, studentLinkAccessMode } = params;
  if (profile.managementOwnerType === 'school') {
    return false;
  }
  if (profile.managementOwnerType === 'student') {
    if (profile.managementOwnerId === uid) return true;
    return studentLinkAccessMode === 'manage';
  }
  if (profile.managementOwnerType === 'family') {
    if (studentLinkAccessMode) return studentLinkAccessMode === 'manage';
    return familyRole === 'parent_owner' || familyRole === 'co_parent';
  }
  return false;
}

export function getDeletionEligibility(params: {
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  studentOwnProfiles: AcademicProfile[];
  isPlatformOperator: boolean;
}): DeletionEligibility {
  const blockers: DeletionEligibility['blockers'] = [];
  if (params.isPlatformOperator) {
    blockers.push('platform_operator');
  }
  if (params.schoolLinks.length > 0) {
    blockers.push('school_member');
  }
  if (params.studentOwnProfiles.some((p) => p.managementOwnerType === 'school')) {
    blockers.push('school_student_record');
  }
  if (params.familyLinks.some((f) => f.role === 'parent_owner')) {
    blockers.push('family_owner');
  }
  return {
    canSelfDelete: blockers.length === 0,
    blockers,
  };
}

export function getInitials(name?: string | null, email?: string | null): string {
  const clean = (name || '').trim();
  if (clean) {
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
    }
    return clean.slice(0, 2).toUpperCase();
  }
  const emailLocal = (email || 'TR').split('@')[0];
  return emailLocal.slice(0, 2).toUpperCase();
}

export function splitDisplayName(displayName?: string | null): {
  firstName: string;
  lastName: string;
} {
  const clean = (displayName || '').trim();
  if (!clean) return { firstName: '', lastName: '' };
  const idx = clean.indexOf(' ');
  if (idx === -1) return { firstName: clean, lastName: '' };
  return {
    firstName: clean.slice(0, idx).trim(),
    lastName: clean.slice(idx + 1).trim(),
  };
}

export function formatSchoolRoleLabel(role: SchoolRole, language: Language): string {
  if (role === 'school_admin') {
    return language === 'fr' ? 'Administrateur établissement' : 'School Admin';
  }
  if (role === 'staff') {
    return language === 'fr' ? 'Vie scolaire / Personnel' : 'School Staff';
  }
  return language === 'fr' ? 'Enseignant' : 'Teacher';
}

export function formatFamilyRoleLabel(role: FamilyRole, language: Language): string {
  if (role === 'parent_owner') {
    return language === 'fr' ? 'Parent propriétaire' : 'Primary Parent';
  }
  if (role === 'co_parent') {
    return language === 'fr' ? 'Co-parent (gestion)' : 'Co-parent (manage)';
  }
  return language === 'fr' ? 'Parent lecteur (lecture seule)' : 'Parent reader (read-only)';
}

export function formatOwnerTypeLabel(
  ownerType: ManagementOwnerType,
  language: Language
): string {
  if (ownerType === 'school') {
    return language === 'fr' ? 'Géré par l’établissement' : 'School-managed';
  }
  if (ownerType === 'family') {
    return language === 'fr' ? 'Rattaché à la famille' : 'Family-managed';
  }
  return language === 'fr' ? 'Espace élève autonome' : 'Autonomous student';
}
