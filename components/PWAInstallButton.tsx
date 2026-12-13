import React, { useState } from 'react';
import { Download, Monitor, Share, Smartphone, X } from 'lucide-react';
import { Language } from '../types';
import { translations } from '../translations';
import { PwaBrowserKind, PwaDeviceOS, usePWAInstall } from '../src/hooks/usePWAInstall';
import Logo from './Logo';

interface PWAInstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  deviceOS: PwaDeviceOS;
  browserKind: PwaBrowserKind;
  t: any;
}

export const PWAInstallGuideModal: React.FC<PWAInstallGuideModalProps> = ({
  isOpen,
  onClose,
  deviceOS,
  browserKind,
  t,
}) => {
  if (!isOpen) return null;

  const steps: string[] =
    deviceOS === 'ios'
      ? [t.pwaGuideIosStep1, t.pwaGuideIosStep2]
      : deviceOS === 'android'
        ? [t.pwaGuideAndroidStep1, t.pwaGuideAndroidStep2]
        : [t.pwaGuideDesktopStep1, t.pwaGuideDesktopStep2];

  const platformBadge =
    deviceOS === 'ios'
      ? 'iPhone / iPad'
      : deviceOS === 'android'
        ? 'Android'
        : browserKind === 'edge'
          ? 'Microsoft Edge'
          : browserKind === 'chrome'
            ? 'Google Chrome'
            : browserKind === 'safari'
              ? 'Safari'
              : browserKind === 'firefox'
                ? 'Firefox'
                : 'Navigateur';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-guide-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Logo showWordmark={false} size="md" />
            <div className="min-w-0">
              <h3
                id="pwa-guide-title"
                className="text-base font-bold text-slate-900 dark:text-slate-100 leading-tight"
              >
                {t.pwaGuideTitle}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {platformBadge}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
            aria-label={t.closeBtn}
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          {t.pwaGuideSubtitle}
        </p>

        <ol className="space-y-2.5 text-sm text-slate-700 dark:text-slate-200">
          {steps.map((step, idx) => (
            <li
              key={idx}
              className="flex items-start gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-700/80"
            >
              <span className="w-6 h-6 rounded-full bg-blue-600 text-white text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <span className="leading-snug">{step}</span>
            </li>
          ))}
        </ol>

        <div className="flex items-start gap-2.5 rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200/70 dark:border-blue-800/60 p-3 text-xs text-blue-800 dark:text-blue-200">
          {deviceOS === 'ios' ? (
            <Share size={15} className="shrink-0 mt-0.5" />
          ) : deviceOS === 'android' ? (
            <Smartphone size={15} className="shrink-0 mt-0.5" />
          ) : (
            <Monitor size={15} className="shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{t.pwaGuideNote}</span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-blue-600 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 transition-colors"
        >
          {t.closeBtn}
        </button>
      </div>
    </div>
  );
};

interface PWAInstallButtonProps {
  t?: any;
  language?: Language;
  compactOnMobile?: boolean;
  className?: string;
}

const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  t: providedT,
  language = 'fr',
  compactOnMobile = false,
  className = '',
}) => {
  const t = providedT || translations[language];
  const { isInstallable, isInstalled, deviceOS, browserKind, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 min-h-[36px] text-xs font-semibold shadow-sm transition-colors whitespace-nowrap shrink-0 ${className}`}
        title={t.installPwaBtn}
        aria-label={t.installPwaBtn}
      >
        <Download size={14} className="shrink-0" />
        {compactOnMobile ? (
          <>
            <span className="sm:hidden">{t.installPwaShort}</span>
            <span className="hidden sm:inline">{t.installPwaBtn}</span>
          </>
        ) : (
          <span>{t.installPwaBtn}</span>
        )}
      </button>

      <PWAInstallGuideModal
        isOpen={showGuide}
        onClose={() => setShowGuide(false)}
        deviceOS={deviceOS}
        browserKind={browserKind}
        t={t}
      />
    </>
  );
};

export default PWAInstallButton;
