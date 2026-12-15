import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AccountSchoolLink,
  DirectAccessGrantResult,
  Language,
  PedagogicalMode,
  PendingEmailGrant,
  School,
  SchoolMember,
  SchoolRole,
} from '../../types';
import {
  directGrantAccessByEmail,
  removeSchoolMember,
  revokePendingEmailGrant,
  subscribeSchoolProfileOverview,
  updateSchoolMemberRole,
  updateSchoolMemberStatus,
  updateSchoolProfileDetails,
} from '../../src/services/trimoService';
import { formatSchoolRoleLabel } from '../../src/domain/profileSettingsHelpers';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  Lock,
  ShieldAlert,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';

interface SchoolProfileAndTeamSectionProps {
  user: User;
  schoolLinks: AccountSchoolLink[];
  language: Language;
  onOpenSchoolSpace: (schoolId: string) => void;
  t: any;
}

const SchoolProfileAndTeamSection: React.FC<SchoolProfileAndTeamSectionProps> = ({
  user,
  schoolLinks,
  language,
  onOpenSchoolSpace,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;

  const [selectedSchoolId, setSelectedSchoolId] = useState<string>(
    schoolLinks[0]?.schoolId || ''
  );
  const [school, setSchool] = useState<School | null>(null);
  const [members, setMembers] = useState<SchoolMember[]>([]);
  const [pendingGrants, setPendingGrants] = useState<PendingEmailGrant[]>([]);

  const [isEditingSchool, setIsEditingSchool] = useState(false);
  const [schoolNameDraft, setSchoolNameDraft] = useState('');
  const [academicYearDraft, setAcademicYearDraft] = useState('');
  const [pedagogicalModeDraft, setPedagogicalModeDraft] =
    useState<PedagogicalMode>('school_classic');

  const [showAddStaff, setShowAddStaff] = useState(false);
  const [staffRole, setStaffRole] = useState<SchoolRole>('teacher');
  const [staffEmail, setStaffEmail] = useState('');

  const [notice, setNotice] = useState<string | null>(null);
  const [grantOutcome, setGrantOutcome] = useState<DirectAccessGrantResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeLink = useMemo(
    () => schoolLinks.find((s) => s.schoolId === selectedSchoolId) || schoolLinks[0] || null,
    [schoolLinks, selectedSchoolId]
  );

  useEffect(() => {
    if (activeLink?.schoolId && activeLink.schoolId !== selectedSchoolId) {
      setSelectedSchoolId(activeLink.schoolId);
    }
  }, [activeLink?.schoolId, selectedSchoolId]);

  useEffect(() => {
    if (!activeLink?.schoolId) return;
    return subscribeSchoolProfileOverview(
      activeLink.schoolId,
      setSchool,
      setMembers,
      setPendingGrants
    );
  }, [activeLink?.schoolId]);

  useEffect(() => {
    if (school) {
      setSchoolNameDraft(school.name);
      setAcademicYearDraft(school.academicYear);
      setPedagogicalModeDraft(school.pedagogicalMode || 'school_classic');
    }
  }, [school?.id, school?.name, school?.academicYear, school?.pedagogicalMode]);

  const currentMember = useMemo(
    () => members.find((m) => m.uid === user.uid) || null,
    [members, user.uid]
  );
  const effectiveRole: SchoolRole = currentMember?.role || activeLink?.role || 'teacher';
  const isSchoolActive = !school || school.status === 'active';
  const isSchoolAdmin = isSchoolActive && effectiveRole === 'school_admin';

  const pendingStaffGrants = useMemo(
    () => pendingGrants.filter((g) => g.targetType === 'school_staff' && g.status === 'pending'),
    [pendingGrants]
  );

  const translateGrantError = (err: any): string => {
    const code = err?.message;
    if (code && t.inviteErrors && t.inviteErrors[code]) {
      return t.inviteErrors[code];
    }
    return code || t.errorGeneric;
  };

  const handleSaveSchool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLink || !isSchoolAdmin) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateSchoolProfileDetails(user.uid, activeLink.schoolId, {
        name: schoolNameDraft,
        academicYear: academicYearDraft,
        pedagogicalMode: pedagogicalModeDraft,
      });
      setIsEditingSchool(false);
      setNotice(isFr ? 'Informations de l’établissement enregistrées.' : 'School details saved.');
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLink || !isSchoolAdmin) return;
    setBusy(true);
    setError(null);
    setGrantOutcome(null);
    try {
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || 'Admin',
        targetEmail: staffEmail,
        targetType: 'school_staff',
        roleToGrant: staffRole,
        schoolId: activeLink.schoolId,
        schoolName: school?.name || activeLink.schoolName,
        profileLabel: `${school?.name || activeLink.schoolName} (${staffRole})`,
      });
      setGrantOutcome(res);
      setStaffEmail('');
      setShowAddStaff(false);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  if (!activeLink) return null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {ps.nav.schoolOrg}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Paramètres de votre établissement et gestion de l’équipe autorisée.'
              : 'Institution profile and authorized staff directory.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {schoolLinks.length > 1 && (
            <select
              value={activeLink.schoolId}
              onChange={(e) => setSelectedSchoolId(e.target.value)}
              className="w-full sm:w-auto max-w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-semibold"
            >
              {schoolLinks.map((s) => (
                <option key={s.schoolId} value={s.schoolId}>
                  {s.schoolName}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={() => onOpenSchoolSpace(activeLink.schoolId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800"
          >
            {isFr ? 'Ouvrir l’espace établissement' : 'Open school workspace'}
            <ArrowRight size={14} />
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {grantOutcome && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={15} />
          <span>
            {grantOutcome.outcome === 'added_immediately'
              ? isFr
                ? `Accès accordé immédiatement à ${grantOutcome.targetEmail}.`
                : `Access granted immediately to ${grantOutcome.targetEmail}.`
              : isFr
                ? `${grantOutcome.targetEmail} n'a pas encore de compte TRIMO : son accès s'activera dès sa première connexion.`
                : `${grantOutcome.targetEmail} does not have a TRIMO account yet: access activates on first login.`}
          </span>
        </div>
      )}

      {error && <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>}

      {/* School Metadata Card */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/80">
          <div className="flex items-center gap-2.5 min-w-0">
            <Building2 size={18} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h3 className="text-base font-bold text-slate-900 dark:text-white break-words">
              {school?.name || activeLink.schoolName}
            </h3>
          </div>
          {isSchoolAdmin ? (
            !isEditingSchool && (
              <button
                type="button"
                onClick={() => setIsEditingSchool(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <Edit3 size={13} />
                {isFr ? 'Modifier l’établissement' : 'Edit school'}
              </button>
            )
          ) : (
            <span className="inline-flex items-center gap-1 text-xs text-slate-400">
              <Lock size={13} />
              {isFr ? 'Réservé à l’administrateur' : 'Admin only'}
            </span>
          )}
        </div>

        {isEditingSchool && isSchoolAdmin ? (
          <form onSubmit={(e) => void handleSaveSchool(e)} className="p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Nom officiel' : 'Official name'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={schoolNameDraft}
                  onChange={(e) => setSchoolNameDraft(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Année scolaire' : 'Academic year'}
                </label>
                <input
                  type="text"
                  required
                  maxLength={30}
                  value={academicYearDraft}
                  onChange={(e) => setAcademicYearDraft(e.target.value)}
                  className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                  {isFr ? 'Régime pédagogique' : 'Pedagogical mode'}
                </label>
                <select
                  value={pedagogicalModeDraft}
                  onChange={(e) => setPedagogicalModeDraft(e.target.value as PedagogicalMode)}
                  className="w-full px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
                >
                  <option value="school_classic">{isFr ? 'Scolaire classique' : 'Classic school'}</option>
                  <option value="university_lmd">{isFr ? 'Supérieur / LMD' : 'University LMD'}</option>
                  <option value="mixed">{isFr ? 'Mixte' : 'Mixed'}</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsEditingSchool(false)}
                className="px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                {t.save}
              </button>
            </div>
          </form>
        ) : (
          <dl className="divide-y divide-slate-200 dark:divide-slate-700/80 text-sm">
            <div className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-1">
              <dt className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Votre rôle' : 'Your role'}
              </dt>
              <dd className="sm:col-span-2 font-semibold text-slate-900 dark:text-slate-100">
                {formatSchoolRoleLabel(effectiveRole, language)}
              </dd>
            </div>
            <div className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-1">
              <dt className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Année académique' : 'Academic year'}
              </dt>
              <dd className="sm:col-span-2 font-medium text-slate-900 dark:text-slate-100 tabular-nums">
                {school?.academicYear || '—'}
              </dd>
            </div>
            <div className="px-5 py-3.5 grid grid-cols-1 sm:grid-cols-3 gap-1">
              <dt className="text-slate-500 dark:text-slate-400">
                {isFr ? 'Statut de validation' : 'Validation status'}
              </dt>
              <dd className="sm:col-span-2 font-medium text-slate-900 dark:text-slate-100">
                {school?.status === 'active'
                  ? t.statusActive
                  : school?.status === 'pending_approval'
                    ? isFr
                      ? 'En attente de validation plateforme'
                      : 'Pending platform approval'
                    : school?.status || '—'}
              </dd>
            </div>
          </dl>
        )}
      </div>

      {/* Team Members */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/80">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Users size={17} className="text-indigo-600 dark:text-indigo-400" />
              {isFr ? 'Utilisateurs et personnel autorisés' : 'Authorized staff & members'}
              <span className="text-xs font-normal text-slate-500 tabular-nums">
                · {members.length}
              </span>
            </h3>
          </div>
          {isSchoolAdmin && (
            <button
              type="button"
              onClick={() => setShowAddStaff((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              <UserPlus size={14} />
              {t.inviteStaffBtn || (isFr ? 'Ajouter un membre' : 'Add member')}
            </button>
          )}
        </div>

        {showAddStaff && isSchoolAdmin && (
          <form
            onSubmit={(e) => void handleAddStaff(e)}
            className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row gap-2.5"
          >
            <select
              value={staffRole}
              onChange={(e) => setStaffRole(e.target.value as SchoolRole)}
              className="px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
            >
              <option value="teacher">{isFr ? 'Enseignant' : 'Teacher'}</option>
              <option value="staff">{isFr ? 'Vie scolaire / Staff' : 'Staff'}</option>
              <option value="school_admin">{isFr ? 'Administrateur' : 'Admin'}</option>
            </select>
            <input
              type="email"
              required
              placeholder={isFr ? 'Adresse e-mail professionnelle' : 'Staff email address'}
              value={staffEmail}
              onChange={(e) => setStaffEmail(e.target.value)}
              className="min-w-0 flex-1 px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 min-h-[44px] rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {isFr ? 'Ajouter' : 'Add'}
            </button>
          </form>
        )}

        <div className="divide-y divide-slate-200 dark:divide-slate-700/80">
          {members.map((m) => {
            const isSelf = m.uid === user.uid;
            return (
              <div
                key={m.uid}
                className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 dark:text-slate-100">
                    {m.displayName}
                    {isSelf && (
                      <span className="ml-1.5 text-xs font-normal text-slate-400">
                        ({isFr ? 'Vous' : 'You'})
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatSchoolRoleLabel(m.role, language)} ·{' '}
                    <span
                      className={
                        m.status === 'active'
                          ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                          : 'text-amber-600 dark:text-amber-400 font-medium'
                      }
                    >
                      {m.status === 'active' ? t.statusActive : isFr ? 'Suspendu' : 'Suspended'}
                    </span>
                  </p>
                </div>

                {isSchoolAdmin && !isSelf && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <select
                      value={m.role}
                      disabled={busy}
                      onChange={(e) =>
                        void updateSchoolMemberRole(
                          activeLink.schoolId,
                          m.uid,
                          e.target.value as SchoolRole,
                          m.assignedClassIds || []
                        )
                      }
                      className="px-2.5 py-1.5 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 font-medium"
                    >
                      <option value="teacher">{isFr ? 'Enseignant' : 'Teacher'}</option>
                      <option value="staff">{isFr ? 'Vie scolaire / Staff' : 'Staff'}</option>
                      <option value="school_admin">{isFr ? 'Administrateur' : 'Admin'}</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void updateSchoolMemberStatus(
                          activeLink.schoolId,
                          m.uid,
                          m.status === 'active' ? 'suspended' : 'active'
                        )
                      }
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 font-semibold"
                    >
                      <ShieldAlert size={12} />
                      {m.status === 'active'
                        ? isFr
                          ? 'Suspendre'
                          : 'Suspend'
                        : isFr
                          ? 'Réactiver'
                          : 'Reactivate'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void removeSchoolMember(activeLink.schoolId, m.uid)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold"
                    >
                      <Trash2 size={12} />
                      {isFr ? 'Retirer' : 'Remove'}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isSchoolAdmin && pendingStaffGrants.length > 0 && (
          <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/40 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
              <Clock size={12} />
              {isFr ? 'Ajouts en attente de première connexion' : 'Pending first-login grants'}
            </p>
            {pendingStaffGrants.map((g) => (
              <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 text-xs py-1">
                <span className="font-mono break-all min-w-0">
                  {g.targetEmail} · {g.roleToGrant}
                </span>
                <button
                  type="button"
                  onClick={() => void revokePendingEmailGrant(g.id)}
                  className="text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                >
                  {t.revokeBtn || (isFr ? 'Révoquer' : 'Revoke')}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default SchoolProfileAndTeamSection;
