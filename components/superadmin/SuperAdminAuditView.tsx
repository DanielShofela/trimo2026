import React, { useMemo, useState } from 'react';
import { FileCheck2, Search } from 'lucide-react';
import { Language } from '../../types';
import { PlatformSnapshot, timestampToMillis } from '../../src/services/superAdminService';

interface SuperAdminAuditViewProps {
  language: Language;
  snapshot: PlatformSnapshot;
}

const SuperAdminAuditView: React.FC<SuperAdminAuditViewProps> = ({ language, snapshot }) => {
  const isFr = language === 'fr';
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');

  const uniqueRoles = useMemo(() => {
    const s = new Set<string>();
    snapshot.auditLogs.forEach((l) => s.add(l.actorRole));
    return Array.from(s);
  }, [snapshot.auditLogs]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.auditLogs.filter((l) => {
      if (roleFilter !== 'all' && l.actorRole !== roleFilter) return false;
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorUid.toLowerCase().includes(q) ||
        l.resourceType.toLowerCase().includes(q) ||
        l.resourceId.toLowerCase().includes(q) ||
        (l.reason || '').toLowerCase().includes(q) ||
        (l.details || '').toLowerCase().includes(q)
      );
    });
  }, [snapshot.auditLogs, search, roleFilter]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isFr ? 'Journal d’audit immuable' : 'Immutable Security Audit Log'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Collection append-only protégée par Firestore Rules : aucune modification ni suppression possible.'
              : 'Append-only collection enforced by Firestore Rules: zero update or delete allowed.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFr ? 'Action, acteur, ressource, motif...' : 'Action, actor, resource...'}
              className="w-full sm:w-56 pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="all">{isFr ? 'Tous les rôles' : 'All Actor Roles'}</option>
            {uniqueRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">{isFr ? 'Date & Heure' : 'Timestamp'}</th>
                <th className="py-3 px-4">{isFr ? 'Acteur' : 'Actor'}</th>
                <th className="py-3 px-4">{isFr ? 'Action' : 'Action'}</th>
                <th className="py-3 px-4">{isFr ? 'Ressource' : 'Resource'}</th>
                <th className="py-3 px-4">{isFr ? 'Motif & Détails' : 'Reason & Details'}</th>
                <th className="py-3 px-4">{isFr ? 'Résultat' : 'Result'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-400">
                    <FileCheck2 className="w-6 h-6 mx-auto mb-1.5 opacity-50" />
                    {isFr ? 'Aucun événement trouvé.' : 'No audit entries found.'}
                  </td>
                </tr>
              ) : (
                filtered.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4 tabular-nums text-slate-500 whitespace-nowrap">
                      {timestampToMillis(log.createdAt)
                        ? new Date(timestampToMillis(log.createdAt)).toLocaleString()
                        : '—'}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {log.actorRole}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400">
                        {log.actorUid.slice(0, 14)}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-900 dark:text-slate-100">
                      {log.action}
                    </td>
                    <td className="py-3 px-4">
                      <span className="font-medium">{log.resourceType}</span>{' '}
                      <span className="font-mono text-slate-500">{log.resourceId.slice(0, 18)}</span>
                    </td>
                    <td className="py-3 px-4 text-slate-600 dark:text-slate-300 max-w-xs">
                      {log.reason && <div className="font-medium">{log.reason}</div>}
                      {log.details && <div className="text-slate-400 truncate">{log.details}</div>}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          log.result === 'success'
                            ? 'bg-emerald-500/10 text-emerald-600'
                            : 'bg-rose-500/10 text-rose-600'
                        }`}
                      >
                        {log.result}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SuperAdminAuditView;
