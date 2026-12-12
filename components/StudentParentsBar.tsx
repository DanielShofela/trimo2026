import React, { useEffect, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccessMode,
  FamilyStudentLink,
  Invitation,
  Language,
} from '../types';
import {
  issueInvitation,
  revokeStudentParentLink,
  sendInvitationEmailDispatch,
  subscribeProfileInvitations,
  subscribeProfileParentLinks,
  updateStudentParentAccessMode,
} from '../src/services/trimoService';
import InvitationDashboardPanel from './InvitationDashboardPanel';
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  Mail,
  Send,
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
  validityHours,
  t,
}) => {
  const isFr = language === 'fr';
  const [parentLinks, setParentLinks] = useState<FamilyStudentLink[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [showInvitesPanel, setShowInvitesPanel] = useState(false);

  const [relationLabel, setRelationLabel] = useState('');
  const [accessMode, setAccessMode] = useState<AccessMode>('manage');
  const [targetEmail, setTargetEmail] = useState('');
  const [generatedInvite, setGeneratedInvite] = useState<{
    inviteId: string;
    code: string;
    inviteUrl: string;
    emailStatus?: 'sent' | 'failed' | 'skipped_unconfigured';
    mailtoUrl?: string;
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isOwner =
    profile.managementOwnerType === 'student' && profile.managementOwnerId === user.uid;

  useEffect(() => {
    if (!isOwner) {
      setParentLinks([]);
      setInvitations([]);
      return;
    }
    const unsubLinks = subscribeProfileParentLinks(profile.id, setParentLinks);
    const unsubInvs = subscribeProfileInvitations(profile.id, setInvitations);
    return () => {
      unsubLinks();
      unsubInvs();
    };
  }, [profile.id, isOwner]);

  if (!isOwner) return null;

  const studentFullName = `${profile.firstName} ${profile.lastName}`.trim();

  const copyWithFeedback = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard error
    }
  };

  const handleIssueInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setGeneratedInvite(null);
    try {
      const cleanLabel =
        relationLabel.trim() || (isFr ? 'Parent / Tuteur' : 'Parent / Guardian');
      const res = await issueInvitation({
        uid: user.uid,
        inviterName: user.displayName || user.email || studentFullName,
        targetType: 'student_parent',
        roleToGrant: 'parent_affiliated',
        accessMode,
        profileId: profile.id,
        profileLabel: `${studentFullName} (${cleanLabel})`,
        relationLabel: cleanLabel,
        targetEmail: targetEmail.trim() || undefined,
        validityHours,
      });

      let emailStatus: 'sent' | 'failed' | 'skipped_unconfigured' | undefined;
      let mailtoUrl: string | undefined;
      if (targetEmail.trim()) {
        const dispatch = await sendInvitationEmailDispatch({
          inviteId: res.inviteId,
          recipientEmail: targetEmail.trim(),
          organizationName: studentFullName,
          code: res.code,
          inviteUrl: res.inviteUrl,
        });
        emailStatus = dispatch.emailDeliveryStatus;
        mailtoUrl = dispatch.mailtoUrl;
      }

      setGeneratedInvite({
        inviteId: res.inviteId,
        code: res.code,
        inviteUrl: res.inviteUrl,
        emailStatus,
        mailtoUrl,
      });
      setRelationLabel('');
      setTargetEmail('');
    } catch (err: any) {
      setError(err?.message || t.errorGeneric);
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
      setError(err?.message || t.errorGeneric);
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
      setError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const studentParentInvites = invitations.filter((inv) => inv.targetType === 'student_parent');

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
              setShowInviteForm((v) => !v);
              setShowInvitesPanel(false);
              setError(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              showInviteForm
                ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
            }`}
          >
            <UserPlus size={14} />
            {t.inviteParentBtn || (isFr ? 'Inviter un parent' : 'Invite parent')}
          </button>

          {(studentParentInvites.length > 0 || showInvitesPanel) && (
            <button
              type="button"
              onClick={() => {
                setShowInvitesPanel((v) => !v);
                setShowInviteForm(false);
                setError(null);
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                showInvitesPanel
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Mail size={14} />
              {isFr ? 'Invitations' : 'Invitations'} ({studentParentInvites.length})
            </button>
          )}
        </div>
      </div>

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

      {showInviteForm && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.studentInviteParentTitle ||
                (isFr
                  ? 'Inviter un parent ou co-gestionnaire'
                  : 'Invite a parent or co-manager')}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.studentInviteParentDesc ||
                (isFr
                  ? 'En mode « Aux commandes », ce parent peut aussi gérer vos périodes, matières et notes depuis son espace.'
                  : 'With "Manage" access, this parent can also manage your periods, subjects, and grades from their workspace.')}
            </p>
          </div>

          <form onSubmit={handleIssueInvite} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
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
            <input
              type="email"
              value={targetEmail}
              onChange={(e) => setTargetEmail(e.target.value)}
              placeholder={
                t.optionalEmailPlaceholder || (isFr ? 'E-mail (optionnel)' : 'Email (optional)')
              }
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {t.generateInviteBtn || (isFr ? 'Générer l’invitation' : 'Generate invite')}
            </button>
          </form>

          {generatedInvite && (
            <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <KeyRound size={14} className="text-blue-600 dark:text-blue-400" />
                  <code className="font-mono font-bold tabular-nums text-sm text-blue-700 dark:text-blue-300">
                    {generatedInvite.code}
                  </code>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyWithFeedback('stu-parent-code', generatedInvite.code)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-800 font-semibold"
                  >
                    {copiedKey === 'stu-parent-code' ? <Check size={12} /> : <Copy size={12} />}
                    {t.inviteManagement?.copyCodeBtn || (isFr ? 'Copier le code' : 'Copy code')}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void copyWithFeedback('stu-parent-url', generatedInvite.inviteUrl)
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-semibold"
                  >
                    {copiedKey === 'stu-parent-url' ? <Check size={12} /> : <Link2 size={12} />}
                    {t.inviteManagement?.copyLinkBtn || (isFr ? 'Copier le lien' : 'Copy link')}
                  </button>
                  {generatedInvite.mailtoUrl && generatedInvite.emailStatus !== 'sent' && (
                    <a
                      href={generatedInvite.mailtoUrl}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700"
                    >
                      <Send size={12} />
                      {t.inviteManagement?.openMailClientBtn ||
                        (isFr ? 'Ouvrir ma messagerie' : 'Open email client')}
                    </a>
                  )}
                </div>
              </div>
              {generatedInvite.emailStatus === 'sent' && (
                <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                  {t.inviteManagement?.emailSentOk ||
                    (isFr ? "E-mail d'invitation envoyé." : 'Invitation email sent.')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {showInvitesPanel && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700">
          <InvitationDashboardPanel
            invitations={studentParentInvites}
            actorUid={user.uid}
            inviterName={user.displayName || user.email || studentFullName}
            language={language}
            canManage={isOwner}
            validityHours={validityHours}
            title={
              isFr
                ? `Invitations parents · ${studentFullName}`
                : `Parent invitations · ${studentFullName}`
            }
            t={t}
          />
        </div>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
};

export default StudentParentsBar;
