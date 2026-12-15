import React, { useEffect, useState } from 'react';
import { Eye, LifeBuoy, Lock, Send, ShieldAlert, XCircle } from 'lucide-react';
import {
  Language,
  SupportMessage,
  SupportSession,
  SupportTicket,
  SupportTicketPriority,
  SupportTicketStatus,
} from '../../types';
import {
  inspectAccountReadOnly,
  PlatformSnapshot,
  ReadOnlySupportInspection,
  ResolvedOperatorPrivilege,
  revokeAuditedSupportSession,
  sendSupportTicketMessage,
  startAuditedSupportSession,
  subscribeTicketMessages,
  timestampToMillis,
  updateSupportTicketAdmin,
} from '../../src/services/superAdminService';

interface SuperAdminSupportViewProps {
  language: Language;
  actorUid: string;
  actorName: string;
  privilege: ResolvedOperatorPrivilege;
  snapshot: PlatformSnapshot;
  onRefresh: () => Promise<void>;
}

const SuperAdminSupportView: React.FC<SuperAdminSupportViewProps> = ({
  language,
  actorUid,
  actorName,
  privilege,
  snapshot,
  onRefresh,
}) => {
  const isFr = language === 'fr';
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [replyText, setReplyText] = useState('');
  const [busy, setBusy] = useState(false);

  // Break-glass read-only support session state
  const [sessionReason, setSessionReason] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(30);
  const [inspection, setInspection] = useState<ReadOnlySupportInspection | null>(null);
  const [inspectSessionId, setInspectSessionId] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedTicket) {
      setMessages([]);
      return;
    }
    const unsub = subscribeTicketMessages(selectedTicket.id, setMessages);
    return unsub;
  }, [selectedTicket]);

  const supportStaffList = snapshot.platformAdmins.filter((a) => a.status === 'active');

  const handleUpdateMeta = async (
    ticket: SupportTicket,
    status: SupportTicketStatus,
    priority: SupportTicketPriority,
    assignedToUid: string | null
  ) => {
    setBusy(true);
    try {
      const assigned = supportStaffList.find((s) => s.uid === assignedToUid);
      const assignedName =
        assignedToUid === actorUid ? actorName : assigned ? assigned.displayName : null;

      await updateSupportTicketAdmin({
        actorUid,
        actorRole: privilege.role || 'platform_support',
        ticketId: ticket.id,
        status,
        priority,
        assignedToUid,
        assignedToName: assignedName,
      });
      setSelectedTicket({
        ...ticket,
        status,
        priority,
        assignedToUid,
        assignedToName: assignedName,
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || !replyText.trim()) return;
    setBusy(true);
    try {
      await sendSupportTicketMessage({
        ticketId: selectedTicket.id,
        senderUid: actorUid,
        senderName: actorName,
        senderRole: privilege.role === 'platform_support' ? 'support' : 'admin',
        body: replyText,
      });
      setReplyText('');
    } finally {
      setBusy(false);
    }
  };

  const handleStartBreakGlass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTicket || sessionReason.trim().length < 5) return;
    setBusy(true);
    try {
      const sessionId = await startAuditedSupportSession({
        actorUid,
        actorRole: privilege.role || 'platform_support',
        actorName,
        targetUid: selectedTicket.authorUid,
        targetName: selectedTicket.authorDisplayName,
        ticketId: selectedTicket.id,
        reason: sessionReason,
        durationMinutes,
      });
      setSessionReason('');
      await onRefresh();
      const loaded = await inspectAccountReadOnly({
        actorUid,
        actorRole: privilege.role || 'platform_support',
        targetUid: selectedTicket.authorUid,
        sessionId,
      });
      setInspection(loaded);
      setInspectSessionId(sessionId);
    } finally {
      setBusy(false);
    }
  };

  const handleInspectActiveSession = async (session: SupportSession) => {
    setBusy(true);
    try {
      const loaded = await inspectAccountReadOnly({
        actorUid,
        actorRole: privilege.role || 'platform_support',
        targetUid: session.targetUid,
        sessionId: session.id,
      });
      setInspection(loaded);
      setInspectSessionId(session.id);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeSession = async (session: SupportSession) => {
    setBusy(true);
    try {
      await revokeAuditedSupportSession({
        session,
        actorUid,
        actorRole: privilege.role || 'platform_support',
      });
      if (inspectSessionId === session.id) {
        setInspection(null);
        setInspectSessionId(null);
      }
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const activeSessions = snapshot.supportSessions.filter(
    (s) => s.status === 'active' && timestampToMillis(s.expiresAt) > Date.now()
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          {isFr ? 'Support & Assistance exceptionnelle' : 'Support Inbox & Audited Break-Glass Access'}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {isFr
            ? 'Aucune usurpation silencieuse : toute session d’assistance exige un motif, reste en lecture seule, expire automatiquement et est visible par l’utilisateur.'
            : 'Zero silent impersonation: every support session requires a mandatory reason, is strictly read-only, expires automatically, and is visible to the user.'}
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Ticket Inbox */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold uppercase tracking-wider text-slate-500">
            {isFr ? 'Demandes d’assistance' : 'Support Tickets'} ({snapshot.supportTickets.length})
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[540px] overflow-y-auto">
            {snapshot.supportTickets.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                {isFr ? 'Aucun ticket soumis.' : 'No tickets submitted yet.'}
              </div>
            ) : (
              snapshot.supportTickets.map((ticket) => (
                <button
                  key={ticket.id}
                  type="button"
                  onClick={() => {
                    setSelectedTicket(ticket);
                    setInspection(null);
                  }}
                  className={`w-full text-left p-4 hover:bg-slate-50 dark:hover:bg-slate-800/40 space-y-1 ${
                    selectedTicket?.id === ticket.id ? 'bg-indigo-50/60 dark:bg-indigo-950/30' : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                      {ticket.subject}
                    </span>
                    <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-medium">
                      {ticket.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {ticket.authorDisplayName} · {ticket.profileContext} · {ticket.priority}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        {/* Ticket Thread & Break-glass Launcher */}
        <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-5">
          {!selectedTicket ? (
            <div className="py-16 text-center text-slate-400">
              <LifeBuoy className="w-8 h-8 mx-auto mb-2 opacity-60" />
              <p className="text-sm">
                {isFr
                  ? 'Sélectionnez une demande pour consulter les échanges ou ouvrir une session d’assistance encadrée.'
                  : 'Select a ticket to inspect conversation or start an audited read-only support session.'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                    {selectedTicket.subject}
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5 break-all">
                    {selectedTicket.authorDisplayName} ({selectedTicket.authorEmail || selectedTicket.authorUid}) ·{' '}
                    {selectedTicket.profileContext}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <select
                    disabled={busy}
                    value={selectedTicket.status}
                    onChange={(e) =>
                      void handleUpdateMeta(
                        selectedTicket,
                        e.target.value as SupportTicketStatus,
                        selectedTicket.priority,
                        selectedTicket.assignedToUid || null
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="open">open</option>
                    <option value="in_progress">in_progress</option>
                    <option value="resolved">resolved</option>
                    <option value="closed">closed</option>
                  </select>

                  <select
                    disabled={busy}
                    value={selectedTicket.assignedToUid || ''}
                    onChange={(e) =>
                      void handleUpdateMeta(
                        selectedTicket,
                        selectedTicket.status,
                        selectedTicket.priority,
                        e.target.value || null
                      )
                    }
                    className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                  >
                    <option value="">{isFr ? 'Non attribué' : 'Unassigned'}</option>
                    <option value={actorUid}>
                      {actorName} ({isFr ? 'Moi' : 'Me'})
                    </option>
                    {supportStaffList.map((op) => (
                      <option key={op.uid} value={op.uid}>
                        {op.displayName} ({op.role})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3 text-sm text-slate-700 dark:text-slate-300">
                {selectedTicket.description}
              </div>

              {/* Messages */}
              <div className="space-y-2.5 max-h-52 overflow-y-auto">
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg p-3 text-xs ${
                      msg.senderRole === 'user'
                        ? 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
                        : 'bg-indigo-50 dark:bg-indigo-950/40 text-indigo-900 dark:text-indigo-200 border border-indigo-200 dark:border-indigo-900'
                    }`}
                  >
                    <div className="flex justify-between font-semibold mb-1">
                      <span>
                        {msg.senderName} ({msg.senderRole})
                      </span>
                      <span className="text-[10px] opacity-70">
                        {timestampToMillis(msg.createdAt)
                          ? new Date(timestampToMillis(msg.createdAt)).toLocaleString()
                          : ''}
                      </span>
                    </div>
                    <p>{msg.body}</p>
                  </div>
                ))}
              </div>

              <form onSubmit={(e) => void handleSendReply(e)} className="flex gap-2">
                <input
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={isFr ? 'Répondre au demandeur...' : 'Reply to user...'}
                  className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy || !replyText.trim()}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                  {isFr ? 'Envoyer' : 'Send'}
                </button>
              </form>

              {/* Break-glass Read-Only Assistance Box */}
              <form
                onSubmit={(e) => void handleStartBreakGlass(e)}
                className="rounded-xl border border-amber-500/30 bg-amber-50/50 dark:bg-amber-950/20 p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                  <ShieldAlert className="w-4 h-4" />
                  <span>
                    {isFr
                      ? 'Assistance exceptionnelle en lecture seule (tracé & limité)'
                      : 'Exceptional Read-Only Support Access (Audited & Time-Boxed)'}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
                  <input
                    required
                    minLength={5}
                    value={sessionReason}
                    onChange={(e) => setSessionReason(e.target.value)}
                    placeholder={
                      isFr
                        ? 'Motif obligatoire (min 5 car.)...'
                        : 'Mandatory diagnostic reason...'
                    }
                    className="sm:col-span-2 px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-sm"
                  />
                  <select
                    value={durationMinutes}
                    onChange={(e) => setDurationMinutes(Number(e.target.value))}
                    className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-sm"
                  >
                    <option value={15}>15 min max</option>
                    <option value={30}>30 min max</option>
                    <option value={60}>60 min max</option>
                  </select>
                </div>

                <button
                  type="submit"
                  disabled={busy || sessionReason.trim().length < 5}
                  className="px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Lock className="w-3.5 h-3.5" />
                  {isFr
                    ? 'Ouvrir session lecture seule & inspecter'
                    : 'Start Read-Only Support Session'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>

      {/* Active Break-Glass Sessions + Read-Only Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isFr ? 'Sessions d’assistance actives' : 'Active Break-Glass Sessions'} (
            {activeSessions.length})
          </h3>
          {activeSessions.length === 0 ? (
            <p className="text-xs text-slate-400">
              {isFr ? 'Aucune session temporaire active.' : 'No active support sessions.'}
            </p>
          ) : (
            <div className="space-y-2.5">
              {activeSessions.map((s) => (
                <div
                  key={s.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 break-words">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {s.actorName} → {s.targetName} (read_only)
                    </div>
                    <div className="text-slate-500">
                      {isFr ? 'Motif :' : 'Reason:'} {s.reason}
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isFr ? 'Expire à' : 'Expires'}:{' '}
                      {new Date(timestampToMillis(s.expiresAt)).toLocaleTimeString()}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {s.actorUid === actorUid && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleInspectActiveSession(s)}
                        className="px-2.5 py-1 rounded bg-indigo-500/10 text-indigo-600 font-medium inline-flex items-center gap-1"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        {isFr ? 'Consulter' : 'Inspect'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRevokeSession(s)}
                      className="px-2.5 py-1 rounded bg-rose-500/10 text-rose-600 font-medium inline-flex items-center gap-1"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {isFr ? 'Révoquer' : 'Revoke'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {isFr ? 'Inspection lecture seule (journalisée)' : 'Audited Read-Only Inspection'}
          </h3>
          {!inspection ? (
            <p className="text-xs text-slate-400">
              {isFr
                ? 'Démarrez ou sélectionnez une session active pour consulter un dossier en lecture seule.'
                : 'Start or open an active support session to inspect account state read-only.'}
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-3">
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {inspection.account?.displayName || '—'} ({inspection.email || '—'})
                </div>
                <div className="text-slate-500 mt-0.5">
                  Status: {inspection.account?.accountStatus || 'active'} · Language:{' '}
                  {inspection.account?.preferredLanguage}
                </div>
              </div>
              <div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isFr ? 'Écoles :' : 'Schools:'}{' '}
                </span>
                {inspection.schoolLinks.map((l) => `${l.schoolName} (${l.role})`).join(', ') || '—'}
              </div>
              <div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isFr ? 'Familles :' : 'Families:'}{' '}
                </span>
                {inspection.familyLinks.map((l) => `${l.familyName} (${l.role})`).join(', ') || '—'}
              </div>
              <div>
                <span className="font-semibold text-slate-700 dark:text-slate-300">
                  {isFr ? 'Dossiers académiques :' : 'Academic Profiles:'}{' '}
                </span>
                {inspection.profiles
                  .map((p) => `${p.firstName} ${p.lastName} [${p.managementOwnerType}]`)
                  .join(', ') || '—'}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SuperAdminSupportView;
