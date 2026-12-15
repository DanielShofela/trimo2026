import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, GitBranch, Search, Wrench } from 'lucide-react';
import { AcademicProfile, Language } from '../../types';
import {
  PlatformSnapshot,
  repairAcademicAffiliation,
  ResolvedOperatorPrivilege,
  updateFamilyStudentAccessLink,
} from '../../src/services/superAdminService';

interface SuperAdminAffiliationsViewProps {
  language: Language;
  actorUid: string;
  privilege: ResolvedOperatorPrivilege;
  snapshot: PlatformSnapshot;
  onRefresh: () => Promise<void>;
}

const SuperAdminAffiliationsView: React.FC<SuperAdminAffiliationsViewProps> = ({
  language,
  actorUid,
  privilege,
  snapshot,
  onRefresh,
}) => {
  const isFr = language === 'fr';
  const [search, setSearch] = useState('');
  const [diagFilter, setDiagFilter] = useState<'all' | 'issues_only'>('all');
  const [editingProfile, setEditingProfile] = useState<AcademicProfile | null>(null);
  const [ownerType, setOwnerType] = useState<'student' | 'family' | 'school'>('school');
  const [ownerId, setOwnerId] = useState('');
  const [schoolId, setSchoolId] = useState('');
  const [classId, setClassId] = useState('');
  const [className, setClassName] = useState('');
  const [studentUid, setStudentUid] = useState('');
  const [statusVal, setStatusVal] = useState<'active' | 'archived'>('active');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!editingProfile) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) setEditingProfile(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [editingProfile, busy]);

  const canManageUsers =
    privilege.role === 'root_owner' || privilege.permissions.includes('manage_users');

  const schoolNameMap = useMemo(() => {
    const m = new Map<string, string>();
    snapshot.schools.forEach((s) => m.set(s.id, s.name));
    return m;
  }, [snapshot.schools]);

  const familyNameMap = useMemo(() => {
    const m = new Map<string, string>();
    snapshot.families.forEach((f) => m.set(f.id, f.name));
    return m;
  }, [snapshot.families]);

  const userDisplayMap = useMemo(() => {
    const m = new Map<string, { name: string; email: string }>();
    snapshot.userDirectory.forEach((u) => {
      m.set(u.account.uid, { name: u.account.displayName, email: u.email });
    });
    return m;
  }, [snapshot.userDirectory]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return snapshot.profiles
      .map((profile) => {
        const studentAccount = profile.studentAccountUid
          ? userDisplayMap.get(profile.studentAccountUid)
          : null;
        const parentStudentLinks = snapshot.familyStudentLinks.filter(
          (l) => l.profileId === profile.id
        );
        const parentSchoolLinks = snapshot.familySchoolLinks.filter(
          (l) => l.profileId === profile.id
        );
        const schoolName = profile.schoolId ? schoolNameMap.get(profile.schoolId) : null;
        const familyName =
          profile.managementOwnerType === 'family'
            ? familyNameMap.get(profile.managementOwnerId)
            : null;

        const issues: string[] = [];
        if (profile.managementOwnerType === 'school' && !profile.schoolId) {
          issues.push(isFr ? 'schoolId manquant' : 'Missing schoolId');
        }
        if (profile.managementOwnerType === 'school' && profile.schoolId && !schoolName) {
          issues.push(isFr ? 'École introuvable' : 'Orphan school reference');
        }
        if (profile.managementOwnerType === 'school' && !profile.classId) {
          issues.push(isFr ? 'Aucune classe assignée' : 'No class assigned');
        }
        if (
          profile.managementOwnerType === 'family' &&
          !parentStudentLinks.some((l) => l.status === 'active')
        ) {
          issues.push(isFr ? 'Aucun lien parent actif' : 'No active parent link');
        }
        if (parentSchoolLinks.some((l) => l.status === 'pending')) {
          issues.push(isFr ? 'Invitation parent en attente' : 'Pending parent invitation');
        }
        if (!profile.studentAccountUid) {
          issues.push(isFr ? 'Compte élève non réclamé' : 'Student account unclaimed');
        }

        return {
          profile,
          studentAccount,
          parentStudentLinks,
          parentSchoolLinks,
          schoolName,
          familyName,
          issues,
        };
      })
      .filter((row) => {
        if (diagFilter === 'issues_only' && row.issues.length === 0) return false;
        if (!q) return true;
        const fullName = `${row.profile.firstName} ${row.profile.lastName}`.toLowerCase();
        return (
          fullName.includes(q) ||
          row.profile.id.toLowerCase().includes(q) ||
          (row.schoolName || '').toLowerCase().includes(q) ||
          (row.familyName || '').toLowerCase().includes(q) ||
          (row.profile.studentAccountUid || '').toLowerCase().includes(q)
        );
      });
  }, [snapshot, userDisplayMap, schoolNameMap, familyNameMap, search, diagFilter, isFr]);

  const openRepair = (p: AcademicProfile) => {
    setEditingProfile(p);
    setOwnerType(p.managementOwnerType);
    setOwnerId(p.managementOwnerId);
    setSchoolId(p.schoolId || '');
    setClassId(p.classId || '');
    setClassName(p.className || '');
    setStudentUid(p.studentAccountUid || '');
    setStatusVal(p.status);
    setReason('');
  };

  const submitRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProfile || reason.trim().length < 3) return;
    setBusy(true);
    try {
      await repairAcademicAffiliation({
        actorUid,
        actorRole: privilege.role || 'platform_admin',
        profileId: editingProfile.id,
        managementOwnerType: ownerType,
        managementOwnerId: ownerId,
        schoolId: schoolId.trim() || null,
        classId: classId.trim() || null,
        className: className.trim() || null,
        studentAccountUid: studentUid.trim() || null,
        status: statusVal,
        reason,
      });
      setEditingProfile(null);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const toggleLinkStatus = async (
    linkId: string,
    currentStatus: 'active' | 'revoked',
    accessMode: 'manage' | 'read_only'
  ) => {
    if (!canManageUsers) return;
    setBusy(true);
    try {
      await updateFamilyStudentAccessLink({
        actorUid,
        actorRole: privilege.role || 'platform_admin',
        linkId,
        status: currentStatus === 'active' ? 'revoked' : 'active',
        accessMode,
        reason: 'Super Admin affiliation supervision toggle',
      });
      await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isFr ? 'Supervision des familles & affiliations' : 'Families & Affiliations Graph'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Dossier académique unique partagé entre Écoles, Classes, Parents et Élèves sans aucune duplication des notes.'
              : 'Single source-of-truth academic profile shared across Schools, Parents, and Students with zero grade duplication.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <div className="relative w-full sm:w-auto flex-1 sm:flex-initial">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={isFr ? 'Élève, école, famille...' : 'Student, school, family...'}
              className="w-full sm:w-56 pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
            />
          </div>
          <select
            value={diagFilter}
            onChange={(e) => setDiagFilter(e.target.value as 'all' | 'issues_only')}
            className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          >
            <option value="all">{isFr ? 'Tous les dossiers' : 'All Profiles'}</option>
            <option value="issues_only">
              {isFr ? 'Anomalies / en attente uniquement' : 'Diagnostics & pending only'}
            </option>
          </select>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">{isFr ? 'Profil Élève Unique' : 'Unique Academic Profile'}</th>
                <th className="py-3 px-4">{isFr ? 'Autorité de gestion' : 'Management Owner'}</th>
                <th className="py-3 px-4">{isFr ? 'Liens Parents' : 'Parent Links'}</th>
                <th className="py-3 px-4">{isFr ? 'Diagnostic' : 'Diagnostics'}</th>
                <th className="py-3 px-4 text-right">{isFr ? 'Correction' : 'Repair'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-slate-400">
                    {isFr ? 'Aucune affiliation trouvée.' : 'No affiliations found.'}
                  </td>
                </tr>
              ) : (
                rows.map((row) => (
                  <tr key={row.profile.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40 align-top">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {row.profile.firstName} {row.profile.lastName}
                      </div>
                      <div className="text-xs font-mono text-slate-400">{row.profile.id}</div>
                      {row.studentAccount ? (
                        <div className="text-xs text-emerald-600 dark:text-emerald-400 mt-0.5">
                          {row.studentAccount.name} ({row.studentAccount.email || row.profile.studentAccountUid})
                        </div>
                      ) : (
                        <div className="text-xs text-slate-400 mt-0.5">
                          {isFr ? 'Aucun compte élève lié' : 'Unclaimed student account'}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 text-xs space-y-1">
                      <div className="font-semibold text-slate-800 dark:text-slate-200 uppercase">
                        {row.profile.managementOwnerType}
                      </div>
                      {row.schoolName && (
                        <div className="text-blue-600 dark:text-blue-400">
                          {row.schoolName}
                          {row.profile.className ? ` · ${row.profile.className}` : ''}
                        </div>
                      )}
                      {row.familyName && (
                        <div className="text-emerald-600 dark:text-emerald-400">{row.familyName}</div>
                      )}
                      <div className="font-mono text-[11px] text-slate-400">
                        {row.profile.managementOwnerId}
                      </div>
                    </td>

                    <td className="py-3 px-4 text-xs space-y-1.5">
                      {row.parentStudentLinks.map((link) => {
                        const parentInfo = userDisplayMap.get(link.parentUid);
                        return (
                          <div
                            key={link.id}
                            className="flex items-center justify-between gap-2 rounded border border-slate-200 dark:border-slate-800 px-2 py-1"
                          >
                            <div>
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {parentInfo?.name || link.parentUid.slice(0, 10)}
                              </span>{' '}
                              <span className="text-slate-400">({link.accessMode})</span>
                            </div>
                            {canManageUsers && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void toggleLinkStatus(link.id, link.status, link.accessMode)
                                }
                                className={`px-1.5 py-0.5 rounded text-[11px] font-medium ${
                                  link.status === 'active'
                                    ? 'bg-emerald-500/10 text-emerald-600'
                                    : 'bg-rose-500/10 text-rose-600'
                                }`}
                              >
                                {link.status}
                              </button>
                            )}
                          </div>
                        );
                      })}
                      {row.parentSchoolLinks.map((fsl) => (
                        <div key={fsl.id} className="text-slate-500">
                          {fsl.parentLabel} · <span className="font-medium">{fsl.status}</span>
                        </div>
                      ))}
                      {row.parentStudentLinks.length === 0 && row.parentSchoolLinks.length === 0 && (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>

                    <td className="py-3 px-4 text-xs">
                      {row.issues.length === 0 ? (
                        <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                          {isFr ? 'Cohérent' : 'Healthy'}
                        </span>
                      ) : (
                        <div className="space-y-1">
                          {row.issues.map((iss) => (
                            <div
                              key={iss}
                              className="flex items-center gap-1 text-amber-600 dark:text-amber-400"
                            >
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{iss}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </td>

                    <td className="py-3 px-4 text-right">
                      {canManageUsers && (
                        <button
                          type="button"
                          onClick={() => openRepair(row.profile)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Wrench className="w-3.5 h-3.5" />
                          {isFr ? 'Corriger' : 'Repair'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Audited Affiliation Repair Modal */}
      {editingProfile && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => !busy && setEditingProfile(null)}
        >
          <form
            onSubmit={(e) => void submitRepair(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-4 sm:p-5 space-y-4 max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto overscroll-contain"
          >
            <div className="flex items-center gap-2 min-w-0">
              <GitBranch className="w-5 h-5 text-indigo-500 shrink-0" />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 break-words">
                {isFr ? 'Corriger l’affiliation académique' : 'Repair Academic Affiliation'} —{' '}
                {editingProfile.firstName} {editingProfile.lastName}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  managementOwnerType
                </label>
                <select
                  value={ownerType}
                  onChange={(e) => setOwnerType(e.target.value as 'student' | 'family' | 'school')}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="student">student</option>
                  <option value="family">family</option>
                  <option value="school">school</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  managementOwnerId
                </label>
                <input
                  required
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  schoolId ({isFr ? 'optionnel' : 'optional'})
                </label>
                <input
                  value={schoolId}
                  onChange={(e) => setSchoolId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  studentAccountUid ({isFr ? 'optionnel' : 'optional'})
                </label>
                <input
                  value={studentUid}
                  onChange={(e) => setStudentUid(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">classId</label>
                <input
                  value={classId}
                  onChange={(e) => setClassId(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-500 mb-1">className</label>
                <input
                  value={className}
                  onChange={(e) => setClassName(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isFr ? 'Statut du dossier' : 'Profile Status'}
                </label>
                <select
                  value={statusVal}
                  onChange={(e) => setStatusVal(e.target.value as 'active' | 'archived')}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                >
                  <option value="active">active</option>
                  <option value="archived">archived</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-500 mb-1">
                  {isFr ? 'Motif obligatoire (journalisé)' : 'Mandatory audit reason'}
                </label>
                <input
                  required
                  minLength={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={isFr ? 'Ex: Rattachement corrigé suite au ticket...' : 'Reason...'}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800"
                />
              </div>
            </div>

            <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProfile(null)}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg text-sm text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy || reason.trim().length < 3}
                className="w-full sm:w-auto min-h-[44px] px-4 py-2 rounded-lg text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white disabled:opacity-50"
              >
                {isFr ? 'Enregistrer & Journaliser' : 'Save & Audit'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default SuperAdminAffiliationsView;
