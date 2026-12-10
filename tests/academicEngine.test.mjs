import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyRetakeRule,
  computeAnnualAverage,
  computeCompositeSubjectAverage,
  computeCompositeSubjectGoal,
  computeOverallAverage,
  computePeriodAverageHybrid,
  computeRequiredExamScore,
  computeSubjectAverage,
  computeTeachingUnitSummary,
  computeUniversityEcueAverage,
  parseFlexibleDecimal,
  resolveEffectiveGradeScore,
  resolveEffectiveSubjectGoal,
  wouldCreateCircularReference,
} from '../src/domain/academicEngine.ts';
import {
  pickUniqueRandomSubjectColor,
  SUBJECT_COLOR_PALETTE,
  suggestSubjectIcons,
} from '../src/domain/subjectPresets.ts';

test('1. Composite subject excludes ungraded components (never treats them as 0)', () => {
  const subject = {
    id: 'sub_phys',
    name: 'Physique-Chimie',
    coefficient: 4,
    color: '#2563eb',
    goal: 14,
    originType: 'student',
    subjectKind: 'composite',
  };
  const components = [
    { id: 'c_phys', subjectId: 'sub_phys', name: 'Physique', internalCoefficient: 2, order: 0 },
    { id: 'c_chim', subjectId: 'sub_phys', name: 'Chimie', internalCoefficient: 1, order: 1 },
    { id: 'c_tp', subjectId: 'sub_phys', name: 'TP Optique', internalCoefficient: 3, order: 2 },
  ];
  const grades = [
    { id: 'g1', subjectId: 'sub_phys', componentId: 'c_phys', periodId: 'p1', grade: 16, maxGrade: 20, type: 'Control', date: '2026-01-10', isOfficial: true, enteredByUid: 'u1' },
    { id: 'g2', subjectId: 'sub_phys', componentId: 'c_chim', periodId: 'p1', grade: 13, maxGrade: 20, type: 'Control', date: '2026-01-12', isOfficial: true, enteredByUid: 'u1' },
  ];

  // c_tp has no grades -> excluded from denominator. Expected: (16*2 + 13*1) / (2+1) = 45/3 = 15
  const res = computeCompositeSubjectAverage(grades, subject, components);
  assert.equal(res.gradedComponentsCount, 2);
  assert.equal(res.average, 15);
  assert.equal(res.breakdown[2].average, null);
});

test('2. computeOverallAverage counts composite parent subject ONCE with parent coefficient (no double counting)', () => {
  const subjects = [
    { id: 'sub_phys', name: 'Physique-Chimie', coefficient: 4, color: '#2563eb', goal: 14, originType: 'student', subjectKind: 'composite' },
    { id: 'sub_math', name: 'Maths', coefficient: 6, color: '#10b981', goal: 15, originType: 'student', subjectKind: 'simple' },
  ];
  const components = [
    { id: 'c_phys', subjectId: 'sub_phys', name: 'Physique', internalCoefficient: 2, order: 0 },
    { id: 'c_chim', subjectId: 'sub_phys', name: 'Chimie', internalCoefficient: 1, order: 1 },
  ];
  const grades = [
    { id: 'g1', subjectId: 'sub_phys', componentId: 'c_phys', periodId: 'p1', grade: 16, maxGrade: 20, type: 'Control', date: '2026-01-10', isOfficial: true, enteredByUid: 'u1' },
    { id: 'g2', subjectId: 'sub_phys', componentId: 'c_chim', periodId: 'p1', grade: 13, maxGrade: 20, type: 'Control', date: '2026-01-12', isOfficial: true, enteredByUid: 'u1' },
    { id: 'g3', subjectId: 'sub_math', periodId: 'p1', grade: 10, maxGrade: 20, type: 'Control', date: '2026-01-15', isOfficial: true, enteredByUid: 'u1' },
  ];

  // Composite parent average = 15 (weight 4); Maths = 10 (weight 6)
  // Overall = (15*4 + 10*6) / (4 + 6) = 120 / 10 = 12.0 (if double-counted, weights would skew!)
  const overall = computeOverallAverage(grades, subjects, components);
  assert.equal(overall, 12);
});

test('3. wouldCreateCircularReference rejects self-link and indirect cycle', () => {
  assert.equal(wouldCreateCircularReference('A', 'A', []), true);
  assert.equal(
    wouldCreateCircularReference('A', 'B', [
      { parentId: 'B', childId: 'C' },
      { parentId: 'C', childId: 'A' },
    ]),
    true
  );
  assert.equal(
    wouldCreateCircularReference('A', 'B', [{ parentId: 'B', childId: 'C' }]),
    false
  );
});

test('4. Hybrid computeAnnualAverage mixes detailed calculated periods and historical summary periods', () => {
  const subjects = [
    { id: 's1', name: 'Algo', coefficient: 2, color: '#2563eb', goal: 12, originType: 'student', subjectKind: 'simple' },
  ];
  const periods = [
    {
      id: 'p1',
      name: 'Trimestre 1 (Historique)',
      startDate: '2025-09-01',
      endDate: '2025-12-01',
      originType: 'student',
      isArchived: false,
      academicYearLabel: '2025-2026',
      recordMode: 'summary',
      periodAverage: 14,
      annualWeight: 1,
      source: 'manual',
    },
    {
      id: 'p2',
      name: 'Trimestre 2 (Détaillé)',
      startDate: '2026-01-05',
      endDate: '2026-03-30',
      originType: 'student',
      isArchived: false,
      academicYearLabel: '2025-2026',
      recordMode: 'detailed',
      annualWeight: 2,
      source: 'calculated',
    },
  ];
  const grades = [
    { id: 'g1', subjectId: 's1', periodId: 'p2', grade: 17, maxGrade: 20, type: 'Final', date: '2026-03-10', isOfficial: true, enteredByUid: 'u1' },
  ];

  const p1Res = computePeriodAverageHybrid(periods[0], grades, subjects);
  assert.deepEqual(p1Res, { average: 14, source: 'manual' });

  const p2Res = computePeriodAverageHybrid(periods[1], grades, subjects);
  assert.deepEqual(p2Res, { average: 17, source: 'calculated' });

  // Annual = (14 * 1 + 17 * 2) / (1 + 2) = 48 / 3 = 16
  const annual = computeAnnualAverage(periods, periods[1], grades, subjects);
  assert.equal(annual.annualAverage, 16);
  assert.equal(annual.periodsInSameYear.length, 2);
});

test('5. Attendance rules never turn justified/unjustified absences into 0 unless explicitly opted in', () => {
  const justified = { id: 'g1', subjectId: 's1', periodId: 'p1', grade: null, maxGrade: 20, type: 'Final', date: '2026-01-10', isOfficial: true, enteredByUid: 'u1', attendanceStatus: 'absent_justified' };
  const unjustified = { id: 'g2', subjectId: 's1', periodId: 'p1', grade: null, maxGrade: 20, type: 'Final', date: '2026-01-10', isOfficial: true, enteredByUid: 'u1', attendanceStatus: 'absent_unjustified' };
  const pending = { id: 'g3', subjectId: 's1', periodId: 'p1', grade: null, maxGrade: 20, type: 'Final', date: '2026-01-10', isOfficial: true, enteredByUid: 'u1', attendanceStatus: 'pending_result' };
  const present = { id: 'g4', subjectId: 's1', periodId: 'p1', grade: 15, maxGrade: 20, type: 'Control', date: '2026-01-05', isOfficial: true, enteredByUid: 'u1', attendanceStatus: 'present' };

  assert.equal(resolveEffectiveGradeScore(justified, true), null);
  assert.equal(resolveEffectiveGradeScore(pending, true), null);
  assert.equal(resolveEffectiveGradeScore(unjustified, false), null);
  assert.equal(resolveEffectiveGradeScore(unjustified, true), 0);

  // Subject average ignores absences by default
  assert.equal(computeSubjectAverage([justified, unjustified, pending, present], 's1', undefined, [], false), 15);
  // With countUnjustifiedAbsenceAsZero=true, unjustified becomes 0 -> (15 + 0)/2 = 7.5
  assert.equal(computeSubjectAverage([justified, unjustified, pending, present], 's1', undefined, [], true), 7.5);
});

test('6. Retake rules preserve initial score and compute keep_best, replace_with_retake, and cap_at_pass', () => {
  assert.equal(applyRetakeRule(7, 14, 'keep_best', 10).effectiveScore20, 14);
  assert.equal(applyRetakeRule(12, 9, 'keep_best', 10).effectiveScore20, 12);
  assert.equal(applyRetakeRule(12, 9, 'replace_with_retake', 10).effectiveScore20, 9);
  assert.equal(applyRetakeRule(7, 16, 'cap_at_pass', 10).effectiveScore20, 10);
  assert.equal(applyRetakeRule(7, 9, 'cap_at_pass', 10).effectiveScore20, 9);
});

test('7. LMD ECUE methods (CC+Terminal 40/60) + UE compensation and eliminatory threshold blocking', () => {
  const ecue1 = {
    id: 'ec1',
    name: 'Analyse',
    coefficient: 2,
    color: '#2563eb',
    goal: 12,
    originType: 'student',
    teachingUnitId: 'ue1',
    calculationMethod: 'cc_plus_terminal',
    ccWeightPercent: 40,
    terminalWeightPercent: 60,
    retakeRule: 'keep_best',
    validationThreshold: 10,
    eliminatoryThreshold: 7,
  };
  const ecue2 = {
    id: 'ec2',
    name: 'Algèbre',
    coefficient: 1,
    color: '#10b981',
    goal: 12,
    originType: 'student',
    teachingUnitId: 'ue1',
    calculationMethod: 'terminal_only',
    validationThreshold: 10,
    eliminatoryThreshold: 7,
  };
  const ue = {
    id: 'ue1',
    name: 'UE Mathématiques',
    periodId: 'p1',
    credits: 6,
    coefficient: 3,
    compensationEnabled: true,
    validationThreshold: 10,
    ecueSubjectIds: ['ec1', 'ec2'],
  };
  const examSessions = [
    { id: 'ex1', title: 'Partiel Analyse', examType: 'Final', subjectId: 'ec1', periodId: 'p1', date: '2026-01-20', startTime: '09:00', maxGrade: 20, coefficient: 1, sessionType: 'normal', status: 'GRADE_PUBLISHED', attendanceStatus: 'present' },
    { id: 'ex2', title: 'Rattrapage Analyse', examType: 'Retake', subjectId: 'ec1', periodId: 'p1', date: '2026-06-15', startTime: '09:00', maxGrade: 20, coefficient: 1, sessionType: 'retake', originalExamId: 'ex1', status: 'GRADE_PUBLISHED', attendanceStatus: 'present' },
  ];
  const grades = [
    { id: 'g_cc', subjectId: 'ec1', periodId: 'p1', grade: 12, maxGrade: 20, type: 'ContinuousControl', date: '2025-11-10', isOfficial: true, enteredByUid: 'u1' },
    { id: 'g_init', subjectId: 'ec1', periodId: 'p1', grade: 6, maxGrade: 20, type: 'Final', examSessionId: 'ex1', sessionType: 'normal', date: '2026-01-20', isOfficial: true, enteredByUid: 'u1' },
    { id: 'g_ret', subjectId: 'ec1', periodId: 'p1', grade: 14, maxGrade: 20, type: 'Retake', examSessionId: 'ex2', sessionType: 'retake', date: '2026-06-15', isOfficial: true, enteredByUid: 'u1' },
    { id: 'g_ec2', subjectId: 'ec2', periodId: 'p1', grade: 6, maxGrade: 20, type: 'Final', date: '2026-01-22', isOfficial: true, enteredByUid: 'u1' },
  ];

  // ec1: CC=12 (40%), terminal keep_best(6,14)=14 (60%) => 12*0.4 + 14*0.6 = 4.8 + 8.4 = 13.2 (initial grade 6 preserved)
  const ec1Res = computeUniversityEcueAverage(ecue1, grades, examSessions);
  assert.ok(Math.abs((ec1Res.average ?? 0) - 13.2) < 1e-9);
  assert.equal(ec1Res.terminalInitial, 6);
  assert.equal(ec1Res.terminalRetake, 14);
  assert.equal(ec1Res.status, 'validated');

  // Even though weighted UE avg = (13.2*2 + 6*1)/3 = 10.8 >= 10, ec2=6 < eliminatoryThreshold(7) -> blocks credits!
  const ueSummary = computeTeachingUnitSummary(ue, [ecue1, ecue2], grades, examSessions);
  assert.equal(ueSummary.status, 'eliminatory');
  assert.equal(ueSummary.creditsAcquired, 0);

  // Without eliminatory note (ec2 = 8 >= 7), UE avg = (13.2*2 + 8*1)/3 = 11.466 >= 10 -> validated 6 credits
  const gradesNoElim = grades.map((g) => (g.id === 'g_ec2' ? { ...g, grade: 8 } : g));
  const uePass = computeTeachingUnitSummary(ue, [ecue1, ecue2], gradesNoElim, examSessions);
  assert.equal(uePass.status, 'validated');
  assert.equal(uePass.creditsAcquired, 6);
});

test('8. computeRequiredExamScore computes achieved, possible, and impossible target scores', () => {
  // CC = 10 (40%), Terminal (60%), target = 12 => (12*100 - 10*40)/60 = 800/60 = 13.3333
  const possible = computeRequiredExamScore({
    currentCcAverage: 10,
    ccWeightPercent: 40,
    terminalWeightPercent: 60,
    targetScore: 12,
    maxGrade: 20,
  });
  assert.equal(possible.status, 'possible');
  assert.ok(Math.abs(possible.requiredNormalized20 - 13.333333) < 1e-4);

  // CC = 5 (50%), Terminal (50%), target = 16 => req = 27 > 20 -> impossible
  const impossible = computeRequiredExamScore({
    currentCcAverage: 5,
    ccWeightPercent: 50,
    terminalWeightPercent: 50,
    targetScore: 16,
    maxGrade: 20,
  });
  assert.equal(impossible.status, 'impossible');
  assert.equal(impossible.maxPossibleAverage20, 12.5);

  // CC = 18 (60%), Terminal (40%), target = 10 => (10*100 - 18*60)/40 <= 0 -> achieved
  const achieved = computeRequiredExamScore({
    currentCcAverage: 18,
    ccWeightPercent: 60,
    terminalWeightPercent: 40,
    targetScore: 10,
    maxGrade: 20,
  });
  assert.equal(achieved.status, 'achieved');
  assert.equal(achieved.requiredNormalized20, 0);
});

test('9. computeCompositeSubjectGoal computes weighted parent objective from flexible sub-objectives and coefficients', () => {
  assert.equal(parseFlexibleDecimal('16,75'), 16.75);
  assert.equal(parseFlexibleDecimal(' 0.25 '), 0.25);
  assert.equal(parseFlexibleDecimal(''), null);

  // Weighted average: (17 * 1.5 + 14 * 0.5) / (1.5 + 0.5) = (25.5 + 7) / 2 = 16.25
  const autoGoal = computeCompositeSubjectGoal([
    { internalCoefficient: '1,5', goal: '17' },
    { internalCoefficient: '0.5', goal: '14' },
    { internalCoefficient: '2', goal: '' }, // blank sub-goal ignored
  ]);
  assert.equal(autoGoal, 16.25);

  // Fallback when no sub-objectives exist
  assert.equal(computeCompositeSubjectGoal([{ internalCoefficient: 1, goal: '' }]), null);

  const compositeSubj = {
    id: 'sub_fr',
    name: 'Français',
    coefficient: 4,
    color: '#3b82f6',
    goal: 12,
    originType: 'student',
    subjectKind: 'composite',
  };
  const comps = [
    { id: 'c1', subjectId: 'sub_fr', name: 'Orthographe', internalCoefficient: 1, order: 0, goal: 17 },
    { id: 'c2', subjectId: 'sub_fr', name: 'Expression', internalCoefficient: 2, order: 1, goal: 14 },
  ];
  // (17*1 + 14*2)/3 = 45/3 = 15
  assert.equal(resolveEffectiveSubjectGoal(compositeSubj, comps), 15);
});

test('10. pickUniqueRandomSubjectColor never reuses existing colors and suggestSubjectIcons ranks multi-context subjects', () => {
  const used = [...SUBJECT_COLOR_PALETTE];
  const synthesized = pickUniqueRandomSubjectColor(used);
  assert.match(synthesized, /^#[0-9a-f]{6}$/);
  assert.equal(
    used.some((c) => c.toLowerCase() === synthesized.toLowerCase()),
    false
  );

  // Partial palette: picked color must not be in subset
  const partialUsed = SUBJECT_COLOR_PALETTE.slice(0, 10);
  const nextColor = pickUniqueRandomSubjectColor(partialUsed);
  assert.equal(
    partialUsed.some((c) => c.toLowerCase() === nextColor.toLowerCase()),
    false
  );

  // Smart contextual icon suggestions
  assert.equal(suggestSubjectIcons('Intelligence Artificielle & Robotique').primary, 'Bot');
  assert.equal(suggestSubjectIcons('Bases de données SQL').primary, 'Database');
  assert.equal(suggestSubjectIcons('Droit constitutionnel').primary, 'Scale');
  assert.equal(suggestSubjectIcons('Anatomie & Médecine').primary, 'HeartPulse');
  const compound = suggestSubjectIcons('Physique-Chimie appliquée');
  assert.ok(compound.suggestions.includes('Atom'));
  assert.ok(compound.suggestions.includes('FlaskConical'));
});
