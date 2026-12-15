import React, { useMemo, useState } from 'react';
import {
  Activity,
  Building2,
  GraduationCap,
  ShieldAlert,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { Language } from '../../types';
import { PlatformSnapshot, timestampToMillis } from '../../src/services/superAdminService';

interface SuperAdminDashboardProps {
  language: Language;
  snapshot: PlatformSnapshot;
}

type PeriodWindow = '7d' | '30d' | '90d' | 'all';

const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({ language, snapshot }) => {
  const [period, setPeriod] = useState<PeriodWindow>('30d');
  const isFr = language === 'fr';

  const cutoffMs = useMemo(() => {
    const now = Date.now();
    if (period === '7d') return now - 7 * 86400000;
    if (period === '30d') return now - 30 * 86400000;
    if (period === '90d') return now - 90 * 86400000;
    return 0;
  }, [period]);

  const metrics = useMemo(() => {
    const accounts = snapshot.accounts;
    const activeAccounts = accounts.filter((a) => a.accountStatus !== 'suspended').length;
    const suspendedAccounts = accounts.filter((a) => a.accountStatus === 'suspended').length;
    const newUsers = accounts.filter((a) => timestampToMillis(a.createdAt) >= cutoffMs).length;

    const schools = snapshot.schools;
    const activeSchools = schools.filter((s) => s.status === 'active').length;
    const pendingSchools = schools.filter((s) => s.status === 'pending_approval').length;
    const suspendedSchools = schools.filter((s) => s.status === 'suspended').length;
    const newSchools = schools.filter((s) => timestampToMillis(s.createdAt) >= cutoffMs).length;

    // Parents derived from real user directory familyLinks or familyStudentLinks / primarySpaceHint
    const parentUids = new Set<string>();
    snapshot.userDirectory.forEach((u) => {
      if (
        u.familyLinks.length > 0 ||
        u.studentLinkCount > 0 ||
        u.account.primarySpaceHint === 'family'
      ) {
        parentUids.add(u.account.uid);
      }
    });
    snapshot.familyStudentLinks.forEach((l) => {
      if (l.status === 'active') parentUids.add(l.parentUid);
    });
    snapshot.families.forEach((f) => parentUids.add(f.primaryParentUid));

    const studentsTotal = snapshot.profiles.length;
    const studentsAutonomous = snapshot.profiles.filter(
      (p) => p.managementOwnerType === 'student'
    ).length;
    const studentsFamily = snapshot.profiles.filter(
      (p) => p.managementOwnerType === 'family'
    ).length;
    const studentsSchool = snapshot.profiles.filter(
      (p) => p.managementOwnerType === 'school'
    ).length;

    const recentAudits = snapshot.auditLogs.filter(
      (a) => timestampToMillis(a.createdAt) >= cutoffMs
    ).length;
    const openTickets = snapshot.supportTickets.filter(
      (t) => t.status === 'open' || t.status === 'in_progress'
    ).length;

    return {
      totalUsers: accounts.length,
      activeAccounts,
      suspendedAccounts,
      newUsers,
      totalSchools: schools.length,
      activeSchools,
      pendingSchools,
      suspendedSchools,
      newSchools,
      totalParents: parentUids.size,
      studentsTotal,
      studentsAutonomous,
      studentsFamily,
      studentsSchool,
      recentAudits,
      openTickets,
    };
  }, [snapshot, cutoffMs]);

  // Real time-series buckets calculated directly from Firestore createdAt timestamps
  const series = useMemo(() => {
    const bucketCount = period === '7d' ? 7 : period === '30d' ? 10 : 12;
    const now = Date.now();
    const minTs =
      cutoffMs > 0
        ? cutoffMs
        : Math.min(
            now - 30 * 86400000,
            ...snapshot.accounts.map((a) => timestampToMillis(a.createdAt) || now),
            ...snapshot.schools.map((s) => timestampToMillis(s.createdAt) || now)
          );
    const span = Math.max(now - minTs, 86400000);
    const step = span / bucketCount;

    const buckets = Array.from({ length: bucketCount }, (_, i) => {
      const start = minTs + i * step;
      const end = start + step;
      const d = new Date(end);
      const label = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      return { start, end, label, users: 0, schools: 0, profiles: 0 };
    });

    const place = (ms: number, key: 'users' | 'schools' | 'profiles') => {
      if (!ms || ms < minTs) return;
      const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((ms - minTs) / step)));
      buckets[idx][key] += 1;
    };

    snapshot.accounts.forEach((a) => place(timestampToMillis(a.createdAt), 'users'));
    snapshot.schools.forEach((s) => place(timestampToMillis(s.createdAt), 'schools'));
    snapshot.profiles.forEach((p) => place(timestampToMillis(p.createdAt), 'profiles'));

    return buckets;
  }, [snapshot, period, cutoffMs]);

  const maxBucketValue = Math.max(
    1,
    ...series.flatMap((b) => [b.users, b.schools, b.profiles])
  );

  const buildPolyline = (key: 'users' | 'schools' | 'profiles') => {
    const w = 640;
    const h = 160;
    return series
      .map((b, i) => {
        const x = series.length === 1 ? w / 2 : (i / (series.length - 1)) * w;
        const y = h - (b[key] / maxBucketValue) * (h - 20) - 10;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const kpiCards = [
    {
      label: isFr ? 'Utilisateurs totaux' : 'Total Users',
      value: metrics.totalUsers,
      sub: `+${metrics.newUsers} ${isFr ? 'sur la période' : 'in period'}`,
      icon: Users,
      accent: 'text-indigo-600 dark:text-indigo-400',
    },
    {
      label: isFr ? 'Établissements' : 'Schools',
      value: metrics.totalSchools,
      sub: `${metrics.activeSchools} ${isFr ? 'actifs' : 'active'} · +${metrics.newSchools}`,
      icon: Building2,
      accent: 'text-blue-600 dark:text-blue-400',
    },
    {
      label: isFr ? 'Parents identifiés' : 'Parents',
      value: metrics.totalParents,
      sub: `${snapshot.families.length} ${isFr ? 'familles autonomes' : 'families'}`,
      icon: UserCheck,
      accent: 'text-emerald-600 dark:text-emerald-400',
    },
    {
      label: isFr ? 'Élèves (profils uniques)' : 'Students (Unique Profiles)',
      value: metrics.studentsTotal,
      sub: `${metrics.studentsSchool} ${isFr ? 'école' : 'school'} · ${metrics.studentsFamily} ${isFr ? 'famille' : 'family'} · ${metrics.studentsAutonomous} ${isFr ? 'autonome' : 'auto'}`,
      icon: GraduationCap,
      accent: 'text-violet-600 dark:text-violet-400',
    },
    {
      label: isFr ? 'Comptes actifs' : 'Active Accounts',
      value: metrics.activeAccounts,
      sub: `${metrics.suspendedAccounts} ${isFr ? 'suspendus' : 'suspended'}`,
      icon: UserCheck,
      accent: 'text-teal-600 dark:text-teal-400',
    },
    {
      label: isFr ? 'Comptes suspendus' : 'Suspended Accounts',
      value: metrics.suspendedAccounts,
      sub: `${metrics.suspendedSchools} ${isFr ? 'écoles suspendues' : 'schools suspended'}`,
      icon: UserX,
      accent: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: isFr ? 'Écoles en attente' : 'Pending Schools',
      value: metrics.pendingSchools,
      sub: isFr ? 'Validation requise' : 'Approval pending',
      icon: ShieldAlert,
      accent: 'text-amber-600 dark:text-amber-400',
    },
    {
      label: isFr ? 'Activité & Audit' : 'Platform Activity',
      value: metrics.recentAudits,
      sub: `${metrics.openTickets} ${isFr ? 'tickets support ouverts' : 'open support tickets'}`,
      icon: Activity,
      accent: 'text-slate-700 dark:text-slate-300',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Period filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isFr ? 'Supervision globale TRIMO' : 'TRIMO Global Telemetry'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Indicateurs calculés exclusivement à partir des collections Firestore réelles.'
              : 'Metrics computed strictly from live Firestore collections.'}
          </p>
        </div>

        <div className="inline-flex flex-wrap max-w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-1">
          {(['7d', '30d', '90d', 'all'] as PeriodWindow[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setPeriod(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                period === key
                  ? 'bg-slate-900 text-white dark:bg-indigo-600'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {key === '7d'
                ? isFr
                  ? '7 jours'
                  : '7 days'
                : key === '30d'
                  ? isFr
                    ? '30 jours'
                    : '30 days'
                  : key === '90d'
                    ? isFr
                      ? '90 jours'
                      : '90 days'
                    : isFr
                      ? 'Tout'
                      : 'All time'}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpiCards.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4"
            >
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {kpi.label}
                </span>
                <Icon className={`w-4 h-4 ${kpi.accent}`} />
              </div>
              <div className="text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {kpi.value}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                {kpi.sub}
              </div>
            </div>
          );
        })}
      </div>

      {/* Real Evolution Chart + Breakdown */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isFr ? 'Évolution réelle des inscriptions' : 'Live Registration Evolution'}
            </h3>
            <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs">
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-indigo-500 inline-block" />
                {isFr ? 'Comptes' : 'Accounts'}
              </span>
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500 inline-block" />
                {isFr ? 'Profils élèves' : 'Profiles'}
              </span>
              <span className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <span className="w-2.5 h-2.5 rounded-sm bg-amber-500 inline-block" />
                {isFr ? 'Écoles' : 'Schools'}
              </span>
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg viewBox="0 0 640 190" className="w-full h-48 min-w-[420px]">
              <line x1="0" y1="150" x2="640" y2="150" stroke="currentColor" className="text-slate-200 dark:text-slate-800" />
              <line x1="0" y1="80" x2="640" y2="80" stroke="currentColor" strokeDasharray="4 4" className="text-slate-200 dark:text-slate-800" />
              <line x1="0" y1="15" x2="640" y2="15" stroke="currentColor" strokeDasharray="4 4" className="text-slate-200 dark:text-slate-800" />

              <polyline
                fill="none"
                stroke="#6366f1"
                strokeWidth="2.5"
                points={buildPolyline('users')}
              />
              <polyline
                fill="none"
                stroke="#10b981"
                strokeWidth="2"
                points={buildPolyline('profiles')}
              />
              <polyline
                fill="none"
                stroke="#f59e0b"
                strokeWidth="2"
                points={buildPolyline('schools')}
              />

              {series.map((b, i) => {
                const x = series.length === 1 ? 320 : (i / (series.length - 1)) * 640;
                return (
                  <text
                    key={`${b.label}-${i}`}
                    x={x}
                    y="178"
                    textAnchor={i === 0 ? 'start' : i === series.length - 1 ? 'end' : 'middle'}
                    className="fill-slate-400 text-[10px] tabular-nums"
                  >
                    {b.label}
                  </text>
                );
              })}
            </svg>
          </div>
        </div>

        {/* Distribution & Recent Audit Activity */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-4">
              {isFr ? 'Répartition des profils académiques' : 'Academic Profile Ownership'}
            </h3>
            <div className="space-y-3">
              {[
                {
                  label: isFr ? 'Gérés par École' : 'School-managed',
                  count: metrics.studentsSchool,
                  color: 'bg-blue-500',
                },
                {
                  label: isFr ? 'Gérés par Famille' : 'Family-managed',
                  count: metrics.studentsFamily,
                  color: 'bg-emerald-500',
                },
                {
                  label: isFr ? 'Élèves autonomes' : 'Autonomous students',
                  count: metrics.studentsAutonomous,
                  color: 'bg-indigo-500',
                },
              ].map((row) => {
                const pct =
                  metrics.studentsTotal > 0
                    ? Math.round((row.count / metrics.studentsTotal) * 100)
                    : 0;
                return (
                  <div key={row.label} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-600 dark:text-slate-300">{row.label}</span>
                      <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                        {row.count} ({pct}%)
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div className={`h-full ${row.color}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-2">
              {isFr ? 'Derniers événements audit' : 'Latest Audit Events'}
            </div>
            {snapshot.auditLogs.length === 0 ? (
              <p className="text-xs text-slate-400">
                {isFr ? 'Aucun événement journalisé.' : 'No audit events recorded yet.'}
              </p>
            ) : (
              <ul className="space-y-1.5">
                {snapshot.auditLogs.slice(0, 4).map((log) => (
                  <li key={log.id} className="flex items-center justify-between text-xs gap-2">
                    <span className="truncate text-slate-700 dark:text-slate-300 font-medium">
                      {log.action}
                    </span>
                    <span className="text-slate-400 tabular-nums shrink-0">{log.actorRole}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SuperAdminDashboard;
