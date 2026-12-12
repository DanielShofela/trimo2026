import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { GraduationCap, Users, Building2, Ticket, ArrowLeft, X, CheckCircle, ShieldAlert } from 'lucide-react';
import { AcademicProfile, AccountProfile, InvitationPreview, RegistrationRequest } from '../types';
import {
  claimInvitationByCodeOrToken,
  createAutonomousStudentProfile,
  createFamilyAndChild,
  createSchoolWorkspace,
  verifyInvitationPreview,
} from '../src/services/trimoService';

interface OnboardingWorkspaceModalProps {
  user: User;
  autonomousProfile: AcademicProfile | null;
  account?: AccountProfile | null;
  latestRequest?: RegistrationRequest | null;
  initialChoice?: SetupChoice;
  hideInviteOption?: boolean;
  canClose: boolean;
  onClose?: () => void;
  onCompleted: (result: { space: 'student' | 'family' | 'school'; profileId?: string; schoolId?: string }) => void;
  t: any;
}

type SetupChoice = 'menu' | 'student' | 'family' | 'school' | 'invite';

const OnboardingWorkspaceModal: React.FC<OnboardingWorkspaceModalProps> = ({
  user,
  autonomousProfile,
  account = null,
  latestRequest = null,
  initialChoice = 'menu',
  hideInviteOption = false,
  canClose,
  onClose,
  onCompleted,
  t,
}) => {
  const [choice, setChoice] = useState<SetupChoice>(initialChoice);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const defaultNames = (user.displayName || '').trim().split(/\s+/);
  const [firstName, setFirstName] = useState(defaultNames[0] || '');
  const [lastName, setLastName] = useState(defaultNames.slice(1).join(' ') || '');
  const [familyName, setFamilyName] = useState('');
  const [childFirstName, setChildFirstName] = useState('');
  const [childLastName, setChildLastName] = useState('');
  const [schoolName, setSchoolName] = useState('');
  const [academicYear, setAcademicYear] = useState('2025-2026');
  const [inviteCode, setInviteCode] = useState('');
  const [invitePreview, setInvitePreview] = useState<InvitationPreview | null>(null);

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const profile = await createAutonomousStudentProfile(user.uid, firstName, lastName);
      onCompleted({ space: 'student', profileId: profile.id });
    } catch (err: any) {
      setError(err?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateFamily = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { profile } = await createFamilyAndChild(
        user.uid,
        user.displayName || user.email || 'Parent',
        familyName || `Famille ${lastName || 'Trimo'}`,
        childFirstName,
        childLastName
      );
      onCompleted({ space: 'family', profileId: profile.id });
    } catch (err: any) {
      setError(err?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleCreateSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const school = await createSchoolWorkspace(
        user.uid,
        user.displayName || user.email || 'Administrateur',
        schoolName,
        academicYear
      );
      onCompleted({ space: 'school', schoolId: school.id });
    } catch (err: any) {
      setError(err?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setInvitePreview(null);
    try {
      const preview = await verifyInvitationPreview(
        user,
        { code: inviteCode },
        { account, latestRequest }
      );
      setInvitePreview(preview);
    } catch (err: any) {
      const codeKey = err?.message;
      setError((t.inviteErrors && t.inviteErrors[codeKey]) || err?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmClaimInvite = async () => {
    if (!invitePreview) return;
    setLoading(true);
    setError(null);
    try {
      const res = await claimInvitationByCodeOrToken(
        user,
        { code: inviteCode },
        autonomousProfile,
        { account, latestRequest }
      );
      if (res.targetType === 'school_staff') {
        onCompleted({ space: 'school', schoolId: res.schoolId });
      } else if (
        res.targetType === 'school_parent' ||
        res.targetType === 'family_parent' ||
        res.targetType === 'student_parent'
      ) {
        onCompleted({ space: 'family', profileId: res.profileId });
      } else {
        onCompleted({ space: 'student', profileId: res.profileId });
      }
    } catch (err: any) {
      const codeKey = err?.message;
      setError((t.inviteErrors && t.inviteErrors[codeKey]) || err?.message || t.errorGeneric);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-6 sm:p-8 max-w-3xl mx-auto">
      <div className="flex items-start justify-between gap-4 mb-6">
        <div>
          {choice !== 'menu' && (
            <button
              type="button"
              onClick={() => { setChoice('menu'); setError(null); }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 mb-2 hover:underline"
            >
              <ArrowLeft size={14} />
              {t.backLabel}
            </button>
          )}
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">{t.setupTitle}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t.setupSubtitle}</p>
        </div>
        {canClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
            aria-label={t.closeBtn}
          >
            <X size={20} />
          </button>
        )}
      </div>

      {choice === 'menu' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setChoice('student')}
            className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 transition-colors bg-slate-50/50 dark:bg-slate-900/30"
          >
            <GraduationCap size={24} className="text-blue-600 dark:text-blue-400 mb-3" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100">{t.roleStudentTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.roleStudentDesc}</p>
          </button>

          <button
            type="button"
            onClick={() => setChoice('family')}
            className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 transition-colors bg-slate-50/50 dark:bg-slate-900/30"
          >
            <Users size={24} className="text-emerald-600 dark:text-emerald-400 mb-3" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100">{t.roleParentTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.roleParentDesc}</p>
          </button>

          <button
            type="button"
            onClick={() => setChoice('school')}
            className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 transition-colors bg-slate-50/50 dark:bg-slate-900/30"
          >
            <Building2 size={24} className="text-indigo-600 dark:text-indigo-400 mb-3" />
            <h3 className="font-bold text-slate-900 dark:text-slate-100">{t.roleSchoolTitle}</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.roleSchoolDesc}</p>
          </button>

          {!hideInviteOption && (
            <button
              type="button"
              onClick={() => setChoice('invite')}
              className="text-left p-5 rounded-xl border border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-400 transition-colors bg-slate-50/50 dark:bg-slate-900/30"
            >
              <Ticket size={24} className="text-amber-600 dark:text-amber-400 mb-3" />
              <h3 className="font-bold text-slate-900 dark:text-slate-100">{t.roleInviteTitle}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.roleInviteDesc}</p>
            </button>
          )}
        </div>
      )}

      {choice === 'student' && (
        <form onSubmit={handleCreateStudent} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">{t.firstNameLabel}</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t.lastNameLabel}</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"
              />
            </div>
          </div>
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {t.createSpaceButton}
          </button>
        </form>
      )}

      {choice === 'family' && (
        <form onSubmit={handleCreateFamily} className="space-y-4">
          <div>
            <label className="block text-sm font-medium mb-1">{t.familyNameLabel}</label>
            <input
              type="text"
              value={familyName}
              onChange={(e) => setFamilyName(e.target.value)}
              placeholder="Ex: Famille Martin"
              required
              className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">{t.childFirstNameLabel}</label>
              <input
                type="text"
                value={childFirstName}
                onChange={(e) => setChildFirstName(e.target.value)}
                required
                className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t.childLastNameLabel}</label>
              <input
                type="text"
                value={childLastName}
                onChange={(e) => setChildLastName(e.target.value)}
                required
                className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"
              />
            </div>
          </div>
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {t.createSpaceButton}
          </button>
        </form>
      )}

      {choice === 'school' && (
        <form onSubmit={handleCreateSchool} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">{t.schoolNameLabel}</label>
              <input
                type="text"
                value={schoolName}
                onChange={(e) => setSchoolName(e.target.value)}
                placeholder="Ex: Lycée Victor Hugo"
                required
                minLength={2}
                className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700"
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">{t.academicYearLabel}</label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                required
                className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 font-mono"
              />
            </div>
          </div>
          {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="px-5 py-2.5 rounded-lg bg-blue-600 text-white font-semibold hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {t.createSpaceButton}
          </button>
        </form>
      )}

      {choice === 'invite' && (
        <div className="space-y-4">
          <form onSubmit={handleVerifyInvite} className="space-y-3">
            <div>
              <label className="block text-sm font-medium mb-1">{t.inviteCodeLabel}</label>
              <input
                type="text"
                value={inviteCode}
                onChange={(e) => {
                  setInviteCode(e.target.value);
                  setInvitePreview(null);
                  setError(null);
                }}
                placeholder={t.inviteCodePlaceholder}
                required
                className="w-full p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 font-mono uppercase"
              />
            </div>
            {error && (
              <p className="text-xs text-red-600 dark:text-red-400 flex items-center gap-1.5">
                <ShieldAlert size={14} className="shrink-0" />
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={loading || !inviteCode.trim()}
              className="px-5 py-2.5 rounded-lg bg-slate-900 dark:bg-slate-700 text-white font-semibold hover:bg-slate-800 transition-colors disabled:opacity-50"
            >
              {loading ? t.verifyingInviteBtn : t.verifyInviteBtn}
            </button>
          </form>

          {invitePreview && (
            <div className="p-4 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 space-y-2 text-sm">
              <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle size={16} />
                {t.invitePreviewHeading}
              </p>
              <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
                <p>
                  <span className="font-semibold">{t.invitePreviewTypeLabel} :</span>{' '}
                  {invitePreview.targetType === 'family_parent'
                    ? t.inviteTargetFamilyParent
                    : invitePreview.targetType === 'student_parent'
                      ? t.inviteTargetStudentParent
                      : invitePreview.targetType === 'school_parent'
                        ? t.myParentSpace
                        : invitePreview.targetType === 'school_staff'
                          ? t.mySchoolSpace
                          : t.myStudentSpace}
                </p>
                <p><span className="font-semibold">{t.invitePreviewOrgLabel} :</span> {invitePreview.organizationName}</p>
                <p><span className="font-semibold">{t.invitePreviewProfileLabel} :</span> {invitePreview.profileLabel}</p>
                <p><span className="font-semibold">{t.invitePreviewInviterLabel} :</span> {invitePreview.inviterName}</p>
                {(invitePreview.targetType === 'family_parent' || invitePreview.targetType === 'student_parent') && (
                  <p>
                    <span className="font-semibold">{t.invitePreviewAccessLabel} :</span>{' '}
                    {invitePreview.targetType === 'family_parent'
                      ? invitePreview.roleToGrant === 'parent_owner'
                        ? t.familyRoleOwner
                        : invitePreview.roleToGrant === 'parent_reader'
                          ? t.familyRoleReader
                          : t.familyRoleCoParent
                      : invitePreview.accessMode === 'read_only'
                        ? t.accessModeReadOnlyOption
                        : t.accessModeManageOption}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={handleConfirmClaimInvite}
                disabled={loading}
                className="mt-2 px-5 py-2 rounded-lg bg-emerald-600 text-white font-semibold text-xs hover:bg-emerald-700 disabled:opacity-50"
              >
                {loading ? t.joiningSpaceBtn : t.joinThisSpaceBtn}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default OnboardingWorkspaceModal;
