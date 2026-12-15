import React, { useState } from 'react';
import { Lock, Plus, Shield, Trash2, UserCheck, UserX } from 'lucide-react';
import { Language, PlatformAdminRecord, PlatformPermission } from '../../types';
import {
  ALL_PLATFORM_PERMISSIONS,
  deletePlatformOperator,
  PlatformSnapshot,
  ResolvedOperatorPrivilege,
  timestampToMillis,
  upsertPlatformOperator,
} from '../../src/services/superAdminService';

interface SuperAdminRolesViewProps {
  language: Language;
  actorUid: string;
  privilege: ResolvedOperatorPrivilege;
  snapshot: PlatformSnapshot;
  onRefresh: () => Promise<void>;
}

const SuperAdminRolesView: React.FC<SuperAdminRolesViewProps> = ({
  language,
  actorUid,
  privilege,
  snapshot,
  onRefresh,
}) => {
  const isFr = language === 'fr';
  const isRootOwner = privilege.role === 'root_owner';

  const [targetUid, setTargetUid] = useState('');
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [role, setRole] = useState<'platform_admin' | 'platform_support'>('platform_admin');
  const [permissions, setPermissions] = useState<PlatformPermission[]>([
    'view_schools',
    'view_users',
    'view_statistics',
  ]);
  const [scopeNotes, setScopeNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const permLabels: Record<PlatformPermission, string> = {
    view_schools: isFr ? 'Consulter les établissements' : 'View schools',
    manage_schools: isFr ? 'Valider / suspendre les établissements' : 'Manage schools',
    view_users: isFr ? 'Consulter le répertoire utilisateurs' : 'View users',
    manage_users: isFr ? 'Suspendre / réparer les comptes & affiliations' : 'Manage users',
    view_statistics: isFr ? 'Consulter statistiques & audit' : 'View statistics',
    manage_support: isFr ? 'Gérer le support & sessions lecture seule' : 'Manage support',
    manage_announcements: isFr ? 'Publier les annonces globales' : 'Manage announcements',
    manage_global_settings: isFr ? 'Modifier la configuration globale' : 'Manage global settings',
  };

  const togglePermission = (perm: PlatformPermission) => {
    setPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleDirectoryPick = (uid: string) => {
    setTargetUid(uid);
    const match = snapshot.userDirectory.find((u) => u.account.uid === uid);
    if (match) {
      setEmail(match.email);
      setDisplayName(match.account.displayName);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRootOwner) return;
    setErrorMsg(null);
    const cleanUid = targetUid.trim();
    if (!cleanUid || cleanUid === actorUid || cleanUid === privilege.rootLockOwnerUid) {
      setErrorMsg(
        isFr
          ? 'Impossible de modifier ou rétrograder le compte ROOT OWNER.'
          : 'Cannot assign or overwrite the protected ROOT OWNER account.'
      );
      return;
    }

    setBusy(true);
    try {
      await upsertPlatformOperator({
        rootUid: actorUid,
        targetUid: cleanUid,
        email: email.trim(),
        displayName: displayName.trim(),
        role,
        permissions,
        scopeNotes,
        status: 'active',
      });
      setTargetUid('');
      setEmail('');
      setDisplayName('');
      setScopeNotes('');
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleStatus = async (op: PlatformAdminRecord) => {
    if (!isRootOwner) return;
    setBusy(true);
    try {
      await upsertPlatformOperator({
        rootUid: actorUid,
        targetUid: op.uid,
        email: op.email,
        displayName: op.displayName,
        role: op.role,
        permissions: op.permissions,
        scopeNotes: op.scopeNotes || undefined,
        status: op.status === 'active' ? 'revoked' : 'active',
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (op: PlatformAdminRecord) => {
    if (!isRootOwner) return;
    setBusy(true);
    try {
      await deletePlatformOperator(actorUid, op.uid);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const eligibleCandidates = snapshot.userDirectory.filter(
    (u) => u.account.uid !== actorUid && u.account.uid !== privilege.rootLockOwnerUid
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          {isFr ? 'Gouvernance des rôles & permissions' : 'Platform Roles & Granular Permissions'}
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          {isFr
            ? 'Le rôle ROOT OWNER est unique, verrouillé côté serveur et protégé contre toute délégation ou auto-attribution.'
            : 'ROOT OWNER is unique, server-locked, and protected from delegation, self-escalation, or deletion.'}
        </p>
      </div>

      {/* Root Owner Shield Card */}
      <div className="rounded-xl border border-indigo-500/30 bg-indigo-50/70 dark:bg-indigo-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-lg bg-indigo-600 text-white shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ROOT OWNER — {isFr ? 'Autorité Suprême Verrouillée' : 'Locked Sovereign Authority'}
            </div>
            <div className="text-xs text-slate-600 dark:text-slate-300 font-mono break-all">
              rootLock UID: {privilege.rootLockOwnerUid || actorUid}
            </div>
          </div>
        </div>
        <span className="text-xs font-medium text-indigo-700 dark:text-indigo-300">
          {isFr ? 'Non modifiable depuis une interface déléguée' : 'Protected against delegated mutation'}
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Form (Root Owner only) */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isFr ? 'Déléguer un administrateur / support' : 'Assign Platform Operator'}
            </h3>
          </div>

          {!isRootOwner && (
            <div className="rounded-lg bg-amber-500/10 border border-amber-500/20 p-3 text-xs text-amber-700 dark:text-amber-300">
              {isFr
                ? 'Seul le ROOT OWNER peut nommer ou révoquer des administrateurs délégués.'
                : 'Only the ROOT OWNER may assign or revoke delegated operators.'}
            </div>
          )}

          {errorMsg && (
            <div className="rounded-lg bg-rose-500/10 border border-rose-500/20 p-2.5 text-xs text-rose-600">
              {errorMsg}
            </div>
          )}

          {eligibleCandidates.length > 0 && (
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'Sélection rapide (répertoire)' : 'Quick pick from users'}
              </label>
              <select
                disabled={!isRootOwner}
                value={targetUid}
                onChange={(e) => handleDirectoryPick(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              >
                <option value="">{isFr ? '— Choisir ou saisir UID —' : '— Select or enter UID —'}</option>
                {eligibleCandidates.map((u) => (
                  <option key={u.account.uid} value={u.account.uid}>
                    {u.account.displayName} ({u.email || u.account.uid.slice(0, 8)})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">Firebase UID</label>
            <input
              required
              disabled={!isRootOwner}
              value={targetUid}
              onChange={(e) => setTargetUid(e.target.value)}
              placeholder="uid..."
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">
                {isFr ? 'Nom' : 'Name'}
              </label>
              <input
                required
                disabled={!isRootOwner}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-1">E-mail</label>
              <input
                required
                type="email"
                disabled={!isRootOwner}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              {isFr ? 'Niveau hiérarchique' : 'Role Level'}
            </label>
            <select
              disabled={!isRootOwner}
              value={role}
              onChange={(e) => setRole(e.target.value as 'platform_admin' | 'platform_support')}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            >
              <option value="platform_admin">PLATFORM ADMIN</option>
              <option value="platform_support">PLATFORM SUPPORT</option>
            </select>
          </div>

          {role === 'platform_admin' && (
            <div>
              <label className="block text-xs font-medium text-slate-500 mb-2">
                {isFr ? 'Permissions granulaires' : 'Granular Permissions'}
              </label>
              <div className="space-y-1.5">
                {ALL_PLATFORM_PERMISSIONS.map((perm) => (
                  <label
                    key={perm}
                    className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      disabled={!isRootOwner}
                      checked={permissions.includes(perm)}
                      onChange={() => togglePermission(perm)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span>{permLabels[perm]}</span>
                  </label>
                ))}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-500 mb-1">
              {isFr ? 'Périmètre / notes' : 'Scope Notes'}
            </label>
            <input
              disabled={!isRootOwner}
              value={scopeNotes}
              onChange={(e) => setScopeNotes(e.target.value)}
              placeholder={isFr ? 'Ex: Support Zone Europe' : 'Optional scope restriction'}
              className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={!isRootOwner || busy}
            className="w-full py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            {isFr ? 'Attribuer / Mettre à jour' : 'Assign / Update Role'}
          </button>
        </form>

        {/* Delegated Operators Table */}
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-indigo-500 shrink-0" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isFr ? 'Opérateurs plateforme délégués' : 'Delegated Operators'} (
              {snapshot.platformAdmins.length})
            </h3>
          </div>

          {snapshot.platformAdmins.length === 0 ? (
            <p className="text-sm text-slate-400 py-8 text-center">
              {isFr
                ? 'Aucun administrateur délégué ni agent support configuré.'
                : 'No delegated platform admins or support operators configured yet.'}
            </p>
          ) : (
            <div className="space-y-3">
              {snapshot.platformAdmins.map((op) => {
                const activityCount = snapshot.auditLogs.filter(
                  (a) => a.actorUid === op.uid
                ).length;

                return (
                  <div
                    key={op.uid}
                    className="rounded-lg border border-slate-200 dark:border-slate-800 p-4 flex flex-wrap items-start justify-between gap-3"
                  >
                    <div className="space-y-1.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {op.displayName}
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold uppercase text-slate-700 dark:text-slate-300">
                          {op.role}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                            op.status === 'active'
                              ? 'bg-emerald-500/10 text-emerald-600'
                              : 'bg-rose-500/10 text-rose-600'
                          }`}
                        >
                          {op.status}
                        </span>
                      </div>
                      <div className="text-xs text-slate-500 break-all">
                        {op.email} · UID: <span className="font-mono">{op.uid}</span>
                      </div>
                      {op.scopeNotes && (
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          {isFr ? 'Périmètre :' : 'Scope:'} {op.scopeNotes}
                        </div>
                      )}
                      <div className="flex flex-wrap gap-1 pt-1">
                        {op.permissions.map((perm) => (
                          <span
                            key={perm}
                            className="px-2 py-0.5 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300"
                          >
                            {perm}
                          </span>
                        ))}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {activityCount} {isFr ? 'action(s) journalisée(s)' : 'audited action(s)'} ·{' '}
                        {timestampToMillis(op.updatedAt)
                          ? new Date(timestampToMillis(op.updatedAt)).toLocaleDateString()
                          : ''}
                      </div>
                    </div>

                    {isRootOwner && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleToggleStatus(op)}
                          title={op.status === 'active' ? 'Révoquer' : 'Réactiver'}
                          className={`p-2 rounded-lg ${
                            op.status === 'active'
                              ? 'bg-amber-500/10 text-amber-600 hover:bg-amber-500/20'
                              : 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                          }`}
                        >
                          {op.status === 'active' ? (
                            <UserX className="w-4 h-4" />
                          ) : (
                            <UserCheck className="w-4 h-4" />
                          )}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleDelete(op)}
                          title={isFr ? 'Supprimer définitivement' : 'Delete operator'}
                          className="p-2 rounded-lg bg-rose-500/10 text-rose-600 hover:bg-rose-500/20"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default SuperAdminRolesView;
