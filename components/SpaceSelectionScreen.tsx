import React, { useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountProfile,
  AccountSchoolLink,
  Language,
  PlatformGlobalConfig,
  PlatformNotification,
  Theme,
  WorkspaceSpace,
} from '../types';
import { ResolvedOperatorPrivilege } from '../src/services/superAdminService';
import { canAccountClaimInvitation } from '../src/domain/securityHelpers';
import Logo from './Logo';
import OnboardingWorkspaceModal from './OnboardingWorkspaceModal';
import PWAInstallButton from './PWAInstallButton';
import PWAInstallBanner from './PWAInstallBanner';
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  GraduationCap,
  LifeBuoy,
  LogOut,
  MailCheck,
  Moon,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
} from 'lucide-react';

interface SpaceSelectionScreenProps {
  user: User;
  account: AccountProfile | null;
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  studentOwnProfiles: AcademicProfile[];
  familyChildProfiles: AcademicProfile[];
  autonomousStudentProfile: AcademicProfile | null;
  platformPrivilege: ResolvedOperatorPrivilege | null;
  notifications: PlatformNotification[];
  globalConfig: PlatformGlobalConfig;
  language: Language;
  theme: Theme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  onSelectSpace: (space: WorkspaceSpace, schoolId?: string) => void;
  onWorkspaceCreated: (result: {
    space: WorkspaceSpace;
    profileId?: string;
    schoolId?: string;
  }) => Promise<void> | void;
  onRefreshAccess: () => Promise<number>;
  onOpenSuperAdmin: () => void;
  onOpenSupport: () => void;
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
  t: any;
}

const SpaceSelectionScreen: React.FC<SpaceSelectionScreenProps> = ({
  user,
  account,
  schoolLinks,
  familyLinks,
  studentOwnProfiles,
  familyChildProfiles,
  autonomousStudentProfile,
  platformPrivilege,
  notifications,
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onSelectSpace,
  onWorkspaceCreated,
  onRefreshAccess,
  onOpenSuperAdmin,
  onOpenSupport,
  onMarkNotificationRead,
  onSignOut,
  t,
}) => {
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createModalChoice, setCreateModalChoice] = useState<
    'menu' | 'student' | 'family' | 'school' | null
  >(null);
  const [showNotifs, setShowNotifs] = useState(false);

  const eligibility = canAccountClaimInvitation({
    accountStatus: account?.accountStatus,
  });

  const translateInviteError = (codeOrMsg?: string | null): string => {
    if (!codeOrMsg) return t.errorGeneric;
    if (t.inviteErrors && t.inviteErrors[codeOrMsg]) {
      return t.inviteErrors[codeOrMsg];
    }
    return codeOrMsg;
  };

  const handleRefreshAccess = async () => {
    setRefreshing(true);
    setErrorMsg(null);
    setRefreshFeedback(null);
    try {
      const count = await onRefreshAccess();
      setRefreshFeedback(
        count > 0
          ? typeof t.refreshAccessFoundNotice === 'function'
            ? t.refreshAccessFoundNotice(count)
            : `${count} espace(s) activé(s).`
          : t.refreshAccessNoneNotice ||
              (language === 'fr'
                ? 'Aucun nouvel accès en attente pour cette adresse e-mail.'
                : 'No pending shared workspaces found for this email.')
      );
    } catch (err: any) {
      setErrorMsg(translateInviteError(err?.message));
    } finally {
      setRefreshing(false);
    }
  };

  const formatSchoolRole = (role: string): string => {
    if (role === 'school_admin') return language === 'fr' ? 'Administrateur établissement' : 'School Admin';
    if (role === 'staff') return language === 'fr' ? 'Personnel administratif' : 'School Staff';
    return language === 'fr' ? 'Enseignant' : 'Teacher';
  };

  const hasStudentSpace = studentOwnProfiles.length > 0;
  const hasFamilySpace = familyLinks.length > 0 || familyChildProfiles.length > 0;
  const hasSchoolSpace = schoolLinks.length > 0;
  const hasAdminSpace = Boolean(platformPrivilege?.isOperator);
  const totalAccessibleSpaces =
    (hasStudentSpace ? 1 : 0) +
    (hasFamilySpace ? 1 : 0) +
    schoolLinks.length +
    (hasAdminSpace ? 1 : 0);

  const unreadNotifCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Logo className="h-8 w-auto text-blue-700 dark:text-blue-400 shrink-0" />
            <div className="hidden sm:block text-xs text-slate-500 dark:text-slate-400 border-l border-slate-200 dark:border-slate-700 pl-3 min-w-0">
              <p className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[200px] md:max-w-[260px]">
                {account?.displayName || user.displayName || user.email}
              </p>
              <p className="font-mono text-[11px] truncate max-w-[200px] md:max-w-[260px]">{user.email}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton t={t} compactOnMobile />
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowNotifs((v) => !v)}
                className="relative p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label="Notifications"
              >
                <Bell size={18} />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {unreadNotifCount}
                  </span>
                )}
              </button>
              {showNotifs && (
                <div className="absolute right-0 mt-2 w-80 max-w-[90vw] bg-white dark:bg-slate-800 rounded-xl shadow-xl border dark:border-slate-700 p-3 z-40 space-y-2">
                  <div className="flex items-center justify-between border-b dark:border-slate-700 pb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Notifications
                    </span>
                    <button type="button" onClick={() => setShowNotifs(false)}>
                      <X size={14} />
                    </button>
                  </div>
                  {notifications.length === 0 ? (
                    <p className="text-xs text-slate-500 py-3 text-center">
                      {language === 'fr' ? 'Aucune notification.' : 'No notifications.'}
                    </p>
                  ) : (
                    <div className="max-h-64 overflow-y-auto space-y-2">
                      {notifications.slice(0, 8).map((n) => (
                        <div
                          key={n.id}
                          onClick={() => {
                            if (!n.read) onMarkNotificationRead(n.id);
                          }}
                          className={`p-2.5 rounded-lg border text-xs cursor-pointer ${
                            n.read
                              ? 'border-slate-200 dark:border-slate-700 opacity-75'
                              : 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/70 dark:bg-indigo-950/30'
                          }`}
                        >
                          <p className="font-bold">{n.title}</p>
                          <p className="text-slate-600 dark:text-slate-300 mt-0.5">{n.body}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={onOpenSupport}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              title={t.supportButton}
            >
              <LifeBuoy size={18} />
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label={t.theme}
            >
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>

            <button
              type="button"
              onClick={onToggleLanguage}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold"
            >
              {language === 'fr' ? 'FR' : 'EN'}
            </button>

            <button
              type="button"
              onClick={onSignOut}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">{t.signOut}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Title */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              {t.chooseSpaceTitle}
            </h1>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-400 max-w-2xl">
              {t.chooseSpaceSubtitle}
            </p>
          </div>
          {totalAccessibleSpaces > 0 && (
            <button
              type="button"
              onClick={() => setCreateModalChoice('menu')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 shrink-0 self-start sm:self-auto"
            >
              <Plus size={16} />
              {t.createNewSpaceBtn}
            </button>
          )}
        </div>

        <PWAInstallBanner t={t} />

        {/* Accessible Spaces Cards */}
        <section aria-label={t.chooseSpaceTitle}>
          {totalAccessibleSpaces > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* Student Space Card */}
              {hasStudentSpace && (
                <button
                  type="button"
                  onClick={() => onSelectSpace('student')}
                  className="text-left group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-blue-500 dark:hover:border-blue-500 rounded-2xl p-5 shadow-sm transition-all flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="w-11 h-11 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                        <GraduationCap size={22} />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {studentOwnProfiles[0]?.managementOwnerType === 'student'
                          ? t.statusActive
                          : language === 'fr'
                            ? 'Actif · Lecture seule'
                            : 'Active · Read-only'}
                      </span>
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
                        {t.myStudentSpace}
                      </h2>
                      <dl className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex justify-between gap-2">
                          <dt className="font-medium text-slate-500">{t.spaceCardProfileTypeLabel} :</dt>
                          <dd className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                            {studentOwnProfiles[0]?.firstName} {studentOwnProfiles[0]?.lastName}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="font-medium text-slate-500">{t.spaceCardOrgLabel} :</dt>
                          <dd className="text-right">
                            {studentOwnProfiles[0]?.managementOwnerType === 'school'
                              ? studentOwnProfiles[0]?.schoolId || t.spaceSchool
                              : studentOwnProfiles[0]?.managementOwnerType === 'family'
                                ? t.spaceFamily
                                : language === 'fr'
                                  ? 'Espace autonome'
                                  : 'Autonomous'}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-bold text-blue-600 dark:text-blue-400">
                    <span>{t.openSpaceBtn}</span>
                    <ArrowRight size={15} className="group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              )}

              {/* Parent / Family Space Card */}
              {hasFamilySpace && (
                <button
                  type="button"
                  onClick={() => onSelectSpace('family')}
                  className="text-left group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 dark:hover:border-emerald-500 rounded-2xl p-5 shadow-sm transition-all flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                        <Users size={22} />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                        {t.statusActive}
                      </span>
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                        {t.myParentSpace}
                      </h2>
                      <dl className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                        <div className="flex justify-between gap-2">
                          <dt className="font-medium text-slate-500">{t.spaceCardProfileTypeLabel} :</dt>
                          <dd className="font-semibold text-slate-800 dark:text-slate-200 text-right">
                            Parent ({familyChildProfiles.length}{' '}
                            {language === 'fr' ? 'profil(s) enfant' : 'child profile(s)'})
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="font-medium text-slate-500">{t.spaceCardOrgLabel} :</dt>
                          <dd className="text-right">
                            {familyLinks.length > 1
                              ? `${familyLinks[0].familyName} (+${familyLinks.length - 1})`
                              : familyLinks[0]?.familyName ||
                                (language === 'fr' ? 'Suivi familial' : 'Family tracking')}
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    <span>{t.openSpaceBtn}</span>
                    <ArrowRight size={15} className="group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              )}

              {/* School Space Cards (one per affiliated school) */}
              {hasSchoolSpace &&
                schoolLinks.map((link) => (
                  <button
                    key={link.schoolId}
                    type="button"
                    onClick={() => onSelectSpace('school', link.schoolId)}
                    className="text-left group bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-indigo-500 dark:hover:border-indigo-500 rounded-2xl p-5 shadow-sm transition-all flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                          <Building2 size={22} />
                        </div>
                        <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          {t.statusActive}
                        </span>
                      </div>
                      <div>
                        <h2 className="text-lg font-bold text-slate-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors">
                          {t.mySchoolSpace}
                        </h2>
                        <dl className="mt-2 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                          <div className="flex justify-between gap-2">
                            <dt className="font-medium text-slate-500">{t.spaceCardOrgLabel} :</dt>
                            <dd className="font-semibold text-slate-800 dark:text-slate-200 text-right truncate max-w-[170px]">
                              {link.schoolName}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="font-medium text-slate-500">{t.spaceCardProfileTypeLabel} :</dt>
                            <dd className="text-right">{formatSchoolRole(link.role)}</dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-slate-100 dark:border-slate-800 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                      <span>{t.openSpaceBtn}</span>
                      <ArrowRight size={15} className="group-hover:translate-x-0.5 transition-transform" />
                    </div>
                  </button>
                ))}

              {/* Super Admin Space Card */}
              {hasAdminSpace && platformPrivilege && (
                <button
                  type="button"
                  onClick={onOpenSuperAdmin}
                  className="text-left group bg-slate-900 dark:bg-slate-900 border border-indigo-500/40 hover:border-indigo-400 rounded-2xl p-5 shadow-md transition-all flex flex-col justify-between gap-4 text-white"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="w-11 h-11 rounded-xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center">
                        <ShieldCheck size={22} />
                      </div>
                      <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                        {t.statusActive}
                      </span>
                    </div>
                    <div>
                      <h2 className="text-lg font-bold text-white group-hover:text-indigo-300 transition-colors">
                        {t.myAdminSpace}
                      </h2>
                      <dl className="mt-2 space-y-1 text-xs text-slate-300">
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">{t.spaceCardProfileTypeLabel} :</dt>
                          <dd className="font-semibold text-right">
                            {t.superAdmin.roles[platformPrivilege.role] || platformPrivilege.role}
                          </dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-slate-400">{t.spaceCardOrgLabel} :</dt>
                          <dd className="text-right">TRIMO Plateforme</dd>
                        </div>
                      </dl>
                    </div>
                  </div>
                  <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs font-bold text-indigo-300">
                    <span>{t.openSpaceBtn}</span>
                    <ArrowRight size={15} className="group-hover:translate-x-0.5 transition-transform" />
                  </div>
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-5">
              <div className="space-y-1">
                <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
                  {t.noSpacesYetTitle}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
                  {t.noSpacesYetDesc}
                </p>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => setCreateModalChoice('student')}
                  className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 transition-colors bg-slate-50/70 dark:bg-slate-800/60 flex flex-col justify-between gap-3"
                >
                  <div>
                    <GraduationCap size={24} className="text-blue-600 dark:text-blue-400 mb-3" />
                    <h3 className="font-bold text-slate-900 dark:text-white">{t.roleStudentTitle}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.roleStudentDesc}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-blue-400">
                    {t.createSpaceButton} <ArrowRight size={14} />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCreateModalChoice('family')}
                  className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-emerald-500 dark:hover:border-emerald-400 transition-colors bg-slate-50/70 dark:bg-slate-800/60 flex flex-col justify-between gap-3"
                >
                  <div>
                    <Users size={24} className="text-emerald-600 dark:text-emerald-400 mb-3" />
                    <h3 className="font-bold text-slate-900 dark:text-white">{t.roleParentTitle}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.roleParentDesc}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-600 dark:text-emerald-400">
                    {t.createSpaceButton} <ArrowRight size={14} />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => setCreateModalChoice('school')}
                  className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-indigo-500 dark:hover:border-indigo-400 transition-colors bg-slate-50/70 dark:bg-slate-800/60 flex flex-col justify-between gap-3"
                >
                  <div>
                    <Building2 size={24} className="text-indigo-600 dark:text-indigo-400 mb-3" />
                    <h3 className="font-bold text-slate-900 dark:text-white">{t.roleSchoolTitle}</h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.roleSchoolDesc}</p>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 dark:text-indigo-400">
                    {t.createSpaceButton} <ArrowRight size={14} />
                  </span>
                </button>
              </div>
            </div>
          )}
        </section>

        {/* ACCÈS PARTAGÉS SANS CODE NI LIEN */}
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-7 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                <MailCheck size={22} />
              </div>
              <div>
                <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                  {t.joinInviteTitle}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-2xl">
                  {t.joinInviteDesc}
                </p>
                {user.email && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                    {language === 'fr' ? 'Adresse active :' : 'Active email:'}{' '}
                    <span className="font-mono font-semibold text-slate-700 dark:text-slate-200">
                      {user.email}
                    </span>
                  </p>
                )}
              </div>
            </div>

            {eligibility.allowed && (
              <button
                type="button"
                onClick={() => void handleRefreshAccess()}
                disabled={refreshing}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-xs sm:text-sm font-bold hover:bg-slate-800 dark:hover:bg-indigo-700 disabled:opacity-50 shrink-0 self-start sm:self-center"
              >
                <RefreshCw size={15} className={refreshing ? 'animate-spin' : ''} />
                {refreshing
                  ? t.refreshingAccessBtn || t.verifyingInviteBtn
                  : t.refreshAccessBtn || t.verifyInviteBtn}
              </button>
            )}
          </div>

          {!eligibility.allowed && (
            <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <p className="font-bold">{translateInviteError(eligibility.reasonCode)}</p>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 flex items-start gap-2.5 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
              <ShieldAlert size={16} className="shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {refreshFeedback && (
            <div className="p-3.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 flex items-start gap-2.5 text-xs sm:text-sm text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
              <span>{refreshFeedback}</span>
            </div>
          )}
        </section>
      </main>

      {createModalChoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-3xl">
            <OnboardingWorkspaceModal
              user={user}
              autonomousProfile={autonomousStudentProfile}
              account={account}
              initialChoice={createModalChoice}
              hideInviteOption={true}
              canClose={true}
              onClose={() => setCreateModalChoice(null)}
              onCompleted={async (res) => {
                setCreateModalChoice(null);
                await onWorkspaceCreated(res);
              }}
              t={t}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default SpaceSelectionScreen;
