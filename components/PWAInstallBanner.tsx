import React, { useState } from 'react';
import { Download, X } from 'lucide-react';
import { Language } from '../types';
import { translations } from '../translations';
import { usePWAInstall } from '../src/hooks/usePWAInstall';
import Logo from './Logo';
import { PWAInstallGuideModal } from './PWAInstallButton';

interface PWAInstallBannerProps {
  t?: any;
  language?: Language;
  className?: string;
}

const PWAInstallBanner: React.FC<PWAInstallBannerProps> = ({
  t: providedT,
  language = 'fr',
  className = '',
}) => {
  const t = providedT || translations[language];
  const {
    isInstallable,
    isInstalled,
    isBannerDismissed,
    deviceOS,
    browserKind,
    install,
    dismissBanner,
  } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled || isBannerDismissed) {
    return null;
  }

  const handleAction = async () => {
    if (isInstallable) {
      await install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      <section
        aria-label={t.pwaCardTitle}
        className={`relative bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl p-4 sm:p-5 shadow-sm ${className}`}
      >
        <button
          type="button"
          onClick={dismissBanner}
          className="absolute top-3 right-3 p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
          aria-label={t.pwaCardLater}
          title={t.pwaCardLater}
        >
          <X size={16} />
        </button>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pr-7 sm:pr-8">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0">
            <Logo showWordmark={false} size="lg" className="shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 leading-snug">
                {t.pwaCardTitle}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                {t.pwaCardDesc}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleAction()}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 text-xs sm:text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
            >
              <Download size={16} className="shrink-0" />
              <span>{t.installPwaBtn}</span>
            </button>
          </div>
        </div>
      </section>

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

export default PWAInstallBanner;
