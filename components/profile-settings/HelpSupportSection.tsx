import React, { useState } from 'react';
import { Language, PlatformGlobalConfig } from '../../types';
import {
  ChevronDown,
  FileText,
  HelpCircle,
  LifeBuoy,
  Mail,
  ShieldCheck,
} from 'lucide-react';

interface HelpSupportSectionProps {
  language: Language;
  globalConfig: PlatformGlobalConfig;
  onOpenSupport: () => void;
  t: any;
}

const HelpSupportSection: React.FC<HelpSupportSectionProps> = ({
  language,
  globalConfig,
  onOpenSupport,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;
  const faqs: Array<{ q: string; a: string }> = t.faqs || [];

  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          {ps.helpTitle}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {ps.helpSubtitle}
        </p>
      </div>

      {/* Contact Support & Version */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <LifeBuoy size={16} className="text-indigo-600 dark:text-indigo-400 shrink-0" />
            {isFr ? 'Contacter l’administration et le support' : 'Contact administration & support'}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isFr
              ? 'Ouvrez un ticket suivi ou écrivez à notre équipe d’assistance.'
              : 'Open a tracked support ticket or reach our support team.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-3 pt-1">
            {globalConfig.registrationContactEmail && (
              <span className="inline-flex items-center gap-1 font-mono text-slate-700 dark:text-slate-300 break-all">
                <Mail size={12} className="shrink-0" />
                {globalConfig.registrationContactEmail}
              </span>
            )}
            <span className="tabular-nums">
              TRIMO v{globalConfig.platformVersion || '2.0'}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSupport}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 shrink-0 self-start sm:self-auto"
        >
          <LifeBuoy size={14} />
          {isFr ? 'Ouvrir l’assistance' : 'Open support center'}
        </button>
      </div>

      {/* Interactive FAQ */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 dark:border-slate-700/80 flex items-center gap-2">
          <HelpCircle size={17} className="text-blue-600 dark:text-blue-400" />
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            {t.faqTitle || (isFr ? 'Questions fréquentes' : 'Frequently asked questions')}
          </h3>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-700/80">
          {faqs.map((faq, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div key={idx}>
                <button
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full px-4 sm:px-5 py-4 min-h-[44px] text-left flex items-center justify-between gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/40"
                >
                  <span className="min-w-0 text-left">{faq.q}</span>
                  <ChevronDown
                    size={16}
                    className={`shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {isOpen && (
                  <div className="px-4 sm:px-5 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                    {faq.a}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Terms & Privacy Policy */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-200 dark:divide-slate-700/80">
        <div>
          <button
            type="button"
            onClick={() => setLegalDoc(legalDoc === 'terms' ? null : 'terms')}
            className="w-full px-5 py-4 min-h-[44px] flex items-center justify-between gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/40"
          >
            <span className="inline-flex items-center gap-2">
              <FileText size={15} className="text-slate-500" />
              {isFr ? 'Conditions d’utilisation' : 'Terms of Service'}
            </span>
            <ChevronDown
              size={16}
              className={`transition-transform ${legalDoc === 'terms' ? 'rotate-180' : ''}`}
            />
          </button>
          {legalDoc === 'terms' && (
            <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p>
                {isFr
                  ? 'TRIMO fournit un environnement de suivi scolaire cloisonné entre élèves, parents et établissements validés. Les notes officielles saisies par un établissement ne peuvent être modifiées que par le personnel habilité de cet établissement.'
                  : 'TRIMO provides isolated academic tracking workspaces for students, parents, and verified schools. Official school grades can only be modified by authorized school staff.'}
              </p>
            </div>
          )}
        </div>

        <div>
          <button
            type="button"
            onClick={() => setLegalDoc(legalDoc === 'privacy' ? null : 'privacy')}
            className="w-full px-5 py-4 min-h-[44px] flex items-center justify-between gap-3 text-sm font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-700/40"
          >
            <span className="inline-flex items-center gap-2">
              <ShieldCheck size={15} className="text-slate-500" />
              {isFr ? 'Politique de confidentialité' : 'Privacy Policy'}
            </span>
            <ChevronDown
              size={16}
              className={`transition-transform ${legalDoc === 'privacy' ? 'rotate-180' : ''}`}
            />
          </button>
          {legalDoc === 'privacy' && (
            <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 dark:text-slate-300 space-y-2 leading-relaxed">
              <p>
                {isFr
                  ? 'Vos coordonnées privées (e-mail, téléphone, consentement) sont stockées dans un sous-document privé protégé et ne sont jamais exposées publiquement. Les partages d’espaces s’effectuent exclusivement par autorisation explicite liée à votre compte vérifié.'
                  : 'Your private contact details (email, phone, consent preference) are stored in a protected private record and are never exposed publicly. Space sharing requires explicit verified account authorization.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default HelpSupportSection;
