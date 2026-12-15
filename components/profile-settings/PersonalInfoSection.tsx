import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountPrivatePii,
  AccountProfile,
  AccountSchoolLink,
  Language,
} from '../../types';
import { ResolvedOperatorPrivilege } from '../../src/services/superAdminService';
import {
  formatFamilyRoleLabel,
  formatSchoolRoleLabel,
  splitDisplayName,
} from '../../src/domain/profileSettingsHelpers';
import {
  updateAccountPrivatePii,
  updateSelfDisplayName,
} from '../../src/services/trimoService';
import UserAvatarBadge from '../UserAvatarTrigger';
import {
  CheckCircle2,
  Edit3,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';

interface PersonalInfoSectionProps {
  user: User;
  account: AccountProfile | null;
  pii: AccountPrivatePii | null;
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  studentOwnProfiles: AcademicProfile[];
  platformPrivilege: ResolvedOperatorPrivilege | null;
  language: Language;
  t: any;
}

const PersonalInfoSection: React.FC<PersonalInfoSectionProps> = ({
  user,
  account,
  pii,
  schoolLinks,
  familyLinks,
  studentOwnProfiles,
  platformPrivilege,
  language,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;
  const currentDisplayName = account?.displayName || user.displayName || user.email || '';
  const initialSplit = useMemo(() => splitDisplayName(currentDisplayName), [currentDisplayName]);

  const [isEditing, setIsEditing] = useState(false);
  const [firstName, setFirstName] = useState(initialSplit.firstName);
  const [lastName, setLastName] = useState(initialSplit.lastName);
  const [phone, setPhone] = useState(pii?.phone || '');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!isEditing) {
      setFirstName(initialSplit.firstName);
      setLastName(initialSplit.lastName);
      setPhone(pii?.phone || '');
    }
  }, [initialSplit.firstName, initialSplit.lastName, pii?.phone, isEditing]);

  const roleSummaries = useMemo(() => {
    const roles: string[] = [];
    if (platformPrivilege?.isOperator) {
      roles.push(
        platformPrivilege.role === 'root_owner'
          ? 'Root Owner'
          : platformPrivilege.role === 'platform_admin'
            ? isFr
              ? 'Admin Plateforme'
              : 'Platform Admin'
            : isFr
              ? 'Support Plateforme'
              : 'Platform Support'
      );
    }
    schoolLinks.forEach((s) => {
      roles.push(`${formatSchoolRoleLabel(s.role, language)} · ${s.schoolName}`);
    });
    familyLinks.forEach((f) => {
      roles.push(`${formatFamilyRoleLabel(f.role, language)} · ${f.familyName}`);
    });
    if (studentOwnProfiles.length > 0) {
      roles.push(isFr ? 'Élève / Étudiant' : 'Student');
    }
    if (roles.length === 0) {
      roles.push(isFr ? 'Compte TRIMO standard' : 'Standard TRIMO account');
    }
    return roles;
  }, [platformPrivilege, schoolLinks, familyLinks, studentOwnProfiles, language, isFr]);

  const createdAtFormatted = useMemo(() => {
    const raw =
      account?.createdAt && typeof account.createdAt.toDate === 'function'
        ? account.createdAt.toDate()
        : user.metadata?.creationTime
          ? new Date(user.metadata.creationTime)
          : null;
    if (!raw || Number.isNaN(raw.getTime())) return null;
    return new Intl.DateTimeFormat(isFr ? 'fr-FR' : 'en-US', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(raw);
  }, [account?.createdAt, user.metadata?.creationTime, isFr]);

  const accountStatusLabel = useMemo(() => {
    const st = account?.accountStatus || 'active';
    if (st === 'suspended') return isFr ? 'Suspendu' : 'Suspended';
    if (st === 'pending_validation') return isFr ? 'En attente de validation' : 'Pending validation';
    if (st === 'rejected') return isFr ? 'Refusé' : 'Rejected';
    return isFr ? 'Actif et validé' : 'Active & verified';
  }, [account?.accountStatus, isFr]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const combined = `${firstName.trim()} ${lastName.trim()}`.trim();
    if (!combined) {
      setFeedback({
        type: 'err',
        text: isFr ? 'Veuillez renseigner au moins un prénom ou nom.' : 'Please enter a valid name.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await updateSelfDisplayName(user, combined, account?.accountStatus || 'active');
      await updateAccountPrivatePii(user.uid, { phone });
      setIsEditing(false);
      setFeedback({ type: 'ok', text: ps.profileUpdated });
    } catch (err: any) {
      setFeedback({
        type: 'err',
        text: err?.message || (isFr ? 'Impossible de mettre à jour le profil.' : 'Failed to update profile.'),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {ps.nav.personal}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Vos coordonnées personnelles et votre statut de compte TRIMO.'
              : 'Your personal account details and TRIMO verification status.'}
          </p>
        </div>
        {!isEditing && (
          <button
            type="button"
            onClick={() => {
              setIsEditing(true);
              setFeedback(null);
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors self-start sm:self-auto"
          >
            <Edit3 size={15} />
            {ps.editProfile}
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm flex items-center gap-2.5 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
          }`}
        >
          <CheckCircle2 size={16} className="shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Identity Overview */}
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-200 dark:divide-slate-700/80">
        <div className="p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4">
          <UserAvatarBadge
            displayName={currentDisplayName}
            email={user.email}
            photoURL={user.photoURL}
            size="lg"
          />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white break-words">
                {currentDisplayName}
              </h3>
              <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                <UserCheck size={13} />
                {accountStatusLabel}
              </span>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400 font-mono break-all">
              {user.email}
            </p>
            {createdAtFormatted && (
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {ps.createdAtLabel} {createdAtFormatted}
              </p>
            )}
          </div>
        </div>

        {isEditing ? (
          <form onSubmit={(e) => void handleSave(e)} className="p-5 sm:p-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {ps.firstName}
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                  {ps.lastName}
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  className="w-full px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                {ps.phoneLabel}
              </label>
              <input
                type="tel"
                maxLength={32}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={ps.phonePlaceholder}
                className="w-full sm:max-w-sm px-3.5 py-2.5 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm tabular-nums"
              />
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700 p-3 text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2">
              <Lock size={14} className="shrink-0 mt-0.5" />
              <span>{ps.lockedFieldHint}</span>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsEditing(false)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
              >
                <X size={15} />
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {busy ? ps.saving : ps.saveChanges}
              </button>
            </div>
          </form>
        ) : (
          <dl className="divide-y divide-slate-200 dark:divide-slate-700/80 text-sm">
            <div className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <dt className="text-slate-500 dark:text-slate-400 font-medium">
                {ps.displayNameLabel}
              </dt>
              <dd className="sm:col-span-2 font-semibold text-slate-900 dark:text-slate-100 min-w-0 break-words">
                {currentDisplayName}
              </dd>
            </div>

            <div className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <dt className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                <Mail size={14} />
                {ps.emailLabel}
              </dt>
              <dd className="sm:col-span-2 flex flex-wrap items-center gap-2 min-w-0">
                <span className="font-mono text-slate-900 dark:text-slate-100 break-all">{user.email}</span>
                <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  · {user.emailVerified ? ps.verifiedEmailBadge : ps.unverifiedEmailBadge}
                </span>
              </dd>
            </div>

            <div className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <dt className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                <Phone size={14} />
                {ps.phoneLabel}
              </dt>
              <dd className="sm:col-span-2 text-slate-900 dark:text-slate-100 tabular-nums">
                {pii?.phone ? (
                  pii.phone
                ) : (
                  <span className="text-slate-400">
                    {isFr ? 'Non renseigné' : 'Not provided'}
                  </span>
                )}
              </dd>
            </div>

            <div className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <dt className="text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5">
                <ShieldCheck size={14} />
                {ps.accountTypeLabel}
              </dt>
              <dd className="sm:col-span-2 space-y-1 text-slate-900 dark:text-slate-100">
                {roleSummaries.map((r, idx) => (
                  <div key={idx} className="font-medium">
                    {r}
                  </div>
                ))}
              </dd>
            </div>

            <div className="px-5 sm:px-6 py-4 grid grid-cols-1 sm:grid-cols-3 gap-1.5">
              <dt className="text-slate-500 dark:text-slate-400 font-medium">
                {ps.verificationStatusLabel}
              </dt>
              <dd className="sm:col-span-2 font-medium text-slate-900 dark:text-slate-100">
                {accountStatusLabel}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
};

export default PersonalInfoSection;
