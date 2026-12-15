import React, { useEffect, useMemo, useState } from 'react';
import {
  AcademicRegulationRecord,
  EvaluationType,
  ExamAttendanceStatus,
  ExamCalculationMethod,
  ExamSession,
  ExamSessionType,
  ExamStatus,
  Grade,
  Language,
  PedagogicalMode,
  Period,
  RetakeRule,
  Subject,
  SubjectComponent,
  TeachingUnit,
} from '../types';
import {
  Award,
  Bell,
  Calendar as CalendarIcon,
  CalendarDays,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit,
  GraduationCap,
  List,
  MapPin,
  Plus,
  RotateCcw,
  Settings2,
  Sliders,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import {
  computeRequiredExamScore,
  computeTeachingUnitSummary,
  computeUniversityEcueAverage,
} from '../src/domain/academicEngine';

interface ExamsTabProps {
  subjects: Subject[];
  subjectComponents?: SubjectComponent[];
  grades: Grade[];
  periods: Period[];
  activePeriodId: string | null;
  examSessions: ExamSession[];
  teachingUnits: TeachingUnit[];
  regulation: AcademicRegulationRecord | null;
  onAddExam: (
    exam: Omit<
      ExamSession,
      'id' | 'createdBy' | 'ownerId' | 'studentId' | 'createdAt' | 'updatedAt'
    >
  ) => Promise<string | void>;
  onUpdateExam: (exam: ExamSession) => Promise<void>;
  onDeleteExam: (examId: string) => Promise<void>;
  onPublishExamResult: (params: {
    exam: ExamSession;
    score: number | null;
    bonus?: number | null;
    attendanceStatus: ExamAttendanceStatus;
    comment?: string;
  }) => Promise<void>;
  onAddTeachingUnit: (
    ue: Omit<TeachingUnit, 'id' | 'createdBy' | 'ownerId' | 'studentId' | 'createdAt' | 'updatedAt'>
  ) => Promise<string | void>;
  onDeleteTeachingUnit: (ueId: string) => Promise<void>;
  onSaveRegulation: (
    reg: Omit<
      AcademicRegulationRecord,
      'id' | 'scopeType' | 'scopeId' | 'updatedBy' | 'updatedAt'
    >
  ) => Promise<void>;
  isReadOnly?: boolean;
  schoolId?: string | null;
  language: Language;
  t: any;
}

type ExamSubView = 'list' | 'week' | 'month' | 'completed';

const EXAM_EVAL_TYPES: EvaluationType[] = [
  'Midterm',
  'Final',
  'Practical',
  'Oral',
  'Retake',
  'ContinuousControl',
  'Lab',
  'Custom',
];

const EXAM_TYPE_LABELS: Record<string, { fr: string; en: string }> = {
  Midterm: { fr: 'Partiel', en: 'Midterm' },
  Final: { fr: 'Examen final', en: 'Final Exam' },
  Practical: { fr: 'Épreuve pratique', en: 'Practical Exam' },
  Oral: { fr: 'Oral', en: 'Oral Exam' },
  Retake: { fr: 'Rattrapage', en: 'Retake Exam' },
  ContinuousControl: { fr: 'Contrôle continu', en: 'Continuous Control' },
  Lab: { fr: 'TP noté', en: 'Graded Lab' },
  Custom: { fr: 'Personnalisé', en: 'Custom' },
};

const ATTENDANCE_LABELS: Record<ExamAttendanceStatus, { fr: string; en: string; tone: string }> = {
  present: {
    fr: 'Présent',
    en: 'Present',
    tone: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300',
  },
  absent_justified: {
    fr: 'Absence justifiée',
    en: 'Justified Absence',
    tone: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300',
  },
  absent_unjustified: {
    fr: 'Absence injustifiée',
    en: 'Unjustified Absence',
    tone: 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300',
  },
  pending_result: {
    fr: 'En attente de résultat',
    en: 'Pending Result',
    tone: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300',
  },
};

function getDaysUntil(dateStr: string, startTime?: string): number {
  const target = new Date(`${dateStr}T${startTime || '09:00'}`);
  if (isNaN(target.getTime())) return 999;
  const now = new Date();
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function addDaysIso(baseDate: Date, offset: number): string {
  const d = new Date(baseDate);
  d.setDate(d.getDate() + offset);
  return d.toISOString().split('T')[0];
}

const ExamsTab: React.FC<ExamsTabProps> = ({
  subjects,
  subjectComponents = [],
  grades,
  periods,
  activePeriodId,
  examSessions,
  teachingUnits,
  regulation,
  onAddExam,
  onUpdateExam,
  onDeleteExam,
  onPublishExamResult,
  onAddTeachingUnit,
  onDeleteTeachingUnit,
  onSaveRegulation,
  isReadOnly = false,
  schoolId = null,
  language,
}) => {
  const isFr = language === 'fr';
  const [subView, setSubView] = useState<ExamSubView>('list');
  const [isExamFormOpen, setIsExamFormOpen] = useState(false);
  const [editingExam, setEditingExam] = useState<ExamSession | null>(null);
  const [isRegulationModalOpen, setIsRegulationModalOpen] = useState(false);
  const [publishingExam, setPublishingExam] = useState<ExamSession | null>(null);

  // Week/Month cursor dates
  const [cursorDate, setCursorDate] = useState(() => new Date());

  useEffect(() => {
    if (!isExamFormOpen && !publishingExam && !isRegulationModalOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsExamFormOpen(false);
        setPublishingExam(null);
        setIsRegulationModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isExamFormOpen, publishingExam, isRegulationModalOpen]);

  // Exam Form state
  const [title, setTitle] = useState('');
  const [examType, setExamType] = useState<EvaluationType>('Midterm');
  const [customTypeLabel, setCustomTypeLabel] = useState('');
  const [description, setDescription] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [componentId, setComponentId] = useState('');
  const [teachingUnitId, setTeachingUnitId] = useState('');
  const [periodId, setPeriodId] = useState(activePeriodId || '');
  const [date, setDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [startTime, setStartTime] = useState('09:00');
  const [endTime, setEndTime] = useState('11:00');
  const [durationMinutes, setDurationMinutes] = useState('120');
  const [room, setRoom] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [maxGrade, setMaxGrade] = useState('20');
  const [coefficient, setCoefficient] = useState('1');
  const [finalWeightPercent, setFinalWeightPercent] = useState('60');
  const [targetScore, setTargetScore] = useState('12');
  const [sessionType, setSessionType] = useState<ExamSessionType>('normal');
  const [reminderMinutesBefore, setReminderMinutesBefore] = useState('1440');
  const [originalExamId, setOriginalExamId] = useState<string | null>(null);
  const [examFormBusy, setExamFormBusy] = useState(false);

  // Result publish state
  const [pubScore, setPubScore] = useState('');
  const [pubBonus, setPubBonus] = useState('');
  const [pubAttendance, setPubAttendance] = useState<ExamAttendanceStatus>('present');
  const [pubComment, setPubComment] = useState('');
  const [pubBusy, setPubBusy] = useState(false);

  // Target Score Simulator state
  const [simSubjectId, setSimSubjectId] = useState('');
  const [simManualCc, setSimManualCc] = useState('');
  const [simCcWeight, setSimCcWeight] = useState(
    String(regulation?.defaultCcWeightPercent ?? 40)
  );
  const [simTerminalWeight, setSimTerminalWeight] = useState(
    String(regulation?.defaultTerminalWeightPercent ?? 60)
  );
  const [simTarget, setSimTarget] = useState('12');
  const [simMaxGrade, setSimMaxGrade] = useState('20');

  // Regulation + UE Drawer State
  const [regMode, setRegMode] = useState<PedagogicalMode>(
    regulation?.pedagogicalMode || 'mixed'
  );
  const [regCalcMethod, setRegCalcMethod] = useState<ExamCalculationMethod>(
    regulation?.defaultCalculationMethod || 'cc_plus_terminal'
  );
  const [regCcWeight, setRegCcWeight] = useState(
    String(regulation?.defaultCcWeightPercent ?? 40)
  );
  const [regTermWeight, setRegTermWeight] = useState(
    String(regulation?.defaultTerminalWeightPercent ?? 60)
  );
  const [regPassThreshold, setRegPassThreshold] = useState(
    String(regulation?.defaultValidationThreshold ?? 10)
  );
  const [regElimThreshold, setRegElimThreshold] = useState(
    regulation?.defaultEliminatoryThreshold != null
      ? String(regulation.defaultEliminatoryThreshold)
      : ''
  );
  const [regCompensation, setRegCompensation] = useState(
    regulation?.compensationEnabled ?? true
  );
  const [regRetakeRule, setRegRetakeRule] = useState<RetakeRule>(
    regulation?.defaultRetakeRule || 'keep_best'
  );
  const [regAbsenceZero, setRegAbsenceZero] = useState(
    regulation?.countUnjustifiedAbsenceAsZero ?? false
  );
  const [ueName, setUeName] = useState('');
  const [ueCode, setUeCode] = useState('');
  const [ueCredits, setUeCredits] = useState('6');
  const [ueCoef, setUeCoef] = useState('1');
  const [ueSelectedSubjects, setUeSelectedSubjects] = useState<string[]>([]);

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);
  const gradeMap = useMemo(() => new Map(grades.map((g) => [g.id, g])), [grades]);

  const ecueEvaluations = useMemo(() => {
    const periodGrades = activePeriodId
      ? grades.filter((g) => g.periodId === activePeriodId)
      : grades;
    const periodExams = activePeriodId
      ? examSessions.filter((ex) => ex.periodId === activePeriodId)
      : examSessions;

    return subjects.map((subj) =>
      computeUniversityEcueAverage(subj, periodGrades, periodExams, regulation, subjectComponents)
    );
  }, [subjects, grades, examSessions, activePeriodId, regulation, subjectComponents]);

  const ueSummaries = useMemo(() => {
    return teachingUnits
      .filter((ue) => !activePeriodId || ue.periodId === activePeriodId)
      .map((ue) =>
        computeTeachingUnitSummary(ue, subjects, grades, examSessions, subjectComponents, regulation)
      );
  }, [teachingUnits, activePeriodId, subjects, grades, examSessions, subjectComponents, regulation]);

  const upcomingExams = useMemo(() => {
    return [...examSessions]
      .filter(
        (ex) =>
          ex.status !== 'COMPLETED' &&
          ex.status !== 'GRADE_PUBLISHED' &&
          ex.status !== 'CANCELLED'
      )
      .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`));
  }, [examSessions]);

  const completedExams = useMemo(() => {
    return [...examSessions]
      .filter(
        (ex) =>
          ex.status === 'COMPLETED' ||
          ex.status === 'GRADE_PUBLISHED' ||
          ex.status === 'RESULT_PENDING'
      )
      .sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`));
  }, [examSessions]);

  const openScheduleModal = (preset?: { retakeFrom?: ExamSession }) => {
    if (preset?.retakeFrom) {
      const orig = preset.retakeFrom;
      setEditingExam(null);
      setTitle(
        isFr ? `Rattrapage — ${orig.title}` : `Retake — ${orig.title}`
      );
      setExamType('Retake');
      setCustomTypeLabel('');
      setDescription(orig.description || '');
      setSubjectId(orig.subjectId);
      setComponentId(orig.componentId || '');
      setTeachingUnitId(orig.teachingUnitId || '');
      setPeriodId(orig.periodId);
      setDate(new Date().toISOString().split('T')[0]);
      setStartTime('09:00');
      setEndTime('11:00');
      setDurationMinutes(String(orig.durationMinutes || 120));
      setRoom(orig.room || '');
      setMaxGrade(String(orig.maxGrade || 20));
      setCoefficient(String(orig.coefficient || 1));
      setFinalWeightPercent(
        orig.finalWeightPercent != null ? String(orig.finalWeightPercent) : '60'
      );
      setTargetScore(orig.targetScore != null ? String(orig.targetScore) : '10');
      setSessionType('retake');
      setOriginalExamId(orig.id);
    } else {
      setEditingExam(null);
      setTitle('');
      setExamType('Midterm');
      setCustomTypeLabel('');
      setDescription('');
      setSubjectId(subjects[0]?.id || '');
      setComponentId('');
      setTeachingUnitId('');
      setPeriodId(activePeriodId || periods[0]?.id || '');
      setDate(new Date().toISOString().split('T')[0]);
      setStartTime('09:00');
      setEndTime('11:00');
      setDurationMinutes('120');
      setRoom('');
      setAdditionalInfo('');
      setMaxGrade('20');
      setCoefficient('1');
      setFinalWeightPercent('60');
      setTargetScore('12');
      setSessionType('normal');
      setOriginalExamId(null);
    }
    setIsExamFormOpen(true);
  };

  const openEditModal = (ex: ExamSession) => {
    setEditingExam(ex);
    setTitle(ex.title);
    setExamType(ex.examType);
    setCustomTypeLabel(ex.customTypeLabel || '');
    setDescription(ex.description || '');
    setSubjectId(ex.subjectId);
    setComponentId(ex.componentId || '');
    setTeachingUnitId(ex.teachingUnitId || '');
    setPeriodId(ex.periodId);
    setDate(ex.date);
    setStartTime(ex.startTime);
    setEndTime(ex.endTime || '');
    setDurationMinutes(ex.durationMinutes != null ? String(ex.durationMinutes) : '');
    setRoom(ex.room || '');
    setAdditionalInfo(ex.additionalInfo || '');
    setMaxGrade(String(ex.maxGrade));
    setCoefficient(String(ex.coefficient));
    setFinalWeightPercent(
      ex.finalWeightPercent != null ? String(ex.finalWeightPercent) : '60'
    );
    setTargetScore(ex.targetScore != null ? String(ex.targetScore) : '');
    setSessionType(ex.sessionType);
    setReminderMinutesBefore(
      ex.reminderMinutesBefore != null ? String(ex.reminderMinutesBefore) : '1440'
    );
    setOriginalExamId(ex.originalExamId || null);
    setIsExamFormOpen(true);
  };

  const handleExamSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !subjectId || !periodId) return;
    setExamFormBusy(true);
    try {
      const dur = parseInt(durationMinutes, 10);
      const maxG = parseFloat(maxGrade.replace(',', '.')) || 20;
      const coef = parseFloat(coefficient.replace(',', '.')) || 1;
      const fWeight = parseFloat(finalWeightPercent.replace(',', '.'));
      const targ = parseFloat(targetScore.replace(',', '.'));
      const rem = parseInt(reminderMinutesBefore, 10);

      const payload = {
        title: title.trim(),
        examType,
        customTypeLabel: examType === 'Custom' ? customTypeLabel.trim() || null : null,
        description: description.trim() || null,
        subjectId,
        componentId: componentId || null,
        teachingUnitId: teachingUnitId || null,
        periodId,
        academicYearId: null,
        schoolId: schoolId || null,
        date,
        startTime,
        endTime: endTime || null,
        durationMinutes: !isNaN(dur) ? dur : null,
        room: room.trim() || null,
        additionalInfo: additionalInfo.trim() || null,
        maxGrade: maxG,
        gradingScaleLabel: `/${maxG}`,
        coefficient: coef,
        finalWeightPercent: !isNaN(fWeight) ? fWeight : null,
        targetScore: !isNaN(targ) ? targ : null,
        sessionType,
        status: (editingExam?.status || 'UPCOMING') as ExamStatus,
        attendanceStatus: (editingExam?.attendanceStatus || 'pending_result') as ExamAttendanceStatus,
        linkedGradeId: editingExam?.linkedGradeId || null,
        originalExamId: originalExamId || null,
        reminderMinutesBefore: !isNaN(rem) ? rem : null,
        publishedAt: editingExam?.publishedAt || null,
      };

      if (editingExam) {
        await onUpdateExam({ ...editingExam, ...payload });
      } else {
        await onAddExam(payload);
      }
      setIsExamFormOpen(false);
    } finally {
      setExamFormBusy(false);
    }
  };

  const openPublishModal = (ex: ExamSession) => {
    setPublishingExam(ex);
    const linked = ex.linkedGradeId ? gradeMap.get(ex.linkedGradeId) : undefined;
    setPubScore(linked && typeof linked.grade === 'number' ? String(linked.grade) : '');
    setPubBonus(linked && typeof linked.bonus === 'number' ? String(linked.bonus) : '');
    setPubAttendance(ex.attendanceStatus || 'present');
    setPubComment(linked?.comment || '');
  };

  const handlePublishSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publishingExam) return;
    setPubBusy(true);
    try {
      const scoreVal = parseFloat(pubScore.replace(',', '.'));
      const bonusVal = parseFloat(pubBonus.replace(',', '.'));
      await onPublishExamResult({
        exam: publishingExam,
        score:
          pubAttendance === 'present' && !isNaN(scoreVal)
            ? Math.min(Math.max(0, scoreVal), publishingExam.maxGrade)
            : null,
        bonus: !isNaN(bonusVal) && bonusVal > 0 ? bonusVal : null,
        attendanceStatus: pubAttendance,
        comment: pubComment.trim() || undefined,
      });
      setPublishingExam(null);
    } finally {
      setPubBusy(false);
    }
  };

  const handleSaveRegulationSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parseDec = (s: string) => parseFloat(s.replace(',', '.'));
    const elim = parseDec(regElimThreshold);
    const ccW = parseDec(regCcWeight);
    const termW = parseDec(regTermWeight);
    const passT = parseDec(regPassThreshold);
    await onSaveRegulation({
      pedagogicalMode: regMode,
      defaultCalculationMethod: regCalcMethod,
      defaultCcWeightPercent: !isNaN(ccW) ? ccW : 40,
      defaultTerminalWeightPercent: !isNaN(termW) ? termW : 60,
      defaultValidationThreshold: !isNaN(passT) ? passT : 10,
      defaultEliminatoryThreshold: !isNaN(elim) ? elim : null,
      compensationEnabled: regCompensation,
      defaultRetakeRule: regRetakeRule,
      countUnjustifiedAbsenceAsZero: regAbsenceZero,
    });
    setIsRegulationModalOpen(false);
  };

  const handleCreateUe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ueName.trim() || !(activePeriodId || periods[0]?.id)) return;
    await onAddTeachingUnit({
      name: ueName.trim(),
      code: ueCode.trim() || undefined,
      periodId: activePeriodId || periods[0].id,
      credits: Number(ueCredits) || 6,
      coefficient: Number(ueCoef) || 1,
      compensationEnabled: regCompensation,
      validationThreshold: Number(regPassThreshold) || 10,
      eliminatoryThreshold: regElimThreshold ? Number(regElimThreshold) : null,
      ecueSubjectIds: ueSelectedSubjects,
    });
    setUeName('');
    setUeCode('');
    setUeSelectedSubjects([]);
  };

  // Interactive Simulator computation
  const simResult = useMemo(() => {
    const chosenEcue = simSubjectId
      ? ecueEvaluations.find((e) => e.subject.id === simSubjectId)
      : undefined;
    const manualCcNum = parseFloat(simManualCc.replace(',', '.'));
    const ccAvg = !isNaN(manualCcNum)
      ? manualCcNum
      : chosenEcue?.ccAverage ?? null;

    return {
      ccUsed: ccAvg,
      ...computeRequiredExamScore({
        currentCcAverage: ccAvg,
        ccWeightPercent: Number(simCcWeight) || 0,
        terminalWeightPercent: Number(simTerminalWeight) || 100,
        targetScore: parseFloat(simTarget.replace(',', '.')) || 10,
        maxGrade: parseFloat(simMaxGrade.replace(',', '.')) || 20,
      }),
    };
  }, [
    simSubjectId,
    ecueEvaluations,
    simManualCc,
    simCcWeight,
    simTerminalWeight,
    simTarget,
    simMaxGrade,
  ]);

  // Week grid computation
  const weekDays = useMemo(() => {
    const d = new Date(cursorDate);
    const day = d.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(d);
    monday.setDate(d.getDate() + diffToMonday);
    return Array.from({ length: 7 }, (_, i) => addDaysIso(monday, i));
  }, [cursorDate]);

  // Month grid computation
  const monthDays = useMemo(() => {
    const year = cursorDate.getFullYear();
    const month = cursorDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);
    const startOffset = firstDay.getDay() === 0 ? 6 : firstDay.getDay() - 1;
    const cells: Array<{ iso: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < startOffset; i++) cells.push({ iso: null, dayNum: null });
    for (let day = 1; day <= lastDay.getDate(); day++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ iso, dayNum: day });
    }
    return cells;
  }, [cursorDate]);

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Award className="text-indigo-600 dark:text-indigo-400" size={22} />
              PARTIELS ET EXAMENS
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isFr
                ? 'Calendrier des épreuves, simulateur de note cible, rattrapages et suivi LMD (UE / ECUE).'
                : 'Exam scheduling, target score simulator, retake rules, and LMD credits tracking.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isReadOnly && (
              <>
                <button
                  type="button"
                  onClick={() => setIsRegulationModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-700"
                >
                  <Settings2 size={15} />
                  {isFr ? 'UE & Règlement LMD' : 'UE & Academic Rules'}
                </button>
                <button
                  type="button"
                  onClick={() => openScheduleModal()}
                  disabled={subjects.length === 0 || periods.length === 0}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs sm:text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus size={16} />
                  {isFr ? 'Planifier un examen' : 'Schedule Exam'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* View Selector Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 mt-5 p-1 rounded-lg bg-slate-100 dark:bg-slate-900/60 w-full sm:w-fit max-w-full overflow-x-auto">
          {(
            [
              { id: 'list', label: isFr ? 'Liste' : 'List', icon: List },
              { id: 'week', label: isFr ? 'Semaine' : 'Week', icon: CalendarDays },
              { id: 'month', label: isFr ? 'Mois' : 'Month', icon: CalendarIcon },
              {
                id: 'completed',
                label: isFr ? 'Examens terminés' : 'Completed Exams',
                icon: CheckCircle2,
              },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubView(id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                subView === id
                  ? 'bg-white dark:bg-slate-800 shadow text-indigo-600 dark:text-indigo-400'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-slate-800/60'
              }`}
            >
              <Icon size={14} />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Grid: Exams View + Simulator Sidebar */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          {/* Sub-view: Liste */}
          {subView === 'list' && (
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md space-y-3">
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                {isFr ? 'Épreuves à venir et planifiées' : 'Upcoming & Planned Exams'} (
                {upcomingExams.length})
              </h3>
              {upcomingExams.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  {isFr
                    ? 'Aucun examen planifié pour le moment.'
                    : 'No upcoming exams scheduled.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {upcomingExams.map((ex) => {
                    const subj = subjectMap.get(ex.subjectId);
                    const daysLeft = getDaysUntil(ex.date, ex.startTime);
                    const ecueInfo = ecueEvaluations.find((e) => e.subject.id === ex.subjectId);
                    const reqScore =
                      ex.targetScore != null
                        ? computeRequiredExamScore({
                            currentCcAverage: ecueInfo?.ccAverage ?? null,
                            ccWeightPercent: 100 - (ex.finalWeightPercent ?? 60),
                            terminalWeightPercent: ex.finalWeightPercent ?? 60,
                            targetScore: ex.targetScore,
                            maxGrade: ex.maxGrade,
                          })
                        : null;

                    return (
                      <div
                        key={ex.id}
                        className="p-4 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                      >
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="w-2.5 h-2.5 rounded-full shrink-0"
                              style={{ backgroundColor: subj?.color || '#4f46e5' }}
                            />
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {ex.title}
                            </span>
                            <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-indigo-100 text-indigo-800 dark:bg-indigo-900/50 dark:text-indigo-300">
                              {ex.examType === 'Custom' && ex.customTypeLabel
                                ? ex.customTypeLabel
                                : isFr
                                  ? EXAM_TYPE_LABELS[ex.examType]?.fr || ex.examType
                                  : EXAM_TYPE_LABELS[ex.examType]?.en || ex.examType}
                            </span>
                            {ex.sessionType === 'retake' && (
                              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300">
                                {isFr ? 'Rattrapage' : 'Retake'}
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 text-[11px] font-bold rounded tabular-nums ${
                                daysLeft <= 3
                                  ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                                  : 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300'
                              }`}
                            >
                              {daysLeft < 0
                                ? isFr
                                  ? 'Passé (résultat en attente)'
                                  : 'Past (awaiting result)'
                                : daysLeft === 0
                                  ? isFr
                                    ? 'Aujourd’hui'
                                    : 'Today'
                                  : `J-${daysLeft}`}
                            </span>
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-4 gap-y-1">
                            <span className="font-medium text-slate-700 dark:text-slate-200">
                              {subj?.name || 'Matière'}
                            </span>
                            <span className="inline-flex items-center gap-1">
                              <Clock size={12} />
                              {new Date(ex.date).toLocaleDateString()} · {ex.startTime}
                              {ex.endTime ? `–${ex.endTime}` : ''}
                            </span>
                            {ex.room && (
                              <span className="inline-flex items-center gap-1">
                                <MapPin size={12} />
                                {ex.room}
                              </span>
                            )}
                            {ex.reminderMinutesBefore && (
                              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                                <Bell size={12} />
                                {ex.reminderMinutesBefore >= 1440
                                  ? `${Math.round(ex.reminderMinutesBefore / 1440)}j`
                                  : `${ex.reminderMinutesBefore}min`}
                              </span>
                            )}
                          </div>
                          {reqScore && (
                            <p className="text-xs font-medium text-slate-700 dark:text-slate-300 tabular-nums">
                              <Target size={12} className="inline mr-1 text-indigo-500" />
                              {isFr ? 'Objectif' : 'Target'} {ex.targetScore}/20 →{' '}
                              {reqScore.status === 'achieved'
                                ? isFr
                                  ? 'Objectif déjà atteint via le CC'
                                  : 'Target already secured by CC'
                                : reqScore.status === 'impossible'
                                  ? isFr
                                    ? `Impossible (max théorique ${reqScore.maxPossibleAverage20.toFixed(2)}/20)`
                                    : `Impossible (max ${reqScore.maxPossibleAverage20.toFixed(2)}/20)`
                                  : isFr
                                    ? `Note minimale requise : ${reqScore.requiredOnScale.toFixed(2)}/${ex.maxGrade}`
                                    : `Min score needed: ${reqScore.requiredOnScale.toFixed(2)}/${ex.maxGrade}`}
                            </p>
                          )}
                        </div>

                        {!isReadOnly && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => openPublishModal(ex)}
                              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                            >
                              {isFr ? 'Saisir résultat' : 'Enter Result'}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(ex)}
                              className="p-2 text-blue-500 hover:text-blue-700"
                              aria-label={isFr ? 'Modifier' : 'Edit'}
                            >
                              <Edit size={16} />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteExam(ex.id)}
                              className="p-2 text-red-500 hover:text-red-700"
                              aria-label={isFr ? 'Supprimer' : 'Delete'}
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Sub-view: Semaine */}
          {subView === 'week' && (
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base">
                  {isFr ? 'Vue Semaine' : 'Weekly Calendar'}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCursorDate(
                        (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7)
                      )
                    }
                    className="p-1.5 rounded border dark:border-slate-700"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCursorDate(new Date())}
                    className="px-2.5 py-1 text-xs font-semibold rounded border dark:border-slate-700"
                  >
                    {isFr ? 'Aujourd’hui' : 'Today'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCursorDate(
                        (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 7)
                      )
                    }
                    className="p-1.5 rounded border dark:border-slate-700"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-7 gap-2">
                {weekDays.map((iso) => {
                  const dayExams = examSessions.filter((ex) => ex.date === iso);
                  return (
                    <div
                      key={iso}
                      className="p-2.5 rounded-lg border dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 min-h-[120px] space-y-2"
                    >
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-300 border-b dark:border-slate-700 pb-1">
                        {new Date(iso).toLocaleDateString(isFr ? 'fr-FR' : 'en-US', {
                          weekday: 'short',
                          day: '2-digit',
                          month: '2-digit',
                        })}
                      </p>
                      {dayExams.map((ex) => (
                        <div
                          key={ex.id}
                          className="p-1.5 rounded bg-indigo-100 dark:bg-indigo-900/40 text-[11px] space-y-0.5"
                        >
                          <p className="font-bold text-indigo-900 dark:text-indigo-200 truncate">
                            {ex.title}
                          </p>
                          <p className="text-indigo-700 dark:text-indigo-300">
                            {ex.startTime} {ex.room ? `· ${ex.room}` : ''}
                          </p>
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Sub-view: Mois */}
          {subView === 'month' && (
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-base capitalize">
                  {cursorDate.toLocaleDateString(isFr ? 'fr-FR' : 'en-US', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setCursorDate((d) => new Date(d.getFullYear(), d.getMonth() - 1, 1))
                    }
                    className="p-1.5 rounded border dark:border-slate-700"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setCursorDate((d) => new Date(d.getFullYear(), d.getMonth() + 1, 1))
                    }
                    className="p-1.5 rounded border dark:border-slate-700"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto -mx-1 px-1 pb-1">
                <div className="min-w-[540px] space-y-1.5">
                  <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-semibold text-slate-500">
                    {(isFr
                      ? ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim']
                      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
                    ).map((d) => (
                      <div key={d} className="py-1">
                        {d}
                      </div>
                    ))}
                  </div>
                  <div className="grid grid-cols-7 gap-1.5">
                    {monthDays.map((cell, idx) => {
                      const dayExams = cell.iso
                        ? examSessions.filter((ex) => ex.date === cell.iso)
                        : [];
                      return (
                        <div
                          key={idx}
                          className={`min-h-[76px] p-1.5 rounded-lg border text-xs ${
                            cell.iso
                              ? 'border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/30'
                              : 'border-transparent'
                          }`}
                        >
                          {cell.dayNum && (
                            <>
                              <span className="font-bold text-slate-600 dark:text-slate-300">
                                {cell.dayNum}
                              </span>
                              <div className="mt-1 space-y-1">
                                {dayExams.map((ex) => (
                                  <div
                                    key={ex.id}
                                    className="px-1 py-0.5 rounded bg-indigo-600 text-white text-[10px] truncate"
                                    title={`${ex.startTime} — ${ex.title}`}
                                  >
                                    {ex.title}
                                  </div>
                                ))}
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Sub-view: Examens terminés */}
          {subView === 'completed' && (
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md space-y-3">
              <h3 className="font-bold text-base">
                {isFr ? 'Examens terminés & résultats publiés' : 'Completed Exams & Results'} (
                {completedExams.length})
              </h3>
              {completedExams.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
                  {isFr ? 'Aucun examen terminé.' : 'No completed exams yet.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {completedExams.map((ex) => {
                    const subj = subjectMap.get(ex.subjectId);
                    const linkedGrade = ex.linkedGradeId
                      ? gradeMap.get(ex.linkedGradeId)
                      : undefined;
                    const attMeta = ATTENDANCE_LABELS[ex.attendanceStatus];
                    return (
                      <div
                        key={ex.id}
                        className="p-4 rounded-xl border dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-bold text-slate-900 dark:text-slate-100">
                              {ex.title}
                            </span>
                            <span
                              className={`px-2 py-0.5 text-[11px] font-semibold rounded ${attMeta.tone}`}
                            >
                              {isFr ? attMeta.fr : attMeta.en}
                            </span>
                            {ex.sessionType === 'retake' && (
                              <span className="px-2 py-0.5 text-[11px] font-semibold rounded bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300">
                                {isFr ? 'Rattrapage' : 'Retake'}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {subj?.name} · {new Date(ex.date).toLocaleDateString()}
                          </p>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right tabular-nums">
                            {linkedGrade && typeof linkedGrade.grade === 'number' ? (
                              <span className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                                {linkedGrade.grade}/{linkedGrade.maxGrade}
                              </span>
                            ) : (
                              <span className="text-xs font-semibold text-slate-500">
                                {isFr ? 'Non noté' : 'Ungraded'}
                              </span>
                            )}
                          </div>
                          {!isReadOnly && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => openPublishModal(ex)}
                                className="px-2.5 py-1.5 rounded-lg border dark:border-slate-600 text-xs font-semibold"
                              >
                                {isFr ? 'Corriger' : 'Update'}
                              </button>
                              {ex.sessionType !== 'retake' && (
                                <button
                                  type="button"
                                  onClick={() => openScheduleModal({ retakeFrom: ex })}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500 text-white text-xs font-semibold hover:bg-amber-600"
                                  title={
                                    isFr
                                      ? 'Planifier un rattrapage sans écraser la note initiale'
                                      : 'Schedule retake without overwriting initial score'
                                  }
                                >
                                  <RotateCcw size={13} />
                                  {isFr ? 'Rattrapage' : 'Retake'}
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* LMD UE / ECUE Summary Card */}
          {(ueSummaries.length > 0 || regulation?.pedagogicalMode !== 'school_classic') && (
            <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-bold text-base flex items-center gap-2">
                  <GraduationCap size={18} className="text-indigo-500" />
                  {isFr ? 'Suivi Universitaire LMD (UE & ECUE)' : 'University LMD Overview (UE & ECUE)'}
                </h3>
                <span className="text-xs text-slate-500 dark:text-slate-400">
                  {isFr ? 'Règle rattrapage' : 'Retake'}:{' '}
                  <strong>{regulation?.defaultRetakeRule || 'keep_best'}</strong>
                </span>
              </div>

              {ueSummaries.length > 0 && (
                <div className="space-y-3">
                  {ueSummaries.map((u) => (
                    <div
                      key={u.teachingUnit.id}
                      className="p-3.5 rounded-xl border dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-sm text-slate-900 dark:text-slate-100">
                            {u.teachingUnit.code ? `${u.teachingUnit.code} — ` : ''}
                            {u.teachingUnit.name}
                          </span>
                          <span className="ml-2 text-xs text-slate-500">
                            ({u.creditsAcquired}/{u.teachingUnit.credits} ECTS)
                          </span>
                        </div>
                        <div className="flex items-center gap-2 tabular-nums">
                          <span className="font-bold text-sm">
                            {u.average !== null ? `${u.average.toFixed(2)}/20` : '—'}
                          </span>
                          <span
                            className={`px-2 py-0.5 text-[11px] font-bold rounded ${
                              u.status === 'validated'
                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300'
                                : u.status === 'eliminatory'
                                  ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300'
                                  : u.status === 'compensable'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/50 dark:text-amber-300'
                                    : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-300'
                            }`}
                          >
                            {u.status}
                          </span>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => void onDeleteTeachingUnit(u.teachingUnit.id)}
                              className="p-1 text-red-500"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                      {u.ecues.length > 0 && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                          {u.ecues.map((ec) => (
                            <div
                              key={ec.subject.id}
                              className="px-2.5 py-1.5 rounded bg-white dark:bg-slate-800 border dark:border-slate-700 text-xs flex justify-between items-center"
                            >
                              <span className="font-medium truncate">{ec.subject.name}</span>
                              <span className="tabular-nums font-bold">
                                {ec.average !== null ? `${ec.average.toFixed(2)}/20` : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {ecueEvaluations.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead>
                      <tr className="border-b dark:border-slate-700 text-slate-500">
                        <th className="py-2 pr-2">{isFr ? 'Matière / ECUE' : 'Subject / ECUE'}</th>
                        <th className="py-2 px-2 text-right">CC</th>
                        <th className="py-2 px-2 text-right">{isFr ? 'Initial' : 'Initial'}</th>
                        <th className="py-2 px-2 text-right">{isFr ? 'Rattrapage' : 'Retake'}</th>
                        <th className="py-2 pl-2 text-right">{isFr ? 'Moy. Finale' : 'Final Avg'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y dark:divide-slate-700 tabular-nums">
                      {ecueEvaluations.map((ec) => (
                        <tr key={ec.subject.id}>
                          <td className="py-2 pr-2 font-medium">{ec.subject.name}</td>
                          <td className="py-2 px-2 text-right">
                            {ec.ccAverage !== null ? ec.ccAverage.toFixed(2) : '—'}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {ec.terminalInitial !== null ? ec.terminalInitial.toFixed(2) : '—'}
                          </td>
                          <td className="py-2 px-2 text-right">
                            {ec.terminalRetake !== null ? ec.terminalRetake.toFixed(2) : '—'}
                          </td>
                          <td className="py-2 pl-2 text-right font-bold">
                            {ec.average !== null ? `${ec.average.toFixed(2)}/20` : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Zone: Interactive Target Score Simulator */}
        <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md h-fit space-y-4">
          <div className="flex items-center gap-2">
            <Sliders className="text-indigo-600 dark:text-indigo-400" size={20} />
            <div>
              <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
                {isFr ? 'Simulateur de note minimale' : 'Target Exam Score Simulator'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isFr
                  ? 'Calculez le score requis au partiel pour atteindre votre objectif.'
                  : 'Compute the minimum exam score needed to hit your target.'}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold mb-1">
                {isFr ? 'Matière (optionnel)' : 'Subject (optional)'}
              </label>
              <select
                value={simSubjectId}
                onChange={(e) => setSimSubjectId(e.target.value)}
                className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
              >
                <option value="">
                  {isFr ? '— Saisie libre ci-dessous —' : '— Manual CC entry below —'}
                </option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Moyenne CC (/20)' : 'Current CC Avg (/20)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={simManualCc}
                  onChange={(e) => setSimManualCc(e.target.value)}
                  placeholder={
                    simResult.ccUsed != null ? simResult.ccUsed.toFixed(2) : 'Ex: 11.5'
                  }
                  className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Objectif final (/20)' : 'Target Avg (/20)'}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  value={simTarget}
                  onChange={(e) => setSimTarget(e.target.value)}
                  className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <div>
                <label className="block text-xs font-semibold mb-1">CC (%)</label>
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={simCcWeight}
                  onChange={(e) => setSimCcWeight(e.target.value)}
                  className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Examen (%)' : 'Exam (%)'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={simTerminalWeight}
                  onChange={(e) => setSimTerminalWeight(e.target.value)}
                  className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Barème' : 'Scale'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={simMaxGrade}
                  onChange={(e) => setSimMaxGrade(e.target.value)}
                  className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
            </div>
          </div>

          <div
            className={`p-4 rounded-xl border text-center space-y-1 tabular-nums ${
              simResult.status === 'achieved'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : simResult.status === 'impossible'
                  ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200'
                  : 'bg-indigo-50 dark:bg-indigo-950/30 border-indigo-200 dark:border-indigo-800 text-indigo-900 dark:text-indigo-200'
            }`}
          >
            <p className="text-xs font-semibold uppercase tracking-wide">
              {isFr ? 'Note minimale requise' : 'Minimum Score Required'}
            </p>
            {simResult.status === 'achieved' ? (
              <p className="text-lg font-extrabold">
                {isFr ? 'Objectif déjà atteint !' : 'Target Already Achieved!'}
              </p>
            ) : (
              <p className="text-3xl font-extrabold">
                {simResult.requiredOnScale.toFixed(2)}
                <span className="text-sm font-medium"> /{simMaxGrade}</span>
              </p>
            )}
            <p className="text-xs opacity-85">
              {simResult.status === 'impossible'
                ? isFr
                  ? `Impossible avec ${simResult.ccUsed?.toFixed(2) ?? '0'}/20 en CC (max atteignable : ${simResult.maxPossibleAverage20.toFixed(2)}/20)`
                  : `Mathematically impossible (max achievable: ${simResult.maxPossibleAverage20.toFixed(2)}/20)`
                : isFr
                  ? `Moyenne maximale possible avec 20/20 : ${simResult.maxPossibleAverage20.toFixed(2)}/20`
                  : `Max possible average with 20/20: ${simResult.maxPossibleAverage20.toFixed(2)}/20`}
            </p>
          </div>
        </div>
      </div>

      {/* Modal: Schedule / Edit Exam */}
      {isExamFormOpen && !isReadOnly && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setIsExamFormOpen(false)}
        >
          <form
            onSubmit={handleExamSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 shadow-2xl border dark:border-slate-700 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">
                {editingExam
                  ? isFr
                    ? 'Modifier l’examen'
                    : 'Edit Exam'
                  : isFr
                    ? 'Planifier un examen / partiel'
                    : 'Schedule Exam / Midterm'}
              </h3>
              <button
                type="button"
                onClick={() => setIsExamFormOpen(false)}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Titre de l’épreuve' : 'Exam Title'} *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={isFr ? 'Ex: Partiel d’Analyse 1' : 'E.g. Calculus Midterm'}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Matière' : 'Subject'} *
                </label>
                <select
                  required
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Type d’épreuve' : 'Exam Type'}
                </label>
                <select
                  value={examType}
                  onChange={(e) => setExamType(e.target.value as EvaluationType)}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                >
                  {EXAM_EVAL_TYPES.map((typeKey) => (
                    <option key={typeKey} value={typeKey}>
                      {isFr ? EXAM_TYPE_LABELS[typeKey].fr : EXAM_TYPE_LABELS[typeKey].en}
                    </option>
                  ))}
                </select>
              </div>

              {examType === 'Custom' && (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Libellé personnalisé' : 'Custom Label'}
                  </label>
                  <input
                    type="text"
                    value={customTypeLabel}
                    onChange={(e) => setCustomTypeLabel(e.target.value)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Période' : 'Period'} *
                </label>
                <select
                  required
                  value={periodId}
                  onChange={(e) => setPeriodId(e.target.value)}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                >
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Session' : 'Session'}
                </label>
                <select
                  value={sessionType}
                  onChange={(e) => setSessionType(e.target.value as ExamSessionType)}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                >
                  <option value="normal">{isFr ? 'Session normale' : 'Normal session'}</option>
                  <option value="retake">{isFr ? 'Rattrapage' : 'Retake'}</option>
                  <option value="second_session">{isFr ? '2e session' : 'Second session'}</option>
                  <option value="exceptional">{isFr ? 'Session exceptionnelle' : 'Exceptional'}</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Date *</label>
                <input
                  type="date"
                  required
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Début' : 'Start'}
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    onChange={(e) => setStartTime(e.target.value)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Fin' : 'End'}
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Salle / Lieu' : 'Room / Location'}
                </label>
                <input
                  type="text"
                  value={room}
                  onChange={(e) => setRoom(e.target.value)}
                  placeholder="Ex: Amphi B"
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Rappel avant examen' : 'Reminder'}
                </label>
                <select
                  value={reminderMinutesBefore}
                  onChange={(e) => setReminderMinutesBefore(e.target.value)}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                >
                  <option value="60">1 heure avant</option>
                  <option value="1440">24 heures avant</option>
                  <option value="4320">3 jours avant</option>
                  <option value="10080">7 jours avant</option>
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:col-span-2">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Barème' : 'Max Grade'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={maxGrade}
                    onChange={(e) => setMaxGrade(e.target.value)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Poids terminal (%)' : 'Final Weight (%)'}
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={finalWeightPercent}
                    onChange={(e) => setFinalWeightPercent(e.target.value)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Score cible (/20)' : 'Target (/20)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={targetScore}
                    onChange={(e) => setTargetScore(e.target.value)}
                    placeholder="Ex: 14,75"
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold mb-1">
                  {isFr ? 'Consignes / Chapitres' : 'Instructions / Notes'}
                </label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsExamFormOpen(false)}
                className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-semibold"
              >
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={examFormBusy}
                className="px-5 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {isFr ? 'Enregistrer' : 'Save Exam'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Publish Exam Result / Attendance */}
      {publishingExam && !isReadOnly && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setPublishingExam(null)}
        >
          <form
            onSubmit={handlePublishSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-5 shadow-2xl border dark:border-slate-700 space-y-4"
          >
            <h3 className="font-bold text-base">
              {isFr ? 'Résultat & présence — ' : 'Result & Attendance — '}
              {publishingExam.title}
            </h3>

            <div>
              <label className="block text-xs font-semibold mb-1">
                {isFr ? 'Statut de présence' : 'Attendance Status'}
              </label>
              <select
                value={pubAttendance}
                onChange={(e) => setPubAttendance(e.target.value as ExamAttendanceStatus)}
                className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
              >
                <option value="present">{isFr ? 'Présent' : 'Present'}</option>
                <option value="absent_justified">
                  {isFr ? 'Absence justifiée' : 'Justified Absence'}
                </option>
                <option value="absent_unjustified">
                  {isFr ? 'Absence injustifiée' : 'Unjustified Absence'}
                </option>
                <option value="pending_result">
                  {isFr ? 'En attente de résultat' : 'Pending Result'}
                </option>
              </select>
            </div>

            {pubAttendance === 'present' && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? `Note (/${publishingExam.maxGrade})` : `Score (/${publishingExam.maxGrade})`}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pubScore}
                    onChange={(e) => setPubScore(e.target.value)}
                    placeholder={`/${publishingExam.maxGrade}`}
                    className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Bonus</label>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={pubBonus}
                    onChange={(e) => setPubBonus(e.target.value)}
                    placeholder="0"
                    className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold mb-1">
                {isFr ? 'Appréciation / Commentaire' : 'Comment'}
              </label>
              <input
                type="text"
                value={pubComment}
                onChange={(e) => setPubComment(e.target.value)}
                className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setPublishingExam(null)}
                className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-semibold"
              >
                {isFr ? 'Annuler' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={pubBusy}
                className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700 disabled:opacity-50"
              >
                {isFr ? 'Publier' : 'Publish'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Regulation & UE Builder */}
      {isRegulationModalOpen && !isReadOnly && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-2 sm:p-4 overflow-y-auto"
          onClick={() => setIsRegulationModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[92dvh] sm:max-h-[90dvh] overflow-y-auto overscroll-contain bg-white dark:bg-slate-800 rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 shadow-2xl border dark:border-slate-700 space-y-6"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg">
                {isFr ? 'Règlement académique & Unités d’Enseignement (UE)' : 'Academic Rules & Teaching Units'}
              </h3>
              <button
                type="button"
                onClick={() => setIsRegulationModalOpen(false)}
                className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-700"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveRegulationSubmit} className="space-y-3 text-sm border-b dark:border-slate-700 pb-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Mode pédagogique' : 'Pedagogical Mode'}
                  </label>
                  <select
                    value={regMode}
                    onChange={(e) => setRegMode(e.target.value as PedagogicalMode)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  >
                    <option value="school_classic">{isFr ? 'Scolaire classique' : 'School Classic'}</option>
                    <option value="university_lmd">{isFr ? 'Universitaire (LMD)' : 'University LMD'}</option>
                    <option value="mixed">{isFr ? 'Mixte' : 'Mixed'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Calcul CC / Terminal' : 'CC / Final Rule'}
                  </label>
                  <select
                    value={regCalcMethod}
                    onChange={(e) => setRegCalcMethod(e.target.value as ExamCalculationMethod)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  >
                    <option value="cc_plus_terminal">CC + Examen terminal</option>
                    <option value="continuous_only">Contrôle continu intégral</option>
                    <option value="terminal_only">Examen terminal uniquement</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isFr ? 'Règle de rattrapage' : 'Retake Policy'}
                  </label>
                  <select
                    value={regRetakeRule}
                    onChange={(e) => setRegRetakeRule(e.target.value as RetakeRule)}
                    className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                  >
                    <option value="keep_best">{isFr ? 'Conserver la meilleure note' : 'Keep best score'}</option>
                    <option value="replace_with_retake">{isFr ? 'Le rattrapage remplace la session 1' : 'Replace with retake'}</option>
                    <option value="cap_at_pass">{isFr ? 'Plafonner au seuil de validation' : 'Cap at validation threshold'}</option>
                  </select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Seuil (/20)</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={regPassThreshold}
                      onChange={(e) => setRegPassThreshold(e.target.value)}
                      className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Éliminatoire</label>
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Ex: 6"
                      value={regElimThreshold}
                      onChange={(e) => setRegElimThreshold(e.target.value)}
                      className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Poids CC (%)</label>
                    <input
                      type="number"
                      value={regCcWeight}
                      onChange={(e) => setRegCcWeight(e.target.value)}
                      className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Poids Terminal (%)</label>
                    <input
                      type="number"
                      value={regTermWeight}
                      onChange={(e) => setRegTermWeight(e.target.value)}
                      className="w-full p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                    />
                  </div>
                </div>
                <div className="flex flex-col justify-center gap-2 text-xs">
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={regCompensation}
                      onChange={(e) => setRegCompensation(e.target.checked)}
                    />
                    {isFr ? 'Autoriser la compensation des UE' : 'Enable UE compensation'}
                  </label>
                  <label className="inline-flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={regAbsenceZero}
                      onChange={(e) => setRegAbsenceZero(e.target.checked)}
                    />
                    {isFr ? 'Compter les absences injustifiées comme 0' : 'Treat unjustified absences as 0'}
                  </label>
                </div>
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700"
                >
                  {isFr ? 'Enregistrer le règlement' : 'Save Rules'}
                </button>
              </div>
            </form>

            {/* Quick UE Creation */}
            <form onSubmit={handleCreateUe} className="space-y-3 text-sm">
              <h4 className="font-bold text-sm">
                {isFr ? 'Créer une Unité d’Enseignement (UE)' : 'Create Teaching Unit (UE)'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                <input
                  type="text"
                  placeholder={isFr ? 'Code (ex: UE101)' : 'Code'}
                  value={ueCode}
                  onChange={(e) => setUeCode(e.target.value)}
                  className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
                <input
                  type="text"
                  placeholder={isFr ? 'Nom de l’UE' : 'UE Name'}
                  value={ueName}
                  onChange={(e) => setUeName(e.target.value)}
                  className="sm:col-span-2 p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
                <input
                  type="number"
                  min="0"
                  placeholder="ECTS"
                  value={ueCredits}
                  onChange={(e) => setUeCredits(e.target.value)}
                  className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                {subjects.map((s) => (
                  <label
                    key={s.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border dark:border-slate-700 text-xs cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={ueSelectedSubjects.includes(s.id)}
                      onChange={(e) =>
                        setUeSelectedSubjects((prev) =>
                          e.target.checked
                            ? [...prev, s.id]
                            : prev.filter((id) => id !== s.id)
                        )
                      }
                    />
                    {s.name}
                  </label>
                ))}
              </div>
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                >
                  {isFr ? 'Ajouter l’UE' : 'Add UE'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ExamsTab;
