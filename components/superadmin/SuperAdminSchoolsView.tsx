import React, { useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  PauseCircle,
  PlayCircle,
  Search,
  XCircle,
} from 'lucide-react';
import { Language, PlatformGlobalConfig, School, SchoolStatus } from '../../types';
import {
  inspectSchoolDetail,
  PlatformSnapshot,
  ResolvedOperatorPrivilege,
  SchoolInspectionDetail,
  timestampToMillis,
  updateSchoolLifecycleStatus,
} from '../../src/services/superAdminService';
import SuperAdminConfirmModal from './SuperAdminConfirmModal';

interface SuperAdminSchoolsViewProps {
  language: Language;
  actorUid: string;
  privilege: ResolvedOperatorPrivilege;
  snapshot: PlatformSnapshot;
  globalConfig: PlatformGlobalConfig;
  onRefresh: () => Promise<void>;
}

const SuperAdminSchoolsView: React.FC<SuperAdminSchoolsViewProps> = ({
  language,
  actorUid,
  privilege,
  snapshot,
  globalConfig,
  onRefresh,
}) => {
  const isFr = language === 'fr';
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SchoolStatus>('all');
  const [selectedSchool, setSelectedSchool] = useState<School | null>(null);
  const [detail, setDetail] = useState<SchoolInspectionDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [pendingAction, setPendingAction] = useState<{
    school: School;
    nextStatus: SchoolStatus;
    title: string;
    desc: string;
    tone: 'primary' | 'warning' | 'danger';
  } | null>(null);
  const [busy, setBusy] = useState(false);

  const canManage =
    privilege.role === 'root_owner' || privilege.permissions.includes('manage_schools');

  const filteredSchools = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.schools.filter((s) => {
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.id.toLowerCase().includes(q) ||
        s.ownerUid.toLowerCase().includes(q) ||
        s.academicYear.toLowerCase().includes(q)
      );
    });
  }, [snapshot.schools, search, statusFilter]);

  const ownerEmailLookup = useMemo(() => {
    const map = new Map<string, { name: string; email: string }>();
    snapshot.userDirectory.forEach((u) => {
      map.set(u.account.uid, { name: u.account.displayName, email: u.email });
    });
    return map;
  }, [snapshot.userDirectory]);

  const handleInspect = async (school: School) => {
    setSelectedSchool(school);
    setDetailLoading(true);
    try {
      const loaded = await inspectSchoolDetail(school.id);
      setDetail(loaded);
    } finally {
      setDetailLoading(false);
    }
  };

  const confirmLifecycleChange = async (reason: string) => {
    if (!pendingAction) return;
    setBusy(true);
    try {
      await updateSchoolLifecycleStatus({
        actorUid,
        actorRole: privilege.role || 'platform_admin',
        schoolId: pendingAction.school.id,
        status: pendingAction.nextStatus,
        reason,
      });
      setPendingAction(null);
      await onRefresh();
      if (selectedSchool?.id === pendingAction.school.id) {
        setSelectedSchool({ ...selectedSchool, status: pendingAction.nextStatus, statusReason: reason });
      }
    } finally {
      setBusy(false);
    }
  };

  const handlePlanChange = async (school: School, planTier: 'free' | 'standard' | 'enterprise') => {
    if (!canManage) return;
    setBusy(true);
    try {
      await updateSchoolLifecycleStatus({
        actorUid,
        actorRole: privilege.role || 'platform_admin',
        schoolId: school.id,
        status: school.status,
        reason: `Plan update -> ${planTier}`,
        planTier,
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const schoolAuditHistory = useMemo(() => {
    if (!selectedSchool) return [];
    return snapshot.auditLogs.filter((l) => l.resourceId === selectedSchool.id);
  }, [snapshot.auditLogs, selectedSchool]);

  const statusBadge = (status: SchoolStatus) => {
    const map: Record<SchoolStatus, string> = {
      active: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
      pending_approval: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
      suspended: 'bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20',
      rejected: 'bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20',
      archived: 'bg-slate-500/10 text-slate-500 dark:text-slate-400 border-slate-500/20',
    };
    return (
      <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-xs font-medium border ${map[status]}`}>
        {status}
      </span>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isFr ? 'Gestion des établissements' : 'School Governance'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Validation, suspension non-destructive, effectifs, classes et historique complet.'
              : 'Onboarding review, non-destructive suspension, rosters, classes, and audit history.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFr ? 'Nom, ID ou UID admin...' : 'Name, ID, or owner UID...'}
              className="w-full sm:w-56 pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | SchoolStatus)}
            className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100"
          >
            <option value="all">{isFr ? 'Tous statuts' : 'All statuses'}</option>
            <option value="pending_approval">pending_approval</option>
            <option value="active">active</option>
            <option value="suspended">suspended</option>
            <option value="rejected">rejected</option>
            <option value="archived">archived</option>
          </select>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Table */}
        <div className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4">{isFr ? 'Établissement' : 'School'}</th>
                  <th className="py-3 px-4">{isFr ? 'Administrateur' : 'Admin'}</th>
                  <th className="py-3 px-4">{isFr ? 'Élèves' : 'Students'}</th>
                  <th className="py-3 px-4">{isFr ? 'Statut' : 'Status'}</th>
                  <th className="py-3 px-4 text-right">{isFr ? 'Actions' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
                {filteredSchools.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-slate-500 dark:text-slate-400">
                      {isFr ? 'Aucun établissement trouvé.' : 'No schools match the filter.'}
                    </td>
                  </tr>
                ) : (
                  filteredSchools.map((school) => {
                    const adminInfo = ownerEmailLookup.get(school.ownerUid);
                    const studentCount = snapshot.profiles.filter(
                      (p) => p.schoolId === school.id
                    ).length;

                    return (
                      <tr
                        key={school.id}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                          selectedSchool?.id === school.id ? 'bg-indigo-50/50 dark:bg-indigo-950/20' : ''
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {school.name}
                          </div>
                          <div className="text-xs text-slate-500 tabular-nums">
                            {school.academicYear} · {school.id}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-slate-800 dark:text-slate-200">
                            {adminInfo?.name || school.ownerUid.slice(0, 12)}
                          </div>
                          <div className="text-xs text-slate-500 truncate max-w-[180px]">
                            {adminInfo?.email || school.ownerUid}
                          </div>
                        </td>
                        <td className="py-3 px-4 tabular-nums text-slate-700 dark:text-slate-300">
                          {studentCount}
                        </td>
                        <td className="py-3 px-4">{statusBadge(school.status)}</td>
                        <td className="py-3 px-4">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleInspect(school)}
                              title={isFr ? 'Consulter' : 'Inspect'}
                              className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                            >
                              <Eye className="w-4 h-4" />
                            </button>

                            {canManage && school.status === 'pending_approval' && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({
                                      school,
                                      nextStatus: 'active',
                                      tone: 'primary',
                                      title: isFr ? 'Valider l’établissement' : 'Approve School',
                                      desc: isFr
                                        ? `Activer l'établissement "${school.name}" et autoriser les inscriptions et saisies.`
                                        : `Activate "${school.name}" and enable official operations.`,
                                    })
                                  }
                                  title={isFr ? 'Valider' : 'Approve'}
                                  className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                                >
                                  <CheckCircle2 className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({
                                      school,
                                      nextStatus: 'rejected',
                                      tone: 'danger',
                                      title: isFr ? 'Refuser l’établissement' : 'Reject School',
                                      desc: isFr
                                        ? `Refuser la demande d'inscription de "${school.name}".`
                                        : `Reject onboarding request for "${school.name}".`,
                                    })
                                  }
                                  title={isFr ? 'Refuser' : 'Reject'}
                                  className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 hover:bg-rose-500/20"
                                >
                                  <XCircle className="w-4 h-4" />
                                </button>
                              </>
                            )}

                            {canManage && school.status === 'active' && (
                              <button
                                type="button"
                                onClick={() =>
                                  setPendingAction({
                                    school,
                                    nextStatus: 'suspended',
                                    tone: 'warning',
                                    title: isFr ? 'Suspendre l’établissement' : 'Suspend School',
                                    desc: isFr
                                      ? `Suspendre "${school.name}" bloquera les écritures tout en conservant intégralement toutes ses données.`
                                      : `Suspending "${school.name}" blocks new edits while preserving all existing data intact.`,
                                  })
                                }
                                title={isFr ? 'Suspendre' : 'Suspend'}
                                className="p-1.5 rounded-lg bg-amber-500/10 text-amber-600 hover:bg-amber-500/20"
                              >
                                <PauseCircle className="w-4 h-4" />
                              </button>
                            )}

                            {canManage &&
                              (school.status === 'suspended' || school.status === 'rejected') && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAction({
                                      school,
                                      nextStatus: 'active',
                                      tone: 'primary',
                                      title: isFr ? 'Réactiver l’établissement' : 'Reactivate School',
                                      desc: isFr
                                        ? `Réactiver "${school.name}" et restaurer les opérations officielles.`
                                        : `Reactivate "${school.name}" and restore write operations.`,
                                    })
                                  }
                                  title={isFr ? 'Réactiver' : 'Reactivate'}
                                  className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/20"
                                >
                                  <PlayCircle className="w-4 h-4" />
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

        {/* Detail Drawer/Panel */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          {!selectedSchool ? (
            <div className="py-12 text-center text-slate-400">
              <Building2 className="w-8 h-8 mx-auto mb-2 opacity-60" />
              <p className="text-sm">
                {isFr
                  ? 'Sélectionnez un établissement pour inspecter ses classes, effectifs et historique.'
                  : 'Select a school to inspect classes, members, and activity history.'}
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                    {selectedSchool.name}
                  </h3>
                  <p className="text-xs text-slate-500 break-all">
                    ID: {selectedSchool.id} · {selectedSchool.academicYear}
                  </p>
                </div>
                {statusBadge(selectedSchool.status)}
              </div>

              {selectedSchool.statusReason && (
                <div className="rounded-lg bg-slate-100 dark:bg-slate-800 p-2.5 text-xs text-slate-700 dark:text-slate-300">
                  <span className="font-semibold">{isFr ? 'Motif :' : 'Reason:'}</span>{' '}
                  {selectedSchool.statusReason}
                </div>
              )}

              {globalConfig.enableFutureSubscriptionsModule && (
                <div>
                  <label className="block text-xs font-medium text-slate-500 mb-1">
                    {isFr ? 'Offre commerciale (pré-intégration)' : 'Plan Tier (Scaffolding)'}
                  </label>
                  <select
                    disabled={!canManage || busy}
                    value={selectedSchool.planTier || 'free'}
                    onChange={(e) =>
                      void handlePlanChange(
                        selectedSchool,
                        e.target.value as 'free' | 'standard' | 'enterprise'
                      )
                    }
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm"
                  >
                    <option value="free">Free</option>
                    <option value="standard">Standard</option>
                    <option value="enterprise">Enterprise</option>
                  </select>
                </div>
              )}

              {detailLoading ? (
                <div className="py-6 text-center text-xs text-slate-400">
                  {isFr ? 'Chargement des effectifs...' : 'Loading details...'}
                </div>
              ) : detail ? (
                <>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                      <div className="text-lg font-bold tabular-nums">{detail.members.length}</div>
                      <div className="text-[11px] text-slate-500">{isFr ? 'Équipe' : 'Staff'}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                      <div className="text-lg font-bold tabular-nums">{detail.classes.length}</div>
                      <div className="text-[11px] text-slate-500">{isFr ? 'Classes' : 'Classes'}</div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/60">
                      <div className="text-lg font-bold tabular-nums">{detail.students.length}</div>
                      <div className="text-[11px] text-slate-500">{isFr ? 'Élèves' : 'Students'}</div>
                    </div>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      {isFr ? 'Classes & niveaux' : 'Classes & Levels'}
                    </h4>
                    {detail.classes.length === 0 ? (
                      <p className="text-xs text-slate-400">{isFr ? 'Aucune classe.' : 'No classes.'}</p>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {detail.classes.map((c) => (
                          <span
                            key={c.id}
                            className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300"
                          >
                            {c.name} ({c.level})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      {isFr ? 'Membres autorisés' : 'Authorized Staff'}
                    </h4>
                    <ul className="space-y-1.5 max-h-36 overflow-y-auto">
                      {detail.members.map((m) => (
                        <li
                          key={m.uid}
                          className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800"
                        >
                          <span className="truncate font-medium">{m.displayName}</span>
                          <span className="text-slate-500 shrink-0">{m.role}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
                      {isFr ? 'Historique audit' : 'Audit History'}
                    </h4>
                    {schoolAuditHistory.length === 0 ? (
                      <p className="text-xs text-slate-400">
                        {isFr ? 'Aucune opération enregistrée.' : 'No recorded history.'}
                      </p>
                    ) : (
                      <ul className="space-y-1.5 max-h-36 overflow-y-auto">
                        {schoolAuditHistory.map((log) => (
                          <li key={log.id} className="text-xs text-slate-600 dark:text-slate-300">
                            <span className="font-medium">{log.action}</span>
                            {log.reason ? ` — ${log.reason}` : ''}
                            <div className="text-[10px] text-slate-400">
                              {new Date(timestampToMillis(log.createdAt)).toLocaleString()}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </>
              ) : null}
            </div>
          )}
        </div>
      </div>

      <SuperAdminConfirmModal
        isOpen={Boolean(pendingAction)}
        language={language}
        title={pendingAction?.title || ''}
        description={pendingAction?.desc || ''}
        confirmLabel={isFr ? 'Confirmer' : 'Confirm'}
        tone={pendingAction?.tone || 'warning'}
        requireReason
        busy={busy}
        onCancel={() => setPendingAction(null)}
        onConfirm={confirmLifecycleChange}
      />
    </div>
  );
};

export default SuperAdminSchoolsView;
