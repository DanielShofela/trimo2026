import React, { useState } from 'react';
import { User } from 'firebase/auth';
import { GraduationCap, Users, Building2, ArrowLeft, X } from 'lucide-react';
import Logo from './Logo';
import { AcademicProfile, AccountProfile, RegistrationRequest } from '../types';
import {
  createAutonomousStudentProfile,
  createFamilyAndChild,
  createSchoolWorkspace,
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

type SetupChoice = 'menu' | 'student' | 'family' | 'school';

const OnboardingWorkspaceModal: React.FC<OnboardingWorkspaceModalProps> = ({
  user,
  initialChoice = 'menu',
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
        familyName || `Famille ${lastName || 'TRIMO'}`,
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

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 sm:p-8 max-w-3xl mx-auto">
      <div className="flex items-start justify-between gap-3 sm:gap-4 mb-6">
        <div className="min-w-0">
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
          <div className="mb-3">
            <Logo size="sm" />
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100">{t.setupTitle}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t.setupSubtitle}</p>
        </div>
        {canClose && onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 min-w-[40px] min-h-[40px] flex items-center justify-center shrink-0"
            aria-label={t.closeBtn}
          >
            <X size={20} />
          </button>
        )}
      </div>

      {choice === 'menu' && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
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
    </div>
  );
};

export default OnboardingWorkspaceModal;
