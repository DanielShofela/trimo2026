import React from 'react';
import {
  AcademicProfile,
  AccountFamilyLink,
  AccountSchoolLink,
  Language,
  WorkspaceSpace,
} from '../../types';
import { ResolvedOperatorPrivilege } from '../../src/services/superAdminService';
import {
  formatFamilyRoleLabel,
  formatOwnerTypeLabel,
  formatSchoolRoleLabel,
} from '../../src/domain/profileSettingsHelpers';
import {
  ArrowRight,
  Building2,
  GraduationCap,
  Lock,
  Plus,
  ShieldCheck,
  Users,
} from 'lucide-react';

interface SpacesAndLinksSectionProps {
  schoolLinks: AccountSchoolLink[];
  familyLinks: AccountFamilyLink[];
  studentOwnProfiles: AcademicProfile[];
  familyChildProfiles: AcademicProfile[];
  platformPrivilege: ResolvedOperatorPrivilege | null;
  language: Language;
  onSelectSpace: (space: WorkspaceSpace, schoolId?: string) => void;
  onOpenSuperAdmin: () => void;
  onOpenWorkspaceModal: () => void;
  t: any;
}

const SpacesAndLinksSection: React.FC<SpacesAndLinksSectionProps> = ({
  schoolLinks,
  familyLinks,
  studentOwnProfiles,
  familyChildProfiles,
  platformPrivilege,
  language,
  onSelectSpace,
  onOpenSuperAdmin,
  onOpenWorkspaceModal,
  t,
}) => {
  const isFr = language === 'fr';
  const ps = t.profileSettings;

  const hasAny =
    schoolLinks.length > 0 ||
    familyLinks.length > 0 ||
    familyChildProfiles.length > 0 ||
    studentOwnProfiles.length > 0 ||
    Boolean(platformPrivilege?.isOperator);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
            {ps.spacesTitle}
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {ps.spacesSubtitle}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenWorkspaceModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 self-start sm:self-auto"
        >
          <Plus size={15} />
          {t.createNewSpaceBtn || (isFr ? 'Créer un nouvel espace' : 'Create new workspace')}
        </button>
      </div>

      {!hasAny ? (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl p-8 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {isFr ? 'Aucun espace rattaché pour le moment.' : 'No connected spaces yet.'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isFr
              ? 'Créez votre premier espace ou connectez-vous avec l’e-mail ajouté par votre famille ou établissement.'
              : 'Create your first workspace or wait for a direct email link from your family or school.'}
          </p>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700/80 rounded-2xl divide-y divide-slate-200 dark:divide-slate-700/80">
          {studentOwnProfiles.map((prof) => {
            const canEdit = prof.managementOwnerType === 'student';
            return (
              <div
                key={prof.id}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                    <GraduationCap size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white break-words">
                      {t.myStudentSpace} · {prof.firstName} {prof.lastName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.spaceStudent} · {formatOwnerTypeLabel(prof.managementOwnerType, language)} ·{' '}
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        {t.statusActive}
                      </span>{' '}
                      ·{' '}
                      {canEdit
                        ? isFr
                          ? 'Gestion complète'
                          : 'Full management'
                        : isFr
                          ? 'Lecture seule'
                          : 'Read-only'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSpace('student')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
                >
                  {ps.openSpace}
                  <ArrowRight size={13} />
                </button>
              </div>
            );
          })}

          {familyLinks.map((fam) => {
            const canManage = fam.role === 'parent_owner' || fam.role === 'co_parent';
            return (
              <div
                key={fam.familyId}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                    <Users size={20} />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white break-words">
                      {fam.familyName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {t.spaceFamily} · {formatFamilyRoleLabel(fam.role, language)} ·{' '}
                      <span className="font-medium text-emerald-700 dark:text-emerald-400">
                        {t.statusActive}
                      </span>{' '}
                      ·{' '}
                      {canManage
                        ? isFr
                          ? 'Gestion du foyer'
                          : 'Family management'
                        : isFr
                          ? 'Consultation seule'
                          : 'Read-only'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onSelectSpace('family')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
                >
                  {ps.openSpace}
                  <ArrowRight size={13} />
                </button>
              </div>
            );
          })}

          {familyLinks.length === 0 && familyChildProfiles.length > 0 && (
            <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Users size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white break-words">
                    {t.myParentSpace}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                    {t.spaceFamily} · {familyChildProfiles.length}{' '}
                    {isFr ? 'enfant(s) rattaché(s)' : 'linked child(ren)'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectSpace('family')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
              >
                {ps.openSpace}
                <ArrowRight size={13} />
              </button>
            </div>
          )}

          {schoolLinks.map((sch) => (
            <div
              key={sch.schoolId}
              className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                  <Building2 size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white break-words">
                    {sch.schoolName}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.spaceSchool} · {formatSchoolRoleLabel(sch.role, language)} ·{' '}
                    <span className="font-medium text-emerald-700 dark:text-emerald-400">
                      {t.statusActive}
                    </span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onSelectSpace('school', sch.schoolId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700 self-start sm:self-auto"
              >
                {ps.openSpace}
                <ArrowRight size={13} />
              </button>
            </div>
          ))}

          {platformPrivilege?.isOperator && (
            <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-slate-900 dark:bg-indigo-600 text-white flex items-center justify-center shrink-0">
                  <ShieldCheck size={20} />
                </div>
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white break-words">
                    {t.superAdminEntry}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {t.superAdmin?.roles?.[platformPrivilege.role] || platformPrivilege.role} ·{' '}
                    {isFr ? 'Gouvernance plateforme séparée' : 'Separate platform governance'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenSuperAdmin}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[44px] rounded-xl bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 self-start sm:self-auto"
              >
                {ps.openSpace}
                <ArrowRight size={13} />
              </button>
            </div>
          )}
        </div>
      )}

      <div className="rounded-xl bg-slate-50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-700/80 p-4 text-xs text-slate-500 dark:text-slate-400 flex items-start gap-2.5">
        <Lock size={14} className="shrink-0 mt-0.5" />
        <span>
          {isFr
            ? 'Les rattachements officiels établis par une école ou un foyer restent soumis aux règles d’accès et de validation de TRIMO.'
            : 'Official links established by a school or family follow TRIMO access and validation rules.'}
        </span>
      </div>
    </div>
  );
};

export default SpacesAndLinksSection;
