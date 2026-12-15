import React, { useEffect, useState } from 'react';
import { Bell, Check, HardDrive, Megaphone, Power, Settings2, Trash2 } from 'lucide-react';
import { Language, PlatformGlobalConfig, SystemAnnouncement } from '../../types';
import {
  createSystemAnnouncement,
  deleteSystemAnnouncement,
  ResolvedOperatorPrivilege,
  saveGlobalConfig,
  toggleSystemAnnouncement,
  triggerCleanupExpiredTempDocuments,
} from '../../src/services/superAdminService';

const DOCUMENT_MIME_OPTIONS = [
  { value: 'application/pdf', label: 'PDF (.pdf)' },
  { value: 'image/jpeg', label: 'JPEG (.jpg / .jpeg)' },
  { value: 'image/png', label: 'PNG (.png)' },
  { value: 'image/webp', label: 'WEBP (.webp)' },
  { value: 'image/heic', label: 'HEIC (.heic)' },
  { value: 'image/heif', label: 'HEIF (.heif)' },
];

interface SuperAdminConfigViewProps {
  language: Language;
  actorUid: string;
  privilege: ResolvedOperatorPrivilege;
  globalConfig: PlatformGlobalConfig;
  announcements: SystemAnnouncement[];
}

const SuperAdminConfigView: React.FC<SuperAdminConfigViewProps> = ({
  language,
  actorUid,
  privilege,
  globalConfig,
  announcements,
}) => {
  const isFr = language === 'fr';
  const [form, setForm] = useState<PlatformGlobalConfig>(globalConfig);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState(false);
  const [cleanupFeedback, setCleanupFeedback] = useState<string | null>(null);

  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');
  const [annAudience, setAnnAudience] = useState<'all' | 'schools' | 'parents' | 'students'>('all');
  const [annSeverity, setAnnSeverity] = useState<'info' | 'warning' | 'maintenance'>('info');
  const [annBusy, setAnnBusy] = useState(false);

  useEffect(() => {
    setForm(globalConfig);
  }, [globalConfig]);

  const canManageConfig =
    privilege.role === 'root_owner' || privilege.permissions.includes('manage_global_settings');
  const canManageAnnouncements =
    privilege.role === 'root_owner' || privilege.permissions.includes('manage_announcements');

  const toggleLanguageOption = (lang: Language) => {
    setForm((prev) => {
      const exists = prev.availableLanguages.includes(lang);
      const next = exists
        ? prev.availableLanguages.filter((l) => l !== lang)
        : [...prev.availableLanguages, lang];
      return {
        ...prev,
        availableLanguages: next.length > 0 ? next : ['fr'],
      };
    });
  };

  const toggleAllowedMime = (mime: string) => {
    setForm((prev) => {
      const current = prev.allowedDocumentTypes || [
        'application/pdf',
        'image/jpeg',
        'image/png',
        'image/webp',
        'image/heic',
        'image/heif',
      ];
      const exists = current.includes(mime);
      const next = exists ? current.filter((m) => m !== mime) : [...current, mime];
      return {
        ...prev,
        allowedDocumentTypes: next.length > 0 ? next : ['application/pdf'],
      };
    });
  };

  const handleCleanupTempDocuments = async () => {
    setCleanupBusy(true);
    setCleanupFeedback(null);
    try {
      const res = await triggerCleanupExpiredTempDocuments();
      if (res.unavailable) {
        setCleanupFeedback(
          isFr
            ? 'Fonction Cloud de nettoyage non déployée sur ce projet.'
            : 'Cleanup Cloud Function is not deployed on this project.'
        );
      } else {
        setCleanupFeedback(
          isFr
            ? `${res.deletedCount} fichier(s) temporaire(s) expiré(s) supprimé(s).`
            : `${res.deletedCount} expired temporary file(s) deleted.`
        );
      }
    } finally {
      setCleanupBusy(false);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageConfig) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      await saveGlobalConfig(actorUid, privilege.role || 'platform_admin', form);
      setSavedNotice(true);
      setTimeout(() => setSavedNotice(false), 3000);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManageAnnouncements || !annTitle.trim() || !annMessage.trim()) return;
    setAnnBusy(true);
    try {
      await createSystemAnnouncement(actorUid, privilege.role || 'platform_admin', {
        title: annTitle,
        message: annMessage,
        audience: annAudience,
        severity: annSeverity,
        active: true,
      });
      setAnnTitle('');
      setAnnMessage('');
    } finally {
      setAnnBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          {isFr ? 'Configuration générale de TRIMO' : 'Global Platform Settings'}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {isFr
            ? 'Identité, langues, activation des fonctionnalités, mode maintenance, annonces globales et socle commercial.'
            : 'Platform branding, languages, feature toggles, maintenance mode, announcements, and future commercial hook.'}
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Platform Settings Form */}
        <form
          onSubmit={(e) => void handleSaveConfig(e)}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-indigo-500" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {isFr ? 'Identité & Paramètres généraux' : 'Brand & Core Parameters'}
              </h3>
            </div>
            <span className="text-xs font-mono text-slate-400">v{form.platformVersion}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'Nom de la plateforme' : 'Platform Name'}
              </label>
              <input
                disabled={!canManageConfig}
                value={form.platformName}
                onChange={(e) => setForm({ ...form, platformName: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'Couleur principale' : 'Brand Accent'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="color"
                  disabled={!canManageConfig}
                  value={form.brandColor}
                  onChange={(e) => setForm({ ...form, brandColor: e.target.value })}
                  className="h-9 w-12 rounded border border-slate-300 dark:border-slate-700 bg-transparent cursor-pointer"
                />
                <input
                  disabled={!canManageConfig}
                  value={form.brandColor}
                  onChange={(e) => setForm({ ...form, brandColor: e.target.value })}
                  className="min-w-0 flex-1 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono text-xs"
                />
              </div>
            </div>
          </div>

          <div className="text-sm">
            <label className="block text-xs font-medium text-slate-500 mb-1">
              {isFr ? 'Sous-titre / Identité' : 'Tagline'}
            </label>
            <input
              disabled={!canManageConfig}
              value={form.tagline}
              onChange={(e) => setForm({ ...form, tagline: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'URL du logo (optionnel)' : 'Custom Logo URL (optional)'}
              </label>
              <input
                disabled={!canManageConfig}
                value={form.logoMarkUrl || ''}
                onChange={(e) => setForm({ ...form, logoMarkUrl: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'Version plateforme' : 'Platform Version'}
              </label>
              <input
                disabled={!canManageConfig}
                value={form.platformVersion}
                onChange={(e) => setForm({ ...form, platformVersion: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'E-mail administratif des préinscriptions' : 'Registration Admin Contact Email'}
              </label>
              <input
                type="email"
                disabled={!canManageConfig}
                value={form.registrationContactEmail || ''}
                onChange={(e) =>
                  setForm({ ...form, registrationContactEmail: e.target.value || null })
                }
                placeholder="admissions@..."
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'Règle de rattrapage par défaut (LMD)' : 'Default Retake Rule (LMD)'}
              </label>
              <select
                disabled={!canManageConfig}
                value={form.defaultRetakeRule || 'keep_best'}
                onChange={(e) =>
                  setForm({
                    ...form,
                    defaultRetakeRule: e.target.value as PlatformGlobalConfig['defaultRetakeRule'],
                  })
                }
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="keep_best">{isFr ? 'Conserver la meilleure note' : 'Keep best grade'}</option>
                <option value="replace_with_retake">{isFr ? 'Remplacer par le rattrapage' : 'Replace with retake'}</option>
                <option value="cap_at_pass">{isFr ? 'Plafonner au seuil de validation' : 'Cap at pass threshold'}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1.5">
              {isFr ? 'Langues disponibles' : 'Enabled Languages'}
            </label>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              {(['fr', 'en'] as Language[]).map((lang) => (
                <label key={lang} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!canManageConfig}
                    checked={form.availableLanguages.includes(lang)}
                    onChange={() => toggleLanguageOption(lang)}
                    className="rounded border-slate-300 text-indigo-600"
                  />
                  <span>{lang === 'fr' ? 'Français (FR)' : 'English (EN)'}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  {isFr
                    ? 'Validation manuelle des nouvelles écoles'
                    : 'Require Super Admin approval for new schools'}
                </div>
                <div className="text-xs text-slate-500">
                  {isFr
                    ? 'Place les nouveaux établissements en statut pending_approval.'
                    : 'New school registrations start in pending_approval status.'}
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageConfig}
                checked={form.requireSchoolApproval}
                onChange={(e) => setForm({ ...form, requireSchoolApproval: e.target.checked })}
                className="h-4 w-4 rounded text-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  {isFr ? 'Inscriptions autonomes activées' : 'Allow autonomous registration'}
                </div>
                <div className="text-xs text-slate-500">
                  {isFr
                    ? 'Autoriser les comptes Parents et Élèves autonomes.'
                    : 'Allow autonomous Parent and Student space creation.'}
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageConfig}
                checked={form.allowAutonomousRegistration}
                onChange={(e) =>
                  setForm({ ...form, allowAutonomousRegistration: e.target.checked })
                }
                className="h-4 w-4 rounded text-indigo-600"
              />
            </label>

            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <div className="min-w-0">
                <div className="font-medium text-slate-800 dark:text-slate-200">
                  {isFr
                    ? 'Module Offres & Abonnements (pré-architecture)'
                    : 'Commercial Plans Hook (No Billing Forced)'}
                </div>
                <div className="text-xs text-slate-500">
                  {isFr
                    ? 'Active la sélection de palier (Free / Standard / Enterprise) par établissement.'
                    : 'Enables planTier classification (Free / Standard / Enterprise) on schools.'}
                </div>
              </div>
              <input
                type="checkbox"
                disabled={!canManageConfig}
                checked={form.enableFutureSubscriptionsModule}
                onChange={(e) =>
                  setForm({ ...form, enableFutureSubscriptionsModule: e.target.checked })
                }
                className="h-4 w-4 rounded text-indigo-600"
              />
            </label>
          </div>

          {/* Documents, Uploads & Invitations Governance */}
          <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-800/40 p-3.5 space-y-3 text-sm">
            <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <HardDrive className="w-4 h-4 text-indigo-500" />
              <span>
                {isFr
                  ? 'Documents, Téléversements & Invitations'
                  : 'Documents, Uploads & Invitations'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isFr ? 'Taille max par fichier (Mo)' : 'Max size per file (MB)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  disabled={!canManageConfig}
                  value={form.maxDocumentSizeMB ?? 25}
                  onChange={(e) =>
                    setForm({ ...form, maxDocumentSizeMB: Number(e.target.value) || 25 })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isFr ? 'Taille totale max par dossier (Mo)' : 'Max total dossier size (MB)'}
                </label>
                <input
                  type="number"
                  min={5}
                  max={500}
                  disabled={!canManageConfig}
                  value={form.maxRegistrationUploadSizeMB ?? 100}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      maxRegistrationUploadSizeMB: Number(e.target.value) || 100,
                    })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isFr ? 'Nombre max de documents / dossier' : 'Max documents per request'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  disabled={!canManageConfig}
                  value={form.maxDocumentsPerRequest ?? 20}
                  onChange={(e) =>
                    setForm({ ...form, maxDocumentsPerRequest: Number(e.target.value) || 20 })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isFr ? 'Validité des invitations (heures)' : 'Invitation validity (hours)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={8760}
                  disabled={!canManageConfig}
                  value={form.invitationValidityHours ?? 168}
                  onChange={(e) =>
                    setForm({ ...form, invitationValidityHours: Number(e.target.value) || 168 })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isFr ? 'Rétention fichiers temporaires (heures)' : 'Temp file retention (hours)'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  disabled={!canManageConfig}
                  value={form.tempDocumentRetentionHours ?? 48}
                  onChange={(e) =>
                    setForm({ ...form, tempDocumentRetentionHours: Number(e.target.value) || 48 })
                  }
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono text-xs"
                />
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-500 mb-1.5">
                {isFr ? 'Formats de documents autorisés' : 'Allowed document formats'}
              </span>
              <div className="flex flex-wrap gap-3 text-xs">
                {DOCUMENT_MIME_OPTIONS.map((opt) => {
                  const checked = (
                    form.allowedDocumentTypes || DOCUMENT_MIME_OPTIONS.map((o) => o.value)
                  ).includes(opt.value);
                  return (
                    <label key={opt.value} className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        disabled={!canManageConfig}
                        checked={checked}
                        onChange={() => toggleAllowedMime(opt.value)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                      <span>{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            {canManageConfig && (
              <div className="pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={cleanupBusy}
                  onClick={() => void handleCleanupTempDocuments()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                  {cleanupBusy
                    ? isFr
                      ? 'Nettoyage...'
                      : 'Cleaning up...'
                    : isFr
                      ? 'Nettoyer les fichiers temporaires expirés'
                      : 'Clean up expired temporary files'}
                </button>
                {cleanupFeedback && (
                  <span className="text-xs text-slate-600 dark:text-slate-300">
                    {cleanupFeedback}
                  </span>
                )}
              </div>
            )}
          </div>

          {/* Maintenance mode */}
          <div className="rounded-lg border border-amber-500/30 bg-amber-50/60 dark:bg-amber-950/20 p-3.5 space-y-2">
            <label className="flex items-center justify-between cursor-pointer">
              <div className="flex items-center gap-2 text-sm font-semibold text-amber-800 dark:text-amber-300">
                <Power className="w-4 h-4" />
                <span>{isFr ? 'Mode maintenance global' : 'Global Maintenance Mode'}</span>
              </div>
              <input
                type="checkbox"
                disabled={!canManageConfig}
                checked={form.maintenanceMode}
                onChange={(e) => setForm({ ...form, maintenanceMode: e.target.checked })}
                className="h-4 w-4 rounded text-amber-600"
              />
            </label>
            <textarea
              rows={2}
              disabled={!canManageConfig}
              value={form.maintenanceMessage}
              onChange={(e) => setForm({ ...form, maintenanceMessage: e.target.value })}
              className="w-full px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-900 text-xs"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            {savedNotice ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600">
                <Check className="w-4 h-4" />
                {isFr ? 'Configuration enregistrée et journalisée.' : 'Saved & audited.'}
              </span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              disabled={!canManageConfig || saving}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {saving
                ? isFr
                  ? 'Enregistrement...'
                  : 'Saving...'
                : isFr
                  ? 'Sauvegarder la configuration'
                  : 'Save Configuration'}
            </button>
          </div>
        </form>

        {/* Global Announcements Manager */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Megaphone className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isFr ? 'Annonces & notifications globales' : 'Global System Announcements'}
            </h3>
          </div>

          <form onSubmit={(e) => void handleCreateAnnouncement(e)} className="space-y-3 text-sm">
            <input
              required
              disabled={!canManageAnnouncements}
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder={isFr ? 'Titre de l’annonce...' : 'Announcement title...'}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <textarea
              required
              rows={2}
              disabled={!canManageAnnouncements}
              value={annMessage}
              onChange={(e) => setAnnMessage(e.target.value)}
              placeholder={isFr ? 'Message diffusé aux espaces ciblés...' : 'Message content...'}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
            />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                disabled={!canManageAnnouncements}
                value={annAudience}
                onChange={(e) =>
                  setAnnAudience(e.target.value as 'all' | 'schools' | 'parents' | 'students')
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="all">{isFr ? 'Tous les espaces' : 'All Spaces'}</option>
                <option value="schools">{isFr ? 'Écoles uniquement' : 'Schools Only'}</option>
                <option value="parents">{isFr ? 'Parents uniquement' : 'Parents Only'}</option>
                <option value="students">{isFr ? 'Élèves uniquement' : 'Students Only'}</option>
              </select>
              <select
                disabled={!canManageAnnouncements}
                value={annSeverity}
                onChange={(e) =>
                  setAnnSeverity(e.target.value as 'info' | 'warning' | 'maintenance')
                }
                className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
              >
                <option value="info">Info</option>
                <option value="warning">{isFr ? 'Avertissement' : 'Warning'}</option>
                <option value="maintenance">Maintenance</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={!canManageAnnouncements || annBusy}
              className="w-full py-2 rounded-lg bg-slate-900 dark:bg-indigo-600 hover:opacity-90 text-white text-sm font-semibold disabled:opacity-50"
            >
              {isFr ? 'Publier l’annonce globale' : 'Publish Announcement'}
            </button>
          </form>

          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800 max-h-80 overflow-y-auto">
            {announcements.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-6">
                {isFr ? 'Aucune annonce publiée.' : 'No announcements published.'}
              </p>
            ) : (
              announcements.map((ann) => (
                <div
                  key={ann.id}
                  className="rounded-lg border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-2 text-xs"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <Bell className="w-3.5 h-3.5 text-indigo-500" />
                      <span className="font-semibold text-slate-900 dark:text-slate-100">
                        {ann.title}
                      </span>
                      <span className="uppercase text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800">
                        {ann.audience} · {ann.severity}
                      </span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-300">{ann.message}</p>
                  </div>

                  {canManageAnnouncements && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          void toggleSystemAnnouncement(
                            actorUid,
                            privilege.role || 'platform_admin',
                            ann.id,
                            !ann.active
                          )
                        }
                        className={`px-2 py-1 rounded font-medium ${
                          ann.active
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-slate-200 dark:bg-slate-800 text-slate-500'
                        }`}
                      >
                        {ann.active ? (isFr ? 'Active' : 'Active') : isFr ? 'Inactive' : 'Paused'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void deleteSystemAnnouncement(
                            actorUid,
                            privilege.role || 'platform_admin',
                            ann.id
                          )
                        }
                        className="p-1 text-rose-600 hover:bg-rose-500/10 rounded"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SuperAdminConfigView;
