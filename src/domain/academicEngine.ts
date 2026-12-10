import type {
  AcademicRegulationRecord,
  ExamCalculationMethod,
  ExamSession,
  Grade,
  Period,
  RetakeRule,
  Subject,
  SubjectComponent,
  TeachingUnit,
} from '../../types';

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '')}`;
  }
  const randomPart = Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now().toString(36)}_${randomPart}`;
}

export function generateInviteCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const part1 = Array.from(bytes.slice(0, 4), (b) => alphabet[b % alphabet.length]).join('');
  const part2 = Array.from(bytes.slice(4, 8), (b) => alphabet[b % alphabet.length]).join('');
  return `TRIMO-${part1}-${part2}`;
}

export async function hashInviteCode(rawCode: string): Promise<string> {
  const normalized = rawCode.trim().toUpperCase();
  const encoder = new TextEncoder();
  const data = encoder.encode(normalized);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeGradeTo20(grade: Pick<Grade, 'grade' | 'bonus' | 'maxGrade'>): number {
  const raw = grade.grade ?? 0;
  const bonus = grade.bonus || 0;
  if (grade.maxGrade <= 0) return 0;
  return (Math.min(raw + bonus, grade.maxGrade) / grade.maxGrade) * 20;
}

/**
 * Resolves the effective /20 score of a grade record taking attendance status into account.
 * Unjustified absences do NOT become 0 unless `countUnjustifiedAbsenceAsZero` is explicitly enabled.
 */
export function resolveEffectiveGradeScore(
  grade: Grade,
  countUnjustifiedAbsenceAsZero = false
): number | null {
  if (grade.attendanceStatus === 'absent_justified' || grade.attendanceStatus === 'pending_result') {
    return null;
  }
  if (grade.attendanceStatus === 'absent_unjustified') {
    if (countUnjustifiedAbsenceAsZero) {
      return 0;
    }
    return null;
  }
  if (typeof grade.grade !== 'number' || isNaN(grade.grade)) {
    return null;
  }
  return normalizeGradeTo20(grade);
}

/**
 * Guard against circular references when linking subjects or sub-components.
 */
export function wouldCreateCircularReference(
  subjectId: string,
  targetSubjectId: string,
  links: Array<{ parentId: string; childId: string }> = []
): boolean {
  if (!subjectId || !targetSubjectId) return false;
  if (subjectId === targetSubjectId) return true;

  const adjacency = new Map<string, string[]>();
  for (const edge of links) {
    if (!adjacency.has(edge.parentId)) adjacency.set(edge.parentId, []);
    adjacency.get(edge.parentId)!.push(edge.childId);
  }
  if (!adjacency.has(subjectId)) adjacency.set(subjectId, []);
  adjacency.get(subjectId)!.push(targetSubjectId);

  const visited = new Set<string>();
  const stack = [targetSubjectId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    if (curr === subjectId) return true;
    if (visited.has(curr)) continue;
    visited.add(curr);
    for (const next of adjacency.get(curr) || []) {
      stack.push(next);
    }
  }
  return false;
}

export function computeComponentAverage(
  grades: Grade[],
  subjectId: string,
  componentId: string,
  countUnjustifiedAbsenceAsZero = false
): number | null {
  const componentScores = grades
    .filter((g) => g.subjectId === subjectId && g.componentId === componentId)
    .map((g) => resolveEffectiveGradeScore(g, countUnjustifiedAbsenceAsZero))
    .filter((score): score is number => score !== null);

  if (componentScores.length === 0) return null;
  return componentScores.reduce((acc, s) => acc + s, 0) / componentScores.length;
}

export interface CompositeBreakdownItem {
  component: SubjectComponent;
  average: number | null;
  gradedCount: number;
}

export function computeCompositeSubjectAverage(
  grades: Grade[],
  subject: Subject,
  components: SubjectComponent[],
  countUnjustifiedAbsenceAsZero = false
): {
  average: number | null;
  gradedComponentsCount: number;
  breakdown: CompositeBreakdownItem[];
} {
  const subjectComponents = components
    .filter((c) => c.subjectId === subject.id)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (subject.subjectKind !== 'composite' || subjectComponents.length === 0) {
    const simpleAvg = computeSimpleSubjectAverage(grades, subject.id, countUnjustifiedAbsenceAsZero);
    return {
      average: simpleAvg,
      gradedComponentsCount: simpleAvg !== null ? 1 : 0,
      breakdown: [],
    };
  }

  const breakdown: CompositeBreakdownItem[] = subjectComponents.map((comp) => {
    const compScores = grades
      .filter((g) => g.subjectId === subject.id && g.componentId === comp.id)
      .map((g) => resolveEffectiveGradeScore(g, countUnjustifiedAbsenceAsZero))
      .filter((s): s is number => s !== null);

    return {
      component: comp,
      average:
        compScores.length > 0
          ? compScores.reduce((acc, s) => acc + s, 0) / compScores.length
          : null,
      gradedCount: compScores.length,
    };
  });

  // Only graded components contribute to weighted mean — ungraded components are NOT treated as 0
  let weightedSum = 0;
  let totalInternalCoef = 0;
  let gradedComponentsCount = 0;

  for (const item of breakdown) {
    if (item.average !== null) {
      const coef = item.component.internalCoefficient > 0 ? item.component.internalCoefficient : 1;
      weightedSum += item.average * coef;
      totalInternalCoef += coef;
      gradedComponentsCount++;
    }
  }

  if (totalInternalCoef > 0) {
    return {
      average: weightedSum / totalInternalCoef,
      gradedComponentsCount,
      breakdown,
    };
  }

  // Legacy fallback: if uncomponentized grades still exist on this composite subject before migration
  const uncomponentizedScores = grades
    .filter((g) => g.subjectId === subject.id && !g.componentId)
    .map((g) => resolveEffectiveGradeScore(g, countUnjustifiedAbsenceAsZero))
    .filter((s): s is number => s !== null);

  if (uncomponentizedScores.length > 0) {
    return {
      average: uncomponentizedScores.reduce((a, b) => a + b, 0) / uncomponentizedScores.length,
      gradedComponentsCount: 0,
      breakdown,
    };
  }

  return {
    average: null,
    gradedComponentsCount: 0,
    breakdown,
  };
}

function computeSimpleSubjectAverage(
  grades: Grade[],
  subjectId: string,
  countUnjustifiedAbsenceAsZero = false
): number | null {
  const actualScores = grades
    .filter((g) => g.subjectId === subjectId)
    .map((g) => resolveEffectiveGradeScore(g, countUnjustifiedAbsenceAsZero))
    .filter((s): s is number => s !== null);

  if (actualScores.length === 0) return null;
  const total = actualScores.reduce((acc, curr) => acc + curr, 0);
  return total / actualScores.length;
}

export function computeSubjectAverage(
  grades: Grade[],
  subjectId: string,
  subject?: Subject,
  components: SubjectComponent[] = [],
  countUnjustifiedAbsenceAsZero = false
): number | null {
  if (subject && subject.subjectKind === 'composite') {
    return computeCompositeSubjectAverage(
      grades,
      subject,
      components,
      countUnjustifiedAbsenceAsZero
    ).average;
  }
  return computeSimpleSubjectAverage(grades, subjectId, countUnjustifiedAbsenceAsZero);
}

/**
 * Computes period / collection overall average.
 * Composite parent subjects are counted EXACTLY ONCE with their own `subject.coefficient`
 * (sub-components are never counted again at top level).
 */
export function computeOverallAverage(
  grades: Grade[],
  subjects: Subject[],
  components: SubjectComponent[] = [],
  countUnjustifiedAbsenceAsZero = false
): number {
  if (subjects.length === 0 || grades.length === 0) return 0;

  let totalPoints = 0;
  let totalCoefficients = 0;

  subjects.forEach((subject) => {
    const subjectAverage = computeSubjectAverage(
      grades,
      subject.id,
      subject,
      components,
      countUnjustifiedAbsenceAsZero
    );
    if (subjectAverage !== null) {
      const coef = subject.coefficient > 0 ? subject.coefficient : 1;
      totalPoints += subjectAverage * coef;
      totalCoefficients += coef;
    }
  });

  return totalCoefficients > 0 ? totalPoints / totalCoefficients : 0;
}

export function parseFlexibleDecimal(raw: string | number | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  const cleaned = String(raw).trim().replace(',', '.');
  if (cleaned === '') return null;
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

/**
 * Computes the weighted parent objective (/20) of a composite subject from its components' sub-objectives.
 * Returns null when no component defines a valid sub-objective in [0, 20].
 */
export function computeCompositeSubjectGoal(
  components: Array<{ internalCoefficient?: number | string | null; goal?: number | string | null }>
): number | null {
  let weightedSum = 0;
  let totalCoef = 0;

  for (const comp of components) {
    const goalNum = parseFlexibleDecimal(comp.goal);
    if (goalNum === null || goalNum < 0 || goalNum > 20) continue;
    const rawCoef = parseFlexibleDecimal(comp.internalCoefficient);
    const coef = rawCoef !== null && rawCoef > 0 ? rawCoef : 1;
    weightedSum += goalNum * coef;
    totalCoef += coef;
  }

  if (totalCoef <= 0) return null;
  return Math.round((weightedSum / totalCoef) * 100) / 100;
}

export function resolveEffectiveSubjectGoal(
  subject: Subject,
  components: SubjectComponent[] = []
): number {
  if (subject.subjectKind === 'composite') {
    const comps = components.filter((c) => c.subjectId === subject.id);
    const autoGoal = computeCompositeSubjectGoal(comps);
    if (autoGoal !== null) return autoGoal;
  }
  return subject.goal;
}

export function computeCalculatedPeriodGoal(
  subjects: Subject[],
  components: SubjectComponent[] = []
): number {
  if (subjects.length === 0) return 0;
  const totalWeightedGoals = subjects.reduce(
    (acc, s) => acc + resolveEffectiveSubjectGoal(s, components) * s.coefficient,
    0
  );
  const totalCoefficients = subjects.reduce((acc, s) => acc + s.coefficient, 0);
  return totalCoefficients > 0 ? totalWeightedGoals / totalCoefficients : 0;
}

export function getSchoolYear(dateStr: string): string {
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return '2025-2026';
  const year = date.getFullYear();
  const month = date.getMonth();
  return month >= 8 ? `${year}-${year + 1}` : `${year - 1}-${year}`;
}

export function getPeriodYearKey(period: Period): string {
  if (period.academicYearId && period.academicYearId.trim()) {
    return period.academicYearId.trim();
  }
  if (period.academicYearLabel && period.academicYearLabel.trim()) {
    return period.academicYearLabel.trim();
  }
  return getSchoolYear(period.startDate);
}

export function computePeriodAverageHybrid(
  period: Period,
  grades: Grade[],
  subjects: Subject[],
  components: SubjectComponent[] = []
): { average: number | null; source: 'manual' | 'calculated' } {
  if (period.recordMode === 'summary') {
    const avg =
      typeof period.periodAverage === 'number' && !isNaN(period.periodAverage)
        ? period.periodAverage
        : null;
    return {
      average: avg,
      source: period.source || 'manual',
    };
  }

  const periodGrades = grades.filter((g) => g.periodId === period.id);
  if (periodGrades.length === 0 || subjects.length === 0) {
    return { average: null, source: 'calculated' };
  }

  // Ensure at least one subject yields a valid graded score
  const hasAnyValidScore = subjects.some(
    (s) => computeSubjectAverage(periodGrades, s.id, s, components) !== null
  );
  if (!hasAnyValidScore) {
    return { average: null, source: 'calculated' };
  }

  return {
    average: computeOverallAverage(periodGrades, subjects, components),
    source: 'calculated',
  };
}

export interface AnnualPeriodBreakdown {
  period: Period;
  average: number | null;
  weight: number;
  source: 'manual' | 'calculated';
}

export function computeAnnualAverage(
  periods: Period[],
  activePeriod: Period | null,
  grades: Grade[],
  subjects: Subject[],
  components: SubjectComponent[] = []
): {
  periodsInSameYear: Period[];
  annualAverage: number;
  breakdown: AnnualPeriodBreakdown[];
} {
  if (!activePeriod) {
    return { periodsInSameYear: [], annualAverage: 0, breakdown: [] };
  }

  const activeYearKey = getPeriodYearKey(activePeriod);
  const periodsInYear = periods
    .filter((p) => getPeriodYearKey(p) === activeYearKey)
    .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime());

  const breakdown: AnnualPeriodBreakdown[] = periodsInYear.map((p) => {
    const { average, source } = computePeriodAverageHybrid(p, grades, subjects, components);
    const weight =
      typeof p.annualWeight === 'number' && !isNaN(p.annualWeight) && p.annualWeight > 0
        ? p.annualWeight
        : 1;
    return { period: p, average, weight, source };
  });

  if (periodsInYear.length <= 1) {
    const single = breakdown[0];
    if (
      single &&
      single.period.periodCategory === 'academic_year' &&
      single.average !== null
    ) {
      return {
        periodsInSameYear: periodsInYear,
        annualAverage: single.average,
        breakdown,
      };
    }
    return { periodsInSameYear: periodsInYear, annualAverage: 0, breakdown };
  }

  let weightedSum = 0;
  let totalWeight = 0;

  for (const item of breakdown) {
    if (item.average !== null) {
      weightedSum += item.average * item.weight;
      totalWeight += item.weight;
    }
  }

  return {
    periodsInSameYear: periodsInYear,
    annualAverage: totalWeight > 0 ? weightedSum / totalWeight : 0,
    breakdown,
  };
}

export function computeRequiredGrade(
  grades: Grade[],
  subject: Subject | undefined,
  plannedGradeMax: number,
  components: SubjectComponent[] = []
): { score: number | null; status: 'achieved' | 'possible' | 'impossible'; bestPossible?: number } {
  if (!subject || plannedGradeMax <= 0) return { score: null, status: 'impossible' };

  const subjectGrades = grades.filter(
    (g) => g.subjectId === subject.id && typeof g.grade === 'number'
  );
  const goal = resolveEffectiveSubjectGoal(subject, components);

  // For composite subjects with components, calculate based on existing average & overall subject grade count
  if (subject.subjectKind === 'composite') {
    const compResult = computeCompositeSubjectAverage(grades, subject, components);
    const numGrades = subjectGrades.length;
    if (numGrades === 0 || compResult.average === null) {
      const targetOnScale = (goal / 20) * plannedGradeMax;
      return {
        score: targetOnScale,
        status: targetOnScale > plannedGradeMax ? 'impossible' : 'possible',
      };
    }
    const currentAvg = compResult.average;
    const requiredPointsOnNextNormalized = goal * (numGrades + 1) - currentAvg * numGrades;
    const requiredGrade = (requiredPointsOnNextNormalized / 20) * plannedGradeMax;
    if (requiredGrade <= 0) return { score: 0, status: 'achieved' };
    if (requiredGrade > plannedGradeMax) {
      const bestPossible = (currentAvg * numGrades + 20) / (numGrades + 1);
      return { score: requiredGrade, status: 'impossible', bestPossible };
    }
    return { score: requiredGrade, status: 'possible' };
  }

  const numGrades = subjectGrades.length;
  const currentTotalPoints = subjectGrades.reduce((acc, curr) => acc + normalizeGradeTo20(curr), 0);

  const requiredTotalPointsForGoal = goal * (numGrades + 1);
  const requiredPointsOnNextGradeNormalized = requiredTotalPointsForGoal - currentTotalPoints;
  const requiredGrade = (requiredPointsOnNextGradeNormalized / 20) * plannedGradeMax;

  if (requiredGrade < 0) {
    return { score: 0, status: 'achieved' };
  }

  if (requiredGrade > plannedGradeMax) {
    const bestPossibleTotalPoints = currentTotalPoints + 20;
    const bestPossible = bestPossibleTotalPoints / (numGrades + 1);
    return { score: requiredGrade, status: 'impossible', bestPossible };
  }

  return { score: requiredGrade, status: 'possible' };
}

export interface RoadmapEntry {
  subject: Subject;
  status: 'no_grades' | 'achieved' | 'below_goal' | 'difficult' | 'in_progress';
  requiredAverage?: number;
}

export function computeRoadmap(
  subjects: Subject[],
  grades: Grade[],
  activePeriod: Period | null,
  components: SubjectComponent[] = []
): RoadmapEntry[] {
  if (!activePeriod || activePeriod.recordMode === 'summary') return [];

  const now = new Date().getTime();
  const start = new Date(activePeriod.startDate).getTime();
  const end = new Date(activePeriod.endDate).getTime();

  if (now > end || end < start) return [];

  const totalDuration = end - start;
  const elapsedDuration = now - start;
  const progress =
    totalDuration > 0 ? Math.min(Math.max(elapsedDuration / totalDuration, 0), 1) : 1;

  const actualGrades = grades.filter((g) => typeof g.grade === 'number');
  const plannedGrades = grades.filter((g) => typeof g.grade !== 'number');

  return subjects.map((subject) => {
    const subjectGrades = actualGrades.filter((g) => g.subjectId === subject.id);
    const subjectPlannedGrades = plannedGrades.filter((g) => g.subjectId === subject.id);
    const goal = resolveEffectiveSubjectGoal(subject, components);

    const currentAverage = computeSubjectAverage(grades, subject.id, subject, components);

    if (subjectGrades.length === 0 || currentAverage === null) {
      return { subject, status: 'no_grades', requiredAverage: goal };
    }

    if (currentAverage >= goal) {
      return { subject, status: 'achieved' };
    }

    if (progress >= 0.99) {
      return { subject, status: 'below_goal', requiredAverage: currentAverage };
    }

    const numCurrentGrades = subjectGrades.length;
    let numFutureGrades: number;

    if (subjectPlannedGrades.length > 0) {
      numFutureGrades = subjectPlannedGrades.length;
    } else {
      const estimatedTotalGrades =
        progress > 0.01
          ? Math.max(numCurrentGrades + 1, Math.round(numCurrentGrades / progress))
          : numCurrentGrades * 2;
      numFutureGrades = Math.max(1, estimatedTotalGrades - numCurrentGrades);
    }

    const requiredTotalPoints = goal * (numCurrentGrades + numFutureGrades);
    const currentTotalPoints = currentAverage * numCurrentGrades;
    const requiredFuturePoints = requiredTotalPoints - currentTotalPoints;
    const requiredAverage = requiredFuturePoints / numFutureGrades;

    if (requiredAverage > 20) {
      return { subject, status: 'difficult', requiredAverage };
    }

    if (requiredAverage < 0) {
      return { subject, status: 'achieved' };
    }

    return { subject, status: 'in_progress', requiredAverage };
  });
}

// =============================================================================
// PARTIE 4 — PARTIELS, EXAMENS, RATTRAPAGES & CALCULS UNIVERSITAIRES LMD
// =============================================================================
export function applyRetakeRule(
  initialScore20: number | null,
  retakeScore20: number | null,
  rule: RetakeRule,
  validationThreshold = 10
): { effectiveScore20: number | null; appliedRule: RetakeRule } {
  if (retakeScore20 === null) {
    return { effectiveScore20: initialScore20, appliedRule: rule };
  }
  if (initialScore20 === null) {
    const effective =
      rule === 'cap_at_pass'
        ? Math.min(retakeScore20, validationThreshold)
        : retakeScore20;
    return { effectiveScore20: effective, appliedRule: rule };
  }

  switch (rule) {
    case 'keep_best':
      return {
        effectiveScore20: Math.max(initialScore20, retakeScore20),
        appliedRule: rule,
      };
    case 'replace_with_retake':
      return {
        effectiveScore20: retakeScore20,
        appliedRule: rule,
      };
    case 'cap_at_pass':
      return {
        effectiveScore20:
          retakeScore20 >= validationThreshold
            ? validationThreshold
            : Math.max(initialScore20, retakeScore20),
        appliedRule: rule,
      };
    default:
      return {
        effectiveScore20: Math.max(initialScore20, retakeScore20),
        appliedRule: 'keep_best',
      };
  }
}

export interface EcueEvaluationResult {
  subject: Subject;
  average: number | null;
  ccAverage: number | null;
  terminalInitial: number | null;
  terminalRetake: number | null;
  terminalEffective: number | null;
  method: ExamCalculationMethod;
  retakeRule: RetakeRule;
  validationThreshold: number;
  eliminatoryThreshold: number | null;
  status: 'validated' | 'eliminatory' | 'failed' | 'pending';
}

export function computeUniversityEcueAverage(
  subject: Subject,
  grades: Grade[],
  examSessions: ExamSession[],
  regulation?: AcademicRegulationRecord | null,
  components: SubjectComponent[] = []
): EcueEvaluationResult {
  const method: ExamCalculationMethod =
    subject.calculationMethod || regulation?.defaultCalculationMethod || 'cc_plus_terminal';
  const retakeRule: RetakeRule =
    subject.retakeRule || regulation?.defaultRetakeRule || 'keep_best';
  const validationThreshold =
    typeof subject.validationThreshold === 'number'
      ? subject.validationThreshold
      : regulation?.defaultValidationThreshold ?? 10;
  const eliminatoryThreshold =
    subject.eliminatoryThreshold !== undefined
      ? subject.eliminatoryThreshold
      : regulation?.defaultEliminatoryThreshold ?? null;
  const countAbsenceAsZero =
    subject.countUnjustifiedAbsenceAsZero !== undefined
      ? subject.countUnjustifiedAbsenceAsZero
      : regulation?.countUnjustifiedAbsenceAsZero ?? false;

  const subjectGrades = grades.filter((g) => g.subjectId === subject.id);
  const examById = new Map(examSessions.map((ex) => [ex.id, ex]));

  const hasExplicitFinal = subjectGrades.some((g) => {
    const linked = g.examSessionId ? examById.get(g.examSessionId) : undefined;
    return g.type === 'Final' || linked?.examType === 'Final';
  });

  const isTerminalGrade = (g: Grade): boolean => {
    if (g.sessionType === 'retake' || g.sessionType === 'second_session' || g.type === 'Retake') {
      return true;
    }
    if (g.type === 'Final') return true;
    const linked = g.examSessionId ? examById.get(g.examSessionId) : undefined;
    if (linked) {
      if (linked.sessionType === 'retake' || linked.sessionType === 'second_session') return true;
      if (linked.examType === 'Final' || linked.examType === 'Retake') return true;
      if (linked.examType === 'Midterm' && !hasExplicitFinal) return true;
    }
    if (g.type === 'Midterm' && !hasExplicitFinal) return true;
    return false;
  };

  const ccGrades = subjectGrades.filter((g) => !isTerminalGrade(g));
  const terminalGrades = subjectGrades.filter((g) => isTerminalGrade(g));

  const ccScores = ccGrades
    .map((g) => resolveEffectiveGradeScore(g, countAbsenceAsZero))
    .filter((s): s is number => s !== null);

  let ccAverage: number | null =
    ccScores.length > 0 ? ccScores.reduce((a, b) => a + b, 0) / ccScores.length : null;

  // For composite subjects without explicit terminal breakdown, leverage composite weighting on CC
  if (
    subject.subjectKind === 'composite' &&
    ccAverage === null &&
    components.some((c) => c.subjectId === subject.id)
  ) {
    ccAverage = computeCompositeSubjectAverage(
      ccGrades,
      subject,
      components,
      countAbsenceAsZero
    ).average;
  }

  const initialTerminalGrades = terminalGrades.filter((g) => {
    const linked = g.examSessionId ? examById.get(g.examSessionId) : undefined;
    return (
      g.sessionType !== 'retake' &&
      g.sessionType !== 'second_session' &&
      g.type !== 'Retake' &&
      linked?.sessionType !== 'retake' &&
      linked?.sessionType !== 'second_session'
    );
  });

  const retakeTerminalGrades = terminalGrades.filter((g) => !initialTerminalGrades.includes(g));

  const initialTerminalScores = initialTerminalGrades
    .map((g) => resolveEffectiveGradeScore(g, countAbsenceAsZero))
    .filter((s): s is number => s !== null);
  const retakeTerminalScores = retakeTerminalGrades
    .map((g) => resolveEffectiveGradeScore(g, countAbsenceAsZero))
    .filter((s): s is number => s !== null);

  const terminalInitial =
    initialTerminalScores.length > 0
      ? initialTerminalScores.reduce((a, b) => a + b, 0) / initialTerminalScores.length
      : null;
  const terminalRetake =
    retakeTerminalScores.length > 0
      ? retakeTerminalScores.reduce((a, b) => a + b, 0) / retakeTerminalScores.length
      : null;

  const { effectiveScore20: terminalEffective } = applyRetakeRule(
    terminalInitial,
    terminalRetake,
    retakeRule,
    validationThreshold
  );

  let finalAverage: number | null = null;
  if (method === 'continuous_only') {
    finalAverage = ccAverage !== null ? ccAverage : terminalEffective;
  } else if (method === 'terminal_only') {
    finalAverage = terminalEffective;
  } else {
    const ccWeight =
      typeof subject.ccWeightPercent === 'number'
        ? subject.ccWeightPercent
        : regulation?.defaultCcWeightPercent ?? 40;
    const termWeight =
      typeof subject.terminalWeightPercent === 'number'
        ? subject.terminalWeightPercent
        : regulation?.defaultTerminalWeightPercent ?? 60;

    if (ccAverage !== null && terminalEffective !== null) {
      const denom = ccWeight + termWeight;
      finalAverage =
        denom > 0 ? (ccAverage * ccWeight + terminalEffective * termWeight) / denom : terminalEffective;
    } else if (terminalEffective !== null) {
      finalAverage = terminalEffective;
    } else if (ccAverage !== null) {
      finalAverage = ccAverage;
    }
  }

  let status: EcueEvaluationResult['status'] = 'pending';
  if (finalAverage !== null) {
    if (eliminatoryThreshold !== null && finalAverage < eliminatoryThreshold) {
      status = 'eliminatory';
    } else if (finalAverage >= validationThreshold) {
      status = 'validated';
    } else {
      status = 'failed';
    }
  }

  return {
    subject,
    average: finalAverage,
    ccAverage,
    terminalInitial,
    terminalRetake,
    terminalEffective,
    method,
    retakeRule,
    validationThreshold,
    eliminatoryThreshold,
    status,
  };
}

export interface TeachingUnitSummary {
  teachingUnit: TeachingUnit;
  ecues: EcueEvaluationResult[];
  average: number | null;
  creditsAcquired: number;
  status: 'validated' | 'compensable' | 'eliminatory' | 'failed' | 'pending';
}

export function computeTeachingUnitSummary(
  ue: TeachingUnit,
  subjects: Subject[],
  grades: Grade[],
  examSessions: ExamSession[],
  components: SubjectComponent[] = [],
  regulation?: AcademicRegulationRecord | null
): TeachingUnitSummary {
  const ecueSubjects = subjects.filter(
    (s) => s.teachingUnitId === ue.id || ue.ecueSubjectIds.includes(s.id)
  );
  const ueGrades = grades.filter((g) => g.periodId === ue.periodId);
  const ueExams = examSessions.filter((ex) => ex.periodId === ue.periodId);

  const ecues = ecueSubjects.map((subj) =>
    computeUniversityEcueAverage(subj, ueGrades, ueExams, regulation, components)
  );

  let weightedSum = 0;
  let totalCoef = 0;
  let hasEliminatory = false;

  for (const ecue of ecues) {
    if (ecue.status === 'eliminatory') {
      hasEliminatory = true;
    }
    if (ecue.average !== null) {
      const coef = ecue.subject.coefficient > 0 ? ecue.subject.coefficient : 1;
      weightedSum += ecue.average * coef;
      totalCoef += coef;
    }
  }

  const average = totalCoef > 0 ? weightedSum / totalCoef : null;
  const threshold = ue.validationThreshold ?? 10;

  let status: TeachingUnitSummary['status'] = 'pending';
  let creditsAcquired = 0;

  if (average !== null) {
    if (hasEliminatory || (ue.eliminatoryThreshold != null && average < ue.eliminatoryThreshold)) {
      status = 'eliminatory';
      creditsAcquired = 0;
    } else if (average >= threshold) {
      status = 'validated';
      creditsAcquired = ue.credits;
    } else if (ue.compensationEnabled) {
      status = 'compensable';
      creditsAcquired = 0;
    } else {
      status = 'failed';
      creditsAcquired = 0;
    }
  }

  return {
    teachingUnit: ue,
    ecues,
    average,
    creditsAcquired,
    status,
  };
}

export function computeRequiredExamScore(params: {
  currentCcAverage: number | null;
  ccWeightPercent: number;
  terminalWeightPercent: number;
  targetScore: number;
  maxGrade?: number;
}): {
  requiredNormalized20: number;
  requiredOnScale: number;
  status: 'achieved' | 'possible' | 'impossible';
  maxPossibleAverage20: number;
} {
  const maxGrade = params.maxGrade && params.maxGrade > 0 ? params.maxGrade : 20;
  const ccW = Math.max(0, params.ccWeightPercent);
  const termW = Math.max(1, params.terminalWeightPercent);
  const totalW = ccW + termW;

  if (params.currentCcAverage === null || ccW === 0) {
    const req20 = Math.max(0, params.targetScore);
    const reqScale = (req20 / 20) * maxGrade;
    if (req20 <= 0) {
      return {
        requiredNormalized20: 0,
        requiredOnScale: 0,
        status: 'achieved',
        maxPossibleAverage20: 20,
      };
    }
    return {
      requiredNormalized20: req20,
      requiredOnScale: reqScale,
      status: req20 > 20 ? 'impossible' : 'possible',
      maxPossibleAverage20: 20,
    };
  }

  const required20 = (params.targetScore * totalW - params.currentCcAverage * ccW) / termW;
  const maxPossibleAverage20 = (params.currentCcAverage * ccW + 20 * termW) / totalW;

  if (required20 <= 0) {
    return {
      requiredNormalized20: 0,
      requiredOnScale: 0,
      status: 'achieved',
      maxPossibleAverage20,
    };
  }

  if (required20 > 20) {
    return {
      requiredNormalized20: required20,
      requiredOnScale: (required20 / 20) * maxGrade,
      status: 'impossible',
      maxPossibleAverage20,
    };
  }

  return {
    requiredNormalized20: required20,
    requiredOnScale: (required20 / 20) * maxGrade,
    status: 'possible',
    maxPossibleAverage20,
  };
}
