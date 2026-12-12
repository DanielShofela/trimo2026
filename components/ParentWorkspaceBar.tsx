import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountProfile,
  FamilyMember,
  FamilyRole,
  FamilyStudentLink,
  Invitation,
  InvitationPreview,
  Language,
  RegistrationRequest,
} from '../types';
import {
  claimInvitationByCodeOrToken,
  createFamilyAndChild,
  issueInvitation,
  revokeFamilyMember,
  sendInvitationEmailDispatch,
  subscribeFamilyInvitations,
  subscribeFamilyMembers,
  syncFamilyChildrenIndex,
  updateFamilyMemberRole,
  verifyInvitationPreview,
} from '../src/services/trimoService';
import InvitationDashboardPanel from './InvitationDashboardPanel';
import {
  Users,
  Plus,
  KeyRound,
  Ticket,
  Copy,
  Check,
  Lock,
  CheckCircle2,
  Mail,
  UserPlus,
  ShieldCheck,
  Trash2,
  Send,
  Link2,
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
  account = null,
  latestRequest = null,
  language = 'fr',
  validityHours,
  onSelectProfile,
  t,
}) => {
  const isFr = language === 'fr';
  const [selectedFamilyId, setSelectedFamilyId] = useState<string>('');
  const [showAddChild, setShowAddChild] = useState(false);
  const [showInviteParent, setShowInviteParent] = useState(false);
  const [showMembers, setShowMembers] = useState(false);
  const [showClaimSchool, setShowClaimSchool] = useState(false);
  const [showFamilyInvites, setShowFamilyInvites] = useState(false);

  const [familyMembers, setFamilyMembers] = useState<FamilyMember[]>([]);
  const [familyInvitations, setFamilyInvitations] = useState<Invitation[]>([]);

  const [childFirst, setChildFirst] = useState('');
  const [childLast, setChildLast] = useState('');

  const [inviteParentLabel, setInviteParentLabel] = useState('');
  const [inviteParentRole, setInviteParentRole] = useState<FamilyRole>('co_parent');
  const [inviteParentEmail, setInviteParentEmail] = useState('');
  const [generatedParentInvite, setGeneratedParentInvite] = useState<{
    inviteId: string;
    code: string;
    inviteUrl: string;
    targetEmail?: string;
    mailtoUrl?: string;
    emailStatus?: 'sent' | 'failed' | 'skipped_unconfigured';
  } | null>(null);

  const [schoolCode, setSchoolCode] = useState('');
  const [schoolInvitePreview, setSchoolInvitePreview] = useState<InvitationPreview | null>(null);
  const [generatedChildCode, setGeneratedChildCode] = useState<string | null>(null);
  const [generatedChildUrl, setGeneratedChildUrl] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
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
      setFamilyInvitations([]);
      return;
    }
    return subscribeFamilyInvitations(activeFamily.familyId, setFamilyInvitations);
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

  const roleLabel = (role: FamilyRole) => {
    if (role === 'parent_owner') return t.familyRoleOwner || (isFr ? 'Propriétaire · Aux commandes' : 'Owner · Manage');
    if (role === 'co_parent') return t.familyRoleCoParent || (isFr ? 'Co-parent · Aux commandes' : 'Co-parent · Manage');
    return t.familyRoleReader || (isFr ? 'Parent lecteur · Lecture seule' : 'Reader · Read-only');
  };

  const copyWithFeedback = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      // ignore clipboard errors cleanly
    }
  };

  const handleAddChild = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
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
      setError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleInviteChild = async () => {
    if (!activeProfile || activeProfile.managementOwnerType !== 'family') return;
    setBusy(true);
    setError(null);
    try {
      const res = await issueInvitation({
        uid: user.uid,
        inviterName: user.displayName || user.email || 'Parent',
        targetType: 'family_student',
        roleToGrant: 'student_affiliated',
        familyId: activeProfile.managementOwnerId,
        familyName: activeFamily?.familyName,
        profileId: activeProfile.id,
        profileLabel: `${activeProfile.firstName} ${activeProfile.lastName}`,
        validityHours,
      });
      setGeneratedChildCode(res.code);
      setGeneratedChildUrl(res.inviteUrl);
      setShowFamilyInvites(true);
    } catch (err: any) {
      setError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleIssueParentInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFamily || !canManageFamily) return;
    setBusy(true);
    setError(null);
    setGeneratedParentInvite(null);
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
      const res = await issueInvitation({
        uid: user.uid,
        inviterName: user.displayName || user.email || 'Parent',
        targetType: 'family_parent',
        roleToGrant: inviteParentRole,
        accessMode: inviteParentRole === 'parent_reader' ? 'read_only' : 'manage',
        familyId: activeFamily.familyId,
        familyName: activeFamily.familyName,
        profileLabel: `${activeFamily.familyName} (${cleanLabel})`,
        relationLabel: cleanLabel,
        targetEmail: inviteParentEmail.trim() || undefined,
        validityHours,
      });

      let emailStatus: 'sent' | 'failed' | 'skipped_unconfigured' | undefined;
      let mailtoUrl: string | undefined;
      if (inviteParentEmail.trim()) {
        const emailRes = await sendInvitationEmailDispatch({
          inviteId: res.inviteId,
          recipientEmail: inviteParentEmail.trim(),
          organizationName: activeFamily.familyName,
          code: res.code,
          inviteUrl: res.inviteUrl,
        });
        emailStatus = emailRes.emailDeliveryStatus;
        mailtoUrl = emailRes.mailtoUrl;
      }

      setGeneratedParentInvite({
        inviteId: res.inviteId,
        code: res.code,
        inviteUrl: res.inviteUrl,
        targetEmail: inviteParentEmail.trim() || undefined,
        emailStatus,
        mailtoUrl,
      });
      setInviteParentLabel('');
      setInviteParentEmail('');
    } catch (err: any) {
      setError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleChangeMemberRole = async (member: FamilyMember, nextRole: FamilyRole) => {
    if (!activeFamily || !isFamilyOwner || member.role === nextRole) return;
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
      setError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeMember = async (member: FamilyMember) => {
    if (!activeFamily || !isFamilyOwner || member.uid === user.uid) return;
    setBusy(true);
    setError(null);
    try {
      await revokeFamilyMember(activeFamily.familyId, member.uid, familyChildProfileIds);
    } catch (err: any) {
      setError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleVerifySchoolParent = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSchoolInvitePreview(null);
    try {
      const preview = await verifyInvitationPreview(
        user,
        { code: schoolCode },
        { account, latestRequest }
      );
      setSchoolInvitePreview(preview);
    } catch (err: any) {
      setError((t.inviteErrors && t.inviteErrors[err?.message]) || err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmSchoolParent = async () => {
    if (!schoolInvitePreview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await claimInvitationByCodeOrToken(
        user,
        { code: schoolCode },
        null,
        { account, latestRequest }
      );
      setSchoolCode('');
      setSchoolInvitePreview(null);
      setShowClaimSchool(false);
      if (res.familyId) setSelectedFamilyId(res.familyId);
      if (res.profileId) onSelectProfile(res.profileId);
    } catch (err: any) {
      setError((t.inviteErrors && t.inviteErrors[err?.message]) || err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const closeAllPanelsExcept = (panel: 'addChild' | 'inviteParent' | 'members' | 'claim' | 'invites') => {
    setShowAddChild((v) => (panel === 'addChild' ? !v : false));
    setShowInviteParent((v) => (panel === 'inviteParent' ? !v : false));
    setShowMembers((v) => (panel === 'members' ? !v : false));
    setShowClaimSchool((v) => (panel === 'claim' ? !v : false));
    setShowFamilyInvites((v) => (panel === 'invites' ? !v : false));
  };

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
              setGeneratedChildCode(null);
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
                onClick={handleInviteChild}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <KeyRound size={14} />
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
              {t.inviteParentBtn || (isFr ? 'Inviter un parent' : 'Invite parent')}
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

          {activeFamily && canManageFamily && (
            <button
              type="button"
              onClick={() => closeAllPanelsExcept('invites')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold tabular-nums transition-colors ${
                showFamilyInvites
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
              }`}
            >
              <Mail size={14} />
              {isFr ? 'Invitations' : 'Invitations'} ({familyInvitations.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => closeAllPanelsExcept('claim')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            <Ticket size={14} />
            {t.claimNewChildInviteBtn}
          </button>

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

      {generatedChildCode && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-lg px-3 py-2 text-xs">
          <span>{t.generatedCodeNotice}</span>
          <div className="flex items-center gap-2">
            <code className="font-mono font-bold tabular-nums text-blue-600 dark:text-blue-400">
              {generatedChildCode}
            </code>
            <button
              type="button"
              onClick={() => void copyWithFeedback('child-code', generatedChildCode)}
              title={t.inviteManagement?.copyCodeBtn || 'Copier'}
            >
              {copiedKey === 'child-code' ? <Check size={14} className="text-green-600" /> : <Copy size={14} />}
            </button>
            {generatedChildUrl && (
              <button
                type="button"
                onClick={() => void copyWithFeedback('child-url', generatedChildUrl)}
                className="px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-700 text-[11px] font-semibold hover:bg-emerald-100 dark:hover:bg-emerald-900/40"
              >
                {copiedKey === 'child-url'
                  ? isFr
                    ? 'Lien copié'
                    : 'Copied'
                  : t.inviteManagement?.copyLinkBtn || (isFr ? 'Copier le lien' : 'Copy link')}
              </button>
            )}
          </div>
        </div>
      )}

      {showInviteParent && activeFamily && canManageFamily && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
            <div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {t.inviteParentTitle ||
                  (isFr
                    ? `Inviter un co-parent dans « ${activeFamily.familyName} »`
                    : `Invite a parent to "${activeFamily.familyName}"`)}
              </h4>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t.inviteParentDesc ||
                  (isFr
                    ? 'Un co-parent « Aux commandes » gère les enfants, périodes, matières et notes comme vous.'
                    : 'A co-parent with "Manage" access can manage children, periods, subjects, and grades.')}
              </p>
            </div>
          </div>

          <form onSubmit={handleIssueParentInvite} className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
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
            <input
              type="email"
              value={inviteParentEmail}
              onChange={(e) => setInviteParentEmail(e.target.value)}
              placeholder={
                t.optionalEmailPlaceholder || (isFr ? 'E-mail (optionnel)' : 'Email (optional)')
              }
              className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
            >
              {t.generateInviteBtn || (isFr ? 'Générer l’invitation' : 'Generate invite')}
            </button>
          </form>

          {generatedParentInvite && (
            <div className="p-3 rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50/70 dark:bg-blue-950/30 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <KeyRound size={14} className="text-blue-600 dark:text-blue-400" />
                  <code className="font-mono font-bold tabular-nums text-sm text-blue-700 dark:text-blue-300">
                    {generatedParentInvite.code}
                  </code>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void copyWithFeedback('parent-code', generatedParentInvite.code)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-800 font-semibold"
                  >
                    {copiedKey === 'parent-code' ? <Check size={12} /> : <Copy size={12} />}
                    {t.inviteManagement?.copyCodeBtn || (isFr ? 'Copier le code' : 'Copy code')}
                  </button>
                  <button
                    type="button"
                    onClick={() => void copyWithFeedback('parent-url', generatedParentInvite.inviteUrl)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 font-semibold"
                  >
                    {copiedKey === 'parent-url' ? <Check size={12} /> : <Link2 size={12} />}
                    {t.inviteManagement?.copyLinkBtn || (isFr ? 'Copier le lien' : 'Copy link')}
                  </button>
                  {generatedParentInvite.mailtoUrl && generatedParentInvite.emailStatus !== 'sent' && (
                    <a
                      href={generatedParentInvite.mailtoUrl}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-blue-600 text-white font-semibold hover:bg-blue-700"
                    >
                      <Send size={12} />
                      {t.inviteManagement?.openMailClientBtn || (isFr ? 'Ouvrir ma messagerie' : 'Open email client')}
                    </a>
                  )}
                </div>
              </div>
              {generatedParentInvite.emailStatus === 'sent' && (
                <p className="text-emerald-700 dark:text-emerald-300 font-medium">
                  {t.inviteManagement?.emailSentOk || (isFr ? "E-mail d'invitation envoyé." : 'Invitation email sent.')}
                </p>
              )}
            </div>
          )}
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

                  {isFamilyOwner && !isSelf && (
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
                        <option value="parent_owner">
                          {t.familyRoleOwner || (isFr ? 'Propriétaire · Aux commandes' : 'Owner · Manage')}
                        </option>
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

      {showClaimSchool && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700 space-y-2">
          <form onSubmit={handleVerifySchoolParent} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              placeholder={t.inviteCodePlaceholder}
              value={schoolCode}
              onChange={(e) => {
                setSchoolCode(e.target.value);
                setSchoolInvitePreview(null);
                setError(null);
              }}
              required
              className="flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm font-mono uppercase"
            />
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-lg bg-slate-900 dark:bg-slate-700 text-white text-sm font-semibold"
            >
              {busy ? t.verifyingInviteBtn : t.verifyInviteBtn}
            </button>
          </form>
          {schoolInvitePreview && (
            <div className="p-3 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
                <span>
                  <strong>{schoolInvitePreview.organizationName}</strong> ·{' '}
                  {schoolInvitePreview.profileLabel} ({schoolInvitePreview.inviterName})
                </span>
              </div>
              <button
                type="button"
                onClick={handleConfirmSchoolParent}
                disabled={busy}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-semibold hover:bg-emerald-700"
              >
                {t.joinThisSpaceBtn}
              </button>
            </div>
          )}
        </div>
      )}

      {showFamilyInvites && activeFamily && canManageFamily && (
        <div className="pt-3 border-t border-slate-200 dark:border-slate-700">
          <InvitationDashboardPanel
            invitations={familyInvitations}
            actorUid={user.uid}
            inviterName={user.displayName || user.email || 'Parent'}
            language={language}
            canManage={canManageFamily}
            validityHours={validityHours}
            title={
              isFr
                ? `Invitations · ${activeFamily.familyName}`
                : `Invitations · ${activeFamily.familyName}`
            }
            t={t}
          />
        </div>
      )}

      {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
};

export default ParentWorkspaceBar;
