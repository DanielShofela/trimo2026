import React, { useMemo, useState } from 'react';
import {
  Subject,
  SubjectComponent,
  Grade,
  Period,
  Simulation,
  EvaluationType,
  ExamSession,
  Language,
} from '../types';
import { Tab } from '../App';
import {
  Target,
  TrendingUp,
  Clock,
  Map as MapIcon,
  Goal,
  CheckCircle,
  AlertTriangle,
  Award,
  CalendarClock,
  ChevronDown,
  ChevronUp,
  Layers,
  History,
} from 'lucide-react';
import { availableIcons, IconName } from './IconPicker';
import GradeEvolutionChart, { ChartSeries } from './GradeEvolutionChart';
import OnboardingGuide from './OnboardingGuide';
import ReadOnlySimulationPanel from './ReadOnlySimulationPanel';
import {
  computeCompositeSubjectAverage,
  computePeriodAverageHybrid,
  computeRequiredExamScore,
  computeRequiredGrade,
  computeRoadmap,
  computeSubjectAverage,
  resolveEffectiveSubjectGoal,
} from '../src/domain/academicEngine';

interface DashboardTabProps {
  subjects: Subject[];
  subjectComponents?: SubjectComponent[];
  grades: Grade[];
  allGrades?: Grade[];
  periods?: Period[];
  examSessions?: ExamSession[];
  overallAverage: number;
  periodGoal: number;
  activePeriod: Period | null;
  periodsExist: boolean;
  gradesExist: boolean;
  onboardingComplete: boolean;
  isReadOnly?: boolean;
  simulations?: Simulation[];
  onAddSimulation?: (sim: {
    subjectId: string;
    periodId: string;
    name: string;
    maxGrade: number;
    type: EvaluationType;
  }) => Promise<void>;
  onDeleteSimulation?: (simId: string) => Promise<void>;
  onNavigate: (tab: Tab) => void;
  language?: Language;
  t: any;
}

function getExamDaysLeft(dateStr: string, startTime?: string): number {
  const target = new Date(`${dateStr}T${startTime || '09:00'}`);
  if (isNaN(target.getTime())) return 999;
  return Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

const DashboardTab: React.FC<DashboardTabProps> = ({
  subjects,
  subjectComponents = [],
  grades,
  allGrades,
  periods = [],
  examSessions = [],
  overallAverage,
  periodGoal,
  activePeriod,
  periodsExist,
  onboardingComplete,
  isReadOnly = false,
  simulations = [],
  onAddSimulation,
  onDeleteSimulation,
  onNavigate,
  language = 'fr',
  t,
}) => {
  const isFr = language === 'fr';
  const [chartScale, setChartScale] = useState<'10' | '20' | 'combined'>('20');
  const [expandedCompositeIds, setExpandedCompositeIds] = useState<Record<string, boolean>>({});

  const lastGradesAndEvaluations = useMemo(() => {
    return [...grades]
      .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
      .slice(0, 5);
  }, [grades]);

  const performanceBySubject = useMemo(() => {
    return subjects
      .map((subject) => {
        const compResult = computeCompositeSubjectAverage(grades, subject, subjectComponents);
        return {
          subject,
          average: compResult.average,
          breakdown: compResult.breakdown,
        };
      })
      .sort((a, b) => (b.average ?? -1) - (a.average ?? -1));
  }, [subjects, grades, subjectComponents]);

  const roadmap = useMemo(() => {
    return computeRoadmap(subjects, grades, activePeriod, subjectComponents);
  }, [subjects, grades, activePeriod, subjectComponents]);

  // Overall chronological period progression (includes BOTH summary & detailed periods)
  const overallPeriodProgression = useMemo(() => {
    if (periods.length === 0) return [];
    const poolGrades = allGrades || grades;
    return [...periods]
      .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
      .map((p) => {
        const hybrid = computePeriodAverageHybrid(p, poolGrades, subjects, subjectComponents);
        return {
          period: p,
          average: hybrid.average,
          source: hybrid.source,
          isSummary: p.recordMode === 'summary',
        };
      })
      .filter((entry) => entry.average !== null);
  }, [periods, allGrades, grades, subjects, subjectComponents]);

  // Strictly exclude summary periods from per-subject grade evolution chart
  const { chartData, maxX, displayScale } = useMemo(() => {
    if (!activePeriod || activePeriod.recordMode === 'summary') {
      return { chartData: [], maxX: 0, displayScale: 20 as 10 | 20 };
    }

    const filteredGrades =
      chartScale === 'combined'
        ? grades
        : grades.filter((g) => (chartScale === '10' ? g.maxGrade <= 10 : g.maxGrade > 10));

    const currentDisplayScale = chartScale === '10' ? 10 : 20;
    let maxGradeCount = 0;

    const seriesData: ChartSeries[] = subjects
      .map((subject) => {
        const subjectGrades = filteredGrades
          .filter((g) => g.subjectId === subject.id)
          .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

        if (subjectGrades.length === 0) return null;

        if (subjectGrades.length > maxGradeCount) {
          maxGradeCount = subjectGrades.length;
        }

        let runningTotalPoints = 0;
        let runningGradeCount = 0;

        const points = subjectGrades.map((grade, index) => {
          const isPlanned = typeof grade.grade !== 'number';
          let pointY: number;

          if (isPlanned) {
            const goal = resolveEffectiveSubjectGoal(subject, subjectComponents);
            const requiredTotalPoints = goal * (runningGradeCount + 1);
            const requiredPointsNormalized = requiredTotalPoints - runningTotalPoints;
            const clampedPoints = Math.max(0, Math.min(requiredPointsNormalized, 20));
            pointY = (clampedPoints / 20) * currentDisplayScale;
            runningTotalPoints += clampedPoints;
            runningGradeCount++;
          } else {
            const normalizedScore =
              (Math.min((grade.grade ?? 0) + (grade.bonus || 0), grade.maxGrade) /
                grade.maxGrade) *
              20;
            pointY = (normalizedScore / 20) * currentDisplayScale;
            runningTotalPoints += normalizedScore;
            runningGradeCount++;
          }

          return { grade, x: index, y: pointY, isPlanned };
        });

        return { subject, points };
      })
      .filter((series): series is ChartSeries => series !== null);

    return {
      chartData: seriesData,
      maxX: maxGradeCount,
      displayScale: currentDisplayScale as 10 | 20,
    };
  }, [subjects, grades, activePeriod, chartScale]);

  const upcomingExams = useMemo(() => {
    return [...examSessions]
      .filter(
        (ex) =>
          ex.status !== 'COMPLETED' &&
          ex.status !== 'GRADE_PUBLISHED' &&
          ex.status !== 'CANCELLED'
      )
      .sort((a, b) => `${a.date}T${a.startTime}`.localeCompare(`${b.date}T${b.startTime}`))
      .slice(0, 5);
  }, [examSessions]);

  const publishedExamResults = useMemo(() => {
    const gradeById = new Map((allGrades || grades).map((g) => [g.id, g]));
    return [...examSessions]
      .filter((ex) => ex.status === 'GRADE_PUBLISHED' || ex.status === 'COMPLETED')
      .sort((a, b) => `${b.date}T${b.startTime}`.localeCompare(`${a.date}T${a.startTime}`))
      .slice(0, 5)
      .map((ex) => ({
        exam: ex,
        linkedGrade: ex.linkedGradeId ? gradeById.get(ex.linkedGradeId) : undefined,
      }));
  }, [examSessions, allGrades, grades]);

  const getGradeColor = (score: number, goal?: number): string => {
    if (goal !== undefined && score >= goal)
      return 'bg-green-100 text-green-800 dark:bg-green-900/60 dark:text-green-200';
    if (score >= 10) return 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200';
    return 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200';
  };

  const getSubjectById = (id: string) => subjects.find((s) => s.id === id);

  const calculateRequiredGrade = (subjectIdForNewGrade: string, plannedGradeMax: number) => {
    return computeRequiredGrade(
      grades,
      getSubjectById(subjectIdForNewGrade),
      plannedGradeMax,
      subjectComponents
    );
  };

  const renderRoadmapItem = (item: any) => {
    const { subject, status, requiredAverage } = item;
    let icon: React.ReactNode;
    let text: string;
    let color: string;
    switch (status) {
      case 'achieved':
        icon = <CheckCircle size={20} className="text-green-500" />;
        text = t.roadmapStatusAchieved;
        color = 'text-green-600 dark:text-green-400';
        break;
      case 'no_grades':
        icon = <AlertTriangle size={20} className="text-yellow-500" />;
        text = t.roadmapStatusNoGrades(requiredAverage.toFixed(2));
        color = 'text-yellow-600 dark:text-yellow-400';
        break;
      case 'difficult':
        icon = <AlertTriangle size={20} className="text-red-500" />;
        text = t.roadmapStatusDifficult(requiredAverage.toFixed(2));
        color = 'text-red-600 dark:text-red-400';
        break;
      case 'below_goal':
        icon = <AlertTriangle size={20} className="text-orange-500" />;
        text = t.roadmapStatusBelowGoal;
        color = 'text-orange-600 dark:text-orange-400';
        break;
      case 'in_progress':
      default:
        icon = <Goal size={20} className="text-blue-500" />;
        text = t.roadmapStatusInProgress(requiredAverage.toFixed(2));
        color = 'text-blue-600 dark:text-blue-400';
        break;
    }

    return (
      <div key={subject.id} className="flex items-start gap-3">
        <div className="flex-shrink-0 mt-0.5">{icon}</div>
        <div className="min-w-0">
          <p className="font-semibold text-slate-800 dark:text-slate-200 break-words">{subject.name}</p>
          <p className={`text-sm font-medium ${color}`}>{text}</p>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {!onboardingComplete && !isReadOnly && (
        <OnboardingGuide
          t={t}
          onNavigate={onNavigate}
          periodsExist={periodsExist}
          subjectsExist={subjects.length > 0}
          gradesExist={grades.some((g) => typeof g.grade === 'number')}
        />
      )}

      {/* Historical Summary Notice when active period is summary */}
      {activePeriod?.recordMode === 'summary' && (
        <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <History className="text-amber-600 dark:text-amber-400 shrink-0" size={20} />
            <div>
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                {isFr
                  ? `Période historique synthétique : ${activePeriod.name}`
                  : `Historical Summary Period: ${activePeriod.name}`}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300">
                {isFr
                  ? 'Moyenne globale saisie manuellement (aucune note fictive). Exclue du graphique détaillé par matière.'
                  : 'Manually entered summary average (no synthetic grades). Excluded from per-subject evolution.'}
              </p>
            </div>
          </div>
          <span className="text-xl font-extrabold tabular-nums text-amber-900 dark:text-amber-100">
            {typeof activePeriod.periodAverage === 'number'
              ? `${activePeriod.periodAverage.toFixed(2)}/20`
              : '—'}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Grade Evolution Chart */}
        <div className="lg:col-span-3 bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
          <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <TrendingUp size={20} />
              {t.gradeEvolutionTitle}
            </h3>
            <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs sm:text-sm max-w-full overflow-x-auto">
              <button
                onClick={() => setChartScale('10')}
                className={`px-2.5 sm:px-3 py-1 rounded-md transition-colors font-medium whitespace-nowrap ${
                  chartScale === '10'
                    ? 'bg-white dark:bg-slate-800 shadow text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
                }`}
                aria-pressed={chartScale === '10'}
              >
                {t.viewScale10}
              </button>
              <button
                onClick={() => setChartScale('20')}
                className={`px-3 py-1 rounded-md transition-colors font-medium ${
                  chartScale === '20'
                    ? 'bg-white dark:bg-slate-800 shadow text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
                }`}
                aria-pressed={chartScale === '20'}
              >
                {t.viewScale20}
              </button>
              <button
                onClick={() => setChartScale('combined')}
                className={`px-3 py-1 rounded-md transition-colors font-medium ${
                  chartScale === 'combined'
                    ? 'bg-white dark:bg-slate-800 shadow text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:bg-white/60 dark:hover:bg-slate-800/60'
                }`}
                aria-pressed={chartScale === 'combined'}
              >
                {t.viewScaleCombined}
              </button>
            </div>
          </div>
          {activePeriod?.recordMode === 'summary' ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Le graphique par matière s’affiche uniquement pour les périodes détaillées.'
                : 'Per-subject evolution charts only apply to detailed periods.'}
            </p>
          ) : chartData.length > 0 && activePeriod && maxX > 0 ? (
            <GradeEvolutionChart
              data={chartData}
              maxX={maxX}
              chartScale={displayScale}
              t={t}
            />
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {t.notEnoughDataForChart}
            </p>
          )}
        </div>

        {/* Performance vs Goals (with Composite Expansion) */}
        <div className="lg:col-span-2 bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Target size={20} />
            {t.performanceVsGoals}
          </h3>
          {subjects.length > 0 ? (
            <>
              <div className="mb-6">
                <div className="flex justify-between items-baseline mb-1">
                  <span className="text-sm font-medium text-slate-600 dark:text-slate-300">
                    {t.overallAverage}
                  </span>
                  <span className="text-sm font-medium text-slate-500 dark:text-slate-400 tabular-nums">
                    {t.goal}: {periodGoal > 0 ? periodGoal.toFixed(2) : t.noPeriodGoalSet}
                  </span>
                </div>
                <div className="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-4 relative">
                  <div
                    className={`h-4 rounded-full ${
                      overallAverage >= periodGoal ? 'bg-green-500' : 'bg-blue-500'
                    }`}
                    style={{ width: `${Math.min((overallAverage / 20) * 100, 100)}%` }}
                  ></div>
                  {periodGoal > 0 && (
                    <div
                      className="absolute top-0 h-4 w-1 bg-red-500 rounded-full"
                      style={{
                        left: `calc(${Math.min((periodGoal / 20) * 100, 100)}% - 2px)`,
                      }}
                      title={`${t.goal}: ${periodGoal.toFixed(2)}`}
                    ></div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                {performanceBySubject.map(({ subject, average, breakdown }) => {
                  const Icon =
                    (subject.icon && availableIcons[subject.icon as IconName]) ||
                    availableIcons.Book;
                  const effectiveGoal = resolveEffectiveSubjectGoal(subject, subjectComponents);
                  const barColor =
                    average === null
                      ? ''
                      : average >= effectiveGoal
                        ? 'bg-green-100 dark:bg-green-900/40'
                        : average >= 10
                          ? 'bg-blue-100 dark:bg-blue-900/40'
                          : 'bg-red-100 dark:bg-red-900/40';
                  const isComposite =
                    subject.subjectKind === 'composite' && breakdown.length > 0;
                  const isExpanded = Boolean(expandedCompositeIds[subject.id]);

                  return (
                    <div key={subject.id} className="rounded-lg overflow-hidden">
                      <div className="relative">
                        {average !== null && (
                          <div
                            className={`absolute top-0 left-0 h-full ${barColor}`}
                            style={{ width: `${Math.min((average / 20) * 100, 100)}%` }}
                          ></div>
                        )}
                        <div className="relative flex justify-between items-center text-sm p-2">
                          <div className="flex items-center gap-2 min-w-0">
                            {isComposite && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCompositeIds((prev) => ({
                                    ...prev,
                                    [subject.id]: !prev[subject.id],
                                  }))
                                }
                                className="p-0.5 rounded hover:bg-white/60 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400"
                              >
                                {isExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </button>
                            )}
                            <Icon
                              size={16}
                              style={{ color: subject.color }}
                              className="flex-shrink-0"
                            />
                            <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                              {subject.name}
                            </span>
                            {isComposite && (
                              <Layers size={12} className="text-indigo-500 shrink-0" />
                            )}
                          </div>
                          <span className="font-mono text-slate-700 dark:text-slate-300 tabular-nums shrink-0">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              {average !== null ? average.toFixed(2) : '—'}
                            </span>
                            <span className="text-slate-500 dark:text-slate-400">
                              {' '}
                              / {effectiveGoal.toFixed(2)}
                            </span>
                          </span>
                        </div>
                      </div>
                      {isComposite && isExpanded && (
                        <div className="bg-slate-50 dark:bg-slate-900/50 px-3 py-2 space-y-1 border-t dark:border-slate-700 text-xs">
                          {breakdown.map((b) => (
                            <div
                              key={b.component.id}
                              className="flex justify-between items-center gap-2 text-slate-600 dark:text-slate-300"
                            >
                              <span className="min-w-0 truncate">
                                {b.component.name} (coef {b.component.internalCoefficient})
                              </span>
                              <span className="font-bold tabular-nums shrink-0">
                                {b.average !== null ? `${b.average.toFixed(2)}/20` : '—'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-500 dark:text-slate-400">{t.noSubjectsAdded}</p>
          )}
        </div>
      </div>

      {/* PROCHAINS PARTIELS & RÉSULTATS DES EXAMENS */}
      {(upcomingExams.length > 0 || publishedExamResults.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-bold flex items-center gap-2 uppercase tracking-wide text-slate-900 dark:text-slate-100">
                <CalendarClock size={18} className="text-indigo-600 dark:text-indigo-400" />
                {isFr ? 'PROCHAINS PARTIELS' : 'UPCOMING EXAMS'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {isFr ? 'Tout voir' : 'View all'}
              </button>
            </div>
            {upcomingExams.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {isFr ? 'Aucun partiel planifié.' : 'No upcoming exams scheduled.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {upcomingExams.map((ex) => {
                  const subj = getSubjectById(ex.subjectId);
                  const daysLeft = getExamDaysLeft(ex.date, ex.startTime);
                  const ccAvg = computeSubjectAverage(
                    grades.filter((g) => g.type !== 'Final' && g.sessionType !== 'retake'),
                    ex.subjectId,
                    subj,
                    subjectComponents
                  );
                  const req =
                    ex.targetScore != null
                      ? computeRequiredExamScore({
                          currentCcAverage: ccAvg,
                          ccWeightPercent: 100 - (ex.finalWeightPercent ?? 60),
                          terminalWeightPercent: ex.finalWeightPercent ?? 60,
                          targetScore: ex.targetScore,
                          maxGrade: ex.maxGrade,
                        })
                      : null;
                  return (
                    <div
                      key={ex.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/40 border dark:border-slate-700 flex items-center justify-between gap-2.5 sm:gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                          {ex.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {subj?.name || ''} · {new Date(ex.date).toLocaleDateString()} {ex.startTime}
                          {ex.room ? ` · ${ex.room}` : ''}
                        </p>
                      </div>
                      <div className="text-right shrink-0 tabular-nums">
                        <span
                          className={`inline-block px-2 py-0.5 rounded text-xs font-bold ${
                            daysLeft <= 3
                              ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300'
                              : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300'
                          }`}
                        >
                          {daysLeft <= 0 ? (isFr ? 'Auj.' : 'Today') : `J-${daysLeft}`}
                        </span>
                        {req && req.status === 'possible' && (
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {isFr ? 'Viser' : 'Need'}: {req.requiredOnScale.toFixed(1)}/{ex.maxGrade}
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
            <div className="flex items-center justify-between gap-2 mb-4">
              <h3 className="text-base font-bold flex items-center gap-2 uppercase tracking-wide text-slate-900 dark:text-slate-100">
                <Award size={18} className="text-emerald-600 dark:text-emerald-400" />
                {isFr ? 'RÉSULTATS DES EXAMENS' : 'EXAM RESULTS'}
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('exams')}
                className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline"
              >
                {isFr ? 'Détails LMD' : 'Exam details'}
              </button>
            </div>
            {publishedExamResults.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {isFr
                  ? 'Les notes d’examens publiées apparaîtront ici.'
                  : 'Published exam results will appear here.'}
              </p>
            ) : (
              <div className="space-y-2.5">
                {publishedExamResults.map(({ exam, linkedGrade }) => {
                  const subj = getSubjectById(exam.subjectId);
                  return (
                    <div
                      key={exam.id}
                      className="p-3 rounded-lg bg-slate-50 dark:bg-slate-900/40 border dark:border-slate-700 flex items-center justify-between gap-2.5 sm:gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold text-slate-800 dark:text-slate-100 truncate">
                          {exam.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {subj?.name || ''} · {new Date(exam.date).toLocaleDateString()}
                        </p>
                      </div>
                      <span className="font-bold text-sm tabular-nums px-2.5 py-1 rounded shrink-0 bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-200">
                        {linkedGrade && typeof linkedGrade.grade === 'number'
                          ? `${linkedGrade.grade}/${linkedGrade.maxGrade}`
                          : exam.attendanceStatus}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Overall Multi-Period Progression (Summary + Detailed) */}
      {overallPeriodProgression.length > 1 && (
        <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-lg font-bold flex items-center gap-2">
              <History size={20} className="text-purple-500" />
              {isFr
                ? 'Progression générale inter-périodes (Historique inclus)'
                : 'Overall Multi-Period Progression'}
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {isFr
                ? 'Inclut périodes calculées et saisies manuelles'
                : 'Includes calculated and manual historical periods'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {overallPeriodProgression.map(({ period, average, source }) => (
              <div
                key={period.id}
                className="p-3 rounded-lg border dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 flex flex-col justify-between gap-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm truncate">{period.name}</span>
                  <span
                    className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${
                      source === 'manual'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                        : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
                    }`}
                  >
                    {source === 'manual' ? (isFr ? 'Manuel' : 'Manual') : isFr ? 'Calculé' : 'Calc'}
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                  <div
                    className="h-2 rounded-full bg-purple-600"
                    style={{ width: `${Math.min(((average ?? 0) / 20) * 100, 100)}%` }}
                  />
                </div>
                <div className="flex justify-between text-xs text-slate-500 tabular-nums">
                  <span>{new Date(period.startDate).getFullYear()}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100">
                    {average?.toFixed(2)}/20
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Last Grades */}
        <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
          <h3 className="text-lg font-bold mb-4 flex items-center gap-2">
            <Clock size={20} />
            {t.lastGrades}
          </h3>
          <div className="space-y-3">
            {lastGradesAndEvaluations.length > 0 ? (
              lastGradesAndEvaluations.map((grade) => {
                const subject = getSubjectById(grade.subjectId);
                const isPlanned = typeof grade.grade !== 'number';
                const Icon =
                  (subject?.icon && availableIcons[subject.icon as IconName]) ||
                  availableIcons.Book;

                let gradeDisplay: React.ReactNode;
                if (isPlanned) {
                  const { score, status, bestPossible } = calculateRequiredGrade(
                    grade.subjectId,
                    grade.maxGrade
                  );
                  let colorClass =
                    'text-blue-600 bg-blue-100 dark:text-blue-300 dark:bg-blue-900/50';
                  let text = `${t.targetGrade}: ${score?.toFixed(2)}/${grade.maxGrade}`;
                  let icon = <Target size={12} />;

                  if (status === 'achieved') {
                    colorClass =
                      'text-green-600 bg-green-100 dark:text-green-300 dark:bg-green-900/50';
                    text = t.goalAchieved;
                    icon = <CheckCircle size={12} />;
                  } else if (status === 'impossible') {
                    colorClass = 'text-red-600 bg-red-100 dark:text-red-300 dark:bg-red-900/50';
                    text = bestPossible
                      ? `${t.maxPossible}: ${bestPossible.toFixed(2)}/20`
                      : t.goalImpossible;
                    icon = <AlertTriangle size={12} />;
                  }
                  gradeDisplay = (
                    <div
                      className={`px-2 py-1 text-xs font-bold rounded-full inline-flex items-center gap-1.5 ${colorClass}`}
                    >
                      {icon}
                      <span>{text}</span>
                    </div>
                  );
                } else {
                  const normalizedGrade =
                    (Math.min((grade.grade ?? 0) + (grade.bonus || 0), grade.maxGrade) /
                      grade.maxGrade) *
                    20;
                  gradeDisplay = (
                    <span
                      className={`text-sm font-bold px-2 py-0.5 rounded-md tabular-nums ${getGradeColor(
                        normalizedGrade,
                        subject ? resolveEffectiveSubjectGoal(subject, subjectComponents) : undefined
                      )}`}
                    >
                      {normalizedGrade.toFixed(2)}
                      {grade.bonus && grade.bonus > 0 && (
                        <span className="font-normal text-xs"> (+{grade.bonus})</span>
                      )}
                    </span>
                  );
                }

                return (
                  <div
                    key={grade.id}
                    className={`flex flex-wrap sm:flex-nowrap justify-between items-center gap-2 p-2 rounded-lg ${
                      isPlanned
                        ? 'bg-slate-100 dark:bg-slate-700/50 border border-dashed border-slate-300 dark:border-slate-600'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      {subject && (
                        <Icon
                          size={20}
                          style={{ color: subject.color }}
                          className="flex-shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                          {isPlanned ? grade.name : subject?.name || t.unknownSubject}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                          {isPlanned
                            ? subject?.name || t.unknownSubject
                            : new Date(grade.date).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <div className="shrink-0">{gradeDisplay}</div>
                  </div>
                );
              })
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">{t.noGradesYet}</p>
            )}
          </div>
        </div>

        {/* Roadmap to Goals */}
        <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
          <h3 className="text-lg font-bold mb-1 flex items-center gap-2">
            <MapIcon size={20} />
            {t.roadmapTitle}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">{t.roadmapDisclaimer}</p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
            {roadmap.length > 0 ? (
              roadmap.map(renderRoadmapItem)
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400 md:col-span-2">
                {subjects.length > 0
                  ? isFr
                    ? 'Les prévisions ne sont pas disponibles pour cette période.'
                    : 'Forecasts are unavailable for this period.'
                  : t.noSubjectsAdded}
              </p>
            )}
          </div>
        </div>
      </div>

      {isReadOnly && onAddSimulation && onDeleteSimulation && (
        <ReadOnlySimulationPanel
          subjects={subjects}
          officialGrades={grades}
          simulations={simulations}
          activePeriodId={activePeriod?.id || null}
          onAddSimulation={onAddSimulation}
          onDeleteSimulation={onDeleteSimulation}
          t={t}
        />
      )}
    </div>
  );
};

export default DashboardTab;