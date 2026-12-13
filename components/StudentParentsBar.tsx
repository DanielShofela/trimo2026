import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccessMode,
  DirectAccessGrantResult,
  FamilyStudentLink,
  Language,
  PendingEmailGrant,
} from '../types';
import {
  directGrantAccessByEmail,
  revokePendingEmailGrant,
  revokeStudentParentLink,
  subscribeProfileParentLinks,
  subscribeProfilePendingGrants,
  updateStudentParentAccessMode,
} from '../src/services/trimoService';
import {
  CheckCircle2,
  Clock,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';

interface StudentParentsBarProps {
  user: User;
  profile: AcademicProfile;
  language?: Language;
  validityHours?: number;
  t: any;
}

const StudentParentsBar: React.FC<StudentParentsBarProps> = ({
  user,
  profile,
  language = 'fr',
  t,
}) => {
  const isFr = language === 'fr';
  const [parentLinks, setParentLinks] = useState<FamilyStudentLink[]>([]);
  const [pendingGrants, setPendingGrants] = useState<PendingEmailGrant[]>([]);
  const [showAddForm, setShowAddForm] = useState(false);
  const [showPendingPanel, setShowPendingPanel] = useState(false);

  const [relationLabel, setRelationLabel] = useState('');
  const [accessMode, setAccessMode] = useState<AccessMode>('manage');
  const [targetEmail, setTargetEmail] = useState('');
  const [lastOutcome, setLastOutcome] = useState<DirectAccessGrantResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwner =
    profile.managementOwnerType === 'student' && profile.managementOwnerId === user.uid;

  useEffect(() => {
    if (!isOwner) {
      setParentLinks([]);
      setPendingGrants([]);
      return;
    }
    const unsubLinks = subscribeProfileParentLinks(profile.id, setParentLinks);
    const unsubGrants = subscribeProfilePendingGrants(profile.id, setPendingGrants);
    return () => {
      unsubLinks();
      unsubGrants();
    };
  }, [profile.id, isOwner]);

  const studentParentGrants = useMemo(
    () => pendingGrants.filter((g) => g.targetType === 'student_parent'),
    [pendingGrants]
  );

  const pendingCount = useMemo(
    () => studentParentGrants.filter((g) => g.status === 'pending').length,
    [studentParentGrants]
  );

  if (!isOwner) return null;

  const studentFullName = `${profile.firstName} ${profile.lastName}`.trim();

  const translateGrantError = (err: any): string => {
    const code = err?.message;
    if (code && t.inviteErrors && t.inviteErrors[code]) {
      return t.inviteErrors[code];
    }
    return code || t.errorGeneric;
  };

  const handleDirectAddParent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setLastOutcome(null);
    try {
      const cleanLabel =
        relationLabel.trim() || (isFr ? 'Parent / Tuteur' : 'Parent / Guardian');
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || studentFullName,
        targetEmail,
        targetType: 'student_parent',
        roleToGrant: 'parent_affiliated',
        accessMode,
        profileId: profile.id,
        profileLabel: `${studentFullName} (${cleanLabel})`,
        relationLabel: cleanLabel,
      });

      setLastOutcome(res);
      setRelationLabel('');
      setTargetEmail('');
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleAccessMode = async (link: FamilyStudentLink, nextMode: AccessMode) => {
    if (link.accessMode === nextMode) return;
    setBusy(true);
    setError(null);
    try {
      await updateStudentParentAccessMode(link.parentUid, profile.id, nextMode);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeParent = async (link: FamilyStudentLink) => {
    setBusy(true);
    setError(null);
    try {
      await revokeStudentParentLink(link.parentUid, profile.id);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeGrant = async (grant: PendingEmailGrant) => {
    setBusy(true);
    setError(null);
    try {
      await revokePendingEmailGrant(grant.id);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 mb-6 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-sm">
          <Users size={18} className="text-blue-600 dark:text-blue-400 shrink-0" />
          <span className="font-bold text-slate-900 dark:text-slate-100">
            {t.studentParentsTitle ||
              (isFr ? 'Parents associés à votre dossier' : 'Parents linked to your space')}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            · {parentLinks.length}{' '}
            {parentLinks.length > 1
              ? isFr
                ? 'actifs'
                : 'active'
              : isFr
                ? 'actif'
                : 'active'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setShowAddForm((v) => !v);
              setShowPendingPanel(false);
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              showAddForm
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <UserPlus size={14} />
            {t.inviteParentBtn || (isFr ? 'Ajouter un parent' : 'Add parent')}
          </button>

          {(studentParentGrants.length > 0 || showPendingPanel) && (
            <button
              type="button"
              onClick={() => {
                setShowPendingPanel((v) => !v);
                setShowAddForm(false);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                showPendingPanel
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Clock size={14} />
              {isFr ? 'En attente' : 'Pending'} ({pendingCount})
            </button>
          )}
        </div>
      </div>

      {lastOutcome && (
        <div
          className={`flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-xs border ${
            lastOutcome.outcome === 'added_immediately'
              ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          }`}
        >
          {lastOutcome.outcome === 'added_immediately' ? (
            <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Clock size={15} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          )}
          <span className="font-medium">
            {lastOutcome.outcome === 'added_immediately'
              ? typeof t.directAccessAddedNow === 'function'
                ? t.directAccessAddedNow(lastOutcome.targetEmail)
                : isFr
                  ? `Accès accordé immédiatement à ${lastOutcome.targetEmail}.`
                  : `Access granted immediately to ${lastOutcome.targetEmail}.`
              : typeof t.directAccessPendingLogin === 'function'
                ? t.directAccessPendingLogin(lastOutcome.targetEmail)
                : isFr
                  ? `${lastOutcome.targetEmail} n'a pas encore de compte TRIMO : son accès s'activera dès sa première connexion.`
                  : `${lastOutcome.targetEmail} does not have a TRIMO account yet: access activates on first login.`}
          </span>
        </div>
      )}

      {parentLinks.length > 0 && (
        <div className="divide-y divide-slate-100 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700">
          {parentLinks.map((link) => (
            <div
              key={link.id}
              className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
            >
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <ShieldCheck size={14} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="font-semibold text-slate-900 dark:text-slate-100">
                  {link.parentLabel || (isFr ? 'Parent' : 'Parent')}
                </span>
                <span className="text-slate-400" aria-hidden="true">
                  ·
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {link.accessMode === 'manage'
                    ? t.accessModeManage || (isFr ? 'Aux commandes' : 'Manage')
                    : t.accessModeReadOnly || (isFr ? 'Lecture seule' : 'Read-only')}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={link.accessMode}
                  disabled={busy}
                  onChange={(e) =>
                    void handleToggleAccessMode(link, e.target.value as AccessMode)
                  }
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-xs font-medium"
                >
                  <option value="manage">
                    {t.accessModeManageOption ||
                      (isFr ? 'Aux commandes (gestion complète)' : 'Manage (full control)')}
                  </option>
                  <option value="read_only">
                    {t.accessModeReadOnlyOption ||
                      (isFr ? 'Lecture seule (consultation)' : 'Read-only (view only)')}
                  </option>
                </select>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRevokeParent(link)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                >
                  <Trash2 size={12} />
                  {t.revokeBtn}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAddForm && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.studentInviteParentTitle ||
                (isFr
                  ? 'Ajouter directement un parent ou co-gestionnaire'
                  : 'Directly add a parent or co-manager')}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.studentInviteParentDesc}
            </p>
          </div>

          <form onSubmit={handleDirectAddParent} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              type="email"
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              placeholder={t.optionalEmailPlaceholder || (isFr ? 'E-mail du parent (obligatoire)' : 'Parent email (required)')}
              required
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
            />
            <input
              type="text"
              value={relationLabel}
              onChange={(e) => setRelationLabel(e.target.value)}
              placeholder={
                t.parentRelationPlaceholder ||
                (isFr ? 'Lien (ex: Maman, Papa, Tuteur)' : 'Label (e.g. Mom, Dad)')
              }
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
            />
            <select
              value={accessMode}
              onChange={(e) => setAccessMode(e.target.value as AccessMode)}
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm font-medium"
            >
              <option value="manage">
                {t.accessModeManageOption ||
                  (isFr ? 'Aux commandes (gestion complète)' : 'Manage (full control)')}
              </option>
              <option value="read_only">
                {t.accessModeReadOnlyOption ||
                  (isFr ? 'Lecture seule (consultation)' : 'Read-only (view only)')}
              </option>
            </select>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {t.generateInviteBtn || (isFr ? 'Ajouter directement' : 'Add directly')}
            </button>
          </form>
        </div>
      )}

      {showPendingPanel && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.inviteManagement?.title || (isFr ? 'Accès en attente de première connexion' : 'Pending first-login access')}
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700">
            {studentParentGrants.map((grant) => (
              <div
                key={grant.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {grant.targetEmail}
                  </span>
                  {grant.relationLabel && <span className="text-slate-500">· {grant.relationLabel}</span>}
                  <span
                    className={
                      grant.status === 'activated'
                        ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                        : grant.status === 'revoked'
                          ? 'text-rose-600 dark:text-rose-400 font-semibold'
                          : 'text-amber-600 dark:text-amber-400 font-semibold'
                    }
                  >
                    {grant.status === 'activated'
                      ? t.statusClaimed
                      : grant.status === 'revoked'
                        ? t.statusRevoked
                        : t.statusPending}
                  </span>
                </div>
                {grant.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevokeGrant(grant)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 self-start sm:self-auto"
                  >
                    <Trash2 size={12} />
                    {t.revokeBtn}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
};

export default StudentParentsBar;
