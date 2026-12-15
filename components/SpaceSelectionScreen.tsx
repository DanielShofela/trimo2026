import React, { useEffect, useRef, useState } from 'react';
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
import Logo from './Logo';
import NotificationBellMenu from './NotificationBellMenu';
import OnboardingWorkspaceModal from './OnboardingWorkspaceModal';
import PWAInstallButton from './PWAInstallButton';
import PWAInstallBanner from './PWAInstallBanner';
import UserAvatarBadge from './UserAvatarTrigger';
import { ProfileSettingsCategory } from './profile-settings/ProfileSettingsWorkspace';
import {
  ArrowRight,
  Building2,
  GraduationCap,
  LifeBuoy,
  LogOut,
  Moon,
  MoreVertical,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  Users,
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
  onOpenSuperAdmin: () => void;
  onOpenProfileSettings: (category?: ProfileSettingsCategory) => void;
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
  onOpenSuperAdmin,
  onOpenProfileSettings,
  onOpenSupport,
  onMarkNotificationRead,
  onSignOut,
  t,
}) => {
  const [createModalChoice, setCreateModalChoice] = useState<
    'menu' | 'student' | 'family' | 'school' | null
  >(null);
  const [showNotifs, setShowNotifs] = useState(false);
  const [showOverflowMenu, setShowOverflowMenu] = useState(false);
  const overflowMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!showOverflowMenu) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowOverflowMenu(false);
    };
    const handlePointerDown = (e: MouseEvent | TouchEvent) => {
      if (overflowMenuRef.current && !overflowMenuRef.current.contains(e.target as Node)) {
        setShowOverflowMenu(false);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [showOverflowMenu]);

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

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-3.5 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: TRIMO Logo */}
          <div className="flex items-center min-w-0 shrink-0">
            <Logo size="sm" className="sm:hidden" />
            <Logo className="hidden sm:inline-flex h-8 w-auto text-blue-700 dark:text-blue-400" />
          </div>

          {/* Right: Smartly grouped actions — Notifications, Profile always accessible, secondary controls on md+ or overflow on mobile */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="hidden sm:inline-flex">
              <PWAInstallButton t={t} compactOnMobile />
            </div>

            <NotificationBellMenu
              notifications={notifications}
              language={language}
              isOpen={showNotifs}
              onToggle={() => {
                setShowNotifs((v) => !v);
                setShowOverflowMenu(false);
              }}
              onClose={() => setShowNotifs(false)}
              onMarkRead={onMarkNotificationRead}
            />

            {/* Profile Button — always visible & accessible on mobile & desktop */}
            <button
              type="button"
              onClick={() => {
                setShowNotifs(false);
                setShowOverflowMenu(false);
                onOpenProfileSettings('personal');
              }}
              className="inline-flex items-center gap-2 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-[40px] p-1 sm:px-2 sm:py-1 rounded-xl md:border md:border-slate-200 md:dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors text-left"
              title={t.profileSettings?.title || 'Mon profil et paramètres'}
              aria-label={t.profileSettings?.title || 'Mon profil et paramètres'}
            >
              <UserAvatarBadge
                displayName={account?.displayName || user.displayName}
                email={user.email}
                photoURL={user.photoURL}
                size="sm"
              />
              <div className="hidden md:block text-xs text-slate-500 dark:text-slate-400 min-w-0">
                <p className="font-semibold text-slate-800 dark:text-slate-200 truncate max-w-[140px] lg:max-w-[200px]">
                  {account?.displayName || user.displayName || user.email}
                </p>
                <p className="text-[11px] text-blue-600 dark:text-blue-400 font-medium truncate">
                  {t.profileSettings?.title || 'Mon profil et paramètres'}
                </p>
              </div>
            </button>

            {/* Inline Desktop Utilities (md+) */}
            <div className="hidden md:flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onOpenSupport}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                title={t.supportButton}
                aria-label={t.supportButton}
              >
                <LifeBuoy size={18} />
              </button>

              <button
                type="button"
                onClick={onToggleTheme}
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                aria-label={t.theme}
                title={t.theme}
              >
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              </button>

              <button
                type="button"
                onClick={onToggleLanguage}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800"
                aria-label={t.language}
              >
                {language === 'fr' ? 'FR' : 'EN'}
              </button>

              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30"
              >
                <LogOut size={14} />
                <span>{t.signOut}</span>
              </button>
            </div>

            {/* Secondary Actions Overflow Menu on Mobile / Small Tablets (< md) */}
            <div ref={overflowMenuRef} className="relative md:hidden shrink-0">
              <button
                type="button"
                onClick={() => {
                  setShowOverflowMenu((v) => !v);
                  setShowNotifs(false);
                }}
                className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                aria-label={language === 'fr' ? 'Plus d’actions' : 'More actions'}
                aria-expanded={showOverflowMenu}
                aria-haspopup="menu"
              >
                <MoreVertical size={18} />
              </button>

              {showOverflowMenu && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] overflow-y-auto overscroll-contain bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-2.5 z-40 space-y-1.5"
                >
                  <div className="px-2.5 py-2 border-b border-slate-200 dark:border-slate-700">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {account?.displayName || user.displayName || user.email}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {user.email}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onOpenProfileSettings('personal');
                    }}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2.5 text-left"
                  >
                    <Settings size={15} className="text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="truncate">{t.profileSettings?.title || 'Mon profil et paramètres'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setShowOverflowMenu(false);
                      onOpenSupport();
                    }}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center gap-2.5 text-left"
                  >
                    <LifeBuoy size={15} className="text-indigo-500 shrink-0" />
                    <span>{t.supportButton}</span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleTheme}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center justify-between gap-2 text-left"
                  >
                    <span className="inline-flex items-center gap-2.5">
                      {theme === 'dark' ? (
                        <Sun size={15} className="text-amber-500 shrink-0" />
                      ) : (
                        <Moon size={15} className="text-slate-500 shrink-0" />
                      )}
                      <span>{t.theme}</span>
                    </span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700">
                      {theme === 'dark' ? t.darkTheme : t.lightTheme}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onToggleLanguage}
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700/70 flex items-center justify-between gap-2 text-left"
                  >
                    <span>{t.language}</span>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-700">
                      {language === 'fr' ? 'FR' : 'EN'}
                    </span>
                  </button>

                  <div className="sm:hidden">
                    <PWAInstallButton t={t} className="w-full justify-center min-h-[42px]" />
                  </div>

                  <div className="pt-1 border-t border-slate-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => {
                        setShowOverflowMenu(false);
                        onSignOut();
                      }}
                      className="w-full min-h-[42px] px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center gap-2.5 text-left"
                    >
                      <LogOut size={15} className="shrink-0" />
                      <span>{t.signOut}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-3.5 sm:px-6 py-6 sm:py-8 space-y-6 sm:space-y-8">
        {/* Title */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <h1 className="text-xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white break-words">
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
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs sm:text-sm font-bold hover:bg-blue-700 shrink-0 w-full sm:w-auto"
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
      </main>

      {createModalChoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
          <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl">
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
