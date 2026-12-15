import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  KeyRound,
  Link2,
  Mail,
  RefreshCw,
  Search,
  Send,
  Ticket,
  X,
} from 'lucide-react';
import { Invitation, Language } from '../types';
import { getEffectiveInvitationStatus } from '../src/domain/securityHelpers';
import {
  getGeneratedInviteSecrets,
  regenerateInvitation,
  revokeInvitation,
  sendInvitationEmailDispatch,
} from '../src/services/trimoService';

interface InvitationDashboardPanelProps {
  invitations: Invitation[];
  actorUid: string;
  inviterName: string;
  language: Language;
  canManage: boolean;
  validityHours?: number;
  onRefreshOrAction?: () => void;
  t: any;
  title?: string;
}

type InviteFilter = 'all' | 'pending' | 'claimed' | 'expired' | 'revoked';

function formatTimestamp(ts: any, language: Language): string {
  if (!ts) return '—';
  const ms =
    typeof ts === 'number'
      ? ts
      : typeof ts?.toMillis === 'function'
        ? ts.toMillis()
        : typeof ts?.seconds === 'number'
          ? ts.seconds * 1000
          : Date.parse(String(ts));
  if (!ms || Number.isNaN(ms)) return '—';
  return new Date(ms).toLocaleString(language === 'fr' ? 'fr-FR' : 'en-US', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

const InvitationDashboardPanel: React.FC<InvitationDashboardPanelProps> = ({
  invitations,
  actorUid,
  inviterName,
  language,
  canManage,
  validityHours,
  onRefreshOrAction,
  t,
  title,
}) => {
  const isFr = language === 'fr';
  const mgmt = t.inviteManagement || {};

  const [filter, setFilter] = useState<InviteFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmRevokeInvite, setConfirmRevokeInvite] = useState<Invitation | null>(null);
  const [detailsInvite, setDetailsInvite] = useState<Invitation | null>(null);
  const [emailModalInvite, setEmailModalInvite] = useState<Invitation | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [emailFeedback, setEmailFeedback] = useState<{
    inviteId: string;
    status: 'sent' | 'failed' | 'skipped_unconfigured';
    mailtoUrl: string;
    error?: string;
  } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [, setSecretsVersion] = useState(0);

  useEffect(() => {
    if (!confirmRevokeInvite && !detailsInvite && !emailModalInvite) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setConfirmRevokeInvite(null);
        setDetailsInvite(null);
        setEmailModalInvite(null);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [confirmRevokeInvite, detailsInvite, emailModalInvite]);

  const counts = useMemo(() => {
    const summary = { all: invitations.length, pending: 0, claimed: 0, expired: 0, revoked: 0 };
    for (const inv of invitations) {
      const eff = getEffectiveInvitationStatus(inv);
      if (eff in summary) {
        summary[eff as keyof typeof summary] += 1;
      }
    }
    return summary;
  }, [invitations]);

  const filteredInvitations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invitations.filter((inv) => {
      const eff = getEffectiveInvitationStatus(inv);
      if (filter !== 'all' && eff !== filter) return false;
      if (!q) return true;
      const haystack = [
        inv.targetEmail,
        inv.profileLabel,
        inv.schoolName,
        inv.familyName,
        inv.relationLabel,
        inv.roleToGrant,
        inv.inviterName,
        inv.targetType,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [invitations, filter, searchQuery]);

  const handleCopyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors cleanly
    }
  };

  const handleConfirmRevoke = async () => {
    if (!confirmRevokeInvite) return;
    setBusyId(confirmRevokeInvite.id);
    setActionError(null);
    try {
      await revokeInvitation(confirmRevokeInvite.id, confirmRevokeInvite.tokenHash);
      setConfirmRevokeInvite(null);
      onRefreshOrAction?.();
    } catch (err: any) {
      setActionError(err?.message || t.errorGeneric);
    } finally {
      setBusyId(null);
    }
  };

  const handleRegenerate = async (inv: Invitation) => {
    setBusyId(inv.id);
    setActionError(null);
    try {
      await regenerateInvitation(inv, actorUid, inviterName, validityHours);
      setSecretsVersion((v) => v + 1);
      onRefreshOrAction?.();
    } catch (err: any) {
      setActionError(err?.message || t.errorGeneric);
    } finally {
      setBusyId(null);
    }
  };

  const dispatchEmailForInvite = async (inv: Invitation, recipient: string) => {
    const secrets = getGeneratedInviteSecrets(inv.id);
    if (!secrets) return;
    setBusyId(inv.id);
    setActionError(null);
    try {
      const res = await sendInvitationEmailDispatch({
        inviteId: inv.id,
        recipientEmail: recipient.trim(),
        organizationName:
          inv.schoolName ||
          inv.familyName ||
          (isFr ? 'Espace Famille TRIMO' : 'TRIMO Family Space'),
        code: secrets.code,
        inviteUrl: secrets.inviteUrl,
      });
      setEmailFeedback({
        inviteId: inv.id,
        status: res.emailDeliveryStatus,
        mailtoUrl: res.mailtoUrl,
        error: res.emailError,
      });
      setEmailModalInvite(null);
      onRefreshOrAction?.();
    } catch (err: any) {
      setActionError(err?.message || t.errorGeneric);
    } finally {
      setBusyId(null);
    }
  };

  const handleTriggerEmail = (inv: Invitation) => {
    if (inv.targetEmail) {
      void dispatchEmailForInvite(inv, inv.targetEmail);
    } else {
      setEmailInput('');
      setEmailModalInvite(inv);
    }
  };

  const statusBadge = (status: ReturnType<typeof getEffectiveInvitationStatus>) => {
    switch (status) {
      case 'pending':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <Clock size={11} />
            {mgmt.filterPending || (isFr ? 'En attente' : 'Pending')}
          </span>
        );
      case 'claimed':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 size={11} />
            {mgmt.filterClaimed || (isFr ? 'Acceptée' : 'Accepted')}
          </span>
        );
      case 'expired':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 dark:bg-amber-900/30 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <Clock size={11} />
            {mgmt.filterExpired || (isFr ? 'Expirée' : 'Expired')}
          </span>
        );
      case 'revoked':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-rose-50 dark:bg-rose-900/30 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <Ban size={11} />
            {mgmt.filterRevoked || (isFr ? 'Révoquée' : 'Revoked')}
          </span>
        );
    }
  };

  const filterTabs: Array<{ id: InviteFilter; label: string; count: number }> = [
    { id: 'all', label: mgmt.filterAll || (isFr ? 'Toutes' : 'All'), count: counts.all },
    { id: 'pending', label: mgmt.filterPending || (isFr ? 'En attente' : 'Pending'), count: counts.pending },
    { id: 'claimed', label: mgmt.filterClaimed || (isFr ? 'Acceptées' : 'Accepted'), count: counts.claimed },
    { id: 'expired', label: mgmt.filterExpired || (isFr ? 'Expirées' : 'Expired'), count: counts.expired },
    { id: 'revoked', label: mgmt.filterRevoked || (isFr ? 'Révoquées' : 'Revoked'), count: counts.revoked },
  ];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
        <div className="flex items-center gap-2">
          <Ticket size={18} className="text-indigo-500 shrink-0" />
          <h3 className="font-bold text-slate-900 dark:text-slate-100">
            {title || mgmt.title || (isFr ? 'Gestion des invitations' : 'Invitation Management')}
          </h3>
          <span className="text-xs font-mono text-slate-500">({invitations.length})</span>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={mgmt.searchPlaceholder || (isFr ? 'Rechercher par e-mail ou profil...' : 'Search by email or profile...')}
            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs"
          />
        </div>
      </div>

      {/* Filter Bar */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 flex flex-wrap gap-1.5">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors ${
              filter === tab.id
                ? 'bg-indigo-600 text-white'
                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            {tab.label} ({tab.count})
          </button>
        ))}
      </div>

      {actionError && (
        <div className="mx-4 mt-3 p-2.5 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-xs text-red-700 dark:text-red-300">
          {actionError}
        </div>
      )}

      {filteredInvitations.length === 0 ? (
        <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
          {mgmt.noInvitationsMatch || (isFr ? 'Aucune invitation ne correspond à ce filtre.' : 'No invitations match this filter.')}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {filteredInvitations.map((inv) => {
            const effStatus = getEffectiveInvitationStatus(inv);
            const secrets = getGeneratedInviteSecrets(inv.id);
            const isBusy = busyId === inv.id;
            const feedback = emailFeedback?.inviteId === inv.id ? emailFeedback : null;

            return (
              <div key={inv.id} className="p-4 space-y-2.5 text-sm">
                <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      {statusBadge(effStatus)}
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {inv.profileLabel || inv.relationLabel || inv.roleToGrant}
                      </span>
                      <span className="text-xs font-mono text-slate-500">
                        {inv.targetType} · {inv.roleToGrant}
                        {inv.accessMode ? ` · ${inv.accessMode}` : ''}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                      {(inv.schoolName || inv.familyName) && (
                        <span>{inv.schoolName || inv.familyName}</span>
                      )}
                      {inv.relationLabel && <span>{inv.relationLabel}</span>}
                      {inv.targetEmail && (
                        <span className="font-mono text-slate-700 dark:text-slate-300">
                          {inv.targetEmail}
                        </span>
                      )}
                      {inv.inviterName && (
                        <span>
                          {isFr ? 'Par' : 'By'}: {inv.inviterName}
                        </span>
                      )}
                      <span>
                        {isFr ? 'Expire' : 'Expires'}: {formatTimestamp(inv.expiresAt, language)}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDetailsInvite(inv)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Eye size={13} />
                      {mgmt.viewDetailsBtn || (isFr ? 'Détails' : 'Details')}
                    </button>

                    {effStatus === 'pending' && secrets && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(`${inv.id}-code`, secrets.code)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-900/20 text-indigo-700 dark:text-indigo-300 text-xs font-semibold hover:bg-indigo-100 dark:hover:bg-indigo-900/40"
                        >
                          {copiedKey === `${inv.id}-code` ? <Check size={13} /> : <Copy size={13} />}
                          {mgmt.copyCodeBtn || (isFr ? 'Copier le code' : 'Copy code')}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleCopyText(`${inv.id}-link`, secrets.inviteUrl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          {copiedKey === `${inv.id}-link` ? <Check size={13} /> : <Link2 size={13} />}
                          {mgmt.copyLinkBtn || (isFr ? 'Copier le lien' : 'Copy link')}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleTriggerEmail(inv)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                        >
                          <Mail size={13} />
                          {inv.emailDeliveryStatus === 'sent'
                            ? mgmt.resendEmailBtn || (isFr ? 'Renvoyer par e-mail' : 'Resend')
                            : mgmt.sendEmailBtn || (isFr ? 'Envoyer par e-mail' : 'Send email')}
                        </button>
                      </>
                    )}

                    {canManage && effStatus !== 'claimed' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleRegenerate(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        <RefreshCw size={13} className={isBusy ? 'animate-spin' : ''} />
                        {mgmt.regenerateBtn || (isFr ? 'Régénérer' : 'Regenerate')}
                      </button>
                    )}

                    {canManage && effStatus === 'pending' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => setConfirmRevokeInvite(inv)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 text-xs font-semibold hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                      >
                        <Ban size={13} />
                        {mgmt.revokeBtn || (isFr ? 'Révoquer' : 'Revoke')}
                      </button>
                    )}
                  </div>
                </div>

                {effStatus === 'pending' && secrets && (
                  <div className="flex flex-wrap items-center gap-2 text-xs bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 rounded-lg px-3 py-1.5">
                    <KeyRound size={13} className="text-indigo-500 shrink-0" />
                    <code className="font-mono font-bold text-indigo-700 dark:text-indigo-300 shrink-0">
                      {secrets.code}
                    </code>
                    <span className="text-slate-400">·</span>
                    <span className="truncate min-w-0 flex-1 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {secrets.inviteUrl}
                    </span>
                  </div>
                )}

                {effStatus === 'pending' && !secrets && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 italic">
                    {mgmt.secretMaskedNotice ||
                      (isFr
                        ? 'Code et lien masqués par sécurité pour cette ancienne invitation — cliquez sur « Régénérer » pour créer un nouveau code et lien copiables.'
                        : 'Code and link are masked on older invitations — click Regenerate to issue a fresh copyable code and link.')}
                  </p>
                )}

                {feedback && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 border ${
                      feedback.status === 'sent'
                        ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                        : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    <span>
                      {feedback.status === 'sent'
                        ? mgmt.emailSentOk || (isFr ? "E-mail d'invitation envoyé." : 'Invitation email sent.')
                        : mgmt.emailFallbackMailto ||
                          (isFr
                            ? 'Service e-mail serveur non configuré : ouvrez votre messagerie avec le message pré-rempli.'
                            : 'Email provider unavailable: open your email client with a pre-filled message.')}
                    </span>
                    {feedback.status !== 'sent' && (
                      <a
                        href={feedback.mailtoUrl}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-600 text-white font-semibold hover:bg-amber-700"
                      >
                        <Send size={12} />
                        {mgmt.openMailClientBtn || (isFr ? 'Ouvrir ma messagerie' : 'Open email client')}
                      </a>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Revoke Confirmation Modal */}
      {confirmRevokeInvite && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-2 sm:p-4"
          onClick={() => setConfirmRevokeInvite(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-2xl sm:rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900 dark:text-slate-100">
                {mgmt.revokeBtn || (isFr ? 'Révoquer' : 'Revoke')}
              </h4>
              <button
                type="button"
                onClick={() => setConfirmRevokeInvite(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {isFr
                ? `Voulez-vous révoquer l'invitation « ${confirmRevokeInvite.profileLabel || confirmRevokeInvite.roleToGrant} » ? Le code et le lien deviendront immédiatement inutilisables.`
                : `Revoke invitation "${confirmRevokeInvite.profileLabel || confirmRevokeInvite.roleToGrant}"? The code and link will immediately become unusable.`}
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmRevokeInvite(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {t.cancel || (isFr ? 'Annuler' : 'Cancel')}
              </button>
              <button
                type="button"
                disabled={busyId === confirmRevokeInvite.id}
                onClick={() => void handleConfirmRevoke()}
                className="px-3.5 py-2 rounded-lg bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {mgmt.revokeBtn || (isFr ? 'Révoquer' : 'Revoke')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Email Prompt Modal (when invitation has no pre-filled targetEmail) */}
      {emailModalInvite && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-2 sm:p-4"
          onClick={() => setEmailModalInvite(null)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => {
              e.preventDefault();
              if (!emailInput.trim()) return;
              void dispatchEmailForInvite(emailModalInvite, emailInput);
            }}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-2xl sm:rounded-xl max-w-md w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h4 className="font-bold text-slate-900 dark:text-slate-100">
                {mgmt.sendEmailBtn || (isFr ? 'Envoyer par e-mail' : 'Send by email')}
              </h4>
              <button
                type="button"
                onClick={() => setEmailModalInvite(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'Adresse e-mail du destinataire' : 'Recipient email address'}
              </label>
              <input
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="destinataire@exemple.fr"
                className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setEmailModalInvite(null)}
                className="px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                {t.cancel || (isFr ? 'Annuler' : 'Cancel')}
              </button>
              <button
                type="submit"
                disabled={busyId === emailModalInvite.id}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                <Send size={13} />
                {mgmt.sendEmailBtn || (isFr ? 'Envoyer par e-mail' : 'Send email')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Details Modal */}
      {detailsInvite && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-end sm:items-center justify-center p-2 sm:p-4"
          onClick={() => setDetailsInvite(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-t-2xl sm:rounded-xl max-w-lg w-full max-h-[90dvh] overflow-y-auto p-4 sm:p-5 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-200 dark:border-slate-800">
              <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                {mgmt.detailsModalTitle || (isFr ? "Détails de l'invitation" : 'Invitation Details')}
              </h4>
              <button
                type="button"
                onClick={() => setDetailsInvite(null)}
                className="p-2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <span className="text-slate-400 block">{isFr ? 'Statut effectif' : 'Status'}</span>
                <span className="font-semibold">{getEffectiveInvitationStatus(detailsInvite)}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Type cible' : 'Target Type'}</span>
                <span className="font-mono break-all">{detailsInvite.targetType}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Rôle accordé' : 'Role'}</span>
                <span className="font-mono break-words">
                  {detailsInvite.roleToGrant}
                  {detailsInvite.accessMode ? ` (${detailsInvite.accessMode})` : ''}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Profil / Libellé' : 'Profile / Label'}</span>
                <span className="break-words">{detailsInvite.profileLabel || detailsInvite.relationLabel || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Organisation' : 'Organization'}</span>
                <span className="break-words">{detailsInvite.schoolName || detailsInvite.familyName || detailsInvite.familyId || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'E-mail cible' : 'Target Email'}</span>
                <span className="font-mono break-all">{detailsInvite.targetEmail || '—'}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Émise par' : 'Issued by'}</span>
                <span className="break-all">{detailsInvite.inviterName || detailsInvite.createdByUid}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Créée le' : 'Created'}</span>
                <span>{formatTimestamp(detailsInvite.createdAt, language)}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Expire le' : 'Expires'}</span>
                <span>{formatTimestamp(detailsInvite.expiresAt, language)}</span>
              </div>
              <div>
                <span className="text-slate-400 block">{isFr ? 'Acceptée par' : 'Claimed by'}</span>
                <span className="font-mono break-all">{detailsInvite.claimedByUid || '—'}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default InvitationDashboardPanel;
