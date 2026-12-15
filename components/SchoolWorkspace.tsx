import React, { useEffect, useMemo, useState } from 'react';
import { User } from 'firebase/auth';
import {
  AcademicProfile,
  DirectAccessGrantResult,
  FamilySchoolLink,
  Language,
  PendingEmailGrant,
  PendingEmailGrantStatus,
  School,
  SchoolClass,
  SchoolMember,
  SchoolPeriodTemplate,
  SchoolRole,
  SchoolSubjectTemplate,
} from '../types';
import {
  createSchoolClass,
  createSchoolPeriodTemplate,
  createSchoolSubjectTemplate,
  deleteSchoolClass,
  deleteSchoolPeriodTemplate,
  deleteSchoolSubjectTemplate,
  directGrantAccessByEmail,
  removeSchoolMember,
  revokePendingEmailGrant,
  revokeSchoolParentLink,
  schoolCreateStudentAndFamily,
  subscribeSchoolData,
  subscribeSchoolPendingGrants,
  updateSchoolMemberRole,
  updateSchoolMemberStatus,
} from '../src/services/trimoService';
import {
  AlertTriangle,
  Building2,
  Plus,
  Trash2,
  Users,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  ClipboardEdit,
  Mail,
  Search,
  Shuffle,
  UserPlus,
  ShieldAlert,
} from 'lucide-react';
import {
  pickUniqueRandomSubjectColor,
  suggestSubjectIcons,
} from '../src/domain/subjectPresets';

interface SchoolWorkspaceProps {
  user: User;
  schoolId: string;
  language?: Language;
  validityHours?: number;
  onOpenStudentProfile: (
    profile: AcademicProfile,
    periodTemplates: SchoolPeriodTemplate[],
    subjectTemplates: SchoolSubjectTemplate[]
  ) => void;
  t: any;
}

type SchoolSubTab = 'students' | 'classes' | 'setup' | 'team';

const SchoolWorkspace: React.FC<SchoolWorkspaceProps> = ({
  user,
  schoolId,
  language = 'fr',
  onOpenStudentProfile,
  t,
}) => {
  const [subTab, setSubTab] = useState<SchoolSubTab>('students');
  const [school, setSchool] = useState<School | null>(null);
  const [members, setMembers] = useState<SchoolMember[]>([]);
  const [classes, setClasses] = useState<SchoolClass[]>([]);
  const [periodTemplates, setPeriodTemplates] = useState<SchoolPeriodTemplate[]>([]);
  const [subjectTemplates, setSubjectTemplates] = useState<SchoolSubjectTemplate[]>([]);
  const [students, setStudents] = useState<AcademicProfile[]>([]);
  const [familyLinks, setFamilyLinks] = useState<FamilySchoolLink[]>([]);
  const [pendingGrants, setPendingGrants] = useState<PendingEmailGrant[]>([]);

  // Forms
  const [className, setClassName] = useState('');
  const [classLevel, setClassLevel] = useState('');

  const [periodName, setPeriodName] = useState('');
  const [periodStart, setPeriodStart] = useState(new Date().toISOString().split('T')[0]);
  const [periodEnd, setPeriodEnd] = useState(new Date().toISOString().split('T')[0]);
  const [periodGoal, setPeriodGoal] = useState('');

  const [subjectName, setSubjectName] = useState('');
  const [subjectCoef, setSubjectCoef] = useState('1');
  const [subjectGoal, setSubjectGoal] = useState('12');
  const [subjectColor, setSubjectColor] = useState(() => pickUniqueRandomSubjectColor([]));
  const [subjectColorManual, setSubjectColorManual] = useState(false);

  const [stuFirst, setStuFirst] = useState('');
  const [stuLast, setStuLast] = useState('');
  const [stuClassId, setStuClassId] = useState('');
  const [stuEmail, setStuEmail] = useState('');
  const [parentLabel, setParentLabel] = useState('');
  const [parentEmail, setParentEmail] = useState('');

  const [staffRole, setStaffRole] = useState<SchoolRole>('teacher');
  const [staffEmail, setStaffEmail] = useState('');

  const [inviteParentStudentId, setInviteParentStudentId] = useState<string | null>(null);
  const [extraParentLabel, setExtraParentLabel] = useState('');
  const [extraParentEmail, setExtraParentEmail] = useState('');

  const [linkStudentEmailId, setLinkStudentEmailId] = useState<string | null>(null);
  const [linkStudentEmailValue, setLinkStudentEmailValue] = useState('');

  const [grantFilter, setGrantFilter] = useState<'all' | PendingEmailGrantStatus>('all');
  const [grantSearch, setGrantSearch] = useState('');

  const [accessOutcomes, setAccessOutcomes] = useState<
    { label: string; outcome?: DirectAccessGrantResult['outcome']; message: string }[]
  >([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const unsubSchool = subscribeSchoolData(
      schoolId,
      setSchool,
      setMembers,
      setClasses,
      setPeriodTemplates,
      setSubjectTemplates,
      setStudents,
      setFamilyLinks,
      () => {}
    );
    const unsubGrants = subscribeSchoolPendingGrants(schoolId, setPendingGrants);
    return () => {
      unsubSchool();
      unsubGrants();
    };
  }, [schoolId]);

  useEffect(() => {
    if (subjectColorManual || subjectTemplates.length === 0) return;
    const used = new Set(subjectTemplates.map((s) => s.color.toLowerCase()));
    if (used.has(subjectColor.toLowerCase())) {
      setSubjectColor(pickUniqueRandomSubjectColor(subjectTemplates.map((s) => s.color)));
    }
  }, [subjectTemplates, subjectColorManual, subjectColor]);

  useEffect(() => {
    if (classes.length > 0 && !stuClassId) {
      setStuClassId(classes[0].id);
    }
  }, [classes, stuClassId]);

  const isFr = language === 'fr';
  const currentMember = members.find((m) => m.uid === user.uid);
  const isSchoolActive = !school || school.status === 'active';
  const isSchoolAdmin = isSchoolActive && currentMember?.role === 'school_admin';
  const canAdminister =
    isSchoolActive &&
    (currentMember?.role === 'school_admin' || currentMember?.role === 'staff');

  const translateGrantError = (err: any): string => {
    const code = err?.message;
    if (code && t.inviteErrors && t.inviteErrors[code]) {
      return t.inviteErrors[code];
    }
    return code || t.errorGeneric;
  };

  const describeOutcome = (res: DirectAccessGrantResult): string => {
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

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!className.trim() || !classLevel.trim()) return;
    setBusy(true);
    setFormError(null);
    try {
      await createSchoolClass(schoolId, {
        name: className,
        level: classLevel,
        academicYear: school?.academicYear || '2025-2026',
      });
      setClassName('');
      setClassLevel('');
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (new Date(periodEnd) < new Date(periodStart)) {
      setFormError(t.endDateBeforeStartDateError);
      return;
    }
    setBusy(true);
    try {
      const g = parseFloat(periodGoal.replace(',', '.'));
      await createSchoolPeriodTemplate(schoolId, {
        name: periodName,
        startDate: new Date(periodStart).toISOString(),
        endDate: new Date(periodEnd).toISOString(),
        goal: !isNaN(g) && g >= 0 && g <= 20 ? g : undefined,
      });
      setPeriodName('');
      setPeriodGoal('');
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const coef = parseFloat(subjectCoef.replace(',', '.'));
    const goal = parseFloat(subjectGoal.replace(',', '.'));
    if (isNaN(coef) || coef < 0.01 || coef > 1000) {
      setFormError('Le coefficient doit être compris entre 0,01 et 1000.');
      return;
    }
    if (isNaN(goal) || goal < 0 || goal > 20) {
      setFormError(t.goalValidationError);
      return;
    }
    setBusy(true);
    try {
      const suggestedIcon = suggestSubjectIcons(subjectName).primary;
      await createSchoolSubjectTemplate(schoolId, {
        name: subjectName,
        coefficient: coef,
        color: subjectColor,
        goal,
        icon: suggestedIcon,
      });
      setSubjectName('');
      setSubjectColorManual(false);
      setSubjectColor(
        pickUniqueRandomSubjectColor([...subjectTemplates.map((s) => s.color), subjectColor])
      );
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetClass = classes.find((c) => c.id === stuClassId);
    if (!targetClass) {
      setFormError(isFr ? 'Créez et sélectionnez une classe au préalable.' : 'Create and select a class first.');
      return;
    }
    setBusy(true);
    setFormError(null);
    try {
      const res = await schoolCreateStudentAndFamily({
        uid: user.uid,
        schoolId,
        schoolName: school?.name || 'École',
        firstName: stuFirst,
        lastName: stuLast,
        schoolClass: targetClass,
        parentLabel: parentLabel || undefined,
        parentEmail: parentEmail || undefined,
        studentEmail: stuEmail || undefined,
        periodTemplates,
        subjectTemplates,
      });

      const items: { label: string; outcome?: DirectAccessGrantResult['outcome']; message: string }[] = [];
      if (res.studentOutcome) {
        items.push({
          label: `${isFr ? 'Élève' : 'Student'} · ${stuFirst} ${stuLast}`,
          outcome: res.studentOutcome.outcome,
          message: describeOutcome(res.studentOutcome),
        });
      } else {
        items.push({
          label: `${isFr ? 'Élève' : 'Student'} · ${stuFirst} ${stuLast}`,
          outcome: 'added_immediately',
          message: isFr
            ? 'Profil élève créé. Vous pouvez associer son e-mail à tout moment.'
            : 'Student profile created. You can link their email anytime.',
        });
      }
      if (res.parentOutcome) {
        items.push({
          label: `Parent · ${parentLabel || res.parentOutcome.targetEmail}`,
          outcome: res.parentOutcome.outcome,
          message: describeOutcome(res.parentOutcome),
        });
      }

      setAccessOutcomes((prev) => [...items, ...prev]);
      setStuFirst('');
      setStuLast('');
      setStuEmail('');
      setParentLabel('');
      setParentEmail('');
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddStaffByEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isSchoolAdmin) return;
    setBusy(true);
    setFormError(null);
    try {
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || school?.name || 'Administrateur École',
        targetEmail: staffEmail,
        targetType: 'school_staff',
        roleToGrant: staffRole,
        schoolId,
        schoolName: school?.name || 'École',
        profileLabel: `${school?.name || 'École'} (${staffRole})`,
      });
      setAccessOutcomes((prev) => [
        {
          label: `${isFr ? 'Équipe' : 'Team'} (${staffRole})`,
          outcome: res.outcome,
          message: describeOutcome(res),
        },
        ...prev,
      ]);
      setStaffEmail('');
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleLinkStudentByEmail = async (e: React.FormEvent, stu: AcademicProfile) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || school?.name || 'Administrateur École',
        targetEmail: linkStudentEmailValue,
        targetType: 'school_student',
        roleToGrant: 'student_affiliated',
        schoolId,
        schoolName: school?.name || 'École',
        profileId: stu.id,
        profileLabel: `${stu.firstName} ${stu.lastName}`,
      });
      setAccessOutcomes((prev) => [
        {
          label: `${isFr ? 'Élève' : 'Student'} · ${stu.firstName} ${stu.lastName}`,
          outcome: res.outcome,
          message: describeOutcome(res),
        },
        ...prev,
      ]);
      setLinkStudentEmailId(null);
      setLinkStudentEmailValue('');
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleAddSchoolParentByEmail = async (e: React.FormEvent, stu: AcademicProfile) => {
    e.preventDefault();
    setBusy(true);
    setFormError(null);
    try {
      const cleanLabel = extraParentLabel.trim() || (isFr ? 'Parent / Tuteur' : 'Parent / Guardian');
      const res = await directGrantAccessByEmail({
        actorUid: user.uid,
        actorName: user.displayName || user.email || school?.name || 'Administrateur École',
        targetEmail: extraParentEmail,
        targetType: 'school_parent',
        roleToGrant: 'parent_affiliated',
        accessMode: 'read_only',
        relationLabel: cleanLabel,
        schoolId,
        schoolName: school?.name || 'École',
        profileId: stu.id,
        profileLabel: `${stu.firstName} ${stu.lastName} (${cleanLabel})`,
      });

      setAccessOutcomes((prev) => [
        {
          label: `Parent · ${stu.firstName} ${stu.lastName} (${cleanLabel})`,
          outcome: res.outcome,
          message: describeOutcome(res),
        },
        ...prev,
      ]);
      setInviteParentStudentId(null);
      setExtraParentLabel('');
      setExtraParentEmail('');
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokeParentLink = async (link: FamilySchoolLink) => {
    setBusy(true);
    setFormError(null);
    try {
      await revokeSchoolParentLink(schoolId, link);
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRevokePendingGrant = async (grant: PendingEmailGrant) => {
    setBusy(true);
    setFormError(null);
    try {
      await revokePendingEmailGrant(grant.id, schoolId);
    } catch (err: any) {
      setFormError(translateGrantError(err));
    } finally {
      setBusy(false);
    }
  };

  const filteredGrants = useMemo(() => {
    const q = grantSearch.trim().toLowerCase();
    return pendingGrants.filter((g) => {
      if (grantFilter !== 'all' && g.status !== grantFilter) return false;
      if (!q) return true;
      return (
        g.targetEmail.toLowerCase().includes(q) ||
        (g.profileLabel || '').toLowerCase().includes(q) ||
        (g.relationLabel || '').toLowerCase().includes(q)
      );
    });
  }, [pendingGrants, grantFilter, grantSearch]);

  const handleChangeTeamMemberRole = async (member: SchoolMember, role: SchoolRole) => {
    if (!isSchoolAdmin || member.role === role) return;
    setBusy(true);
    setFormError(null);
    try {
      await updateSchoolMemberRole(schoolId, member.uid, role, member.assignedClassIds || []);
    } catch (err: any) {
      setFormError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTeamMemberStatus = async (member: SchoolMember) => {
    if (!isSchoolAdmin || member.uid === user.uid) return;
    setBusy(true);
    setFormError(null);
    try {
      await updateSchoolMemberStatus(
        schoolId,
        member.uid,
        member.status === 'active' ? 'suspended' : 'active'
      );
    } catch (err: any) {
      setFormError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveTeamMember = async (member: SchoolMember) => {
    if (!isSchoolAdmin || member.uid === user.uid) return;
    setBusy(true);
    setFormError(null);
    try {
      await removeSchoolMember(schoolId, member.uid);
    } catch (err: any) {
      setFormError(err?.message || t.errorGeneric);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <div className="p-2.5 rounded-lg bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 shrink-0">
            <Building2 size={24} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 truncate">
              {school?.name || 'Espace École'}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
              {school?.academicYear} · {students.length} élève(s) · {classes.length} classe(s)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-700 rounded-lg text-sm overflow-x-auto max-w-full shrink-0">
          {(
            [
              ['students', t.schoolStudentsTab],
              ['classes', t.schoolClassesTab],
              ['setup', t.schoolSetupTab],
              ['team', t.schoolTeamTab],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => { setSubTab(key); setFormError(null); }}
              className={`px-3 py-1.5 rounded-md font-medium whitespace-nowrap shrink-0 transition-colors ${
                subTab === key
                  ? 'bg-white dark:bg-slate-800 shadow text-blue-600 dark:text-blue-400'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {school && school.status !== 'active' && (
        <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-900/20 p-4 flex items-start gap-3 text-sm text-amber-900 dark:text-amber-200">
          <AlertTriangle size={18} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-semibold">
              {school.status === 'pending_approval'
                ? t.schoolStatusPendingNotice
                : school.status === 'rejected'
                  ? t.schoolStatusRejectedNotice
                  : t.schoolStatusSuspendedNotice}
            </p>
            {school.statusReason && (
              <p className="text-xs mt-1 opacity-90">{school.statusReason}</p>
            )}
          </div>
        </div>
      )}

      {accessOutcomes.length > 0 && (
        <div className="bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-200 flex items-center gap-2">
              <CheckCircle2 size={16} />
              {t.generatedCodeNotice}
            </p>
            <button
              type="button"
              onClick={() => setAccessOutcomes([])}
              className="text-xs font-medium text-emerald-700 dark:text-emerald-300 hover:underline"
            >
              {t.closeBtn}
            </button>
          </div>
          <div className="space-y-2">
            {accessOutcomes.slice(0, 6).map((item, idx) => (
              <div
                key={`${item.label}-${idx}`}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 bg-white dark:bg-slate-800 border border-emerald-200 dark:border-emerald-700 rounded-lg px-3 py-2 text-xs"
              >
                <span className="font-semibold text-slate-800 dark:text-slate-100">
                  {item.label}
                </span>
                <span
                  className={
                    item.outcome === 'pending_first_login'
                      ? 'text-amber-700 dark:text-amber-300 font-medium'
                      : 'text-emerald-700 dark:text-emerald-300 font-medium'
                  }
                >
                  {item.message}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {formError && (
        <div className="p-3 rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-sm text-red-700 dark:text-red-300">
          {formError}
        </div>
      )}

      {subTab === 'students' && (
        <div className="space-y-6">
          {canAdminister && (
            <form
              onSubmit={handleCreateStudent}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 space-y-4"
            >
              <h3 className="font-bold text-base flex items-center gap-2">
                <Plus size={18} />
                {t.createStudentBtn}
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  placeholder={t.firstNameLabel}
                  value={stuFirst}
                  onChange={(e) => setStuFirst(e.target.value)}
                  required
                  className="p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                />
                <input
                  type="text"
                  placeholder={t.lastNameLabel}
                  value={stuLast}
                  onChange={(e) => setStuLast(e.target.value)}
                  required
                  className="p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                />
                <select
                  value={stuClassId}
                  onChange={(e) => setStuClassId(e.target.value)}
                  className="p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                >
                  {classes.length === 0 ? (
                    <option value="">Aucune classe</option>
                  ) : (
                    classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.level})
                      </option>
                    ))
                  )}
                </select>
                <input
                  type="email"
                  placeholder={t.studentEmailOptional}
                  value={stuEmail}
                  onChange={(e) => setStuEmail(e.target.value)}
                  className="p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                />
                <input
                  type="text"
                  placeholder={t.parentLabelInput}
                  value={parentLabel}
                  onChange={(e) => setParentLabel(e.target.value)}
                  className="p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                />
                <input
                  type="email"
                  placeholder={t.parentEmailOptional}
                  value={parentEmail}
                  onChange={(e) => setParentEmail(e.target.value)}
                  className="p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={busy || classes.length === 0}
                className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {t.createStudentBtn}
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 dark:border-slate-700 font-bold flex items-center gap-2">
              <Users size={18} />
              {t.schoolStudentsTab} ({students.length})
            </div>
            {students.length === 0 ? (
              <p className="p-6 text-sm text-slate-500 text-center">
                Commencez par créer une classe puis un premier profil élève.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-700">
                {students.map((stu) => {
                  const studentParentLinks = familyLinks.filter(
                    (l) => l.profileId === stu.id && l.status !== 'revoked'
                  );
                  const isInvitingThisStudent = inviteParentStudentId === stu.id;
                  return (
                    <div key={stu.id} className="p-4 space-y-3">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                        <div className="space-y-1 min-w-0">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {stu.firstName} {stu.lastName}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {stu.className || (isFr ? 'Sans classe' : 'No class')} ·{' '}
                            {stu.studentAccountUid
                              ? isFr
                                ? 'Compte élève lié'
                                : 'Student account linked'
                              : isFr
                                ? 'Compte élève non activé'
                                : 'Student account pending'}
                            {studentParentLinks.length > 0 &&
                              ` · ${studentParentLinks.length} ${
                                studentParentLinks.length > 1
                                  ? isFr
                                    ? 'parents associés'
                                    : 'linked parents'
                                  : isFr
                                    ? 'parent associé'
                                    : 'linked parent'
                              }`}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {canAdminister && !stu.studentAccountUid && (
                            <button
                              type="button"
                              onClick={() => {
                                setLinkStudentEmailId(linkStudentEmailId === stu.id ? null : stu.id);
                                setLinkStudentEmailValue('');
                                setInviteParentStudentId(null);
                                setFormError(null);
                              }}
                              disabled={busy}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                                linkStudentEmailId === stu.id
                                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
                              }`}
                            >
                              <Mail size={13} />
                              {isFr ? 'Associer élève' : 'Link student'}
                            </button>
                          )}
                          {canAdminister && (
                            <button
                              type="button"
                              onClick={() => {
                                setInviteParentStudentId(isInvitingThisStudent ? null : stu.id);
                                setLinkStudentEmailId(null);
                                setExtraParentLabel('');
                                setExtraParentEmail('');
                                setFormError(null);
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                                isInvitingThisStudent
                                  ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300'
                                  : 'border-slate-300 dark:border-slate-600 hover:bg-slate-50 dark:hover:bg-slate-700'
                              }`}
                            >
                              <UserPlus size={13} />
                              {t.inviteParentBtn || (isFr ? 'Ajouter un parent' : 'Add parent')}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onOpenStudentProfile(stu, periodTemplates, subjectTemplates)
                            }
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                          >
                            <ClipboardEdit size={14} />
                            {t.openStudentGradesBtn}
                          </button>
                        </div>
                      </div>

                      {studentParentLinks.length > 0 && (
                        <div className="pl-2 space-y-1.5 border-t border-slate-100 dark:border-slate-700/70 pt-2">
                          {studentParentLinks.map((pLink) => (
                            <div
                              key={pLink.id}
                              className="flex flex-wrap items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex flex-wrap items-center gap-2 text-slate-600 dark:text-slate-300">
                                <span className="font-semibold text-slate-800 dark:text-slate-100">
                                  {pLink.parentLabel}
                                </span>
                                <span className="text-slate-400" aria-hidden="true">
                                  ·
                                </span>
                                <span
                                  className={
                                    pLink.status === 'active'
                                      ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                                      : 'text-amber-700 dark:text-amber-400 font-medium'
                                  }
                                >
                                  {pLink.status === 'active' ? t.statusActive : t.statusPending}
                                </span>
                              </div>
                              {canAdminister && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRevokeParentLink(pLink)}
                                  className="inline-flex items-center gap-1 text-red-600 dark:text-red-400 hover:underline font-medium disabled:opacity-50"
                                >
                                  <Trash2 size={12} />
                                  {t.revokeBtn}
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {canAdminister && linkStudentEmailId === stu.id && (
                        <form
                          onSubmit={(e) => void handleLinkStudentByEmail(e, stu)}
                          className="pt-2 border-t border-slate-100 dark:border-slate-700/70 flex flex-col sm:flex-row gap-2"
                        >
                          <input
                            type="email"
                            value={linkStudentEmailValue}
                            onChange={(e) => setLinkStudentEmailValue(e.target.value)}
                            placeholder={t.requiredEmailPlaceholder || (isFr ? 'E-mail de l’élève (obligatoire)' : 'Student email (required)')}
                            required
                            className="min-w-0 flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-xs"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                          >
                            {t.generateInviteBtn || (isFr ? 'Ajouter directement' : 'Add directly')}
                          </button>
                        </form>
                      )}

                      {canAdminister && isInvitingThisStudent && (
                        <form
                          onSubmit={(e) => void handleAddSchoolParentByEmail(e, stu)}
                          className="pt-2 border-t border-slate-100 dark:border-slate-700/70 flex flex-col sm:flex-row gap-2"
                        >
                          <input
                            type="email"
                            value={extraParentEmail}
                            onChange={(e) => setExtraParentEmail(e.target.value)}
                            placeholder={t.optionalEmailPlaceholder || (isFr ? 'E-mail du parent (obligatoire)' : 'Parent email (required)')}
                            required
                            className="min-w-0 flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-xs"
                          />
                          <input
                            type="text"
                            value={extraParentLabel}
                            onChange={(e) => setExtraParentLabel(e.target.value)}
                            placeholder={
                              t.parentRelationPlaceholder ||
                              (isFr ? 'Nom / lien (ex: Maman, Papa, Tuteur)' : 'Label (e.g. Mom, Dad)')
                            }
                            required
                            className="min-w-0 flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-xs"
                          />
                          <button
                            type="submit"
                            disabled={busy}
                            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold whitespace-nowrap disabled:opacity-50"
                          >
                            {t.generateInviteBtn ||
                              (isFr ? 'Ajouter directement' : 'Add directly')}
                          </button>
                        </form>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'classes' && (
        <div className="space-y-6">
          {canAdminister && (
            <form
              onSubmit={handleCreateClass}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row gap-3"
            >
              <input
                type="text"
                placeholder={t.classNameLabel}
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                required
                className="min-w-0 flex-1 p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
              />
              <input
                type="text"
                placeholder={t.classLevelLabel}
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value)}
                required
                className="min-w-0 flex-1 p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 whitespace-nowrap"
              >
                {t.createClassBtn}
              </button>
            </form>
          )}
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-200 dark:divide-slate-700">
            {classes.map((c) => (
              <div key={c.id} className="p-4 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-xs text-slate-500">
                    {c.level} · {c.academicYear}
                  </p>
                </div>
                {canAdminister && (
                  <button
                    type="button"
                    onClick={() => deleteSchoolClass(schoolId, c.id)}
                    className="p-2 text-red-500 hover:text-red-700"
                    aria-label="Supprimer classe"
                  >
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
            {classes.length === 0 && (
              <p className="p-6 text-sm text-slate-500 text-center">Aucune classe créée.</p>
            )}
          </div>
        </div>
      )}

      {subTab === 'setup' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 space-y-4">
            <h3 className="font-bold flex items-center gap-2">
              <Calendar size={18} />
              {t.periods}
            </h3>
            {canAdminister && (
              <form onSubmit={handleCreatePeriod} className="space-y-3">
                <input
                  type="text"
                  placeholder={t.periodNamePlaceholder}
                  value={periodName}
                  onChange={(e) => setPeriodName(e.target.value)}
                  required
                  className="w-full p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <input
                    type="date"
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    required
                    className="w-full p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                  />
                  <input
                    type="date"
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    required
                    className="w-full p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                  />
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder={t.periodManualGoalLabel}
                    value={periodGoal}
                    onChange={(e) => setPeriodGoal(e.target.value)}
                    className="min-w-0 flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold whitespace-nowrap"
                  >
                    {t.add}
                  </button>
                </div>
              </form>
            )}
            <div className="divide-y divide-slate-200 dark:divide-slate-700">
              {periodTemplates.map((p) => (
                <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="min-w-0">
                    <p className="font-medium">{p.name}</p>
                    <p className="text-xs text-slate-500">
                      {new Date(p.startDate).toLocaleDateString()} -{' '}
                      {new Date(p.endDate).toLocaleDateString()}
                    </p>
                  </div>
                  {canAdminister && (
                    <button
                      type="button"
                      onClick={() => deleteSchoolPeriodTemplate(schoolId, p.id)}
                      className="p-1.5 text-red-500"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 space-y-4">
            <h3 className="font-bold flex items-center gap-2">
              <BookOpen size={18} />
              {t.subjects}
            </h3>
            {canAdminister && (
              <form onSubmit={handleCreateSubject} className="space-y-3">
                <input
                  type="text"
                  placeholder={t.subjectNamePlaceholder}
                  value={subjectName}
                  onChange={(e) => setSubjectName(e.target.value)}
                  required
                  className="w-full p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                />
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    inputMode="decimal"
                    value={subjectCoef}
                    onChange={(e) => setSubjectCoef(e.target.value)}
                    placeholder={t.coefficient}
                    className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                  />
                  <input
                    type="text"
                    inputMode="decimal"
                    value={subjectGoal}
                    onChange={(e) => setSubjectGoal(e.target.value)}
                    placeholder={t.goal}
                    className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
                  />
                  <div className="flex items-center gap-1.5">
                    <input
                      type="color"
                      value={subjectColor}
                      onChange={(e) => {
                        setSubjectColorManual(true);
                        setSubjectColor(e.target.value);
                      }}
                      className="h-9 flex-1 p-1 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setSubjectColorManual(true);
                        setSubjectColor(
                          pickUniqueRandomSubjectColor([
                            ...subjectTemplates.map((s) => s.color),
                            subjectColor,
                          ])
                        );
                      }}
                      title="Autre couleur unique"
                      aria-label="Autre couleur unique"
                      className="h-9 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-600 shrink-0"
                    >
                      <Shuffle size={14} />
                    </button>
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold"
                >
                  {t.add}
                </button>
              </form>
            )}
            <div className="divide-y divide-slate-200 dark:divide-slate-700">
              {subjectTemplates.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-sm">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className="w-3 h-3 rounded-sm inline-block shrink-0"
                      style={{ backgroundColor: s.color }}
                    />
                    <span className="font-medium break-words">{s.name}</span>
                    <span className="text-xs text-slate-500 font-mono">
                      coef {s.coefficient} · obj {s.goal}/20
                    </span>
                  </div>
                  {canAdminister && (
                    <button
                      type="button"
                      onClick={() => deleteSchoolSubjectTemplate(schoolId, s.id)}
                      className="p-1.5 text-red-500"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {subTab === 'team' && (
        <div className="space-y-6">
          {isSchoolAdmin && (
            <form
              onSubmit={handleAddStaffByEmail}
              className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row gap-3"
            >
              <select
                value={staffRole}
                onChange={(e) => setStaffRole(e.target.value as SchoolRole)}
                className="p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
              >
                <option value="teacher">{isFr ? 'Enseignant' : 'Teacher'}</option>
                <option value="staff">{isFr ? 'Vie scolaire / Staff' : 'Staff'}</option>
                <option value="school_admin">{isFr ? 'Administrateur' : 'Admin'}</option>
              </select>
              <input
                type="email"
                placeholder={t.requiredEmailPlaceholder || (isFr ? 'Adresse e-mail (obligatoire)' : 'Email address (required)')}
                value={staffEmail}
                onChange={(e) => setStaffEmail(e.target.value)}
                required
                className="min-w-0 flex-1 p-2.5 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
              />
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-semibold whitespace-nowrap hover:bg-blue-700 disabled:opacity-50"
              >
                {t.inviteStaffBtn}
              </button>
            </form>
          )}

          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl divide-y divide-slate-200 dark:divide-slate-700">
            <div className="p-4 font-bold tabular-nums">
              {isFr ? `Membres de l'équipe (${members.length})` : `Team members (${members.length})`}
            </div>
            {members.map((m) => {
              const isSelf = m.uid === user.uid;
              return (
                <div
                  key={m.uid}
                  className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm"
                >
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
                      <span>{m.displayName}</span>
                      {isSelf && (
                        <span className="text-xs font-normal text-slate-400">
                          ({isFr ? 'Vous' : 'You'})
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {m.role === 'school_admin'
                        ? isFr
                          ? 'Administrateur'
                          : 'Admin'
                        : m.role === 'staff'
                          ? isFr
                            ? 'Vie scolaire / Staff'
                            : 'Staff'
                          : isFr
                            ? 'Enseignant'
                            : 'Teacher'}{' '}
                      ·{' '}
                      <span
                        className={
                          m.status === 'active'
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-amber-700 dark:text-amber-400 font-medium'
                        }
                      >
                        {m.status === 'active'
                          ? t.statusActive
                          : isFr
                            ? 'Suspendu'
                            : 'Suspended'}
                      </span>
                    </p>
                  </div>

                  {isSchoolAdmin && !isSelf && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <select
                        value={m.role}
                        disabled={busy}
                        onChange={(e) =>
                          void handleChangeTeamMemberRole(m, e.target.value as SchoolRole)
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 font-medium"
                      >
                        <option value="teacher">{isFr ? 'Enseignant' : 'Teacher'}</option>
                        <option value="staff">{isFr ? 'Vie scolaire / Staff' : 'Staff'}</option>
                        <option value="school_admin">{isFr ? 'Administrateur' : 'Admin'}</option>
                      </select>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleTeamMemberStatus(m)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300 font-semibold hover:bg-amber-50 dark:hover:bg-amber-900/20 disabled:opacity-50"
                      >
                        <ShieldAlert size={12} />
                        {m.status === 'active'
                          ? isFr
                            ? 'Suspendre'
                            : 'Suspend'
                          : isFr
                            ? 'Réactiver'
                            : 'Reactivate'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRemoveTeamMember(m)}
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
          </div>

          <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-slate-100">
                <Clock size={18} className="text-indigo-600 dark:text-indigo-400" />
                <span>{t.inviteManagement?.title || (isFr ? 'Accès en attente de première connexion' : 'Pending first-login access')}</span>
                <span className="text-xs font-medium text-slate-500 tabular-nums">({pendingGrants.length})</span>
              </div>
              <div className="relative w-full sm:w-64">
                <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  value={grantSearch}
                  onChange={(e) => setGrantSearch(e.target.value)}
                  placeholder={t.inviteManagement?.searchPlaceholder || (isFr ? 'Rechercher par e-mail...' : 'Search by email...')}
                  className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              {(['all', 'pending', 'activated', 'revoked'] as const).map((statusKey) => (
                <button
                  key={statusKey}
                  type="button"
                  onClick={() => setGrantFilter(statusKey)}
                  className={`px-3 py-1 rounded-lg border font-semibold transition-colors ${
                    grantFilter === statusKey
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300'
                      : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700/60'
                  }`}
                >
                  {statusKey === 'all'
                    ? t.inviteManagement?.filterAll || (isFr ? 'Tous' : 'All')
                    : statusKey === 'pending'
                      ? t.inviteManagement?.filterPending || (isFr ? 'En attente' : 'Pending')
                      : statusKey === 'activated'
                        ? t.inviteManagement?.filterClaimed || (isFr ? 'Activés' : 'Activated')
                        : t.inviteManagement?.filterRevoked || (isFr ? 'Révoqués' : 'Revoked')}
                </button>
              ))}
            </div>

            {filteredGrants.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                {t.inviteManagement?.noInvitationsMatch || (isFr ? 'Aucun accès en attente.' : 'No pending access entries.')}
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-700/70 rounded-lg border border-slate-200 dark:border-slate-700">
                {filteredGrants.map((grant) => (
                  <div
                    key={grant.id}
                    className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 break-all">
                          {grant.targetEmail}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-medium text-slate-700 dark:text-slate-300">
                          {grant.profileLabel || grant.roleToGrant}
                        </span>
                      </div>
                      <p className="text-slate-500 dark:text-slate-400">
                        {grant.targetType === 'school_staff'
                          ? isFr
                            ? 'Équipe établissement'
                            : 'School team'
                          : grant.targetType === 'school_parent'
                            ? isFr
                              ? 'Parent affilié'
                              : 'Affiliated parent'
                            : isFr
                              ? 'Compte élève'
                              : 'Student account'}{' '}
                        ·{' '}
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
                      </p>
                    </div>
                    {canAdminister && grant.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleRevokePendingGrant(grant)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 font-semibold hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-50 self-start sm:self-auto"
                      >
                        <Trash2 size={12} />
                        {t.revokeBtn}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default SchoolWorkspace;
