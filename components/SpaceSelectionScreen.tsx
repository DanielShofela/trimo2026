import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountProfile,
  AccountSchoolLink,
  InvitationPreview,
  InvitationTargetType,
  Language,
  PlatformGlobalConfig,
  PlatformNotification,
  Theme,
  WorkspaceSpace,
} from '../types';
import { ResolvedOperatorPrivilege } from '../src/services/superAdminService';
import {
  claimInvitationByCodeOrToken,
  verifyInvitationPreview,
} from '../src/services/trimoService';
import { canAccountClaimInvitation } from '../src/domain/securityHelpers';
import Logo from './Logo';
import OnboardingWorkspaceModal from './OnboardingWorkspaceModal';
import {
  ArrowRight,
  Bell,
  Building2,
  CheckCircle2,
  GraduationCap,
  KeyRound,
  LifeBuoy,
  LogOut,
  Moon,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Ticket,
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
  pendingInviteToken: string | null;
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
  onOpenSupport: () => void;
  onMarkNotificationRead: (id: string) => void;
  onSignOut: () => void;
  onClearPendingToken: () => void;
  onInvitationClaimed: (res: {
    targetType: InvitationTargetType;
    profileId?: string;
    schoolId?: string;
    familyId?: string;
  }) => Promise<void>;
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
  pendingInviteToken,
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  onSelectSpace,
  onWorkspaceCreated,
  onOpenSuperAdmin,
  onOpenSupport,
  onMarkNotificationRead,
  onSignOut,
  onClearPendingToken,
  onInvitationClaimed,
  t,
}) => {
  const [inviteCode, setInviteCode] = useState('');
  const [activeToken, setActiveToken] = useState<string | null>(pendingInviteToken);
  const [verifying, setVerifying] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [preview, setPreview] = useState<InvitationPreview | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [createModalChoice, setCreateModalChoice] = useState<
    'menu' | 'student' | 'family' | 'school' | null
  >(null);
  const [claimedResult, setClaimedResult] = useState<{
    targetType: InvitationTargetType;
    profileId?: string;
    schoolId?: string;
    familyId?: string;
    organizationName: string;
  } | null>(null);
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

  // Auto-verify direct invitation link token after authentication
  useEffect(() => {
    if (!pendingInviteToken) return;
    setActiveToken(pendingInviteToken);
    let cancelled = false;
    setVerifying(true);
    setErrorMsg(null);
    setPreview(null);
    verifyInvitationPreview(
      user,
      { token: pendingInviteToken },
      { account }
    )
      .then((res) => {
        if (!cancelled) setPreview(res);
      })
      .catch((err: any) => {
        if (!cancelled) setErrorMsg(translateInviteError(err?.message));
      })
      .finally(() => {
        if (!cancelled) setVerifying(false);
      });
    return () => {
      cancelled = true;
    };
  }, [pendingInviteToken, user.uid, account?.accountStatus]);

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inviteCode.trim();
    if (!trimmed) return;
    setActiveToken(null);
    setVerifying(true);
    setErrorMsg(null);
    setPreview(null);
    setClaimedResult(null);
    try {
      const res = await verifyInvitationPreview(
        user,
        { code: trimmed },
        { account }
      );
      setPreview(res);
    } catch (err: any) {
      setErrorMsg(translateInviteError(err?.message));
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmJoin = async () => {
    if (!preview) return;
    setClaiming(true);
    setErrorMsg(null);
    try {
      const claimInput = activeToken ? { token: activeToken } : { code: inviteCode.trim() };
      const res = await claimInvitationByCodeOrToken(
        user,
        claimInput,
        autonomousStudentProfile,
        { account }
      );
      await onInvitationClaimed(res);
      setClaimedResult({
        ...res,
        organizationName: preview.organizationName,
      });
      setPreview(null);
      setInviteCode('');
      setActiveToken(null);
      onClearPendingToken();
    } catch (err: any) {
      setErrorMsg(translateInviteError(err?.message));
    } finally {
      setClaiming(false);
    }
  };

  const formatTargetTypeLabel = (targetType: InvitationTargetType): string => {
    switch (targetType) {
      case 'school_parent':
        return t.myParentSpace;
      case 'family_parent':
        return t.inviteTargetFamilyParent || t.myParentSpace;
      case 'student_parent':
        return t.inviteTargetStudentParent || t.myParentSpace;
      case 'school_staff':
        return t.mySchoolSpace;
      case 'school_student':
      case 'family_student':
        return t.myStudentSpace;
      default:
        return targetType;
    }
  };

  const formatInviteRoleAccessLabel = (item: InvitationPreview): string | null => {
    if (item.targetType === 'family_parent') {
      if (item.roleToGrant === 'parent_owner') return t.familyRoleOwner;
      if (item.roleToGrant === 'parent_reader') return t.familyRoleReader;
      return t.familyRoleCoParent;
    }
    if (item.targetType === 'student_parent') {
      return item.accessMode === 'read_only' ? t.accessModeReadOnlyOption : t.accessModeManageOption;
    }
    if (item.targetType === 'school_parent') {
      return t.accessModeReadOnlyOption;
    }
    if (item.targetType === 'school_staff') {
      return formatSchoolRole(item.roleToGrant);
    }
    return null;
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

        {/* Success banner after claiming an invitation */}
        {claimedResult && (
          <div className="p-5 rounded-2xl border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="font-bold text-emerald-950 dark:text-emerald-100">
                  {t.inviteClaimedSuccessTitle}
                </h2>
                <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                  {t.inviteClaimedSuccessDesc} ({claimedResult.organizationName})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                if (claimedResult.targetType === 'school_staff') {
                  onSelectSpace('school', claimedResult.schoolId);
                } else if (
                  claimedResult.targetType === 'school_parent' ||
                  claimedResult.targetType === 'family_parent' ||
                  claimedResult.targetType === 'student_parent'
                ) {
                  onSelectSpace('family');
                } else {
                  onSelectSpace('student');
                }
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 shrink-0"
            >
              {t.openNewSpaceBtn}
              <ArrowRight size={15} />
            </button>
          </div>
        )}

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

        {/* REJOINDRE UN ESPACE AVEC UN CODE D'INVITATION */}
        <section className="bg-white dark:bg-slate-900 border-2 border-indigo-200 dark:border-indigo-900/70 rounded-2xl p-6 sm:p-7 shadow-sm space-y-5">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <Ticket size={22} />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white">
                {t.joinInviteTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 mt-1 max-w-3xl">
                {t.joinInviteDesc}
              </p>
            </div>
          </div>

          {!eligibility.allowed ? (
            <div className="p-4 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 flex items-start gap-3 text-xs sm:text-sm text-amber-900 dark:text-amber-200">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">
                  {translateInviteError(eligibility.reasonCode)}
                </p>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleVerifyCode} className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <KeyRound size={16} className="absolute left-3.5 top-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => {
                      setInviteCode(e.target.value);
                      setActiveToken(null);
                      setPreview(null);
                      setErrorMsg(null);
                    }}
                    placeholder={t.inviteCodePlaceholder}
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono uppercase focus:ring-2 focus:ring-indigo-500 outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={verifying || claiming || !inviteCode.trim()}
                  className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white text-sm font-bold hover:bg-slate-800 dark:hover:bg-indigo-700 disabled:opacity-50 shrink-0"
                >
                  {verifying ? t.verifyingInviteBtn : t.verifyInviteBtn}
                </button>
              </form>

              {errorMsg && (
                <div className="p-3.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 flex items-start gap-2.5 text-xs sm:text-sm text-rose-700 dark:text-rose-300">
                  <ShieldAlert size={16} className="shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {/* Verified Invitation Preview Card */}
              {preview && (
                <div className="p-5 rounded-2xl border-2 border-emerald-300 dark:border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-200 font-bold text-sm sm:text-base">
                      <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400" />
                      <span>{t.invitePreviewHeading}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPreview(null);
                        setActiveToken(null);
                        onClearPendingToken();
                      }}
                      className="text-slate-400 hover:text-slate-600"
                      aria-label={t.closeBtn}
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm bg-white/80 dark:bg-slate-900/60 rounded-xl p-4 border border-emerald-200/70 dark:border-emerald-800/50">
                    <div>
                      <dt className="text-slate-500 text-xs">{t.invitePreviewTypeLabel} :</dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        {formatTargetTypeLabel(preview.targetType)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 text-xs">{t.invitePreviewOrgLabel} :</dt>
                      <dd className="font-bold text-slate-900 dark:text-white">
                        {preview.organizationName}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 text-xs">{t.invitePreviewProfileLabel} :</dt>
                      <dd className="font-semibold text-slate-800 dark:text-slate-200">
                        {preview.profileLabel}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-500 text-xs">{t.invitePreviewInviterLabel} :</dt>
                      <dd className="font-semibold text-slate-800 dark:text-slate-200">
                        {preview.inviterName}
                      </dd>
                    </div>
                    {formatInviteRoleAccessLabel(preview) && (
                      <div className="sm:col-span-2">
                        <dt className="text-slate-500 text-xs">{t.invitePreviewAccessLabel} :</dt>
                        <dd className="font-semibold text-indigo-700 dark:text-indigo-300">
                          {formatInviteRoleAccessLabel(preview)}
                        </dd>
                      </div>
                    )}
                    {preview.targetEmail && (
                      <div className="sm:col-span-2">
                        <dt className="text-slate-500 text-xs">{t.invitePreviewEmailLabel} :</dt>
                        <dd className="font-mono text-xs text-emerald-700 dark:text-emerald-300">
                          {preview.targetEmail}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {preview.needsAutonomousProfile && !autonomousStudentProfile && (
                    <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-xs text-amber-800 dark:text-amber-200">
                      {translateInviteError('INVITE_NEEDS_AUTONOMOUS_PROFILE')}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={handleConfirmJoin}
                      disabled={
                        claiming ||
                        Boolean(preview.needsAutonomousProfile && !autonomousStudentProfile)
                      }
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {claiming ? t.joiningSpaceBtn : t.joinThisSpaceBtn}
                      <ArrowRight size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setPreview(null);
                        setActiveToken(null);
                        onClearPendingToken();
                      }}
                      className="px-4 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      {t.cancel}
                    </button>
                  </div>
                </div>
              )}
            </>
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
