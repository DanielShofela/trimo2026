import React, { useEffect, useRef } from 'react';
import { Bell, CheckCircle2, X } from 'lucide-react';
import { Language, PlatformNotification } from '../types';

interface NotificationBellMenuProps {
  notifications: PlatformNotification[];
  language: Language;
  isOpen: boolean;
  onToggle: () => void;
  onClose: () => void;
  onMarkRead: (notificationId: string) => void | Promise<void>;
  className?: string;
}

const NotificationBellMenu: React.FC<NotificationBellMenuProps> = ({
  notifications,
  language,
  isOpen,
  onToggle,
  onClose,
  onMarkRead,
  className = '',
}) => {
  const isFr = language === 'fr';
  const containerRef = useRef<HTMLDivElement>(null);
  const mobileSheetRef = useRef<HTMLDivElement>(null);

  const unreadCount = notifications.filter((n) => !n.read).length;

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      const inContainer = containerRef.current?.contains(target);
      const inMobileSheet = mobileSheetRef.current?.contains(target);
      if (!inContainer && !inMobileSheet) {
        onClose();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown, { passive: true });
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen, onClose]);

  const handleMarkAllRead = () => {
    notifications
      .filter((n) => !n.read)
      .forEach((n) => {
        void onMarkRead(n.id);
      });
  };

  const renderList = (listMaxHeightClass: string) => {
    if (notifications.length === 0) {
      return (
        <div className="py-6 px-3 text-center space-y-1">
          <Bell className="w-6 h-6 mx-auto text-slate-300 dark:text-slate-600" />
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isFr ? 'Aucune notification.' : 'No notifications.'}
          </p>
        </div>
      );
    }

    return (
      <div className={`${listMaxHeightClass} overflow-y-auto overscroll-contain space-y-2 pr-0.5`}>
        {notifications.slice(0, 12).map((n) => (
          <button
            key={n.id}
            type="button"
            onClick={() => {
              if (!n.read) void onMarkRead(n.id);
            }}
            className={`w-full text-left p-3 rounded-xl border text-xs transition-colors ${
              n.read
                ? 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800/50 opacity-75 hover:opacity-100'
                : 'border-indigo-300 dark:border-indigo-700 bg-indigo-50/80 dark:bg-indigo-950/40 hover:bg-indigo-100/70 dark:hover:bg-indigo-950/60'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="font-bold text-slate-900 dark:text-slate-100 break-words">
                {n.title}
              </p>
              {!n.read && (
                <span className="shrink-0 text-[10px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
                  {isFr ? 'Nouveau' : 'New'}
                </span>
              )}
            </div>
            <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed break-words">
              {n.body}
            </p>
          </button>
        ))}
      </div>
    );
  };

  return (
    <div ref={containerRef} className={`relative shrink-0 ${className}`}>
      <button
        type="button"
        onClick={onToggle}
        className="relative inline-flex items-center justify-center min-w-[44px] min-h-[44px] sm:min-w-[38px] sm:min-h-[38px] p-2 rounded-xl sm:rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
        aria-label="Notifications"
        aria-expanded={isOpen}
        aria-haspopup="dialog"
      >
        <Bell size={18} />
        {unreadCount > 0 && (
          <span className="absolute top-1 right-1 sm:-top-0.5 sm:-right-0.5 min-w-[17px] h-[17px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center leading-none shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Desktop & Tablet anchored popover (>= 640px): opens cleanly below header without obscuring right-side profile or left brand */}
      {isOpen && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="hidden sm:flex flex-col absolute right-0 top-full mt-2 w-80 md:w-96 max-w-[calc(100vw-2rem)] max-h-[min(28rem,calc(100dvh-5.5rem))] bg-white dark:bg-slate-800 rounded-2xl shadow-xl border border-slate-200 dark:border-slate-700 p-3.5 z-50"
        >
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-700 pb-2.5 mb-2.5 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Notifications
              </span>
              {unreadCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 text-[10px] font-bold tabular-nums">
                  {unreadCount}
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                >
                  <CheckCircle2 size={12} />
                  {isFr ? 'Tout lire' : 'Read all'}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                aria-label={isFr ? 'Fermer' : 'Close'}
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {renderList('max-h-[21rem]')}
        </div>
      )}

      {/* Mobile bottom sheet (< 640px): never overlaps header buttons or user avatar */}
      {isOpen && (
        <div
          className="sm:hidden fixed inset-0 z-50 flex flex-col justify-end bg-slate-950/50 backdrop-blur-[1px]"
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
          onClick={onClose}
        >
          <div
            ref={mobileSheetRef}
            onClick={(e) => e.stopPropagation()}
            className="w-full bg-white dark:bg-slate-800 rounded-t-2xl border-t border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col max-h-[78dvh] pb-[max(1rem,env(safe-area-inset-bottom))]"
          >
            <div className="pt-2.5 pb-1 flex justify-center shrink-0">
              <span className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
            </div>

            <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bell size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  Notifications
                </span>
                {unreadCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-rose-100 dark:bg-rose-900/40 text-rose-700 dark:text-rose-300 text-[11px] font-bold tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                  >
                    <CheckCircle2 size={14} />
                    {isFr ? 'Tout lire' : 'Read all'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center justify-center min-w-[44px] min-h-[44px] rounded-xl text-slate-500 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                  aria-label={isFr ? 'Fermer les notifications' : 'Close notifications'}
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="p-4 flex-1 overflow-y-auto overscroll-contain">
              {renderList('')}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBellMenu;
