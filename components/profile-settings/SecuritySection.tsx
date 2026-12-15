import React, { useMemo, useState } from 'react';
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithPopup,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  sendPasswordResetEmail,
  signOut,
  unlink,
  updatePassword,
  User,
} from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountSchoolLink,
  Language,
  SupportSession,
} from '../../types';
import { auth } from '../../src/firebase/client';
import {
  createUserSupportTicket,
  revokeAuditedSupportSession,
} from '../../src/services/superAdminService';
import { executeSelfAccountDeletion } from '../../src/services/trimoService';
import { getDeletionEligibility } from '../../src/domain/profileSettingsHelpers';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  LogOut,
  MailCheck,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

interface SecuritySectionProps {
  user: User;
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  studentOwnProfiles: AcademicProfile[];
  isPlatformOperator: boolean;
  activeBreakGlassSessions: SupportSession[];
  language: Language;
  t: any;
}

const SecuritySection: React.FC<SecuritySectionProps> = ({
  user,
  schoolLinks,
  familyLinks,
  studentOwnProfiles,
  isPlatformOperator,
  activeBreakGlassSessions,
  language,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;

  const [providerIds, setProviderIds] = useState<string[]>(() =>
    user.providerData.map((p) => p.providerId)
  );
  const hasPasswordProvider = providerIds.includes('password');
  const hasGoogleProvider = providerIds.includes('google.com');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showDeleteFlow, setShowDeleteFlow] = useState(false);
  const [deleteAck, setDeleteAck] = useState(false);
  const [deleteConfirmWord, setDeleteConfirmWord] = useState('');
  const [deletePassword, setDeletePassword] = useState('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const deletionEligibility = useMemo(
    () =>
      getDeletionEligibility({
        schoolLinks,
        familyLinks,
        studentOwnProfiles,
        isPlatformOperator,
      }),
    [schoolLinks, familyLinks, studentOwnProfiles, isPlatformOperator]
  );

  const lastSignInFormatted = useMemo(() => {
    if (!user.metadata?.lastSignInTime) return null;
    const d = new Date(user.metadata.lastSignInTime);
    if (Number.isNaN(d.getTime())) return null;
    return new Intl.DateTimeFormat(isFr ? 'fr-FR' : 'en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(d);
  }, [user.metadata?.lastSignInTime, isFr]);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setFeedback({
        type: 'err',
        text: isFr
          ? 'Le nouveau mot de passe doit contenir au moins 8 caractères.'
          : 'New password must be at least 8 characters.',
      });
      return;
    }
    if (newPassword !== confirmPassword) {
      setFeedback({
        type: 'err',
        text: isFr ? 'Les deux mots de passe ne correspondent pas.' : 'Passwords do not match.',
      });
      return;
    }
    if (!user.email) return;

    setBusy(true);
    setFeedback(null);
    try {
      const cred = EmailAuthProvider.credential(user.email, currentPassword);
      await reauthenticateWithCredential(user, cred);
      await updatePassword(user, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setFeedback({
        type: 'ok',
        text: isFr ? 'Mot de passe mis à jour.' : 'Password updated successfully.',
      });
    } catch (err: any) {
      const code = err?.code || '';
      const msg =
        code === 'auth/wrong-password' || code === 'auth/invalid-credential'
          ? isFr
            ? 'Mot de passe actuel incorrect.'
            : 'Current password is incorrect.'
          : code === 'auth/requires-recent-login'
            ? isFr
              ? 'Veuillez vous reconnecter puis réessayer.'
              : 'Please sign in again and retry.'
            : err?.message || (isFr ? 'Échec de la mise à jour.' : 'Failed to update password.');
      setFeedback({ type: 'err', text: msg });
    } finally {
      setBusy(false);
    }
  };

  const handleSendPasswordReset = async () => {
    if (!user.email) return;
    setBusy(true);
    setFeedback(null);
    try {
      await sendPasswordResetEmail(auth, user.email);
      setFeedback({
        type: 'ok',
        text: isFr
          ? `Un lien de définition / réinitialisation du mot de passe a été envoyé à ${user.email}.`
          : `Password reset email sent to ${user.email}.`,
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || (isFr ? 'Envoi impossible.' : 'Could not send reset email.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleLinkGoogle = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await linkWithPopup(user, new GoogleAuthProvider());
      setProviderIds(user.providerData.map((p) => p.providerId));
      setFeedback({
        type: 'ok',
        text: isFr ? 'Compte Google associé.' : 'Google account linked.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || (isFr ? 'Association Google impossible.' : 'Failed to link Google.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleUnlinkGoogle = async () => {
    if (!hasPasswordProvider) return;
    setBusy(true);
    setFeedback(null);
    try {
      await unlink(user, 'google.com');
      setProviderIds(user.providerData.map((p) => p.providerId));
      setFeedback({
        type: 'ok',
        text: isFr ? 'Association Google retirée.' : 'Google account unlinked.',
      });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || (isFr ? 'Dissociation impossible.' : 'Failed to unlink Google.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRequestClosureTicket = async () => {
    setBusy(true);
    setFeedback(null);
    try {
      await createUserSupportTicket({
        authorUid: user.uid,
        authorDisplayName: user.displayName || user.email || 'Utilisateur',
        authorEmail: user.email,
        profileContext: 'platform',
        subject: isFr
          ? 'Demande de fermeture / suppression de compte'
          : 'Account closure / deletion request',
        description: isFr
          ? `Demande initiée depuis Mon profil et paramètres. Blocages détectés : ${deletionEligibility.blockers.join(', ')}.`
          : `Initiated from My Profile & Settings. Retention blockers: ${deletionEligibility.blockers.join(', ')}.`,
        priority: 'high',
      });
      setShowDeleteFlow(false);
      setFeedback({
        type: 'ok',
        text: isFr
          ? 'Votre demande de fermeture de compte a été transmise au support TRIMO pour vérification des archives légales.'
          : 'Your account closure request has been sent to TRIMO support.',
      });
    } catch (err: any) {
      setFeedback({ type: 'err', text: err?.message || t.errorGeneric });
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteSelfDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    const expectedWord = isFr ? 'SUPPRIMER' : 'DELETE';
    if (!deleteAck || deleteConfirmWord.trim().toUpperCase() !== expectedWord) {
      setFeedback({
        type: 'err',
        text: isFr
          ? `Cochez la confirmation et saisissez ${expectedWord}.`
          : `Check the confirmation box and type ${expectedWord}.`,
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      if (hasPasswordProvider && user.email) {
        if (!deletePassword) {
          setFeedback({
            type: 'err',
            text: isFr
              ? 'Veuillez saisir votre mot de passe actuel pour confirmer.'
              : 'Please enter your current password to confirm.',
          });
          setBusy(false);
          return;
        }
        await reauthenticateWithCredential(
          user,
          EmailAuthProvider.credential(user.email, deletePassword)
        );
      } else if (hasGoogleProvider) {
        await reauthenticateWithPopup(user, new GoogleAuthProvider());
      }

      const autonomousIds = studentOwnProfiles
        .filter((p) => p.managementOwnerType === 'student' && p.managementOwnerId === user.uid)
        .map((p) => p.id);
      await executeSelfAccountDeletion(user, autonomousIds);
    } catch (err: any) {
      const code = err?.code || '';
      setFeedback({
        type: 'err',
        text:
          code === 'auth/wrong-password' || code === 'auth/invalid-credential'
            ? isFr
              ? 'Mot de passe incorrect.'
              : 'Incorrect password.'
            : code === 'auth/requires-recent-login'
              ? isFr
                ? 'Reconnexion récente requise avant suppression.'
                : 'Recent login required before deletion.'
              : err?.message || (isFr ? 'Suppression impossible.' : 'Account deletion failed.'),
      });
    } finally {
      setBusy(false);
    }
  };

  const blockerLabels: Record<string, string> = {
    platform_operator: isFr
      ? 'Opérateur plateforme actif (gouvernance protégée)'
      : 'Active platform operator',
    school_member: isFr
      ? 'Membre rattaché à un établissement scolaire'
      : 'Member of an active school workspace',
    school_student_record: isFr
      ? 'Dossier élève géré par un établissement scolaire'
      : 'School-managed student record',
    family_owner: isFr
      ? 'Propriétaire principal d’un espace familial'
      : 'Primary owner of a family workspace',
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          {ps.securityTitle}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {ps.securitySubtitle}
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2.5 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Auth Providers & Google Link */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-200 dark:divide-slate-700/80">
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isFr ? 'Connexion Google' : 'Google Sign-In'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {hasGoogleProvider
                ? isFr
                  ? 'Compte Google connecté.'
                  : 'Google account connected.'
                : isFr
                  ? 'Non associé à votre compte.'
                  : 'Not linked to your account.'}
            </p>
          </div>
          {hasGoogleProvider ? (
            <button
              type="button"
              disabled={busy || !hasPasswordProvider}
              onClick={() => void handleUnlinkGoogle()}
              title={
                !hasPasswordProvider
                  ? isFr
                    ? 'Définissez d’abord un mot de passe avant de dissocier Google.'
                    : 'Set a password before unlinking Google.'
                  : undefined
              }
              className="px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 self-start sm:self-auto"
            >
              {isFr ? 'Dissocier Google' : 'Unlink Google'}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleLinkGoogle()}
              className="px-3.5 py-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800 self-start sm:self-auto"
            >
              {isFr ? 'Associer mon compte Google' : 'Link Google account'}
            </button>
          )}
        </div>

        <div className="p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <KeyRound size={15} />
                {isFr ? 'Mot de passe' : 'Password'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {hasPasswordProvider
                  ? isFr
                    ? 'Modifiez votre mot de passe ou demandez un lien par e-mail.'
                    : 'Update your password or request a reset link.'
                  : isFr
                    ? 'Votre compte utilise uniquement Google pour l’instant. Vous pouvez définir un mot de passe par e-mail.'
                    : 'Signed in via Google only. Request an email link to set a password.'}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleSendPasswordReset()}
              className="px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
            >
              {isFr ? 'Envoyer un lien par e-mail' : 'Send reset email'}
            </button>
          </div>

          {hasPasswordProvider && (
            <form
              onSubmit={(e) => void handleChangePassword(e)}
              className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1"
            >
              <input
                type="password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder={isFr ? 'Mot de passe actuel' : 'Current password'}
                className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={isFr ? 'Nouveau (min. 8 car.)' : 'New (8+ chars)'}
                className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
              />
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder={isFr ? 'Confirmer le mot de passe' : 'Confirm password'}
                className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {isFr ? 'Mettre à jour' : 'Update password'}
              </button>
            </form>
          )}
        </div>

        {/* Security Status & Active Session */}
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-1 text-xs text-slate-600 dark:text-slate-300 min-w-0">
            <p className="font-semibold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
              <MailCheck size={15} className="text-emerald-600 dark:text-emerald-400" />
              {user.emailVerified
                ? isFr
                  ? 'Adresse e-mail vérifiée'
                  : 'Verified email address'
                : isFr
                  ? 'Adresse e-mail non vérifiée'
                  : 'Unverified email'}
            </p>
            {lastSignInFormatted && (
              <p className="tabular-nums text-slate-500 dark:text-slate-400">
                {isFr ? 'Dernière connexion :' : 'Last sign-in:'} {lastSignInFormatted}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="inline-flex items-center gap-2 px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
          >
            <LogOut size={14} />
            {t.signOut}
          </button>
        </div>
      </div>

      {/* Active Break-Glass Support Sessions if any */}
      {activeBreakGlassSessions.length > 0 && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <ShieldAlert size={16} />
            {t.breakGlassBannerTitle}
          </h3>
          {activeBreakGlassSessions.map((session) => (
            <div
              key={session.id}
              className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300"
            >
              <span className="min-w-0 break-words">
                {session.actorName} · {session.reason}
              </span>
              <button
                type="button"
                onClick={() =>
                  void revokeAuditedSupportSession({
                    session,
                    actorUid: user.uid,
                    actorRole: 'user',
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold"
              >
                {t.breakGlassBannerRevoke}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Account Deletion / Closure */}
      <div className="bg-white dark:bg-slate-800 border border-rose-200 dark:border-rose-900/60 rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-rose-700 dark:text-rose-400 flex items-center gap-1.5">
              <AlertTriangle size={15} />
              {isFr ? 'Suppression ou fermeture du compte' : 'Delete or close account'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {deletionEligibility.canSelfDelete
                ? isFr
                  ? 'La suppression ferme définitivement votre accès TRIMO après confirmation.'
                  : 'Deleting permanently closes your TRIMO access after confirmation.'
                : isFr
                  ? 'Votre compte est lié à un dossier officiel ou foyer actif : la suppression suit la procédure de conservation des données.'
                  : 'Your account is tied to an active school or family space: deletion follows data-retention review.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDeleteFlow((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-rose-300 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs font-semibold hover:bg-rose-50 dark:hover:bg-rose-950/30 self-start sm:self-auto"
          >
            <Trash2 size={14} />
            {deletionEligibility.canSelfDelete
              ? isFr
                ? 'Supprimer mon compte'
                : 'Delete account'
              : isFr
                ? 'Demander la fermeture'
                : 'Request closure'}
          </button>
        </div>

        {showDeleteFlow && (
          <div className="rounded-xl bg-rose-50/70 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 p-4 space-y-3 text-xs">
            {!deletionEligibility.canSelfDelete ? (
              <>
                <p className="font-semibold text-rose-900 dark:text-rose-200">
                  {isFr
                    ? 'Conditions de conservation actives :'
                    : 'Active data-retention rules:'}
                </p>
                <ul className="list-disc pl-5 space-y-1 text-rose-800 dark:text-rose-300">
                  {deletionEligibility.blockers.map((b) => (
                    <li key={b}>{blockerLabels[b] || b}</li>
                  ))}
                </ul>
                <p className="text-slate-600 dark:text-slate-300">
                  {isFr
                    ? 'Afin de préserver les bulletins scolaires et l’audit, envoyez une demande sécurisée au support TRIMO.'
                    : 'To preserve academic records and audit logs, submit a verified closure request to TRIMO support.'}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDeleteFlow(false)}
                    className="px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-600 font-semibold"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRequestClosureTicket()}
                    className="px-4 py-2 min-h-[40px] rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50"
                  >
                    {isFr ? 'Envoyer la demande de fermeture' : 'Submit closure request'}
                  </button>
                </div>
              </>
            ) : (
              <form onSubmit={(e) => void handleExecuteSelfDelete(e)} className="space-y-3">
                <label className="flex items-start gap-2 text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deleteAck}
                    onChange={(e) => setDeleteAck(e.target.checked)}
                    className="mt-0.5 rounded"
                  />
                  <span>
                    {isFr
                      ? 'Je comprends que la fermeture de mon compte est irréversible.'
                      : 'I understand that closing my account is permanent.'}
                  </span>
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={deleteConfirmWord}
                    onChange={(e) => setDeleteConfirmWord(e.target.value)}
                    placeholder={isFr ? 'Saisir SUPPRIMER' : 'Type DELETE'}
                    className="px-3 py-2 min-h-[44px] rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-sm"
                  />
                  {hasPasswordProvider && (
                    <input
                      type="password"
                      required
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder={isFr ? 'Votre mot de passe actuel' : 'Current password'}
                      className="px-3 py-2 min-h-[44px] rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-900 text-sm"
                    />
                  )}
                </div>

                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowDeleteFlow(false)}
                    className="px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-600 font-semibold"
                  >
                    {t.cancel}
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 min-h-[40px] rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700 disabled:opacity-50"
                  >
                    {isFr ? 'Confirmer la suppression' : 'Confirm deletion'}
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default SecuritySection;
