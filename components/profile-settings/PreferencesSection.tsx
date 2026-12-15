import React from 'react';
import { ConsentStatus, Language, ThemePreference } from '../../types';
import { Bell, Clock, Globe, Monitor, Moon, Shield, Sun } from 'lucide-react';

interface PreferencesSectionProps {
  language: Language;
  themePreference: ThemePreference;
  consentStatus: ConsentStatus;
  showChronoFlowFab: boolean;
  gradeAlertsEnabled: boolean;
  onLanguageChange: (lang: Language) => void;
  onThemePreferenceChange: (pref: ThemePreference) => void;
  onConsentChange: (granted: boolean) => void;
  onToggleChronoFlowFab: (enabled: boolean) => void;
  onToggleGradeAlerts: (enabled: boolean) => void;
  t: any;
}

const PreferencesSection: React.FC<PreferencesSectionProps> = ({
  language,
  themePreference,
  consentStatus,
  showChronoFlowFab,
  gradeAlertsEnabled,
  onLanguageChange,
  onThemePreferenceChange,
  onConsentChange,
  onToggleChronoFlowFab,
  onToggleGradeAlerts,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
          {ps.preferencesTitle}
        </h2>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
          {ps.preferencesSubtitle}
        </p>
      </div>

      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-200 dark:divide-slate-700/80">
        {/* Language */}
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Globe size={15} className="text-blue-600 dark:text-blue-400" />
              {t.language}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isFr ? 'Langue d’affichage de l’interface.' : 'Interface display language.'}
            </p>
          </div>
          <div className="inline-flex flex-wrap max-w-full p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start sm:self-auto">
            {(['fr', 'en'] as Language[]).map((lang) => (
              <button
                key={lang}
                type="button"
                onClick={() => onLanguageChange(lang)}
                className={`px-4 py-2 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                  language === lang
                    ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {lang === 'fr' ? 'Français' : 'English'}
              </button>
            ))}
          </div>
        </div>

        {/* Appearance */}
        <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {t.theme}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isFr
                ? 'Choisissez un thème fixe ou suivez l’apparence de votre appareil.'
                : 'Choose a fixed theme or follow your device preference.'}
            </p>
          </div>
          <div className="inline-flex flex-wrap max-w-full p-1 rounded-xl bg-slate-100 dark:bg-slate-900 self-start sm:self-auto">
            {(
              [
                { id: 'light', label: ps.appearanceLight, icon: Sun },
                { id: 'dark', label: ps.appearanceDark, icon: Moon },
                { id: 'system', label: ps.appearanceSystem, icon: Monitor },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onThemePreferenceChange(opt.id)}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    themePreference === opt.id
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Icon size={14} />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Notifications / Alerts */}
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bell size={15} className="text-indigo-600 dark:text-indigo-400" />
              {isFr ? 'Alertes de notes, examens et partages' : 'Grade, exam & share alerts'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isFr
                ? 'Afficher les bannières automatiques lorsqu’un nouvel accès partagé ou événement est détecté.'
                : 'Show in-app banners when a new shared workspace or event arrives.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={gradeAlertsEnabled}
            onClick={() => onToggleGradeAlerts(!gradeAlertsEnabled)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              gradeAlertsEnabled ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                gradeAlertsEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* ChronoFlow Study Timer FAB */}
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Clock size={15} className="text-emerald-600 dark:text-emerald-400" />
              {isFr ? 'Raccourci minuteur d’étude ChronoFlow' : 'ChronoFlow study timer shortcut'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isFr
                ? 'Afficher le bouton rapide ChronoFlow dans votre espace de travail.'
                : 'Show the quick ChronoFlow button inside your workspace.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={showChronoFlowFab}
            onClick={() => onToggleChronoFlowFab(!showChronoFlowFab)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              showChronoFlowFab ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                showChronoFlowFab ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        {/* Analytics / Consent */}
        <div className="p-4 sm:p-5 flex items-center justify-between gap-4">
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Shield size={15} className="text-slate-600 dark:text-slate-300" />
              {isFr ? 'Mesures d’audience et amélioration' : 'Usage analytics & improvements'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isFr
                ? 'Autoriser les statistiques anonymisées d’amélioration produit.'
                : 'Allow anonymized product improvement analytics.'}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={consentStatus === 'granted'}
            onClick={() => onConsentChange(consentStatus !== 'granted')}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors ${
              consentStatus === 'granted' ? 'bg-blue-600' : 'bg-slate-300 dark:bg-slate-700'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white transition-transform ${
                consentStatus === 'granted' ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>
    </div>
  );
};

export default PreferencesSection;
