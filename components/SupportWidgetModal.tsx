import React, { useEffect, useState } from 'react';
import { LifeBuoy, Plus, Send, ShieldAlert, X } from 'lucide-react';
import {
  Language,
  SupportMessage,
  SupportSession,
  SupportTicket,
  SupportTicketPriority,
  WorkspaceSpace,
} from '../types';
import {
  closeTicketByAuthor,
  createUserSupportTicket,
  revokeAuditedSupportSession,
  sendSupportTicketMessage,
  subscribeTicketMessages,
  subscribeUserSupportTickets,
  timestampToMillis,
} from '../src/services/superAdminService';

interface SupportWidgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  language: Language;
  uid: string;
  displayName: string;
  email?: string | null;
  activeSpace: WorkspaceSpace;
  activeBreakGlassSessions: SupportSession[];
}

const SupportWidgetModal: React.FC<SupportWidgetModalProps> = ({
  isOpen,
  onClose,
  language,
  uid,
  displayName,
  email,
  activeSpace,
  activeBreakGlassSessions,
}) => {
  const isFr = language === 'fr';
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [selected, setSelected] = useState<SupportTicket | null>(null);
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [showNewForm, setShowNewForm] = useState(false);

  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<SupportTicketPriority>('normal');
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen || !uid) return;
    const unsub = subscribeUserSupportTickets(uid, (list) => {
      setTickets(list);
      if (list.length > 0 && !selected) {
        setSelected(list[0]);
      }
    });
    return unsub;
  }, [isOpen, uid]);

  useEffect(() => {
    if (!selected) {
      setMessages([]);
      return;
    }
    const unsub = subscribeTicketMessages(selected.id, setMessages);
    return unsub;
  }, [selected]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) return;
    setBusy(true);
    try {
      await createUserSupportTicket({
        authorUid: uid,
        authorDisplayName: displayName,
        authorEmail: email,
        profileContext: activeSpace,
        subject,
        description,
        priority,
      });
      setSubject('');
      setDescription('');
      setShowNewForm(false);
    } finally {
      setBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !reply.trim()) return;
    setBusy(true);
    try {
      await sendSupportTicketMessage({
        ticketId: selected.id,
        senderUid: uid,
        senderName: displayName,
        senderRole: 'user',
        body: reply,
      });
      setReply('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 backdrop-blur-sm p-2 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[92dvh] sm:max-h-[85dvh]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2 min-w-0">
            <LifeBuoy className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {isFr ? 'Assistance & Tickets TRIMO' : 'TRIMO Support Center'}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNewForm((v) => !v)}
              className="inline-flex items-center gap-1 px-3 py-2 sm:py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
            >
              <Plus className="w-3.5 h-3.5" />
              {isFr ? 'Nouvelle demande' : 'New Ticket'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label={isFr ? 'Fermer' : 'Close'}
              className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 min-w-[40px] min-h-[40px] flex items-center justify-center"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Active Break-glass Transparency Banner */}
        {activeBreakGlassSessions.length > 0 && (
          <div className="mx-5 mt-4 rounded-xl border border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2 text-xs">
            {activeBreakGlassSessions.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    {isFr
                      ? `Assistance lecture seule active par ${s.actorName} (Motif : ${s.reason})`
                      : `Active read-only support inspection by ${s.actorName} (Reason: ${s.reason})`}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    void revokeAuditedSupportSession({ session: s, actorUid: uid, actorRole: 'user' })
                  }
                  className="px-2.5 py-1 rounded bg-rose-600 text-white font-semibold"
                >
                  {isFr ? 'Révoquer l’accès' : 'Revoke Access'}
                </button>
              </div>
            ))}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 overscroll-contain">
          {showNewForm ? (
            <form onSubmit={(e) => void handleCreateTicket(e)} className="space-y-3 text-sm">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  required
                  minLength={2}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={isFr ? 'Objet de la demande...' : 'Ticket subject...'}
                  className="sm:col-span-2 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as SupportTicketPriority)}
                  className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="low">{isFr ? 'Priorité basse' : 'Low'}</option>
                  <option value="normal">{isFr ? 'Normale' : 'Normal'}</option>
                  <option value="high">{isFr ? 'Haute' : 'High'}</option>
                  <option value="urgent">{isFr ? 'Urgente' : 'Urgent'}</option>
                </select>
              </div>
              <textarea
                required
                minLength={5}
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder={
                  isFr
                    ? 'Décrivez précisément votre problème ou votre demande d’affiliation...'
                    : 'Describe your issue or request...'
                }
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewForm(false)}
                  className="px-4 py-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {isFr ? 'Annuler' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  {isFr ? 'Envoyer la demande' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 pb-3 md:pb-0 md:pr-3 max-h-44 md:max-h-[55vh] overflow-y-auto">
                {tickets.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    {isFr ? 'Aucune demande d’assistance.' : 'No support tickets yet.'}
                  </p>
                ) : (
                  tickets.map((tkt) => (
                    <button
                      key={tkt.id}
                      type="button"
                      onClick={() => setSelected(tkt)}
                      className={`w-full text-left p-3 rounded-lg border text-xs ${
                        selected?.id === tkt.id
                          ? 'border-indigo-500 bg-indigo-50/60 dark:bg-indigo-950/30'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {tkt.subject}
                      </div>
                      <div className="text-slate-500 mt-0.5">
                        {tkt.status} · {tkt.priority}
                      </div>
                    </button>
                  ))
                )}
              </div>

              <div className="md:col-span-2 flex flex-col justify-between space-y-3">
                {!selected ? (
                  <p className="text-xs text-slate-400 py-10 text-center">
                    {isFr ? 'Sélectionnez ou créez un ticket.' : 'Select or create a ticket.'}
                  </p>
                ) : (
                  <>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {selected.subject}
                        </h3>
                        {selected.status !== 'closed' && (
                          <button
                            type="button"
                            onClick={() => void closeTicketByAuthor(selected.id)}
                            className="text-xs px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800"
                          >
                            {isFr ? 'Clôturer' : 'Close'}
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 p-3 rounded-lg">
                        {selected.description}
                      </p>

                      <div className="space-y-2 max-h-48 overflow-y-auto pt-1">
                        {messages.map((m) => (
                          <div
                            key={m.id}
                            className={`p-2.5 rounded-lg text-xs ${
                              m.senderRole === 'user'
                                ? 'bg-slate-100 dark:bg-slate-800'
                                : 'bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-900'
                            }`}
                          >
                            <div className="font-semibold mb-0.5">
                              {m.senderName}{' '}
                              <span className="text-[10px] text-slate-400">
                                {timestampToMillis(m.createdAt)
                                  ? new Date(timestampToMillis(m.createdAt)).toLocaleTimeString()
                                  : ''}
                              </span>
                            </div>
                            <p>{m.body}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    {selected.status !== 'closed' && (
                      <form onSubmit={(e) => void handleSendReply(e)} className="flex gap-2">
                        <input
                          value={reply}
                          onChange={(e) => setReply(e.target.value)}
                          placeholder={isFr ? 'Ajouter un message...' : 'Write a reply...'}
                          className="min-w-0 flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={busy || !reply.trim()}
                          className="shrink-0 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                        >
                          <Send className="w-3.5 h-3.5" />
                          {isFr ? 'Envoyer' : 'Send'}
                        </button>
                      </form>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SupportWidgetModal;
