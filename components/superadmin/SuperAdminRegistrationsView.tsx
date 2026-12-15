import React, { useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  MessageSquarePlus,
  Search,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { Language, RegistrationAttachment, RegistrationRequest } from '../../types';
import {
  approveAndActivateRegistration,
  getRegistrationAttachmentUrl,
  logAttachmentInspection,
  markRegistrationUnderReview,
  rejectRegistrationRequest,
  requestAdditionalInfoForRegistration,
} from '../../src/services/registrationService';
import { timestampToMillis } from '../../src/services/superAdminService';

interface SuperAdminRegistrationsViewProps {
  language: Language;
  actorUid: string;
  actorName: string;
  actorRole: string;
  requests: RegistrationRequest[];
  canManage: boolean;
  onRefresh: () => void;
}

type CategoryFilter =
  | 'all'
  | 'school'
  | 'parent'
  | 'student'
  | 'PENDING'
  | 'UNDER_REVIEW'
  | 'ADDITIONAL_INFO_REQUIRED'
  | 'APPROVED'
  | 'REJECTED';

const SuperAdminRegistrationsView: React.FC<SuperAdminRegistrationsViewProps> = ({
  language,
  actorUid,
  actorName,
  actorRole,
  requests,
  canManage,
  onRefresh,
}) => {
  const isFr = language === 'fr';
  const [filter, setFilter] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(
    requests[0]?.id || null
  );
  const [busyAction, setBusyAction] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Action modal / inline panel states
  const [actionMode, setActionMode] = useState<'none' | 'review' | 'info' | 'reject'>('none');
  const [noteInput, setNoteInput] = useState('');

  // Inline document preview state (no window.open)
  const [previewAttachment, setPreviewAttachment] = useState<{
    att: RegistrationAttachment;
    url: string;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (!previewAttachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewAttachment(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewAttachment]);

  const counts = useMemo(() => {
    return {
      all: requests.length,
      school: requests.filter((r) => r.profileType === 'school').length,
      parent: requests.filter((r) => r.profileType === 'parent').length,
      student: requests.filter((r) => r.profileType === 'student').length,
      PENDING: requests.filter((r) => r.status === 'PENDING').length,
      UNDER_REVIEW: requests.filter((r) => r.status === 'UNDER_REVIEW').length,
      ADDITIONAL_INFO_REQUIRED: requests.filter((r) => r.status === 'ADDITIONAL_INFO_REQUIRED').length,
      APPROVED: requests.filter((r) => r.status === 'APPROVED').length,
      REJECTED: requests.filter((r) => r.status === 'REJECTED').length,
    };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = search.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter === 'school' || filter === 'parent' || filter === 'student') {
        if (r.profileType !== filter) return false;
      } else if (filter !== 'all') {
        if (r.status !== filter) return false;
      }
      if (!q) return true;
      const label =
        r.schoolPayload?.officialName ||
        (r.parentPayload ? `${r.parentPayload.firstName} ${r.parentPayload.lastName}` : '') ||
        (r.studentPayload ? `${r.studentPayload.firstName} ${r.studentPayload.lastName}` : '');
      return (
        r.referenceCode.toLowerCase().includes(q) ||
        r.applicantEmail.toLowerCase().includes(q) ||
        label.toLowerCase().includes(q)
      );
    });
  }, [requests, filter, search]);

  const selected =
    filteredRequests.find((r) => r.id === selectedId) ||
    filteredRequests[0] ||
    null;

  const getApplicantDisplayTitle = (r: RegistrationRequest) => {
    if (r.profileType === 'school' && r.schoolPayload) {
      return r.schoolPayload.officialName;
    }
    if (r.profileType === 'parent' && r.parentPayload) {
      return `${r.parentPayload.firstName} ${r.parentPayload.lastName}`;
    }
    if (r.profileType === 'student' && r.studentPayload) {
      return `${r.studentPayload.firstName} ${r.studentPayload.lastName}`;
    }
    return r.applicantEmail;
  };

  const handleInspectAttachment = async (req: RegistrationRequest, att: RegistrationAttachment) => {
    setLoadingPreview(true);
    setFeedback(null);
    try {
      const url = await getRegistrationAttachmentUrl(att.storagePath);
      void logAttachmentInspection(actorUid, actorRole, req.id, att.fileName);
      setPreviewAttachment({ att, url });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        msg:
          err?.message ||
          (isFr ? 'Impossible de charger la pièce jointe.' : 'Unable to load attachment.'),
      });
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleApprove = async () => {
    if (!selected || !canManage) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await approveAndActivateRegistration(selected, actorUid, actorName, actorRole);
      setActionMode('none');
      setFeedback({
        type: 'ok',
        msg: isFr
          ? `Dossier ${selected.referenceCode} approuvé et espace activé.`
          : `Request ${selected.referenceCode} approved & activated.`,
      });
      onRefresh();
    } catch (err: any) {
      setFeedback({
        type: 'err',
        msg: err?.message || (isFr ? 'Erreur lors de la validation.' : 'Approval failed.'),
      });
    } finally {
      setBusyAction(false);
    }
  };

  const handleSubmitNoteAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !canManage) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      if (actionMode === 'review') {
        await markRegistrationUnderReview(selected, actorUid, actorName, actorRole, noteInput);
        setFeedback({
          type: 'ok',
          msg: isFr ? 'Dossier passé en examen.' : 'Marked under review.',
        });
      } else if (actionMode === 'info') {
        await requestAdditionalInfoForRegistration(
          selected,
          actorUid,
          actorName,
          actorRole,
          noteInput
        );
        setFeedback({
          type: 'ok',
          msg: isFr ? 'Demande de compléments envoyée.' : 'Additional info requested.',
        });
      } else if (actionMode === 'reject') {
        await rejectRegistrationRequest(
          selected,
          actorUid,
          actorName,
          actorRole,
          noteInput
        );
        setFeedback({
          type: 'ok',
          msg: isFr ? 'Demande refusée et journalisée.' : 'Application rejected & logged.',
        });
      }
      setActionMode('none');
      setNoteInput('');
      onRefresh();
    } catch (err: any) {
      setFeedback({
        type: 'err',
        msg:
          err?.message === 'REJECTION_REASON_REQUIRED' || err?.message === 'PROMPT_REQUIRED'
            ? isFr
              ? 'Veuillez saisir un motif ou message explicite (min 3 caractères).'
              : 'Please enter a clear reason or prompt (min 3 characters).'
            : err?.message || (isFr ? 'Action impossible.' : 'Action failed.'),
      });
    } finally {
      setBusyAction(false);
    }
  };

  const filterTabs: Array<{ id: CategoryFilter; label: string; count: number }> = [
    { id: 'all', label: isFr ? 'Toutes' : 'All', count: counts.all },
    { id: 'school', label: isFr ? 'Écoles' : 'Schools', count: counts.school },
    { id: 'parent', label: isFr ? 'Parents' : 'Parents', count: counts.parent },
    { id: 'student', label: isFr ? 'Élèves' : 'Students', count: counts.student },
    { id: 'PENDING', label: isFr ? 'En attente' : 'Pending', count: counts.PENDING },
    { id: 'UNDER_REVIEW', label: isFr ? 'En examen' : 'Under review', count: counts.UNDER_REVIEW },
    {
      id: 'ADDITIONAL_INFO_REQUIRED',
      label: isFr ? 'Documents complémentaires' : 'Info required',
      count: counts.ADDITIONAL_INFO_REQUIRED,
    },
    { id: 'APPROVED', label: isFr ? 'Approuvées' : 'Approved', count: counts.APPROVED },
    { id: 'REJECTED', label: isFr ? 'Rejetées' : 'Rejected', count: counts.REJECTED },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isFr ? 'Validation des inscriptions' : 'Registration Validation'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Examinez les dossiers Écoles, Parents et Élèves avant toute activation d’accès.'
              : 'Inspect School, Parent, and Student applications prior to workspace activation.'}
          </p>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isFr ? 'Référence, nom, e-mail...' : 'Reference, name, email...'}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm"
          />
        </div>
      </div>

      {/* Category & Status Filters */}
      <div className="flex flex-wrap gap-1.5">
        {filterTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
              filter === tab.id
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            {tab.label} <span className="opacity-75 tabular-nums">({tab.count})</span>
          </button>
        ))}
      </div>

      {feedback && (
        <div
          className={`rounded-lg border px-4 py-2.5 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-400/50 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-400/50 bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.msg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left List */}
        <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 divide-y divide-slate-200 dark:divide-slate-800 max-h-[680px] overflow-y-auto">
          {filteredRequests.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              {isFr ? 'Aucun dossier correspondant.' : 'No matching dossiers.'}
            </div>
          ) : (
            filteredRequests.map((req) => {
              const active = selected?.id === req.id;
              const Icon =
                req.profileType === 'school'
                  ? Building2
                  : req.profileType === 'parent'
                    ? Users
                    : GraduationCap;
              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => {
                    setSelectedId(req.id);
                    setActionMode('none');
                    setNoteInput('');
                  }}
                  className={`w-full text-left p-4 transition-colors flex items-start gap-3 ${
                    active
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 text-indigo-600 dark:text-indigo-400">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
                        {getApplicantDisplayTitle(req)}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {req.referenceCode}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 truncate">{req.applicantEmail}</div>
                    <div className="flex items-center justify-between text-[11px] pt-0.5">
                      <span className="font-semibold text-slate-600 dark:text-slate-300">
                        {req.status}
                      </span>
                      <span className="text-slate-400 tabular-nums">
                        {req.attachments?.length || 0} {isFr ? 'pièce(s)' : 'file(s)'}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Detail Panel */}
        <div className="lg:col-span-7 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 space-y-5">
          {!selected ? (
            <div className="py-16 text-center text-xs text-slate-400">
              {isFr
                ? 'Sélectionnez une demande dans la liste pour examiner ses pièces et décider.'
                : 'Select an application from the list to inspect attachments and decide.'}
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                <div className="min-w-0">
                  <div className="text-xs font-mono text-indigo-600 dark:text-indigo-400 break-all">
                    {selected.referenceCode} · {selected.profileType.toUpperCase()}
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-0.5 break-words">
                    {getApplicantDisplayTitle(selected)}
                  </h3>
                  <div className="text-xs text-slate-500 mt-0.5 break-all">
                    {selected.applicantEmail} ·{' '}
                    {new Date(timestampToMillis(selected.createdAt) || Date.now()).toLocaleDateString(
                      isFr ? 'fr-FR' : 'en-US'
                    )}
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded border border-slate-300 dark:border-slate-700 text-xs font-bold shrink-0">
                  {selected.status}
                </span>
              </div>

              {/* Submitted Structured Details */}
              <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/30 p-3.5 sm:p-4 text-xs space-y-2">
                {selected.profileType === 'student' && selected.studentPayload && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <span className="text-slate-400">{isFr ? 'Naissance:' : 'DOB:'}</span>{' '}
                      <strong>{selected.studentPayload.birthDate}</strong>{' '}
                      {selected.studentPayload.isMinor ? '(Mineur)' : '(Majeur)'}
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Téléphone:' : 'Phone:'}</span>{' '}
                      <strong>{selected.studentPayload.phone}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Établissement:' : 'School:'}</span>{' '}
                      <strong>{selected.studentPayload.schoolName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Classe:' : 'Class:'}</span>{' '}
                      <strong>{selected.studentPayload.classOrLevel}</strong> ({selected.studentPayload.academicYear})
                    </div>
                    <div className="sm:col-span-2">
                      <span className="text-slate-400">{isFr ? 'Affiliation:' : 'Affiliation:'}</span>{' '}
                      <strong>{selected.studentPayload.affiliationMode}</strong>
                      {selected.studentPayload.inviteCodeHint ? ` · ${selected.studentPayload.inviteCodeHint}` : ''}
                    </div>
                    {selected.studentPayload.isMinor && (
                      <div className="sm:col-span-2 pt-1 border-t border-slate-200 dark:border-slate-800 break-words">
                        <span className="text-amber-600 font-semibold">
                          {isFr ? 'Responsable légal:' : 'Legal guardian:'}
                        </span>{' '}
                        {selected.studentPayload.legalGuardianName} · {selected.studentPayload.legalGuardianEmail} · {selected.studentPayload.legalGuardianPhone}
                      </div>
                    )}
                  </div>
                )}

                {selected.profileType === 'parent' && selected.parentPayload && (
                  <div className="space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <span className="text-slate-400">{isFr ? 'Téléphone:' : 'Phone:'}</span>{' '}
                        <strong>{selected.parentPayload.phone}</strong>
                      </div>
                      <div>
                        <span className="text-slate-400">{isFr ? 'Adresse:' : 'Address:'}</span>{' '}
                        <strong>{selected.parentPayload.address}</strong>
                      </div>
                      {selected.parentPayload.birthDate && (
                        <div>
                          <span className="text-slate-400">{isFr ? 'Naissance (archive):' : 'DOB (legacy):'}</span>{' '}
                          <strong>{selected.parentPayload.birthDate}</strong>
                        </div>
                      )}
                    </div>
                    <div className="pt-2 border-t border-slate-200 dark:border-slate-800">
                      <div className="font-semibold mb-1">
                        {isFr
                          ? `Enfants déclarés (${selected.parentPayload.children.length})`
                          : `Declared children (${selected.parentPayload.children.length})`}
                      </div>
                      <ul className="space-y-1">
                        {selected.parentPayload.children.map((ch) => (
                          <li key={ch.id}>
                            • <strong>{ch.firstName} {ch.lastName}</strong> ({ch.birthDate}) — {ch.schoolName} / {ch.className}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}

                {selected.profileType === 'school' && selected.schoolPayload && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <span className="text-slate-400">{isFr ? 'Type:' : 'Type:'}</span>{' '}
                      <strong>{selected.schoolPayload.schoolType}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Niveau:' : 'Level:'}</span>{' '}
                      <strong>{selected.schoolPayload.educationLevel}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Ville / Pays:' : 'City / Country:'}</span>{' '}
                      <strong>{selected.schoolPayload.city}, {selected.schoolPayload.country}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Effectif est.:' : 'Est. students:'}</span>{' '}
                      <strong className="tabular-nums">{selected.schoolPayload.estimatedStudentCount}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Responsable:' : 'Representative:'}</span>{' '}
                      <strong>{selected.schoolPayload.legalRepresentativeName}</strong>
                    </div>
                    <div>
                      <span className="text-slate-400">{isFr ? 'Code officiel:' : 'Official code:'}</span>{' '}
                      <strong className="font-mono">{selected.schoolPayload.officialSchoolCode || '—'}</strong>
                    </div>
                  </div>
                )}
              </div>

              {/* Attachments */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isFr ? 'Pièces justificatives transmises' : 'Uploaded supporting documents'}
                </div>
                {(!selected.attachments || selected.attachments.length === 0) ? (
                  <p className="text-xs text-slate-400">
                    {isFr ? 'Aucune pièce jointe.' : 'No attachments.'}
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {selected.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="rounded-lg border border-slate-200 dark:border-slate-800 p-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText className="w-4 h-4 text-indigo-500 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-semibold truncate flex flex-wrap items-center gap-1.5">
                              <span>{att.documentType}</span>
                              {att.personLabel && (
                                <span className="px-1.5 py-0.5 rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 text-[10px] font-medium">
                                  {att.personLabel}
                                </span>
                              )}
                              {att.isCompressed && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-[10px]">
                                  {isFr ? 'Optimisé' : 'Compressed'}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-400 truncate">
                              {att.fileName} (
                              {att.sizeBytes >= 1024 * 1024
                                ? `${(att.sizeBytes / (1024 * 1024)).toFixed(2)} Mo`
                                : `${Math.round(att.sizeBytes / 1024)} Ko`}
                              )
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={loadingPreview}
                          onClick={() => void handleInspectAttachment(selected, att)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 font-semibold shrink-0"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          {isFr ? 'Voir' : 'View'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Decision Controls */}
              {canManage && selected.status !== 'APPROVED' && (
                <div className="space-y-3 pt-3 border-t border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleApprove()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      {isFr ? 'Approuver et activer le compte' : 'Approve & Activate Account'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => {
                        setActionMode('review');
                        setNoteInput('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-blue-300 dark:border-blue-800 text-blue-700 dark:text-blue-300 text-xs font-semibold"
                    >
                      <Clock className="w-3.5 h-3.5" />
                      {isFr ? 'Mettre en examen' : 'Mark Under Review'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => {
                        setActionMode('info');
                        setNoteInput('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-orange-300 dark:border-orange-800 text-orange-700 dark:text-orange-300 text-xs font-semibold"
                    >
                      <MessageSquarePlus className="w-3.5 h-3.5" />
                      {isFr ? 'Demander compléments' : 'Request Additional Info'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => {
                        setActionMode('reject');
                        setNoteInput('');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300 text-xs font-semibold"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      {isFr ? 'Rejeter' : 'Reject'}
                    </button>
                  </div>

                  {actionMode !== 'none' && (
                    <form
                      onSubmit={(e) => void handleSubmitNoteAction(e)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 p-3 space-y-2 bg-slate-50 dark:bg-slate-950/40"
                    >
                      <div className="text-xs font-semibold">
                        {actionMode === 'reject'
                          ? isFr
                            ? 'Motif obligatoire du rejet :'
                            : 'Mandatory rejection reason:'
                          : actionMode === 'info'
                            ? isFr
                              ? 'Précisez les pièces ou informations manquantes :'
                              : 'Specify missing details or documents:'
                            : isFr
                              ? 'Commentaire administratif interne (optionnel) :'
                              : 'Optional administrative note:'}
                      </div>
                      <textarea
                        rows={2}
                        required={actionMode === 'reject' || actionMode === 'info'}
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        className="w-full px-3 py-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setActionMode('none')}
                          className="px-3 py-1 rounded text-xs border border-slate-300 dark:border-slate-700"
                        >
                          {isFr ? 'Annuler' : 'Cancel'}
                        </button>
                        <button
                          type="submit"
                          disabled={busyAction}
                          className="px-3 py-1 rounded text-xs font-semibold bg-indigo-600 text-white"
                        >
                          {isFr ? 'Confirmer' : 'Confirm'}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {/* Decision history */}
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isFr ? 'Historique des décisions' : 'Decision History'}
                </div>
                <div className="space-y-1.5 max-h-40 overflow-y-auto text-xs">
                  {(selected.decisionHistory || []).map((entry) => (
                    <div
                      key={entry.id}
                      className="flex items-start justify-between gap-3 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0"
                    >
                      <div>
                        <span className="font-semibold">{entry.toStatus}</span>{' '}
                        <span className="text-slate-400">par {entry.actorName}</span>
                        {(entry.reason || entry.comment) && (
                          <p className="text-slate-600 dark:text-slate-300">
                            {entry.reason || entry.comment}
                          </p>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {new Date(entry.createdAt).toLocaleDateString(isFr ? 'fr-FR' : 'en-US')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Inline Attachment Preview Modal (no window.open) */}
      {previewAttachment && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setPreviewAttachment(null)}
        >
          <div
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-t-2xl sm:rounded-2xl max-w-3xl w-full max-h-[92dvh] sm:max-h-[88vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div className="text-sm font-bold truncate min-w-0">
                {previewAttachment.att.fileName}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={previewAttachment.url}
                  download={previewAttachment.att.fileName}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded bg-indigo-600 text-white text-xs font-semibold"
                >
                  {isFr ? 'Télécharger' : 'Download'}
                </a>
                <button
                  type="button"
                  onClick={() => setPreviewAttachment(null)}
                  className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
              {previewAttachment.att.mimeType === 'image/heic' ||
              previewAttachment.att.mimeType === 'image/heif' ? (
                <div className="text-center space-y-2 p-6 text-xs text-slate-600 dark:text-slate-300">
                  <p>
                    {isFr
                      ? 'Fichier HEIC/HEIF : utilisez le bouton Télécharger ci-dessus si votre navigateur ne le décode pas directement.'
                      : 'HEIC/HEIF file: use Download above if browser inline rendering is unsupported.'}
                  </p>
                </div>
              ) : previewAttachment.att.mimeType.startsWith('image/') ? (
                <img
                  src={previewAttachment.url}
                  alt={previewAttachment.att.fileName}
                  className="max-w-full max-h-[70vh] object-contain rounded"
                />
              ) : (
                <iframe
                  title={previewAttachment.att.fileName}
                  src={previewAttachment.url}
                  className="w-full h-[70vh] rounded border border-slate-300 dark:border-slate-700 bg-white"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminRegistrationsView;
