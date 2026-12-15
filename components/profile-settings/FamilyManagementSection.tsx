import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  DirectAccessGrantResult,
  FamilyMember,
  FamilyRole,
  FamilyStudentLink,
  Language,
  PendingEmailGrant,
} from '../../types';
import {
  createFamilyAndChild,
  directGrantAccessByEmail,
  revokeFamilyMember,
  revokePendingEmailGrant,
  subscribeFamilyMembers,
  subscribeFamilyPendingGrants,
  syncFamilyChildrenIndex,
  updateAcademicProfileMetadata,
  updateFamilyMemberRole,
  updateFamilyName,
} from '../../src/services/trimoService';
import {
  canEditAcademicProfileMetadata,
  formatOwnerTypeLabel,
} from '../../src/domain/profileSettingsHelpers';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Edit3,
  Lock,
  Mail,
  Plus,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';

interface FamilyManagementSectionProps {
  user: User;
  familyLinks: AccountFamilyLink[];
  childProfiles: AcademicProfile[];
  activeChildProfileId: string | null;
  studentLinks: FamilyStudentLink[];
  language: Language;
  onOpenChildDashboard: (profileId: string) => void;
  t: any;
}

const FamilyManagementSection: React.FC<FamilyManagementSectionProps> = ({
  user,
  familyLinks,
  childProfiles,
  activeChildProfileId,
  studentLinks,
  language,
  onOpenChildDashboard,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;

  const [selectedFamilyId, setSelectedFamilyId] = useState<string>(
    familyLinks[0]?.familyId || ''
  );
  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [pendingGrants, setPendingGrants] = useState<PendingEmailGrant[]>([]);

  // Rename family
  const [editingFamilyName, setEditingFamilyName] = useState(false);
  const [familyNameDraft, setFamilyNameDraft] = useState('');

  // Add child
  const [showAddChild, setShowAddChild] = useState(false);
  const [childFirst, setChildFirst] = useState('');
  const [childLast, setChildLast] = useState('');

  // Edit child
  const [editingChildId, setEditingChildId] = useState<string | null>(null);
  const [editChildFirst, setEditChildFirst] = useState('');
  const [editChildLast, setEditChildLast] = useState('');
  const [editChildClass, setEditChildClass] = useState('');

  // Inspect child details
  const [inspectedChildId, setInspectedChildId] = useState<string | null>(null);

  // Link child to student account by email
  const [linkingChildId, setLinkingChildId] = useState<string | null>(null);
  const [linkStudentEmail, setLinkStudentEmail] = useState('');

  // Add parent
  const [showAddParent, setShowAddParent] = useState(false);
  const [inviteParentLabel, setInviteParentLabel] = useState('');
  const [inviteParentRole, setInviteParentRole] = useState<FamilyRole>('co_parent');
  const [inviteParentEmail, setInviteParentEmail] = useState('');

  const [lastGrantOutcome, setLastGrantOutcome] = useState<DirectAccessGrantResult | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeFamily = useMemo(
    () => familyLinks.find((f) => f.familyId === selectedFamilyId) || familyLinks[0] || null,
    [familyLinks, selectedFamilyId]
  );

  useEffect(() => {
    if (activeFamily?.familyId && activeFamily.familyId !== selectedFamilyId) {
      setSelectedFamilyId(activeFamily.familyId);
    }
  }, [activeFamily?.familyId, selectedFamilyId]);

  useEffect(() => {
    if (activeFamily) {
      setFamilyNameDraft(activeFamily.familyName);
    }
  }, [activeFamily?.familyId, activeFamily?.familyName]);

  useEffect(() => {
    if (!activeFamily?.familyId) {
      setFamilyMembers([]);
      return;
    }
    return subscribeFamilyMembers(activeFamily.familyId, setFamilyMembers);
  }, [activeFamily?.familyId]);

  const currentMember = useMemo(
    () => familyMembers.find((m) => m.uid === user.uid) || null,
    [familyMembers, user.uid]
  );
  const activeFamilyRole: FamilyRole =
    currentMember?.role || activeFamily?.role || 'parent_reader';
  const isFamilyOwner = activeFamilyRole === 'parent_owner';
  const canManageFamily =
    activeFamilyRole === 'parent_owner' || activeFamilyRole === 'co_parent';

  useEffect(() => {
    if (!activeFamily?.familyId || !canManageFamily) {
      setPendingGrants([]);
      return;
    }
    return subscribeFamilyPendingGrants(activeFamily.familyId, setPendingGrants);
  }, [activeFamily?.familyId, canManageFamily]);

  const familyChildProfileIds = useMemo(
    () =>
      childProfiles
        .filter(
          (p) =>
            p.managementOwnerType === 'family' &&
            p.managementOwnerId === activeFamily?.familyId
        )
        .map((p) => p.id),
    [childProfiles, activeFamily?.familyId]
  );

  useEffect(() => {
    if (!activeFamily?.familyId || !canManageFamily || familyChildProfileIds.length === 0) {
      return;
    }
    void syncFamilyChildrenIndex(user.uid, activeFamily.familyId, familyChildProfileIds);
  }, [user.uid, activeFamily?.familyId, canManageFamily, familyChildProfileIds]);

  const pendingOnlyGrants = useMemo(
    () => pendingGrants.filter((g) => g.status === 'pending'),
    [pendingGrants]
  );

  const translateGrantError = (err: any): string => {
    const code = err?.message;
    if (code && t.inviteErrors && t.inviteErrors[code]) {
      return t.inviteErrors[code];
    }
    return code || t.errorGeneric;
  };

  const formatOutcomeMessage = (res: DirectAccessGrantResult): string => {
    if (res.outcome === 'added_immediately') {
      return typeof t.directAccessAddedNow === 'function'
        ? t.directAccessAddedNow(res.targetEmail)
        : isFr
          ? `Accès accordé immédiatement à ${res.targetEmail}.`
          : `Access granted immediately to ${res.targetEmail}.`;
    }
    return typeof t.directAccessPendingLogin === 'function'
      ? t.directAccessPendingLogin(res.targetEmail)
      : isFr
        ? `${res.targetEmail} n'a pas encore de compte TRIMO : son accès s'activera dès sa première connexion.`
        : `${res.targetEmail} does not have a TRIMO account yet: access activates on first login.`;
  };

  const roleLabel = (role: FamilyRole) => {
    if (role === 'parent_owner') return t.familyRoleOwner || (isFr ? 'Propriétaire · Aux commandes' : 'Owner');
    if (role === 'co_parent') return t.familyRoleCoParent || (isFr ? 'Co-parent · Aux commandes' : 'Co-parent');
    return t.familyRoleReader || (isFr ? 'Parent lecteur · Lecture seule' : 'Reader');
  };

  const handleSaveFamilyName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFamily || !isFamilyOwner) return;
    setBusy(true);
    setError(null);
    try {
      await updateFamilyName(user.uid, activeFamily.familyId, familyNameDraft);
      setEditingFamilyName(false);
      setNotice(isFr ? 'Nom de l’espace familial mis à jour.' : 'Family space name updated.');
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!childFirst.trim() || !childLast.trim()) return;
    setBusy(true);
    setError(null);
    setLastGrantOutcome(null);
    setNotice(null);
    try {
      const res = await createFamilyAndChild(
        user.uid,
        user.displayName || user.email || 'Parent',
        activeFamily?.familyName || 'Ma Famille',
        childFirst,
        childLast,
        activeFamily?.familyId
      );
      setChildFirst('');
      setChildLast('');
      setShowAddChild(false);
      setNotice(
        isFr
          ? `Profil enfant « ${res.profile.firstName} ${res.profile.lastName} » ajouté.`
          : `Child profile "${res.profile.firstName} ${res.profile.lastName}" added.`
      );
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const startEditChild = (child: AcademicProfile) => {
    setEditingChildId(child.id);
    setEditChildFirst(child.firstName);
    setEditChildLast(child.lastName);
    setEditChildClass(child.className || '');
    setLinkingChildId(null);
    setError(null);
  };

  const handleSaveChild = async (e: React.FormEvent, child: AcademicProfile) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updateAcademicProfileMetadata(child.id, {
        firstName: editChildFirst,
        lastName: editChildLast,
        className: editChildClass || null,
      });
      setEditingChildId(null);
      setNotice(isFr ? 'Informations de l’enfant mises à jour.' : 'Child profile updated.');
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkChildByEmail = async (e: React.FormEvent, child: AcademicProfile) => {
    e.preventDefault();
    if (child.managementOwnerType !== 'family') return;
    setBusy(true);
    setError(null);
    setLastGrantOutcome(null);
    try {
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || 'Parent',
        targetEmail: linkStudentEmail,
        targetType: 'family_student',
        roleToGrant: 'student_affiliated',
        familyId: child.managementOwnerId,
        familyName: activeFamily?.familyName,
        profileId: child.id,
        profileLabel: `${child.firstName} ${child.lastName}`,
      });
      setLastGrantOutcome(res);
      setLinkStudentEmail('');
      setLinkingChildId(null);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDirectAddParent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFamily || !canManageFamily) return;
    setBusy(true);
    setError(null);
    setLastGrantOutcome(null);
    try {
      const cleanLabel =
        inviteParentLabel.trim() ||
        (inviteParentRole === 'parent_reader'
          ? isFr
            ? 'Parent lecteur'
            : 'Parent viewer'
          : 'Co-parent');
      await syncFamilyChildrenIndex(user.uid, activeFamily.familyId, familyChildProfileIds);
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || 'Parent',
        targetEmail: inviteParentEmail,
        targetType: 'family_parent',
        roleToGrant: inviteParentRole,
        accessMode: inviteParentRole === 'parent_reader' ? 'read_only' : 'manage',
        familyId: activeFamily.familyId,
        familyName: activeFamily.familyName,
        profileLabel: `${activeFamily.familyName} (${cleanLabel})`,
        relationLabel: cleanLabel,
        childProfileIds: familyChildProfileIds,
      });
      setLastGrantOutcome(res);
      setInviteParentLabel('');
      setInviteParentEmail('');
      setShowAddParent(false);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleChangeMemberRole = async (member: FamilyMember, nextRole: FamilyRole) => {
    if (!activeFamily || member.role === nextRole) return;
    const canModify =
      isFamilyOwner ||
      (canManageFamily && member.role !== 'parent_owner' && nextRole !== 'parent_owner');
    if (!canModify) return;
    setBusy(true);
    setError(null);
    try {
      await updateFamilyMemberRole(
        activeFamily.familyId,
        member.uid,
        nextRole,
        familyChildProfileIds
      );
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeMember = async (member: FamilyMember) => {
    if (!activeFamily || member.uid === user.uid) return;
    const canRemove = isFamilyOwner || (canManageFamily && member.role !== 'parent_owner');
    if (!canRemove) return;
    setBusy(true);
    setError(null);
    try {
      await revokeFamilyMember(activeFamily.familyId, member.uid, familyChildProfileIds);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeGrant = async (grant: PendingEmailGrant) => {
    setBusy(true);
    setError(null);
    try {
      await revokePendingEmailGrant(grant.id);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {ps.familyTitle}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {ps.familySubtitle}
          </p>
        </div>

        {familyLinks.length > 1 && (
          <select
            value={activeFamily?.familyId || ''}
            onChange={(e) => setSelectedFamilyId(e.target.value)}
            className="w-full sm:w-auto max-w-full px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm font-semibold"
          >
            {familyLinks.map((f) => (
              <option key={f.familyId} value={f.familyId}>
                {f.familyName}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Summary KPI strip */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            {ps.childrenCount}
          </p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {childProfiles.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            {ps.parentsCount}
          </p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {familyMembers.length}
          </p>
        </div>
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-3 sm:p-4 min-w-0">
          <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400 truncate">
            {ps.pendingCount}
          </p>
          <p className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white mt-1 tabular-nums">
            {pendingOnlyGrants.length}
          </p>
        </div>
      </div>

      {activeFamily && (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          {editingFamilyName ? (
            <form
              onSubmit={(e) => void handleSaveFamilyName(e)}
              className="flex flex-1 flex-wrap items-center gap-2"
            >
              <input
                type="text"
                required
                maxLength={160}
                value={familyNameDraft}
                onChange={(e) => setFamilyNameDraft(e.target.value)}
                className="flex-1 min-w-0 w-full sm:w-auto sm:min-w-[200px] px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-semibold"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
              >
                {t.save}
              </button>
              <button
                type="button"
                onClick={() => setEditingFamilyName(false)}
                className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold"
              >
                {t.cancel}
              </button>
            </form>
          ) : (
            <>
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isFr ? 'Foyer familial actif' : 'Active family group'}
                </p>
                <p className="text-base font-bold text-slate-900 dark:text-white">
                  {activeFamily.familyName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {roleLabel(activeFamilyRole)}
                </p>
              </div>
              {isFamilyOwner && (
                <button
                  type="button"
                  onClick={() => setEditingFamilyName(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
                >
                  <Edit3 size={14} />
                  {isFr ? 'Renommer le foyer' : 'Rename family'}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {lastGrantOutcome && (
        <div
          className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs border ${
            lastGrantOutcome.outcome === 'added_immediately'
              ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200'
              : 'bg-amber-50 dark:bg-amber-900/20 border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200'
          }`}
        >
          {lastGrantOutcome.outcome === 'added_immediately' ? (
            <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <Clock size={15} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          )}
          <span className="font-medium">{formatOutcomeMessage(lastGrantOutcome)}</span>
        </div>
      )}

      {error && (
        <p className="text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
      )}

      {/* SECTION 1: CHILDREN */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden">
        <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/80">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isFr ? 'Gestion des enfants' : 'Children profiles'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Consultez la scolarité, modifiez les profils autorisés ou associez le compte élève.'
                : 'Inspect school links, edit permitted child details, or link student accounts.'}
            </p>
          </div>
          {canManageFamily && (
            <button
              type="button"
              onClick={() => {
                setShowAddChild((v) => !v);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
            >
              <Plus size={14} />
              {ps.addChild}
            </button>
          )}
        </div>

        {showAddChild && canManageFamily && (
          <form
            onSubmit={(e) => void handleAddChild(e)}
            className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700/80 flex flex-col sm:flex-row gap-2.5"
          >
            <input
              type="text"
              placeholder={ps.childFirstPlaceholder}
              value={childFirst}
              onChange={(e) => setChildFirst(e.target.value)}
              required
              className="min-w-0 flex-1 px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
            />
            <input
              type="text"
              placeholder={ps.childLastPlaceholder}
              value={childLast}
              onChange={(e) => setChildLast(e.target.value)}
              required
              className="min-w-0 flex-1 px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {t.add}
              </button>
              <button
                type="button"
                onClick={() => setShowAddChild(false)}
                className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold"
              >
                {t.cancel}
              </button>
            </div>
          </form>
        )}

        {childProfiles.length === 0 ? (
          <div className="p-6 text-sm text-slate-500 dark:text-slate-400 text-center">
            {isFr ? 'Aucun enfant rattaché pour le moment.' : 'No children linked yet.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-700/80">
            {childProfiles.map((child) => {
              const directLink = studentLinks.find((l) => l.profileId === child.id) || null;
              const isEditable = canEditAcademicProfileMetadata({
                profile: child,
                uid: user.uid,
                familyRole: activeFamilyRole,
                studentLinkAccessMode: directLink?.accessMode || null,
              });
              const isSchoolManaged = child.managementOwnerType === 'school';
              const isInspected = inspectedChildId === child.id;
              const isEditingThis = editingChildId === child.id;
              const isLinkingThis = linkingChildId === child.id;
              const isActive = activeChildProfileId === child.id;

              return (
                <div key={child.id} className="p-4 sm:p-5 space-y-3">
                  <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-bold text-slate-900 dark:text-white break-words">
                          {child.firstName} {child.lastName}
                        </span>
                        {isActive && (
                          <span className="text-xs font-semibold text-blue-600 dark:text-blue-400">
                            · {isFr ? 'Profil actif' : 'Active'}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 break-words">
                        {formatOwnerTypeLabel(child.managementOwnerType, language)}
                        {child.className ? ` · ${ps.classLabel} : ${child.className}` : ''}
                        {child.schoolId ? ` · ${ps.schoolLabel} : ${child.schoolId}` : ''}
                        {' · '}
                        {child.studentAccountUid ? ps.studentLinkedBadge : ps.studentNotLinkedBadge}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onOpenChildDashboard(child.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl bg-slate-900 dark:bg-slate-700 text-white text-xs font-semibold hover:bg-slate-800 dark:hover:bg-slate-600"
                      >
                        {ps.openChildDashboard}
                        <ArrowRight size={13} />
                      </button>

                      {isEditable ? (
                        <button
                          type="button"
                          onClick={() =>
                            isEditingThis ? setEditingChildId(null) : startEditChild(child)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          <Edit3 size={13} />
                          {ps.editChild}
                        </button>
                      ) : (
                        <span
                          className="inline-flex items-center gap-1 px-2.5 py-2 text-xs text-slate-400"
                          title={ps.readOnlySchoolChildHint}
                        >
                          <Lock size={13} />
                          {isSchoolManaged
                            ? isFr
                              ? 'Établissement'
                              : 'School'
                            : isFr
                              ? 'Lecture seule'
                              : 'Read-only'}
                        </span>
                      )}

                      {child.managementOwnerType === 'family' && canManageFamily && (
                        <button
                          type="button"
                          onClick={() => {
                            setLinkingChildId(isLinkingThis ? null : child.id);
                            setEditingChildId(null);
                            setLinkStudentEmail('');
                            setError(null);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
                        >
                          <Mail size={13} />
                          {ps.linkExistingStudent}
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setInspectedChildId(isInspected ? null : child.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-2 min-h-[44px] rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700"
                      >
                        {isFr ? 'Détails' : 'Details'}
                        {isInspected ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                      </button>
                    </div>
                  </div>

                  {isInspected && (
                    <dl className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">{ps.attachmentStatusLabel}</dt>
                        <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {formatOwnerTypeLabel(child.managementOwnerType, language)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">{ps.classLabel}</dt>
                        <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {child.className || (isFr ? 'Non renseignée' : 'Not specified')}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-slate-500 dark:text-slate-400">{ps.schoolLabel}</dt>
                        <dd className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                          {child.schoolId || (isFr ? 'Suivi familial autonome' : 'Family-managed')}
                        </dd>
                      </div>
                    </dl>
                  )}

                  {isEditingThis && isEditable && (
                    <form
                      onSubmit={(e) => void handleSaveChild(e, child)}
                      className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 p-4 grid grid-cols-1 sm:grid-cols-4 gap-2.5"
                    >
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={editChildFirst}
                        onChange={(e) => setEditChildFirst(e.target.value)}
                        placeholder={ps.childFirstPlaceholder}
                        className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
                      />
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={editChildLast}
                        onChange={(e) => setEditChildLast(e.target.value)}
                        placeholder={ps.childLastPlaceholder}
                        className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
                      />
                      <input
                        type="text"
                        maxLength={100}
                        value={editChildClass}
                        onChange={(e) => setEditChildClass(e.target.value)}
                        placeholder={ps.childClassPlaceholder}
                        className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="flex-1 px-3 py-2 min-h-[44px] rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700"
                        >
                          {t.save}
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingChildId(null)}
                          className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </form>
                  )}

                  {isLinkingThis && (
                    <form
                      onSubmit={(e) => void handleLinkChildByEmail(e, child)}
                      className="rounded-xl bg-blue-50/70 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-800 p-4 flex flex-col sm:flex-row sm:items-center gap-2.5"
                    >
                      <input
                        type="email"
                        required
                        value={linkStudentEmail}
                        onChange={(e) => setLinkStudentEmail(e.target.value)}
                        placeholder={
                          isFr
                            ? 'E-mail du compte élève (ex. eleve@exemple.com)'
                            : 'Student email address'
                        }
                        className="min-w-0 flex-1 px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-sm"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={busy}
                          className="px-4 py-2 min-h-[44px] rounded-lg bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50"
                        >
                          {isFr ? 'Associer immédiatement' : 'Link immediately'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setLinkingChildId(null)}
                          className="px-3 py-2 min-h-[44px] rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold bg-white dark:bg-slate-800"
                        >
                          {t.cancel}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* SECTION 2: PARENTS & PENDING GRANTS */}
      {activeFamily && (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl overflow-hidden">
          <div className="p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-700/80">
            <div className="min-w-0">
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Users size={17} className="text-emerald-600 dark:text-emerald-400 shrink-0" />
                {isFr ? 'Gestion des parents' : 'Parents & guardians'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isFr
                  ? 'Ajoutez un autre parent par e-mail et ajustez ses droits sur le dossier familial.'
                  : 'Add co-parents by email and manage their access rights.'}
              </p>
            </div>
            {canManageFamily && (
              <button
                type="button"
                onClick={() => {
                  setShowAddParent((v) => !v);
                  setError(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
              >
                <UserPlus size={14} />
                {ps.addParent}
              </button>
            )}
          </div>

          {showAddParent && canManageFamily && (
            <form
              onSubmit={(e) => void handleDirectAddParent(e)}
              className="p-4 sm:p-5 bg-slate-50 dark:bg-slate-900/50 border-b border-slate-200 dark:border-slate-700/80 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <input
                  type="text"
                  placeholder={isFr ? 'Lien (ex. Maman, Papa, Tuteur)' : 'Relation (e.g. Mom, Dad)'}
                  value={inviteParentLabel}
                  onChange={(e) => setInviteParentLabel(e.target.value)}
                  className="px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
                />
                <select
                  value={inviteParentRole}
                  onChange={(e) => setInviteParentRole(e.target.value as FamilyRole)}
                  className="px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm font-medium"
                >
                  <option value="co_parent">
                    {t.familyRoleCoParent || (isFr ? 'Co-parent · Aux commandes' : 'Co-parent · Manage')}
                  </option>
                  <option value="parent_reader">
                    {t.familyRoleReader || (isFr ? 'Parent lecteur · Lecture seule' : 'Reader · Read-only')}
                  </option>
                </select>
                <input
                  type="email"
                  required
                  placeholder={isFr ? 'Adresse e-mail du parent' : 'Parent email address'}
                  value={inviteParentEmail}
                  onChange={(e) => setInviteParentEmail(e.target.value)}
                  className="px-3 py-2 min-h-[44px] border border-slate-300 dark:border-slate-600 rounded-xl bg-white dark:bg-slate-800 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowAddParent(false)}
                  className="px-3 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold"
                >
                  {t.cancel}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 min-h-[44px] rounded-xl bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
                >
                  {isFr ? 'Ajouter immédiatement' : 'Add immediately'}
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-slate-200 dark:divide-slate-700/80">
            {familyMembers.length === 0 ? (
              <div className="p-5 text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucun autre parent associé.' : 'No other parents linked.'}
              </div>
            ) : (
              familyMembers.map((member) => {
                const isSelf = member.uid === user.uid;
                const canChangeRole =
                  !isSelf && (isFamilyOwner || (canManageFamily && member.role !== 'parent_owner'));
                const canRemove =
                  !isSelf && (isFamilyOwner || (canManageFamily && member.role !== 'parent_owner'));
                return (
                  <div
                    key={member.uid}
                    className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-slate-100">
                        {member.displayName}
                        {isSelf && (
                          <span className="ml-1.5 text-xs font-normal text-slate-400">
                            ({isFr ? 'Vous' : 'You'})
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                        <ShieldCheck size={12} className="text-emerald-600 dark:text-emerald-400" />
                        {roleLabel(member.role)}
                      </p>
                    </div>

                    {canChangeRole && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <select
                          value={member.role}
                          disabled={busy}
                          onChange={(e) =>
                            void handleChangeMemberRole(member, e.target.value as FamilyRole)
                          }
                          className="px-2.5 py-2 min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 font-medium"
                        >
                          {isFamilyOwner && (
                            <option value="parent_owner">
                              {t.familyRoleOwner || (isFr ? 'Propriétaire' : 'Owner')}
                            </option>
                          )}
                          <option value="co_parent">
                            {t.familyRoleCoParent || 'Co-parent'}
                          </option>
                          <option value="parent_reader">
                            {t.familyRoleReader || (isFr ? 'Lecture seule' : 'Reader')}
                          </option>
                        </select>
                        {canRemove && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleRevokeMember(member)}
                            className="inline-flex items-center gap-1 px-3 py-2 min-h-[40px] rounded-xl border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold hover:bg-rose-50 dark:hover:bg-rose-900/20 disabled:opacity-50"
                          >
                            <Trash2 size={13} />
                            {t.revokeAccessBtn || (isFr ? 'Retirer' : 'Remove')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {canManageFamily && pendingGrants.length > 0 && (
            <div className="border-t border-slate-200 dark:border-slate-700/80 bg-slate-50/70 dark:bg-slate-900/40 p-4 sm:p-5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {isFr ? 'Demandes et accès en attente' : 'Pending requests & first-login grants'}
              </p>
              <div className="divide-y divide-slate-200 dark:divide-slate-700/80 rounded-xl border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-800">
                {pendingGrants.map((grant) => (
                  <div
                    key={grant.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
                        {grant.targetEmail}
                        <span className="font-sans font-normal text-slate-500">
                          {' '}
                          · {grant.profileLabel || grant.roleToGrant}
                        </span>
                      </p>
                      <p
                        className={`mt-0.5 font-semibold ${
                          grant.status === 'activated'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : grant.status === 'revoked'
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {grant.status === 'activated'
                          ? t.statusClaimed
                          : grant.status === 'revoked'
                            ? t.statusRevoked
                            : t.statusPending}
                      </p>
                    </div>
                    {grant.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeGrant(grant)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 min-h-[38px] rounded-lg border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 font-semibold hover:bg-rose-50 dark:hover:bg-rose-900/20 self-start sm:self-auto"
                      >
                        <Trash2 size={12} />
                        {t.revokeBtn || (isFr ? 'Révoquer' : 'Revoke')}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default FamilyManagementSection;
