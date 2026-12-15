import React, { useMemo, useState } from 'react';
import {
  Ban,
  CheckCircle2,
  Eye,
  KeyRound,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { Invitation, Language } from '../../types';
import {
  PlatformSnapshot,
  PlatformUserDirectoryEntry,
  ResolvedOperatorPrivilege,
  revokeAccountAccessFromSpace,
  revokePlatformInvitation,
  timestampToMillis,
  updateAccountSuspensionStatus,
} from '../../src/services/superAdminService';
import SuperAdminConfirmModal from './SuperAdminConfirmModal';

interface SuperAdminUsersViewProps {
  language: Language;
  actorUid: string;
  privilege: ResolvedOperatorPrivilege;
  snapshot: PlatformSnapshot;
  onRefresh: () => Promise<void>;
}

type RoleFilter =
  | 'all'
  | 'platform_operators'
  | 'school_staff'
  | 'parents'
  | 'students'
  | 'suspended';

const SuperAdminUsersView: React.FC<SuperAdminUsersViewProps> = ({
  language,
  actorUid,
  privilege,
  snapshot,
  onRefresh,
}) => {
  const isFr = language === 'fr';
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<RoleFilter>('all');
  const [selectedUser, setSelectedUser] = useState<PlatformUserDirectoryEntry | null>(null);
  const [busy, setBusy] = useState(false);

  const [confirmState, setConfirmState] = useState<{
    title: string;
    desc: string;
    tone: 'danger' | 'warning' | 'primary';
    action: (reason: string) => Promise<void>;
  } | null>(null);

  const canManageUsers =
    privilege.role === 'root_owner' || privilege.permissions.includes('manage_users');

  const profileCountByUid = useMemo(() => {
    const map = new Map<string, number>();
    snapshot.profiles.forEach((p) => {
      if (p.studentAccountUid) {
        map.set(p.studentAccountUid, (map.get(p.studentAccountUid) || 0) + 1);
      }
    });
    return map;
  }, [snapshot.profiles]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.userDirectory.filter((u) => {
      const isSuspended = u.account.accountStatus === 'suspended';
      const isPlatformOp = Boolean(u.platformRole);
      const isSchool = u.schoolLinks.length > 0;
      const isParent =
        u.familyLinks.length > 0 ||
        u.studentLinkCount > 0 ||
        u.account.primarySpaceHint === 'family';
      const isStudent = (profileCountByUid.get(u.account.uid) || 0) > 0;

      if (filter === 'platform_operators' && !isPlatformOp) return false;
      if (filter === 'school_staff' && !isSchool) return false;
      if (filter === 'parents' && !isParent) return false;
      if (filter === 'students' && !isStudent) return false;
      if (filter === 'suspended' && !isSuspended) return false;

      if (!q) return true;
      return (
        u.account.displayName.toLowerCase().includes(q) ||
        u.account.uid.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [snapshot.userDirectory, profileCountByUid, search, filter]);

  const pendingInvites = useMemo(
    () => snapshot.invitations.filter((inv) => inv.status === 'pending'),
    [snapshot.invitations]
  );

  const requestSuspendToggle = (entry: PlatformUserDirectoryEntry) => {
    const currentlySuspended = entry.account.accountStatus === 'suspended';
    setConfirmState({
      title: currentlySuspended
        ? isFr
          ? 'Réactiver le compte utilisateur'
          : 'Reactivate User Account'
        : isFr
          ? 'Suspendre le compte utilisateur'
          : 'Suspend User Account',
      desc: currentlySuspended
        ? isFr
          ? `Restaurer les droits d'écriture pour ${entry.account.displayName} (${entry.email || entry.account.uid}).`
          : `Restore write access for ${entry.account.displayName}.`
        : isFr
          ? `Suspendre ${entry.account.displayName} bloquera immédiatement ses modifications côté Firestore Rules sans supprimer son dossier.`
          : `Suspending ${entry.account.displayName} immediately blocks write operations in Firestore Rules without deleting data.`,
      tone: currentlySuspended ? 'primary' : 'danger',
      action: async (reason: string) => {
        await updateAccountSuspensionStatus({
          actorUid,
          actorRole: privilege.role || 'platform_admin',
          targetUid: entry.account.uid,
          suspend: !currentlySuspended,
          reason,
        });
      },
    });
  };

  const requestRevokeSpaceAccess = (
    targetUid: string,
    spaceType: 'school' | 'family',
    spaceId: string,
    label: string
  ) => {
    setConfirmState({
      title: isFr ? 'Révoquer l’accès à l’espace' : 'Revoke Workspace Access',
      desc: isFr
        ? `Retirer l'accès de cet utilisateur à "${label}" (${spaceId}).`
        : `Remove this user's membership access from "${label}".`,
      tone: 'danger',
      action: async (reason: string) => {
        await revokeAccountAccessFromSpace({
          actorUid,
          actorRole: privilege.role || 'platform_admin',
          targetUid,
          spaceType,
          spaceId,
          reason,
        });
      },
    });
  };

  const requestRevokeInvite = (inv: Invitation) => {
    setConfirmState({
      title: isFr ? 'Révoquer l’invitation' : 'Revoke Invitation',
      desc: isFr
        ? `Invalider définitivement l'invitation ${inv.targetType} (${inv.profileLabel || inv.id.slice(0, 12)}).`
        : `Permanently revoke invitation ${inv.id.slice(0, 12)}.`,
      tone: 'warning',
      action: async (reason: string) => {
        await revokePlatformInvitation(
          actorUid,
          privilege.role || 'platform_admin',
          inv.id,
          reason
        );
      },
    });
  };

  const runConfirmed = async (reason: string) => {
    if (!confirmState) return;
    setBusy(true);
    try {
      await confirmState.action(reason);
      setConfirmState(null);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isFr ? 'Répertoire global des utilisateurs' : 'Global User Directory'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Séparation stricte entre identité Firebase, compte utilisateur et profil académique.'
              : 'Strict separation between Firebase identity, user account, and student academic profile.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFr ? 'Nom, e-mail ou UID...' : 'Name, email, or UID...'}
              className="w-full sm:w-56 pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>
          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value as RoleFilter)}
            className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="all">{isFr ? 'Tous les profils' : 'All Profiles'}</option>
            <option value="platform_operators">
              {isFr ? 'Opérateurs plateforme' : 'Platform Operators'}
            </option>
            <option value="school_staff">
              {isFr ? 'Admins & équipe école' : 'School Admins & Staff'}
            </option>
            <option value="parents">{isFr ? 'Parents' : 'Parents'}</option>
            <option value="students">{isFr ? 'Élèves' : 'Students'}</option>
            <option value="suspended">{isFr ? 'Comptes suspendus' : 'Suspended Accounts'}</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">{isFr ? 'Identité' : 'Identity'}</th>
                  <th className="py-3 px-4">{isFr ? 'Affiliations' : 'Affiliations'}</th>
                  <th className="py-3 px-4">{isFr ? 'Statut' : 'Status'}</th>
                  <th className="py-3 px-4 text-right">{isFr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredUsers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-slate-400">
                      {isFr ? 'Aucun utilisateur trouvé.' : 'No users found.'}
                    </td>
                  </tr>
                ) : (
                  filteredUsers.map((entry) => {
                    const isSuspended = entry.account.accountStatus === 'suspended';
                    const isRootTarget = entry.platformRole === 'root_owner';
                    const studentCount = profileCountByUid.get(entry.account.uid) || 0;

                    return (
                      <tr
                        key={entry.account.uid}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                          selectedUser?.account.uid === entry.account.uid
                            ? 'bg-indigo-50/50 dark:bg-indigo-950/20'
                            : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                            <span>{entry.account.displayName}</span>
                            {entry.platformRole && (
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-semibold uppercase">
                                {entry.platformRole}
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-500">{entry.email || '—'}</div>
                          <div className="text-[11px] font-mono text-slate-400">{entry.account.uid}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                          <div>
                            {entry.schoolLinks.length} {isFr ? 'école(s)' : 'school(s)'} ·{' '}
                            {entry.familyLinks.length} {isFr ? 'famille(s)' : 'family(ies)'}
                          </div>
                          <div className="text-slate-400">
                            {entry.studentLinkCount} {isFr ? 'enfant(s) lié(s)' : 'linked child'} ·{' '}
                            {studentCount} {isFr ? 'dossier(s) élève' : 'student profile'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {isSuspended ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-rose-500/10 text-rose-600 dark:text-rose-400 border border-rose-500/20">
                              {isFr ? 'Suspendu' : 'Suspended'}
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                              {isFr ? 'Actif' : 'Active'}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setSelectedUser(entry)}
                              title={isFr ? 'Détails & affiliations' : 'Inspect details'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            {canManageUsers && !isRootTarget && entry.account.uid !== actorUid && (
                              <button
                                type="button"
                                onClick={() => requestSuspendToggle(entry)}
                                title={
                                  isSuspended
                                    ? isFr
                                      ? 'Réactiver'
                                      : 'Reactivate'
                                    : isFr
                                      ? 'Suspendre'
                                      : 'Suspend'
                                }
                                className={`p-1.5 rounded-lg ${
                                  isSuspended
                                    ? 'bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20'
                                    : 'bg-rose-500/10 text-rose-600 hover:bg-rose-500/20'
                                }`}
                              >
                                {isSuspended ? (
                                  <UserCheck className="w-4 h-4" />
                                ) : (
                                  <Ban className="w-4 h-4" />
                                )}
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* User Inspector Panel */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-4">
          {!selectedUser ? (
            <div className="py-10 text-center text-slate-400 text-sm">
              <ShieldCheck className="w-8 h-8 mx-auto mb-2 opacity-60" />
              {isFr
                ? 'Sélectionnez un utilisateur pour consulter ses affiliations et révoquer des accès.'
                : 'Select a user to inspect affiliations and revoke workspace access.'}
            </div>
          ) : (
            <>
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                  {selectedUser.account.displayName}
                </h3>
                <p className="text-xs text-slate-500 break-all">{selectedUser.email || '—'}</p>
                <p className="text-[11px] font-mono text-slate-400 mt-0.5 break-all">
                  UID: {selectedUser.account.uid}
                </p>
              </div>

              {selectedUser.account.suspensionReason && (
                <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-500/20 text-xs text-rose-700 dark:text-rose-300">
                  {isFr ? 'Motif suspension :' : 'Suspension reason:'}{' '}
                  {selectedUser.account.suspensionReason}
                </div>
              )}

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {isFr ? 'Accès Établissements' : 'School Memberships'}
                </h4>
                {selectedUser.schoolLinks.length === 0 ? (
                  <p className="text-xs text-slate-400">{isFr ? 'Aucun.' : 'None.'}</p>
                ) : (
                  selectedUser.schoolLinks.map((link) => (
                    <div
                      key={link.schoolId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 break-words">
                          {link.schoolName}
                        </div>
                        <div className="text-slate-500">{link.role}</div>
                      </div>
                      {canManageUsers && (
                        <button
                          type="button"
                          onClick={() =>
                            requestRevokeSpaceAccess(
                              selectedUser.account.uid,
                              'school',
                              link.schoolId,
                              link.schoolName
                            )
                          }
                          className="p-1 text-rose-600 hover:bg-rose-500/10 rounded"
                          title={isFr ? 'Révoquer accès' : 'Revoke access'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  {isFr ? 'Accès Familles' : 'Family Memberships'}
                </h4>
                {selectedUser.familyLinks.length === 0 ? (
                  <p className="text-xs text-slate-400">{isFr ? 'Aucun.' : 'None.'}</p>
                ) : (
                  selectedUser.familyLinks.map((link) => (
                    <div
                      key={link.familyId}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 break-words">
                          {link.familyName}
                        </div>
                        <div className="text-slate-500">{link.role}</div>
                      </div>
                      {canManageUsers && (
                        <button
                          type="button"
                          onClick={() =>
                            requestRevokeSpaceAccess(
                              selectedUser.account.uid,
                              'family',
                              link.familyId,
                              link.familyName
                            )
                          }
                          className="p-1 text-rose-600 hover:bg-rose-500/10 rounded"
                          title={isFr ? 'Révoquer accès' : 'Revoke access'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 space-y-1">
                <div>
                  <span className="font-medium">{isFr ? 'Inscription :' : 'Created:'}</span>{' '}
                  {timestampToMillis(selectedUser.account.createdAt)
                    ? new Date(timestampToMillis(selectedUser.account.createdAt)).toLocaleDateString()
                    : '—'}
                </div>
                <div>
                  <span className="font-medium">{isFr ? 'Consentement :' : 'Consent:'}</span>{' '}
                  {selectedUser.consentStatus || 'pending'}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Pending Invitations Management */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-indigo-500" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isFr ? 'Invitations actives en attente' : 'Pending Platform Invitations'} (
              {pendingInvites.length})
            </h3>
          </div>
        </div>
        {pendingInvites.length === 0 ? (
          <p className="text-xs text-slate-400">
            {isFr ? 'Aucune invitation en attente.' : 'No pending invitations.'}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 uppercase">
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">{isFr ? 'Cible' : 'Target'}</th>
                  <th className="py-2 pr-3">{isFr ? 'Rôle accordé' : 'Role'}</th>
                  <th className="py-2 pr-3">{isFr ? 'Expiration' : 'Expires'}</th>
                  <th className="py-2 text-right">{isFr ? 'Action' : 'Action'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {pendingInvites.map((inv) => (
                  <tr key={inv.id}>
                    <td className="py-2 pr-3 font-medium">{inv.targetType}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                      {inv.profileLabel || inv.targetEmail || inv.schoolName || inv.id.slice(0, 12)}
                    </td>
                    <td className="py-2 pr-3">{inv.roleToGrant}</td>
                    <td className="py-2 pr-3 tabular-nums text-slate-500">
                      {new Date(timestampToMillis(inv.expiresAt)).toLocaleDateString()}
                    </td>
                    <td className="py-2 text-right">
                      {canManageUsers ? (
                        <button
                          type="button"
                          onClick={() => requestRevokeInvite(inv)}
                          className="px-2.5 py-1 rounded bg-rose-500/10 text-rose-600 hover:bg-rose-500/20 font-medium"
                        >
                          {isFr ? 'Révoquer' : 'Revoke'}
                        </button>
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-slate-400 inline" />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <SuperAdminConfirmModal
        isOpen={Boolean(confirmState)}
        language={language}
        title={confirmState?.title || ''}
        description={confirmState?.desc || ''}
        confirmLabel={isFr ? 'Confirmer' : 'Confirm'}
        tone={confirmState?.tone || 'warning'}
        requireReason
        busy={busy}
        onCancel={() => setConfirmState(null)}
        onConfirm={runConfirmed}
      />
    </div>
  );
};

export default SuperAdminUsersView;
