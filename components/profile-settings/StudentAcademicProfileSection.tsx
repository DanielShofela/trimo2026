import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccessMode,
  DirectAccessGrantResult,
  FamilyStudentLink,
  Language,
  PendingEmailGrant,
} from '../../types';
import {
  directGrantAccessByEmail,
  revokePendingEmailGrant,
  revokeStudentParentLink,
  subscribeProfileParentLinks,
  subscribeProfilePendingGrants,
  updateAcademicProfileMetadata,
  updateStudentParentAccessMode,
} from '../../src/services/trimoService';
import { formatOwnerTypeLabel } from '../../src/domain/profileSettingsHelpers';
import {
  CheckCircle2,
  Clock,
  Edit3,
  GraduationCap,
  Lock,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';

interface StudentAcademicProfileSectionProps {
  user: User;
  studentProfiles: AcademicProfile[];
  language: Language;
  t: any;
}

const StudentAcademicProfileSection: React.FC<StudentAcademicProfileSectionProps> = ({
  user,
  studentProfiles,
  language,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;

  const autonomousProfile = useMemo(
    () =>
      studentProfiles.find(
        (p) => p.managementOwnerType === 'student' && p.managementOwnerId === user.uid
      ) || null,
    [studentProfiles, user.uid]
  );

  // Academic profile metadata editing
  const [editingId, setEditingId] = useState<string | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [className, setClassName] = useState('');

  // Relocated parent management (for autonomous owner)
  const [parentLinks, setParentLinks] = useState<FamilyStudentLink[]>([]);
  const [pendingGrants, setPendingGrants] = useState<PendingEmailGrant[]>([]);
  const [showAddParent, setShowAddParent] = useState(false);
  const [relationLabel, setRelationLabel] = useState('');
  const [accessMode, setAccessMode] = useState<AccessMode>('manage');
  const [targetEmail, setTargetEmail] = useState('');
  const [lastOutcome, setLastOutcome] = useState<DirectAccessGrantResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!autonomousProfile) {
      setParentLinks([]);
      setPendingGrants([]);
      return;
    }
    const unsubLinks = subscribeProfileParentLinks(autonomousProfile.id, setParentLinks);
    const unsubGrants = subscribeProfilePendingGrants(autonomousProfile.id, setPendingGrants);
    return () => {
      unsubLinks();
      unsubGrants();
    };
  }, [autonomousProfile?.id]);

  const studentParentGrants = useMemo(
    () => pendingGrants.filter((g) => g.targetType === 'student_parent'),
    [pendingGrants]
  );

  const translateGrantError = (err: any): string => {
    const code = err?.message;
    if (code && t.inviteErrors && t.inviteErrors[code]) {
      return t.inviteErrors[code];
    }
    return code || t.errorGeneric;
  };

  const handleSaveStudentProfile = async (e: React.FormEvent, profile: AcademicProfile) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateAcademicProfileMetadata(profile.id, {
        firstName,
        lastName,
        className: className || null,
      });
      setEditingId(null);
      setNotice(isFr ? 'Profil scolaire mis à jour.' : 'Academic profile updated.');
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDirectAddParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!autonomousProfile) return;
    setBusy(true);
    setError(null);
    setLastOutcome(null);
    try {
      const studentFullName = `${autonomousProfile.firstName} ${autonomousProfile.lastName}`.trim();
      const cleanLabel =
        relationLabel.trim() || (isFr ? 'Parent / Tuteur' : 'Parent / Guardian');
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || studentFullName,
        targetEmail,
        targetType: 'student_parent',
        roleToGrant: 'parent_affiliated',
        accessMode,
        profileId: autonomousProfile.id,
        profileLabel: `${studentFullName} (${cleanLabel})`,
        relationLabel: cleanLabel,
      });
      setLastOutcome(res);
      setRelationLabel('');
      setTargetEmail('');
      setShowAddParent(false);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAccessMode = async (link: FamilyStudentLink, nextMode: AccessMode) => {
    if (!autonomousProfile || link.accessMode === nextMode) return;
    setBusy(true);
    setError(null);
    try {
      await updateStudentParentAccessMode(link.parentUid, autonomousProfile.id, nextMode);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeParent = async (link: FamilyStudentLink) => {
    if (!autonomousProfile) return;
    setBusy(true);
    setError(null);
    try {
      await revokeStudentParentLink(link.parentUid, autonomousProfile.id);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          {ps.nav.studentProfile}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {isFr
            ? 'Votre dossier scolaire, votre établissement ou classe et les parents autorisés.'
            : 'Your student dossier, class details, and linked parents.'}
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {error && <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>}

      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-200 dark:divide-slate-700/80">
        {studentProfiles.map((prof) => {
          const isAutonomousOwner =
            prof.managementOwnerType === 'student' && prof.managementOwnerId === user.uid;
          const isEditing = editingId === prof.id;

          return (
            <div key={prof.id} className="p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <GraduationCap size={17} className="text-blue-600 dark:text-blue-400" />
                    <span className="text-base font-bold text-slate-900 dark:text-white">
                      {prof.firstName} {prof.lastName}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {formatOwnerTypeLabel(prof.managementOwnerType, language)}
                    {prof.className ? ` · ${ps.classLabel} : ${prof.className}` : ''}
                    {prof.schoolId ? ` · ${ps.schoolLabel} : ${prof.schoolId}` : ''}
                  </p>
                </div>

                {isAutonomousOwner ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (isEditing) {
                        setEditingId(null);
                      } else {
                        setEditingId(prof.id);
                        setFirstName(prof.firstName);
                        setLastName(prof.lastName);
                        setClassName(prof.className || '');
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
                  >
                    <Edit3 size={13} />
                    {isFr ? 'Modifier' : 'Edit'}
                  </button>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Lock size={13} />
                    {isFr ? 'Géré en lecture seule' : 'Managed read-only'}
                  </span>
                )}
              </div>

              {isEditing && isAutonomousOwner && (
                <form
                  onSubmit={(e) => void handleSaveStudentProfile(e, prof)}
                  className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                >
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder={ps.firstName}
                    className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
                  />
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder={ps.lastName}
                    className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
                  />
                  <input
                    type="text"
                    maxLength={100}
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder={ps.childClassPlaceholder}
                    className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={busy}
                      className="flex-1 px-3 py-2 min-h-[44px] rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                    >
                      {t.save}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                    >
                      {t.cancel}
                    </button>
                  </div>
                </form>
              )}
            </div>
          );
        })}
      </div>

      {/* Relocated StudentParentsBar controls when autonomous student owner */}
      {autonomousProfile && (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/80">
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users size={17} className="text-blue-600 dark:text-blue-400" />
                {t.studentParentsTitle ||
                  (isFr ? 'Parents associés à votre dossier' : 'Parents linked to your space')}
                <span className="text-xs font-normal text-slate-500 tabular-nums">
                  · {parentLinks.length}
                </span>
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowAddParent((v) => !v);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <UserPlus size={14} />
              {t.inviteParentBtn || ps.addParent}
            </button>
          </div>

          {lastOutcome && (
            <div className="mx-5 mt-4 flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-xs border bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 size={15} className="shrink-0 mt-0.5" />
              <span>
                {lastOutcome.outcome === 'added_immediately'
                  ? isFr
                    ? `Accès accordé immédiatement à ${lastOutcome.targetEmail}.`
                    : `Access granted immediately to ${lastOutcome.targetEmail}.`
                  : isFr
                    ? `${lastOutcome.targetEmail} n'a pas encore de compte TRIMO : son accès s'activera dès sa première connexion.`
                    : `${lastOutcome.targetEmail} does not have a TRIMO account yet: access activates on first login.`}
              </span>
            </div>
          )}

          {showAddParent && (
            <form
              onSubmit={(e) => void handleDirectAddParent(e)}
              className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700/80 grid grid-cols-1 sm:grid-cols-3 gap-2.5"
            >
              <input
                type="text"
                placeholder={isFr ? 'Lien (ex. Maman, Papa)' : 'Relation'}
                value={relationLabel}
                onChange={(e) => setRelationLabel(e.target.value)}
                className="px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
              />
              <select
                value={accessMode}
                onChange={(e) => setAccessMode(e.target.value as AccessMode)}
                className="px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
              >
                <option value="manage">
                  {t.studentParentModeManage || (isFr ? 'Co-gestion (peut modifier)' : 'Co-manage')}
                </option>
                <option value="read_only">
                  {t.studentParentModeReadOnly || (isFr ? 'Lecture seule' : 'Read-only')}
                </option>
              </select>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  placeholder={isFr ? 'E-mail du parent' : 'Parent email'}
                  value={targetEmail}
                  onChange={(e) => setTargetEmail(e.target.value)}
                  className="min-w-0 flex-1 px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 w-full sm:w-auto whitespace-nowrap"
                >
                  {t.add}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-700/80">
            {parentLinks.length === 0 ? (
              <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucun parent associé pour le moment.' : 'No parents linked yet.'}
              </p>
            ) : (
              parentLinks.map((link) => (
                <div
                  key={link.id}
                  className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <ShieldCheck size={14} className="text-blue-600 dark:text-blue-400 shrink-0" />
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 break-words">
                      {link.parentLabel}
                    </span>
                    <span className="text-slate-500">
                      ·{' '}
                      {link.accessMode === 'manage'
                        ? isFr
                          ? 'Co-gestion'
                          : 'Manage'
                        : isFr
                          ? 'Lecture seule'
                          : 'Read-only'}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={link.accessMode}
                      disabled={busy}
                      onChange={(e) =>
                        void handleToggleAccessMode(link, e.target.value as AccessMode)
                      }
                      className="px-2.5 py-1.5 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 font-medium"
                    >
                      <option value="manage">{isFr ? 'Co-gestion' : 'Co-manage'}</option>
                      <option value="read_only">{isFr ? 'Lecture seule' : 'Read-only'}</option>
                    </select>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRevokeParent(link)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[40px] rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold hover:bg-rose-50 dark:hover:bg-rose-900/20"
                    >
                      <Trash2 size={12} />
                      {t.revokeAccessBtn || (isFr ? 'Retirer' : 'Remove')}
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>

          {studentParentGrants.length > 0 && (
            <div className="p-4 sm:p-5 border-t border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/40 space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {isFr ? 'En attente de première connexion' : 'Pending first login'}
              </p>
              {studentParentGrants.map((g) => (
                <div
                  key={g.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-xs py-1.5"
                >
                  <span className="font-mono break-all min-w-0">
                    {g.targetEmail}{' '}
                    <span className="font-sans text-slate-500">
                      · {g.status === 'pending' ? t.statusPending : g.status}
                    </span>
                  </span>
                  {g.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void revokePendingEmailGrant(g.id)}
                      className="text-rose-600 dark:text-rose-400 font-semibold hover:underline"
                    >
                      {t.revokeBtn || (isFr ? 'Révoquer' : 'Revoke')}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default StudentAcademicProfileSection;
