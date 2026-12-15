import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountPrivatePii,
  AccountProfile,
  AccountSchoolLink,
  ConsentStatus,
  FamilyStudentLink,
  Language,
  PlatformGlobalConfig,
  SupportSession,
  ThemePreference,
  WorkspaceSpace,
} from '../../types';
import { ResolvedOperatorPrivilege } from '../../src/services/superAdminService';
import { subscribeAccountPrivatePii } from '../../src/services/trimoService';
import Logo from '../Logo';
import PWAInstallButton from '../PWAInstallButton';
import UserAvatarBadge from '../UserAvatarTrigger';
import PersonalInfoSection from './PersonalInfoSection';
import FamilyManagementSection from './FamilyManagementSection';
import StudentAcademicProfileSection from './StudentAcademicProfileSection';
import SchoolProfileAndTeamSection from './SchoolProfileAndTeamSection';
import SpacesAndLinksSection from './SpacesAndLinksSection';
import SecuritySection from './SecuritySection';
import PreferencesSection from './PreferencesSection';
import HelpSupportSection from './HelpSupportSection';
import {
  ArrowLeft,
  Building2,
  GraduationCap,
  HelpCircle,
  Layers,
  Shield,
  Sliders,
  User as UserIcon,
  Users,
} from 'lucide-react';

export type ProfileSettingsCategory =
  | 'personal'
  | 'family'
  | 'student_profile'
  | 'school_org'
  | 'spaces'
  | 'security'
  | 'preferences'
  | 'help';

interface ProfileSettingsWorkspaceProps {
  user: User;
  account: AccountProfile | null;
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  studentLinks: FamilyStudentLink[];
  studentOwnProfiles: AcademicProfile[];
  familyChildProfiles: AcademicProfile[];
  activeChildProfileId: string | null;
  platformPrivilege: ResolvedOperatorPrivilege | null;
  activeBreakGlassSessions: SupportSession[];
  globalConfig: PlatformGlobalConfig;
  language: Language;
  themePreference: ThemePreference;
  consentStatus: ConsentStatus;
  showChronoFlowFab: boolean;
  gradeAlertsEnabled: boolean;
  initialCategory?: ProfileSettingsCategory;
  backLabel: string;
  onBack: () => void;
  onSelectSpace: (space: WorkspaceSpace, schoolId?: string) => void;
  onOpenChildDashboard: (profileId: string) => void;
  onOpenSuperAdmin: () => void;
  onOpenWorkspaceModal: () => void;
  onOpenSupport: () => void;
  onLanguageChange: (lang: Language) => void;
  onThemePreferenceChange: (pref: ThemePreference) => void;
  onConsentChange: (granted: boolean) => void;
  onToggleChronoFlowFab: (enabled: boolean) => void;
  onToggleGradeAlerts: (enabled: boolean) => void;
  t: any;
}

const ProfileSettingsWorkspace: React.FC<ProfileSettingsWorkspaceProps> = ({
  user,
  account,
  schoolLinks,
  familyLinks,
  studentLinks,
  studentOwnProfiles,
  familyChildProfiles,
  activeChildProfileId,
  platformPrivilege,
  activeBreakGlassSessions,
  globalConfig,
  language,
  themePreference,
  consentStatus,
  showChronoFlowFab,
  gradeAlertsEnabled,
  initialCategory = 'personal',
  backLabel,
  onBack,
  onSelectSpace,
  onOpenChildDashboard,
  onOpenSuperAdmin,
  onOpenWorkspaceModal,
  onOpenSupport,
  onLanguageChange,
  onThemePreferenceChange,
  onConsentChange,
  onToggleChronoFlowFab,
  onToggleGradeAlerts,
  t,
}) => {
  const ps = t.profileSettings;
  const [pii, setPii] = useState<AccountPrivatePii | null>(null);
  const [category, setCategory] = useState<ProfileSettingsCategory>(initialCategory);

  useEffect(() => {
    setCategory(initialCategory);
  }, [initialCategory]);

  useEffect(() => {
    if (!user?.uid) return;
    return subscribeAccountPrivatePii(user.uid, setPii);
  }, [user?.uid]);

  const hasFamilySpace = familyLinks.length > 0 || familyChildProfiles.length > 0;
  const hasStudentSpace = studentOwnProfiles.length > 0;
  const hasSchoolSpace = schoolLinks.length > 0;

  const navItems = useMemo(() => {
    const items: Array<{ id: ProfileSettingsCategory; label: string; icon: any }> = [
      { id: 'personal', label: ps.nav.personal, icon: UserIcon },
    ];
    if (hasFamilySpace) {
      items.push({ id: 'family', label: ps.nav.family, icon: Users });
    }
    if (hasStudentSpace) {
      items.push({ id: 'student_profile', label: ps.nav.studentProfile, icon: GraduationCap });
    }
    if (hasSchoolSpace) {
      items.push({ id: 'school_org', label: ps.nav.schoolOrg, icon: Building2 });
    }
    items.push(
      { id: 'spaces', label: ps.nav.spaces, icon: Layers },
      { id: 'security', label: ps.nav.security, icon: Shield },
      { id: 'preferences', label: ps.nav.preferences, icon: Sliders },
      { id: 'help', label: ps.nav.help, icon: HelpCircle }
    );
    return items;
  }, [ps.nav, hasFamilySpace, hasStudentSpace, hasSchoolSpace]);

  useEffect(() => {
    if (!navItems.some((n) => n.id === category)) {
      setCategory('personal');
    }
  }, [navItems, category]);

  const displayName = account?.displayName || user.displayName || user.email || 'TRIMO';

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900 text-slate-800 dark:text-slate-100 flex flex-col">
      {/* Clean 3-Zone Top Header */}
      <header className="bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700/80 sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 min-h-[40px] max-w-[190px] sm:max-w-none rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 min-w-0"
            >
              <ArrowLeft size={14} className="shrink-0" />
              <span className="truncate">{backLabel}</span>
            </button>
            <div className="hidden sm:block shrink-0">
              <Logo className="h-7 w-auto" />
            </div>
          </div>

          <h1 className="hidden md:block text-sm font-bold text-slate-900 dark:text-white truncate">
            {ps.title}
          </h1>

          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden sm:inline-flex">
              <PWAInstallButton t={t} compactOnMobile />
            </div>
            <div className="flex items-center gap-2 sm:pl-2 sm:border-l sm:border-slate-200 sm:dark:border-slate-700">
              <UserAvatarBadge
                displayName={displayName}
                email={user.email}
                photoURL={user.photoURL}
                size="sm"
              />
              <span className="hidden sm:inline text-xs font-semibold text-slate-700 dark:text-slate-200 max-w-[160px] truncate">
                {displayName}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Layout */}
      <div className="flex-1 max-w-7xl w-full mx-auto px-3.5 sm:px-6 lg:px-8 py-5 sm:py-8">
        <div className="mb-5 sm:mb-6">
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {ps.title}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {ps.subtitle}
          </p>
        </div>

        {/* Mobile Category Navigation */}
        <nav
          aria-label={ps.title}
          className="lg:hidden mb-6 -mx-4 px-4 overflow-x-auto flex items-center gap-2 pb-1"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = category === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setCategory(item.id)}
                className={`inline-flex items-center gap-2 px-3.5 py-2 min-h-[44px] rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                }`}
              >
                <Icon size={15} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="flex flex-col lg:flex-row gap-6 lg:gap-8 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-2 space-y-1 sticky top-24">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = category === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setCategory(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 min-h-[44px] rounded-xl text-sm font-semibold transition-colors text-left ${
                    active
                      ? 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/50'
                  }`}
                >
                  <Icon size={17} className="shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </aside>

          {/* Active Category Panel */}
          <section className="flex-1 min-w-0 w-full">
            {category === 'personal' && (
              <PersonalInfoSection
                user={user}
                account={account}
                pii={pii}
                schoolLinks={schoolLinks}
                familyLinks={familyLinks}
                studentOwnProfiles={studentOwnProfiles}
                platformPrivilege={platformPrivilege}
                language={language}
                t={t}
              />
            )}

            {category === 'family' && hasFamilySpace && (
              <FamilyManagementSection
                user={user}
                familyLinks={familyLinks}
                childProfiles={familyChildProfiles}
                activeChildProfileId={activeChildProfileId}
                studentLinks={studentLinks}
                language={language}
                onOpenChildDashboard={onOpenChildDashboard}
                t={t}
              />
            )}

            {category === 'student_profile' && hasStudentSpace && (
              <StudentAcademicProfileSection
                user={user}
                studentProfiles={studentOwnProfiles}
                language={language}
                t={t}
              />
            )}

            {category === 'school_org' && hasSchoolSpace && (
              <SchoolProfileAndTeamSection
                user={user}
                schoolLinks={schoolLinks}
                language={language}
                onOpenSchoolSpace={(schoolId) => onSelectSpace('school', schoolId)}
                t={t}
              />
            )}

            {category === 'spaces' && (
              <SpacesAndLinksSection
                schoolLinks={schoolLinks}
                familyLinks={familyLinks}
                studentOwnProfiles={studentOwnProfiles}
                familyChildProfiles={familyChildProfiles}
                platformPrivilege={platformPrivilege}
                language={language}
                onSelectSpace={onSelectSpace}
                onOpenSuperAdmin={onOpenSuperAdmin}
                onOpenWorkspaceModal={onOpenWorkspaceModal}
                t={t}
              />
            )}

            {category === 'security' && (
              <SecuritySection
                user={user}
                schoolLinks={schoolLinks}
                familyLinks={familyLinks}
                studentOwnProfiles={studentOwnProfiles}
                isPlatformOperator={Boolean(platformPrivilege?.isOperator)}
                activeBreakGlassSessions={activeBreakGlassSessions}
                language={language}
                t={t}
              />
            )}

            {category === 'preferences' && (
              <PreferencesSection
                language={language}
                themePreference={themePreference}
                consentStatus={consentStatus}
                showChronoFlowFab={showChronoFlowFab}
                gradeAlertsEnabled={gradeAlertsEnabled}
                onLanguageChange={onLanguageChange}
                onThemePreferenceChange={onThemePreferenceChange}
                onConsentChange={onConsentChange}
                onToggleChronoFlowFab={onToggleChronoFlowFab}
                onToggleGradeAlerts={onToggleGradeAlerts}
                t={t}
              />
            )}

            {category === 'help' && (
              <HelpSupportSection
                language={language}
                globalConfig={globalConfig}
                onOpenSupport={onOpenSupport}
                t={t}
              />
            )}
          </section>
        </div>
      </div>
    </div>
  );
};

export default ProfileSettingsWorkspace;
