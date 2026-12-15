import React, { useEffect, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { Language } from '../../types';

interface SuperAdminConfirmModalProps {
  isOpen: boolean;
  language: Language;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary' | 'warning';
  requireReason?: boolean;
  defaultReason?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void | Promise<void>;
}

const SuperAdminConfirmModal: React.FC<SuperAdminConfirmModalProps> = ({
  isOpen,
  language,
  title,
  description,
  confirmLabel,
  tone = 'warning',
  requireReason = true,
  defaultReason = '',
  busy = false,
  onCancel,
  onConfirm,
}) => {
  const [reason, setReason] = useState(defaultReason);

  useEffect(() => {
    if (isOpen) {
      setReason(defaultReason);
    }
  }, [isOpen, defaultReason]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, busy, onCancel]);

  if (!isOpen) return null;

  const isValid = !requireReason || reason.trim().length >= 3;
  const confirmClasses =
    tone === 'danger'
      ? 'bg-red-600 hover:bg-red-700 text-white'
      : tone === 'warning'
        ? 'bg-amber-600 hover:bg-amber-700 text-white'
        : 'bg-indigo-600 hover:bg-indigo-700 text-white';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden max-h-[92dvh] sm:max-h-[90dvh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-4 border-b border-slate-200 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto overscroll-contain">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{description}</p>

          <div>
            <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              {language === 'fr'
                ? requireReason
                  ? 'Motif obligatoire (journalisé)'
                  : 'Motif optionnel (journalisé)'
                : requireReason
                  ? 'Mandatory reason (audited)'
                  : 'Optional reason (audited)'}
            </label>
            <textarea
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder={
                language === 'fr'
                  ? 'Précisez la justification de cette décision...'
                  : 'Specify the operational justification...'
              }
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 px-4 sm:px-5 py-3.5 bg-slate-50 dark:bg-slate-950/50 border-t border-slate-200 dark:border-slate-800 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            {language === 'fr' ? 'Annuler' : 'Cancel'}
          </button>
          <button
            type="button"
            disabled={!isValid || busy}
            onClick={() => void onConfirm(reason.trim())}
            className={`w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold transition-colors disabled:opacity-50 ${confirmClasses}`}
          >
            {busy
              ? language === 'fr'
                ? 'Traitement...'
                : 'Processing...'
              : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default SuperAdminConfirmModal;
