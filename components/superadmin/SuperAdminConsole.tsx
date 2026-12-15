import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  Building2,
  FileCheck2,
  GitBranch,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  Moon,
  RefreshCw,
  Settings2,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Ticket,
  Users,
  X,
} from 'lucide-react';
import {
  Invitation,
  InvitationRole,
  InvitationTargetType,
  Language,
  PlatformGlobalConfig,
  SystemAnnouncement,
  Theme,
} from '../../types';
import {
  ensureRootOwnerLock,
  loadPlatformSnapshot,
  PlatformSnapshot,
  recordAuditEvent,
  ResolvedOperatorPrivilege,
} from '../../src/services/superAdminService';
import { translations } from '../../translations';
import SuperAdminDashboard from './SuperAdminDashboard';
import SuperAdminSchoolsView from './SuperAdminSchoolsView';
import SuperAdminUsersView from './SuperAdminUsersView';
import SuperAdminAffiliationsView from './SuperAdminAffiliationsView';
import SuperAdminRolesView from './SuperAdminRolesView';
import SuperAdminConfigView from './SuperAdminConfigView';
import Logo from '../Logo';
import PWAInstallButton from '../PWAInstallButton';
import UserAvatarBadge from '../UserAvatarTrigger';
import { ProfileSettingsCategory } from '../profile-settings/ProfileSettingsWorkspace';
import SuperAdminSupportView from './SuperAdminSupportView';
import SuperAdminAuditView from './SuperAdminAuditView';
import InvitationDashboardPanel from '../InvitationDashboardPanel';
import { issueInvitation, subscribeAllPlatformInvitations } from '../../src/services/trimoService';

export type SuperAdminSection =
  | 'dashboard'
  | 'invitations'
  | 'schools'
  | 'users'
  | 'affiliations'
  | 'roles'
  | 'config'
  | 'support'
  | 'audit';

interface SuperAdminConsoleProps {
  user: User;
  displayName: string;
  privilege: ResolvedOperatorPrivilege;
  language: Language;
  theme: Theme;
  globalConfig: PlatformGlobalConfig;
  announcements: SystemAnnouncement[];
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onExitConsole: () => void;
  onOpenProfileSettings?: (category?: ProfileSettingsCategory) => void;
}

const EMPTY_SNAPSHOT: PlatformSnapshot = {
  accounts: [],
  userDirectory: [],
  schools: [],
  families: [],
  profiles: [],
  familyStudentLinks: [],
  familySchoolLinks: [],
  invitations: [],
  platformAdmins: [],
  supportTickets: [],
  supportSessions: [],
  auditLogs: [],
};

const SuperAdminConsole: React.FC<SuperAdminConsoleProps> = ({
  user,
  displayName,
  privilege,
  language,
  theme,
  globalConfig,
  announcements,
  onToggleLanguage,
  onToggleTheme,
  onExitConsole,
  onOpenProfileSettings,
}) => {
  const t = translations[language];
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<PlatformSnapshot>(EMPTY_SNAPSHOT);
  const [platformInvitations, setPlatformInvitations] = useState<Invitation[]>([]);
  const [loading, setLoading] = useState(true);
  const loginLoggedRef = useRef(false);

  // Admin invitation issuance form state
  const [invTargetType, setInvTargetType] = useState<InvitationTargetType>('school_staff');
  const [invRoleToGrant, setInvRoleToGrant] = useState<InvitationRole>('school_admin');
  const [invOrgId, setInvOrgId] = useState('');
  const [invProfileLabel, setInvProfileLabel] = useState('');
  const [invTargetEmail, setInvTargetEmail] = useState('');
  const [invBusy, setInvBusy] = useState(false);
  const [invError, setInvError] = useState<string | null>(null);

  const navItems = useMemo(() => {
    const canStats =
      privilege.role === 'root_owner' || privilege.permissions.includes('view_statistics');
    const canSchools =
      privilege.role === 'root_owner' ||
      privilege.permissions.includes('view_schools') ||
      privilege.permissions.includes('manage_schools');
    const canUsers =
      privilege.role === 'root_owner' ||
      privilege.permissions.includes('view_users') ||
      privilege.permissions.includes('manage_users');
    const canSupport =
      privilege.role === 'root_owner' ||
      privilege.role === 'platform_support' ||
      privilege.permissions.includes('manage_support');
    const canConfig =
      privilege.role === 'root_owner' ||
      privilege.permissions.includes('manage_global_settings') ||
      privilege.permissions.includes('manage_announcements');

    const items: Array<{
      id: SuperAdminSection;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      visible: boolean;
    }> = [
      { id: 'dashboard', label: t.superAdmin.nav.dashboard, icon: LayoutDashboard, visible: canStats },
      {
        id: 'invitations',
        label: language === 'fr' ? 'Invitations' : 'Invitations',
        icon: Ticket,
        visible: canUsers || canSchools,
      },
      { id: 'schools', label: t.superAdmin.nav.schools, icon: Building2, visible: canSchools },
      { id: 'users', label: t.superAdmin.nav.users, icon: Users, visible: canUsers },
      { id: 'affiliations', label: t.superAdmin.nav.affiliations, icon: GitBranch, visible: canUsers },
      { id: 'roles', label: t.superAdmin.nav.roles, icon: KeyRound, visible: privilege.role === 'root_owner' || canUsers },
      { id: 'config', label: t.superAdmin.nav.config, icon: Settings2, visible: canConfig },
      { id: 'support', label: t.superAdmin.nav.support, icon: LifeBuoy, visible: canSupport },
      { id: 'audit', label: t.superAdmin.nav.audit, icon: FileCheck2, visible: privilege.role === 'root_owner' || canStats || canSupport },
    ];
    return items.filter((i) => i.visible);
  }, [privilege, t, language]);

  const [activeSection, setActiveSection] = useState<SuperAdminSection>(() =>
    privilege.role === 'platform_support' ? 'support' : 'dashboard'
  );

  useEffect(() => {
    if (navItems.length > 0 && !navItems.some((item) => item.id === activeSection)) {
      setActiveSection(navItems[0].id);
    }
  }, [navItems, activeSection]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileNavOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileNavOpen]);

  const refreshData = useCallback(async () => {
    if (!privilege.isOperator) return;
    setLoading(true);
    try {
      const data = await loadPlatformSnapshot(privilege);
      setSnapshot(data);
    } finally {
      setLoading(false);
    }
  }, [privilege]);

  useEffect(() => {
    if (!privilege.isOperator) return;

    const bootstrapAndAudit = async () => {
      try {
        if (privilege.role === 'root_owner' && !privilege.rootLockOwnerUid) {
          await ensureRootOwnerLock(user);
        }
        if (!loginLoggedRef.current) {
          loginLoggedRef.current = true;
          await recordAuditEvent({
            actorUid: user.uid,
            actorRole: privilege.role || 'platform_admin',
            action: 'super_admin_console_login',
            resourceType: 'console',
            resourceId: user.uid,
            result: 'success',
            details: `email=${user.email || 'unknown'}`,
          });
        }
      } catch {
        // Ignore transient audit log error if offline
      }
      await refreshData();
    };

    void bootstrapAndAudit();
    const unsubInvs = subscribeAllPlatformInvitations(setPlatformInvitations);
    return () => {
      unsubInvs();
    };
  }, [privilege, user, refreshData]);

  const handleIssueAdminInvitation = async (e: React.FormEvent) => {
    e.preventDefault();
    setInvBusy(true);
    setInvError(null);
    try {
      const isFamilyInvite = invTargetType === 'family_student' || invTargetType === 'family_parent';
      const isStudentParentInvite = invTargetType === 'student_parent';
      const isSchoolInvite = !isFamilyInvite && !isStudentParentInvite;

      const selectedSchool = isSchoolInvite
        ? snapshot.schools.find((s) => s.id === invOrgId) || snapshot.schools[0]
        : undefined;
      const selectedFamily = isFamilyInvite
        ? snapshot.families.find((f) => f.id === invOrgId) || snapshot.families[0]
        : undefined;
      const autonomousProfiles = snapshot.profiles.filter((p) => p.managementOwnerType === 'student');
      const selectedStudentProfile = isStudentParentInvite
        ? autonomousProfiles.find((p) => p.id === invOrgId) || autonomousProfiles[0]
        : undefined;

      if (isSchoolInvite && !selectedSchool) {
        throw new Error(
          language === 'fr'
            ? 'Aucun établissement disponible pour cette invitation.'
            : 'No school available for this invitation.'
        );
      }
      if (isFamilyInvite && !selectedFamily) {
        throw new Error(
          language === 'fr'
            ? 'Aucune famille disponible pour cette invitation.'
            : 'No family available for this invitation.'
        );
      }
      if (isStudentParentInvite && !selectedStudentProfile) {
        throw new Error(
          language === 'fr'
            ? 'Aucun profil élève autonome disponible pour cette invitation.'
            : 'No autonomous student profile available for this invitation.'
        );
      }

      await issueInvitation({
        uid: user.uid,
        inviterName: displayName || user.email || 'Super Admin TRIMO',
        targetType: invTargetType,
        roleToGrant: invRoleToGrant,
        accessMode:
          invTargetType === 'family_parent'
            ? invRoleToGrant === 'parent_reader'
              ? 'read_only'
              : 'manage'
            : invTargetType === 'student_parent'
              ? 'manage'
              : undefined,
        schoolId: selectedSchool?.id,
        schoolName: selectedSchool?.name,
        familyId: selectedFamily?.id,
        familyName: selectedFamily?.name,
        profileId: selectedStudentProfile?.id,
        profileLabel:
          invProfileLabel.trim() ||
          (selectedStudentProfile
            ? `${selectedStudentProfile.firstName} ${selectedStudentProfile.lastName}`
            : undefined),
        targetEmail: invTargetEmail.trim() || undefined,
        validityHours: globalConfig.invitationValidityHours,
      });
      setInvProfileLabel('');
      setInvTargetEmail('');
    } catch (err: any) {
      setInvError(err?.message || t.errorGeneric);
    } finally {
      setInvBusy(false);
    }
  };

  if (!privilege.isOperator || !privilege.role) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-slate-900 p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-xl bg-rose-500/10 text-rose-400 flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold">{t.superAdmin.accessDeniedTitle}</h1>
          <p className="text-sm text-slate-400">{t.superAdmin.accessDeniedDesc}</p>
          <button
            type="button"
            onClick={onExitConsole}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-semibold"
          >
            <ArrowLeft className="w-4 h-4" />
            {t.superAdmin.backToApp}
          </button>
        </div>
      </div>
    );
  }

  const currentNav = navItems.find((n) => n.id === activeSection);

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      {/* Sovereign 256px Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 max-w-[85vw] shrink-0 bg-slate-900 text-slate-100 border-r border-slate-800 flex flex-col transition-transform duration-200 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-4 sm:px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <Logo variant="white" showWordmark={false} size="sm" />
            <div className="min-w-0">
              <div className="text-xs font-bold tracking-wider text-indigo-400 truncate">
                {t.superAdmin.brandTitle}
              </div>
              <div className="text-[11px] text-slate-400">
                v{globalConfig.platformVersion}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label={language === 'fr' ? 'Fermer le menu' : 'Close menu'}
            className="lg:hidden inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto overscroll-contain">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setMobileNavOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800 space-y-3">
          {/* Mobile-only quick theme/language/PWA controls tucked neatly inside drawer */}
          <div className="sm:hidden flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleLanguage}
              className="flex-1 min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs font-semibold uppercase text-slate-200 hover:bg-slate-800"
            >
              {language === 'fr' ? 'Français' : 'English'}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border border-slate-700 text-slate-200 hover:bg-slate-800"
              aria-label="Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
          <div className="md:hidden">
            <PWAInstallButton language={language} className="w-full justify-center" />
          </div>

          <button
            type="button"
            onClick={() => {
              setMobileNavOpen(false);
              onOpenProfileSettings?.('personal');
            }}
            className="w-full text-left rounded-lg bg-slate-800/70 hover:bg-slate-800 p-2.5 text-xs flex items-center gap-2.5 transition-colors"
            title={t.profileSettings?.title || 'Mon profil et paramètres'}
          >
            <UserAvatarBadge
              displayName={displayName}
              email={user.email}
              photoURL={user.photoURL}
              size="sm"
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="font-semibold text-white truncate">{displayName}</div>
              <div className="text-[11px] text-indigo-300 font-medium truncate">
                {t.superAdmin.roles[privilege.role]}
              </div>
            </div>
          </button>
          <button
            type="button"
            onClick={onExitConsole}
            className="w-full min-h-[40px] flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-slate-700 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            {t.superAdmin.backToApp}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* 3-Zone Header */}
        <header className="h-14 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 sm:px-4 lg:px-6 flex items-center justify-between gap-2 sm:gap-4 shrink-0 sticky top-0 z-20">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Menu"
              className="lg:hidden inline-flex items-center justify-center min-w-[40px] min-h-[40px] rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 sm:gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
              <span className="hidden sm:inline font-semibold text-slate-900 dark:text-slate-100 shrink-0">TRIMO</span>
              <span className="hidden sm:inline">/</span>
              <span className="hidden md:inline shrink-0">Super Admin</span>
              <span className="hidden md:inline">/</span>
              <span className="text-indigo-600 dark:text-indigo-400 font-semibold truncate">
                {currentNav?.label}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden md:inline-flex">
              <PWAInstallButton language={language} compactOnMobile />
            </div>
            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={loading}
              aria-label={t.superAdmin.refreshBtn}
              className="inline-flex items-center justify-center gap-1.5 min-w-[40px] min-h-[40px] sm:min-h-0 px-2.5 sm:px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{t.superAdmin.refreshBtn}</span>
            </button>

            <button
              type="button"
              onClick={onToggleLanguage}
              className="hidden sm:inline-flex px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold uppercase hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              {language}
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className="hidden sm:inline-flex p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
              aria-label="Theme"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {onOpenProfileSettings && (
              <button
                type="button"
                onClick={() => onOpenProfileSettings('personal')}
                className="inline-flex items-center justify-center min-w-[40px] min-h-[40px] p-1 rounded-full hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                title={t.profileSettings?.title || 'Mon profil et paramètres'}
                aria-label={t.profileSettings?.title || 'Mon profil et paramètres'}
              >
                <UserAvatarBadge
                  displayName={displayName}
                  email={user.email}
                  photoURL={user.photoURL}
                  size="sm"
                />
              </button>
            )}
          </div>
        </header>

        {/* Active View Content */}
        <main className="flex-1 p-4 lg:p-6 overflow-y-auto">
          {activeSection === 'dashboard' && (
            <SuperAdminDashboard language={language} snapshot={snapshot} />
          )}
          {activeSection === 'invitations' && (
            <div className="space-y-6">
              {(privilege.role === 'root_owner' ||
                privilege.permissions.includes('manage_users') ||
                privilege.permissions.includes('manage_schools')) && (
                <form
                  onSubmit={(e) => void handleIssueAdminInvitation(e)}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <Ticket className="w-4 h-4 text-indigo-500" />
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {language === 'fr' ? 'Émettre une invitation officielle' : 'Issue Official Invitation'}
                    </h3>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                    <select
                      value={invTargetType}
                      onChange={(e) => {
                        const next = e.target.value as InvitationTargetType;
                        setInvTargetType(next);
                        setInvOrgId('');
                        if (next === 'school_staff') setInvRoleToGrant('school_admin');
                        else if (next === 'school_parent' || next === 'student_parent') {
                          setInvRoleToGrant('parent_affiliated');
                        } else if (next === 'family_parent') {
                          setInvRoleToGrant('co_parent');
                        } else setInvRoleToGrant('student_affiliated');
                      }}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      <option value="school_staff">school_staff</option>
                      <option value="school_parent">school_parent</option>
                      <option value="school_student">school_student</option>
                      <option value="family_parent">family_parent</option>
                      <option value="family_student">family_student</option>
                      <option value="student_parent">student_parent</option>
                    </select>

                    <select
                      value={invRoleToGrant}
                      onChange={(e) => setInvRoleToGrant(e.target.value as InvitationRole)}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    >
                      {invTargetType === 'school_staff' ? (
                        <>
                          <option value="school_admin">school_admin</option>
                          <option value="staff">staff</option>
                          <option value="teacher">teacher</option>
                        </>
                      ) : invTargetType === 'family_parent' ? (
                        <>
                          <option value="co_parent">co_parent</option>
                          <option value="parent_reader">parent_reader</option>
                          <option value="parent_owner">parent_owner</option>
                        </>
                      ) : invTargetType === 'school_parent' || invTargetType === 'student_parent' ? (
                        <option value="parent_affiliated">parent_affiliated</option>
                      ) : (
                        <option value="student_affiliated">student_affiliated</option>
                      )}
                    </select>

                    {invTargetType === 'family_student' || invTargetType === 'family_parent' ? (
                      <select
                        value={invOrgId || snapshot.families[0]?.id || ''}
                        onChange={(e) => setInvOrgId(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        {snapshot.families.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                    ) : invTargetType === 'student_parent' ? (
                      <select
                        value={
                          invOrgId ||
                          snapshot.profiles.find((p) => p.managementOwnerType === 'student')?.id ||
                          ''
                        }
                        onChange={(e) => setInvOrgId(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        {snapshot.profiles
                          .filter((p) => p.managementOwnerType === 'student')
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.firstName} {p.lastName}
                            </option>
                          ))}
                      </select>
                    ) : (
                      <select
                        value={invOrgId || snapshot.schools[0]?.id || ''}
                        onChange={(e) => setInvOrgId(e.target.value)}
                        className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                      >
                        {snapshot.schools.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-sm">
                    <input
                      type="text"
                      value={invProfileLabel}
                      onChange={(e) => setInvProfileLabel(e.target.value)}
                      placeholder={language === 'fr' ? 'Libellé du profil (optionnel)' : 'Profile label (optional)'}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <input
                      type="email"
                      value={invTargetEmail}
                      onChange={(e) => setInvTargetEmail(e.target.value)}
                      placeholder={language === 'fr' ? 'E-mail destinataire (optionnel)' : 'Target email (optional)'}
                      className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                    />
                    <button
                      type="submit"
                      disabled={invBusy}
                      className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-50"
                    >
                      {invBusy
                        ? language === 'fr'
                          ? 'Création...'
                          : 'Creating...'
                        : language === 'fr'
                          ? 'Générer code & lien'
                          : 'Generate code & link'}
                    </button>
                  </div>
                  {invError && <p className="text-xs text-red-600 dark:text-red-400">{invError}</p>}
                </form>
              )}

              <InvitationDashboardPanel
                invitations={platformInvitations.length > 0 ? platformInvitations : snapshot.invitations}
                actorUid={user.uid}
                inviterName={displayName || user.email || 'Super Admin TRIMO'}
                language={language}
                canManage={
                  privilege.role === 'root_owner' ||
                  privilege.permissions.includes('manage_users') ||
                  privilege.permissions.includes('manage_schools')
                }
                validityHours={globalConfig.invitationValidityHours}
                onRefreshOrAction={() => void refreshData()}
                t={t}
              />
            </div>
          )}
          {activeSection === 'schools' && (
            <SuperAdminSchoolsView
              language={language}
              actorUid={user.uid}
              privilege={privilege}
              snapshot={snapshot}
              globalConfig={globalConfig}
              onRefresh={refreshData}
            />
          )}
          {activeSection === 'users' && (
            <SuperAdminUsersView
              language={language}
              actorUid={user.uid}
              privilege={privilege}
              snapshot={snapshot}
              onRefresh={refreshData}
            />
          )}
          {activeSection === 'affiliations' && (
            <SuperAdminAffiliationsView
              language={language}
              actorUid={user.uid}
              privilege={privilege}
              snapshot={snapshot}
              onRefresh={refreshData}
            />
          )}
          {activeSection === 'roles' && (
            <SuperAdminRolesView
              language={language}
              actorUid={user.uid}
              privilege={privilege}
              snapshot={snapshot}
              onRefresh={refreshData}
            />
          )}
          {activeSection === 'config' && (
            <SuperAdminConfigView
              language={language}
              actorUid={user.uid}
              privilege={privilege}
              globalConfig={globalConfig}
              announcements={announcements}
            />
          )}
          {activeSection === 'support' && (
            <SuperAdminSupportView
              language={language}
              actorUid={user.uid}
              actorName={displayName}
              privilege={privilege}
              snapshot={snapshot}
              onRefresh={refreshData}
            />
          )}
          {activeSection === 'audit' && (
            <SuperAdminAuditView language={language} snapshot={snapshot} />
          )}
        </main>
      </div>
    </div>
  );
};

export default SuperAdminConsole;
