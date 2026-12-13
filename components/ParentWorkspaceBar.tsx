import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountProfile,
  DirectAccessGrantResult,
  FamilyMember,
  FamilyRole,
  FamilyStudentLink,
  Language,
  PendingEmailGrant,
  RegistrationRequest,
} from '../types';
import {
  createFamilyAndChild,
  directGrantAccessByEmail,
  revokeFamilyMember,
  revokePendingEmailGrant,
  subscribeFamilyMembers,
  subscribeFamilyPendingGrants,
  syncFamilyChildrenIndex,
  updateFamilyMemberRole,
} from '../src/services/trimoService';
import {
  Users,
  Plus,
  Lock,
  CheckCircle2,
  Clock,
  Mail,
  UserPlus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

interface ParentWorkspaceBarProps {
  user: User;
  familyLinks: AccountFamilyLink[];
  childProfiles: AcademicProfile[];
  activeProfile: AcademicProfile | null;
  studentLinks?: FamilyStudentLink[];
  account?: AccountProfile | null;
  latestRequest?: RegistrationRequest | null;
  language?: Language;
  validityHours?: number;
  onSelectProfile: (profileId: string) => void;
  t: any;
}

const ParentWorkspaceBar: React.FC<ParentWorkspaceBarProps> = ({
  user,
  familyLinks,
  childProfiles,
  activeProfile,
  studentLinks = [],
  language = 'fr',
  onSelectProfile,
  t,
}) => {
  const isFr = language === 'fr';
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');
  const [showAddChild, setShowAddChild] = useState(false);
  const [showInviteParent, setShowInviteParent] = useState(false);
  const [showLinkChild, setShowLinkChild] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [showPendingGrants, setShowPendingGrants] = useState(false);

  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [pendingGrants, setPendingGrants] = useState<PendingEmailGrant[]>([]);

  const [childFirst, setChildFirst] = useState('');
  const [childLast, setChildLast] = useState('');
  const [childAccountEmail, setChildAccountEmail] = useState('');

  const [inviteParentLabel, setInviteParentLabel] = useState('');
  const [inviteParentRole, setInviteParentRole] = useState<FamilyRole>('co_parent');
  const [inviteParentEmail, setInviteParentEmail] = useState('');
  const [lastGrantOutcome, setLastGrantOutcome] = useState<DirectAccessGrantResult | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const activeFamily = useMemo(() => {
    if (activeProfile?.managementOwnerType === 'family') {
      const profileFam = familyLinks.find((f) => f.familyId === activeProfile.managementOwnerId);
      if (profileFam) return profileFam;
    }
    return familyLinks.find((f) => f.familyId === selectedFamilyId) || familyLinks[0] || null;
  }, [familyLinks, selectedFamilyId, activeProfile]);

  useEffect(() => {
    if (activeFamily?.familyId && activeFamily.familyId !== selectedFamilyId) {
      setSelectedFamilyId(activeFamily.familyId);
    }
  }, [activeFamily?.familyId, selectedFamilyId]);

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
    if (!activeFamily?.familyId) {
      setFamilyMembers([]);
      return;
    }
    return subscribeFamilyMembers(activeFamily.familyId, setFamilyMembers);
  }, [activeFamily?.familyId]);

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

  const activeStudentLink = useMemo(
    () => studentLinks.find((l) => l.profileId === activeProfile?.id) || null,
    [studentLinks, activeProfile?.id]
  );

  const isActiveChildReadOnly = useMemo(() => {
    if (!activeProfile) return false;
    if (activeProfile.managementOwnerType === 'school') return true;
    if (activeStudentLink) return activeStudentLink.accessMode !== 'manage';
    if (activeProfile.managementOwnerType === 'family') return !canManageFamily;
    return true;
  }, [activeProfile, activeStudentLink, canManageFamily]);

  const translateGrantError = (err: any): string => {
    const code = err?.message;
    if (code && t.inviteErrors && t.inviteErrors[code]) {
      return t.inviteErrors[code];
    }
    return code || t.errorGeneric;
  };

  const roleLabel = (role: FamilyRole) => {
    if (role === 'parent_owner') return t.familyRoleOwner || (isFr ? 'Propriétaire · Aux commandes' : 'Owner · Manage');
    if (role === 'co_parent') return t.familyRoleCoParent || (isFr ? 'Co-parent · Aux commandes' : 'Co-parent · Manage');
    return t.familyRoleReader || (isFr ? 'Parent lecteur · Lecture seule' : 'Reader · Read-only');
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
        : `${res.targetEmail} does not have a TRIMO account yet: access will activate on first login.`;
  };

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setLastGrantOutcome(null);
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
      onSelectProfile(res.profile.id);
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkChildByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProfile || activeProfile.managementOwnerType !== 'family') return;
    setBusy(true);
    setError(null);
    setLastGrantOutcome(null);
    try {
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || 'Parent',
        targetEmail: childAccountEmail,
        targetType: 'family_student',
        roleToGrant: 'student_affiliated',
        familyId: activeProfile.managementOwnerId,
        familyName: activeFamily?.familyName,
        profileId: activeProfile.id,
        profileLabel: `${activeProfile.firstName} ${activeProfile.lastName}`,
      });
      setLastGrantOutcome(res);
      setChildAccountEmail('');
      setShowLinkChild(false);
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
          : isFr
            ? 'Co-parent'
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
    } catch (err: any) {
      setError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleChangeMemberRole = async (member: FamilyMember, nextRole: FamilyRole) => {
    if (!activeFamily || member.role === nextRole) return;
    const canModify =
      isFamilyOwner || (canManageFamily && member.role !== 'parent_owner' && nextRole !== 'parent_owner');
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

  const closeAllPanelsExcept = (
    panel: 'addChild' | 'inviteParent' | 'linkChild' | 'members' | 'pending'
  ) => {
    setShowAddChild((v) => (panel === 'addChild' ? !v : false));
    setShowInviteParent((v) => (panel === 'inviteParent' ? !v : false));
    setShowLinkChild((v) => (panel === 'linkChild' ? !v : false));
    setShowMembers((v) => (panel === 'members' ? !v : false));
    setShowPendingGrants((v) => (panel === 'pending' ? !v : false));
    setError(null);
  };

  const pendingOnlyGrants = useMemo(
    () => pendingGrants.filter((g) => g.status === 'pending'),
    [pendingGrants]
  );

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 mb-6 space-y-3">
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {familyLinks.length > 1 && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {t.familySelectorLabel || (isFr ? 'Famille' : 'Family')} :
              </span>
              <select
                value={activeFamily?.familyId || ''}
                onChange={(e) => {
                  const famId = e.target.value;
                  setSelectedFamilyId(famId);
                  const firstChildInFam = childProfiles.find(
                    (p) => p.managementOwnerType === 'family' && p.managementOwnerId === famId
                  );
                  if (firstChildInFam) onSelectProfile(firstChildInFam.id);
                }}
                className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-xs font-semibold"
              >
                {familyLinks.map((fl) => (
                  <option key={fl.familyId} value={fl.familyId}>
                    {fl.familyName}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
            <Users size={18} className="text-emerald-600 dark:text-emerald-400" />
            <span>{t.activeChildLabel} :</span>
          </div>
          <select
            value={activeProfile?.id || ''}
            onChange={(e) => {
              setLastGrantOutcome(null);
              onSelectProfile(e.target.value);
            }}
            className="px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-sm font-medium"
          >
            {childProfiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.firstName} {p.lastName} (
                {p.managementOwnerType === 'school'
                  ? t.spaceSchool
                  : p.managementOwnerType === 'student'
                    ? isFr
                      ? 'Élève autonome'
                      : 'Autonomous'
                    : isFr
                      ? 'Famille'
                      : 'Family'}
                )
              </option>
            ))}
          </select>

          {isActiveChildReadOnly && activeProfile && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              <Lock size={13} />
              {activeProfile.managementOwnerType === 'school'
                ? t.readOnlyOfficialBadge
                : t.readOnlyParentBadge || (isFr ? 'Accès parent en lecture seule' : 'Read-only parent access')}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeProfile?.managementOwnerType === 'family' &&
            !activeProfile.studentAccountUid &&
            canManageFamily && (
              <button
                type="button"
                onClick={() => closeAllPanelsExcept('linkChild')}
                disabled={busy}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                  showLinkChild
                    ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                    : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
                }`}
              >
                <Mail size={14} />
                {t.inviteChildBtn}
              </button>
            )}

          {activeFamily && canManageFamily && (
            <button
              type="button"
              onClick={() => closeAllPanelsExcept('inviteParent')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                showInviteParent
                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <UserPlus size={14} />
              {t.inviteParentBtn || (isFr ? 'Ajouter un parent' : 'Add parent')}
            </button>
          )}

          {activeFamily && (
            <button
              type="button"
              onClick={() => closeAllPanelsExcept('members')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                showMembers
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <ShieldCheck size={14} />
              {t.familyParentsBtn || (isFr ? 'Parents' : 'Parents')} ({familyMembers.length || 1})
            </button>
          )}

          {activeFamily && canManageFamily && pendingGrants.length > 0 && (
            <button
              type="button"
              onClick={() => closeAllPanelsExcept('pending')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                showPendingGrants
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Clock size={14} />
              {isFr ? 'En attente' : 'Pending'} ({pendingOnlyGrants.length})
            </button>
          )}

          {(!activeFamily || canManageFamily) && (
            <button
              type="button"
              onClick={() => closeAllPanelsExcept('addChild')}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
            >
              <Plus size={14} />
              {t.addChildBtn}
            </button>
          )}
        </div>
      </div>

      {lastGrantOutcome && (
        <div
          className={`flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-xs border ${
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

      {showLinkChild && activeProfile && activeProfile.managementOwnerType === 'family' && (
        <form
          onSubmit={handleLinkChildByEmail}
          className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2"
        >
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isFr
                ? `Associer le compte élève de ${activeProfile.firstName} ${activeProfile.lastName}`
                : `Link student account for ${activeProfile.firstName} ${activeProfile.lastName}`}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isFr
                ? "Saisissez l'e-mail de votre enfant : son espace élève (lecture seule) sera lié directement sans code."
                : "Enter your child's email address to link their student account directly without a code."}
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="email"
              value={childAccountEmail}
              onChange={(e) => setChildAccountEmail(e.target.value)}
              placeholder={t.requiredEmailPlaceholder || (isFr ? 'Adresse e-mail de l’élève' : 'Student email address')}
              required
              className="flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {t.generateInviteBtn || (isFr ? 'Ajouter directement' : 'Add directly')}
            </button>
          </div>
        </form>
      )}

      {showInviteParent && activeFamily && canManageFamily && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
          <div>
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.inviteParentTitle ||
                (isFr
                  ? `Ajouter directement un parent dans « ${activeFamily.familyName} »`
                  : `Directly add a parent to "${activeFamily.familyName}"`)}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.inviteParentDesc}
            </p>
          </div>

          <form onSubmit={handleDirectAddParent} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              type="email"
              value={inviteParentEmail}
              onChange={(e) => setInviteParentEmail(e.target.value)}
              placeholder={t.optionalEmailPlaceholder || (isFr ? 'E-mail du parent (obligatoire)' : 'Parent email (required)')}
              required
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
            />
            <input
              type="text"
              value={inviteParentLabel}
              onChange={(e) => setInviteParentLabel(e.target.value)}
              placeholder={
                t.parentRelationPlaceholder || (isFr ? 'Lien (ex: Maman, Papa, Tuteur)' : 'Label (e.g. Mom, Dad)')
              }
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
            />
            <select
              value={inviteParentRole}
              onChange={(e) => setInviteParentRole(e.target.value as FamilyRole)}
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm font-medium"
            >
              <option value="co_parent">
                {t.familyRoleCoParent || (isFr ? 'Co-parent · Aux commandes' : 'Co-parent · Manage')}
              </option>
              <option value="parent_reader">
                {t.familyRoleReader || (isFr ? 'Parent lecteur · Lecture seule' : 'Reader · Read-only')}
              </option>
              {isFamilyOwner && (
                <option value="parent_owner">
                  {t.familyRoleOwner || (isFr ? 'Copropriétaire · Aux commandes' : 'Owner · Manage')}
                </option>
              )}
            </select>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {t.generateInviteBtn || (isFr ? 'Ajouter directement' : 'Add directly')}
            </button>
          </form>
        </div>
      )}

      {showMembers && activeFamily && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2.5">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {t.familyMembersTitle ||
                (isFr
                  ? `Parents & co-gestionnaires · ${activeFamily.familyName}`
                  : `Parents & co-managers · ${activeFamily.familyName}`)}
            </h4>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {roleLabel(activeFamilyRole)}
            </span>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700">
            {familyMembers.map((member) => {
              const isSelf = member.uid === user.uid;
              const canManageTarget =
                !isSelf && (isFamilyOwner || (canManageFamily && member.role !== 'parent_owner'));
              return (
                <div
                  key={member.uid}
                  className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                      <span>{member.displayName}</span>
                      {isSelf && (
                        <span className="text-slate-400 font-normal">
                          ({isFr ? 'Vous' : 'You'})
                        </span>
                      )}
                    </div>
                    <p className="text-slate-500 dark:text-slate-400">{roleLabel(member.role)}</p>
                  </div>

                  {canManageTarget && (
                    <div className="flex items-center gap-2">
                      <select
                        value={member.role}
                        disabled={busy}
                        onChange={(e) =>
                          void handleChangeMemberRole(member, e.target.value as FamilyRole)
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-xs font-medium"
                      >
                        <option value="co_parent">
                          {t.familyRoleCoParent || (isFr ? 'Co-parent · Aux commandes' : 'Co-parent · Manage')}
                        </option>
                        <option value="parent_reader">
                          {t.familyRoleReader || (isFr ? 'Parent lecteur · Lecture seule' : 'Reader · Read-only')}
                        </option>
                        {isFamilyOwner && (
                          <option value="parent_owner">
                            {t.familyRoleOwner || (isFr ? 'Propriétaire · Aux commandes' : 'Owner · Manage')}
                          </option>
                        )}
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokeMember(member)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50"
                      >
                        <Trash2 size={12} />
                        {t.revokeAccessBtn || (isFr ? 'Retirer' : 'Remove')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
            {familyMembers.length === 0 && (
              <div className="p-3 text-xs text-slate-500 dark:text-slate-400">
                {isFr ? 'Chargement des parents membres…' : 'Loading family members…'}
              </div>
            )}
          </div>
        </div>
      )}

      {showPendingGrants && activeFamily && canManageFamily && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
          <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {t.inviteManagement?.title || (isFr ? 'Accès en attente de première connexion' : 'Pending first-login access')}
          </h4>
          <div className="divide-y divide-slate-100 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700">
            {pendingGrants.map((grant) => (
              <div
                key={grant.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {grant.targetEmail}
                    </span>
                    {grant.relationLabel && (
                      <span className="text-slate-500">· {grant.relationLabel}</span>
                    )}
                    <span
                      className={
                        grant.status === 'activated'
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : grant.status === 'revoked'
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : 'text-amber-600 dark:text-amber-400 font-semibold'
                      }
                    >
                      {grant.status === 'activated'
                        ? t.statusClaimed
                        : grant.status === 'revoked'
                          ? t.statusRevoked
                          : t.statusPending}
                    </span>
                  </div>
                </div>
                {grant.status === 'pending' && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRevokeGrant(grant)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 self-start sm:self-auto"
                  >
                    <Trash2 size={12} />
                    {t.revokeBtn}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {showAddChild && (
        <form
          onSubmit={handleAddChild}
          className="pt-3 border-t border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row gap-2"
        >
          <input
            type="text"
            placeholder={t.childFirstNameLabel}
            value={childFirst}
            onChange={(e) => setChildFirst(e.target.value)}
            required
            className="flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
          />
          <input
            type="text"
            placeholder={t.childLastNameLabel}
            value={childLast}
            onChange={(e) => setChildLast(e.target.value)}
            required
            className="flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
          />
          <button
            type="submit"
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold"
          >
            {t.add}
          </button>
        </form>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
};

export default ParentWorkspaceBar;
