import React, { useState } from 'react';
import { User, signOut } from 'firebase/auth';
import {
  AlertTriangle,
  ArrowLeft,
  Bell,
  CheckCircle2,
  Clock,
  FilePlus2,
  LifeBuoy,
  LogOut,
  Mail,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import {
  Language,
  PlatformGlobalConfig,
  PlatformNotification,
  RegistrationRequest,
  Theme,
} from '../types';
import { auth } from '../src/firebase/client';
import { markNotificationRead } from '../src/services/registrationService';
import Logo from './Logo';
import PWAInstallButton from './PWAInstallButton';

interface WaitingRoomScreenProps {
  user: User;
  language: Language;
  theme: Theme;
  onToggleLanguage: () => void;
  onToggleTheme: () => void;
  request: RegistrationRequest;
  notifications: PlatformNotification[];
  globalConfig: PlatformGlobalConfig;
  onCompleteApplication: () => void;
  onOpenContactSupport: () => void;
  onRefreshStatus: () => void;
  onBackToSpaces?: () => void;
}

const STATUS_META: Record<
  RegistrationRequest['status'],
  { fr: string; en: string; toneClass: string }
> = {
  PENDING: {
    fr: 'PENDING — En attente de prise en charge',
    en: 'PENDING — Awaiting administrative review',
    toneClass: 'text-amber-700 dark:text-amber-300 border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30',
  },
  UNDER_REVIEW: {
    fr: 'UNDER_REVIEW — En cours d’examen',
    en: 'UNDER_REVIEW — Under administrative review',
    toneClass: 'text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/30',
  },
  ADDITIONAL_INFO_REQUIRED: {
    fr: 'ADDITIONAL_INFO_REQUIRED — Documents complémentaires requis',
    en: 'ADDITIONAL_INFO_REQUIRED — Additional info required',
    toneClass: 'text-orange-700 dark:text-orange-300 border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/30',
  },
  APPROVED: {
    fr: 'APPROVED — Dossier approuvé',
    en: 'APPROVED — Application approved',
    toneClass: 'text-emerald-700 dark:text-emerald-300 border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30',
  },
  REJECTED: {
    fr: 'REJECTED — Demande refusée',
    en: 'REJECTED — Application rejected',
    toneClass: 'text-rose-700 dark:text-rose-300 border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30',
  },
  EXPIRED: {
    fr: 'EXPIRED — Dossier expiré',
    en: 'EXPIRED — Application expired',
    toneClass: 'text-slate-600 dark:text-slate-300 border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800',
  },
};

function formatSubmissionDate(ts: any, lang: Language): string {
  if (!ts) return '—';
  let ms = 0;
  if (typeof ts?.toMillis === 'function') ms = ts.toMillis();
  else if (typeof ts?.seconds === 'number') ms = ts.seconds * 1000;
  else ms = Date.parse(String(ts));
  if (!ms || isNaN(ms)) return '—';
  return new Date(ms).toLocaleDateString(lang === 'fr' ? 'fr-FR' : 'en-US', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const WaitingRoomScreen: React.FC<WaitingRoomScreenProps> = ({
  user,
  language,
  theme,
  onToggleLanguage,
  onToggleTheme,
  request,
  notifications,
  globalConfig,
  onCompleteApplication,
  onOpenContactSupport,
  onRefreshStatus,
  onBackToSpaces,
}) => {
  const isFr = language === 'fr';
  const [refreshing, setRefreshing] = useState(false);

  const adminEmail = globalConfig.registrationContactEmail?.trim() || null;
  const statusMeta = STATUS_META[request.status] || STATUS_META.PENDING;
  const profileLabel =
    request.profileType === 'school'
      ? isFr
        ? 'TRIMO ÉCOLE'
        : 'TRIMO SCHOOL'
      : request.profileType === 'parent'
        ? isFr
          ? 'TRIMO PARENT'
          : 'TRIMO PARENT'
        : isFr
          ? 'TRIMO ÉLÈVE'
          : 'TRIMO STUDENT';

  const handleRefresh = () => {
    setRefreshing(true);
    onRefreshStatus();
    setTimeout(() => setRefreshing(false), 600);
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 py-5 sm:py-6 px-3.5 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5 sm:space-y-6">
        {/* Header bar */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0">
            <Logo size="sm" className="shrink-0" />
            <span className="text-xs font-mono text-slate-500 truncate min-w-0">{user.email}</span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <PWAInstallButton language={language} compactOnMobile />
            {onBackToSpaces && (
              <button
                type="button"
                onClick={onBackToSpaces}
                className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                {isFr ? 'Espaces' : 'Workspaces'}
              </button>
            )}
            <button
              type="button"
              onClick={onToggleLanguage}
              className="px-2.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {language.toUpperCase()}
            </button>
            <button
              type="button"
              onClick={onToggleTheme}
              className="px-2.5 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
            >
              {theme === 'dark' ? 'Clair' : 'Sombre'}
            </button>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] rounded-lg border border-slate-300 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <LogOut className="w-3.5 h-3.5" />
              {isFr ? 'Déconnexion' : 'Sign out'}
            </button>
          </div>
        </div>

        {/* Main Validation Card */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-8 space-y-5 sm:space-y-6">
          <div className="flex items-start gap-4">
            <div
              className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                request.status === 'REJECTED'
                  ? 'bg-rose-500/10 text-rose-600'
                  : request.status === 'ADDITIONAL_INFO_REQUIRED'
                    ? 'bg-orange-500/10 text-orange-600'
                    : request.status === 'APPROVED'
                      ? 'bg-emerald-500/10 text-emerald-600'
                      : 'bg-blue-500/10 text-blue-600'
              }`}
            >
              {request.status === 'REJECTED' ? (
                <XCircle className="w-6 h-6" />
              ) : request.status === 'ADDITIONAL_INFO_REQUIRED' ? (
                <AlertTriangle className="w-6 h-6" />
              ) : request.status === 'APPROVED' ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <Clock className="w-6 h-6" />
              )}
            </div>
            <div className="space-y-2 flex-1">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                DEMANDE D'INSCRIPTION EN COURS DE VALIDATION.
              </h1>
              <div className={`inline-block px-3 py-1 rounded-md border text-xs font-semibold ${statusMeta.toneClass}`}>
                {statusMeta[language]}
              </div>
            </div>
          </div>

          {/* Exact required body message */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300 space-y-3">
            <p>Votre demande d'inscription à TRIMO a bien été enregistrée.</p>
            <p>
              Notre équipe administrative va examiner les informations et les documents transmis.
            </p>
            <p>Votre compte sera activé après validation de votre dossier.</p>
            <p>Vous recevrez une notification dès qu'une décision sera prise.</p>
            <p className="font-semibold text-slate-900 dark:text-slate-100">
              Merci de votre patience.
            </p>
          </div>

          {/* Additional Info Required Prompt */}
          {request.status === 'ADDITIONAL_INFO_REQUIRED' && (
            <div className="rounded-xl border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/30 p-5 space-y-3">
              <div className="text-sm font-bold text-orange-800 dark:text-orange-300">
                {isFr
                  ? 'Action requise : compléments demandés par l’administrateur'
                  : 'Action required: additional information requested'}
              </div>
              <p className="text-sm text-orange-900 dark:text-orange-200">
                {request.additionalInfoPrompt ||
                  (isFr
                    ? 'Veuillez joindre les justificatifs complémentaires demandés.'
                    : 'Please upload the requested complementary documents.')}
              </p>
              <button
                type="button"
                onClick={onCompleteApplication}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-700 text-white text-sm font-semibold"
              >
                <FilePlus2 className="w-4 h-4" />
                {isFr
                  ? 'Compléter mon dossier sans recommencer'
                  : 'Complete my application without restarting'}
              </button>
            </div>
          )}

          {/* Rejection Reason */}
          {request.status === 'REJECTED' && (
            <div className="rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 p-5 space-y-2">
              <div className="text-sm font-bold text-rose-800 dark:text-rose-300">
                {isFr ? 'Motif du refus administratif :' : 'Administrative rejection reason:'}
              </div>
              <p className="text-sm text-rose-900 dark:text-rose-200">
                {request.rejectionReason || '—'}
              </p>
            </div>
          )}

          {/* Reference metadata grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm pt-2">
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">
                {isFr ? 'Numéro de référence' : 'Reference number'}
              </div>
              <div className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                {request.referenceCode}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">
                {isFr ? 'Date de soumission' : 'Submission date'}
              </div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {formatSubmissionDate(request.createdAt, language)}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">
                {isFr ? 'Type de profil' : 'Profile type'}
              </div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {profileLabel}
              </div>
            </div>
            <div className="rounded-lg border border-slate-200 dark:border-slate-800 p-3.5">
              <div className="text-xs text-slate-500">
                {isFr ? 'Adresse e-mail administrative' : 'Administrative contact email'}
              </div>
              <div className="font-medium text-slate-900 dark:text-slate-100 mt-0.5 flex items-center gap-1.5 break-all">
                <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                {adminEmail ? (
                  <a
                    href={`mailto:${adminEmail}?subject=${encodeURIComponent(`TRIMO - ${request.referenceCode}`)}`}
                    className="text-blue-600 dark:text-blue-400 hover:underline"
                  >
                    {adminEmail}
                  </a>
                ) : (
                  <span className="text-xs text-slate-500">
                    {isFr
                      ? 'Support intégré ci-dessous (aucun e-mail public configuré)'
                      : 'Use integrated support button below'}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Actions bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onOpenContactSupport}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-800 hover:opacity-90 text-white text-sm font-semibold"
            >
              <LifeBuoy className="w-4 h-4" />
              {isFr ? 'Contacter l’administration' : 'Contact administration'}
            </button>
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-sm font-medium"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              {isFr ? 'Actualiser le statut' : 'Refresh status'}
            </button>
          </div>
        </div>

        {/* Notifications & Decision Traceability */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Bell className="w-4 h-4 text-blue-600" />
              <span>{isFr ? 'Notifications du dossier' : 'Application notifications'}</span>
            </div>
            {notifications.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isFr ? 'Aucune notification récente.' : 'No recent notifications.'}
              </p>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto">
                {notifications.map((n) => (
                  <div
                    key={n.id}
                    onClick={() => {
                      if (!n.read) void markNotificationRead(n.id);
                    }}
                    className={`rounded-lg border p-3 text-xs cursor-pointer ${
                      n.read
                        ? 'border-slate-200 dark:border-slate-800 opacity-80'
                        : 'border-blue-300 dark:border-blue-800 bg-blue-50/50 dark:bg-blue-950/20'
                    }`}
                  >
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {n.title}
                    </div>
                    <p className="text-slate-600 dark:text-slate-300 mt-1">{n.body}</p>
                    <div className="text-[11px] text-slate-400 mt-1">
                      {n.emailDeliveryStatus === 'sent'
                        ? isFr
                          ? 'E-mail envoyé'
                          : 'Email sent'
                        : n.emailDeliveryStatus === 'failed'
                          ? isFr
                            ? 'Échec d’envoi e-mail (notification interne conservée)'
                            : 'Email dispatch failed (in-app notice retained)'
                          : isFr
                            ? 'Notification interne (relais e-mail non configuré)'
                            : 'In-app notice (email relay unconfigured)'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
            <div className="text-sm font-bold">
              {isFr ? 'Historique des étapes' : 'Decision timeline'}
            </div>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {(request.decisionHistory || []).map((entry) => (
                <div
                  key={entry.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{entry.toStatus}</span>
                    <span className="text-slate-400 font-normal">
                      {formatSubmissionDate(entry.createdAt, language)}
                    </span>
                  </div>
                  {(entry.comment || entry.reason) && (
                    <p className="text-slate-600 dark:text-slate-300">
                      {entry.reason || entry.comment}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default WaitingRoomScreen;
