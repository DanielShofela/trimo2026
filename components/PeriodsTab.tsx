import React, { useState, useEffect, useMemo } from 'react';
import {
  Grade,
  Language,
  Period,
  PeriodCategory,
  PeriodRecordMode,
  PeriodStatus,
  Subject,
  SubjectComponent,
} from '../types';
import { Plus, Edit, Trash2, History, ArrowRightLeft, Calculator, PenLine } from 'lucide-react';
import { translations } from '../translations';
import ConfirmationModal from './ConfirmationModal';
import {
  computeAnnualAverage,
  computePeriodAverageHybrid,
  getPeriodYearKey,
  getSchoolYear,
} from '../src/domain/academicEngine';

type Translation = typeof translations.fr;

interface PeriodsTabProps {
  periods: Period[];
  grades?: Grade[];
  subjects?: Subject[];
  subjectComponents?: SubjectComponent[];
  addPeriod: (period: Omit<Period, 'id'>) => void;
  updatePeriod: (period: Period) => void;
  deletePeriod: (periodId: string) => void;
  onConvertSummaryToDetailed?: (period: Period) => Promise<void>;
  activePeriodId: string | null;
  setActivePeriodId: (id: string) => void;
  calculatedPeriodGoal: number;
  isReadOnly?: boolean;
  language?: Language;
  t: Translation;
}

const getTodayDateString = () => new Date().toISOString().split('T')[0];

const initialFormState = {
  name: '',
  startDate: getTodayDateString(),
  endDate: getTodayDateString(),
  goal: '' as number | string,
  academicYearLabel: getSchoolYear(getTodayDateString()),
  periodCategory: 'trimester' as PeriodCategory,
  recordMode: 'detailed' as PeriodRecordMode,
  periodAverage: '' as number | string,
  annualWeight: '1',
  status: 'active' as PeriodStatus,
  comment: '',
};

const PeriodsTab: React.FC<PeriodsTabProps> = ({
  periods,
  grades = [],
  subjects = [],
  subjectComponents = [],
  addPeriod,
  updatePeriod,
  deletePeriod,
  onConvertSummaryToDetailed,
  activePeriodId,
  setActivePeriodId,
  calculatedPeriodGoal,
  isReadOnly = false,
  language = 'fr',
  t,
}) => {
  const isFr = language === 'fr';
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isHistoricalPreset, setIsHistoricalPreset] = useState(false);
  const [editingPeriod, setEditingPeriod] = useState<Period | null>(null);
  const [formData, setFormData] = useState(initialFormState);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [periodToDelete, setPeriodToDelete] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [yearFilter, setYearFilter] = useState<string>('ALL');

  useEffect(() => {
    if (editingPeriod) {
      const startIso = new Date(editingPeriod.startDate).toISOString().split('T')[0];
      const endIso = new Date(editingPeriod.endDate).toISOString().split('T')[0];
      setFormData({
        name: editingPeriod.name,
        startDate: startIso,
        endDate: endIso,
        goal: editingPeriod.goal ?? '',
        academicYearLabel:
          editingPeriod.academicYearLabel || getPeriodYearKey(editingPeriod),
        periodCategory: editingPeriod.periodCategory || 'trimester',
        recordMode: editingPeriod.recordMode || 'detailed',
        periodAverage:
          typeof editingPeriod.periodAverage === 'number'
            ? editingPeriod.periodAverage
            : '',
        annualWeight: String(editingPeriod.annualWeight ?? 1),
        status: editingPeriod.status || 'active',
        comment: editingPeriod.comment || '',
      });
      setIsHistoricalPreset(editingPeriod.recordMode === 'summary');
      setIsFormOpen(true);
    } else if (!isFormOpen) {
      setFormData(initialFormState);
    }
  }, [editingPeriod, isFormOpen]);

  const yearGroups = useMemo(() => {
    const map = new Map<string, Period[]>();
    const sorted = [...periods].sort(
      (a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime()
    );
    sorted.forEach((p) => {
      const key = getPeriodYearKey(p);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(p);
    });
    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [periods]);

  const availableYears = useMemo(() => yearGroups.map(([k]) => k), [yearGroups]);

  const visibleYearGroups = useMemo(() => {
    if (yearFilter === 'ALL') return yearGroups;
    return yearGroups.filter(([year]) => year === yearFilter);
  }, [yearGroups, yearFilter]);

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => {
      const next = { ...prev, [name]: value };
      if (name === 'startDate' && value && !editingPeriod) {
        next.academicYearLabel = getSchoolYear(value);
      }
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || formData.name.trim() === '') return;

    if (new Date(formData.endDate) < new Date(formData.startDate)) {
      setFormError(t.endDateBeforeStartDateError);
      return;
    }

    const goalValue = parseFloat(String(formData.goal).replace(',', '.'));
    if (!isNaN(goalValue) && (goalValue < 0 || goalValue > 20)) {
      setFormError(t.goalValidationError);
      return;
    }

    const avgValue = parseFloat(String(formData.periodAverage).replace(',', '.'));
    if (formData.recordMode === 'summary') {
      if (isNaN(avgValue) || avgValue < 0 || avgValue > 20) {
        setFormError(
          isFr
            ? 'Veuillez saisir une moyenne globale valide entre 0 et 20 pour une période synthétique.'
            : 'Please enter a valid summary average between 0 and 20.'
        );
        return;
      }
    }

    const weightValue = parseFloat(String(formData.annualWeight).replace(',', '.'));
    if (isNaN(weightValue) || weightValue <= 0) {
      setFormError(
        isFr
          ? 'Le poids annuel doit être supérieur à 0.'
          : 'Annual weight must be greater than 0.'
      );
      return;
    }

    setFormError(null);

    const periodData: Omit<Period, 'id'> = {
      name: formData.name.trim(),
      startDate: new Date(formData.startDate).toISOString(),
      endDate: new Date(formData.endDate).toISOString(),
      goal: isNaN(goalValue) ? undefined : goalValue,
      academicYearLabel: formData.academicYearLabel.trim() || getSchoolYear(formData.startDate),
      periodCategory: formData.periodCategory,
      recordMode: formData.recordMode,
      periodAverage: formData.recordMode === 'summary' ? avgValue : undefined,
      annualWeight: weightValue,
      status: formData.status,
      source: formData.recordMode === 'summary' ? 'manual' : 'calculated',
      comment: formData.comment.trim() || undefined,
    };

    if (editingPeriod) {
      updatePeriod({ ...editingPeriod, ...periodData });
    } else {
      addPeriod(periodData);
    }
    closeForm();
  };

  const openStandardForm = () => {
    setEditingPeriod(null);
    setIsHistoricalPreset(false);
    setFormData(initialFormState);
    setIsFormOpen(true);
  };

  const openHistoricalForm = () => {
    setEditingPeriod(null);
    setIsHistoricalPreset(true);
    const lastYear = new Date().getFullYear() - 1;
    const defaultStart = `${lastYear}-09-01`;
    const defaultEnd = `${lastYear}-12-20`;
    setFormData({
      ...initialFormState,
      name: isFr ? `Trimestre 1 (${lastYear}-${lastYear + 1})` : `Term 1 (${lastYear}-${lastYear + 1})`,
      startDate: defaultStart,
      endDate: defaultEnd,
      academicYearLabel: `${lastYear}-${lastYear + 1}`,
      periodCategory: 'trimester',
      recordMode: 'summary',
      status: 'completed',
      annualWeight: '1',
    });
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setIsHistoricalPreset(false);
    setEditingPeriod(null);
    setFormData(initialFormState);
    setFormError(null);
  };

  const handleEdit = (period: Period) => {
    setEditingPeriod(period);
  };

  const handleDeleteRequest = (periodId: string) => {
    setPeriodToDelete(periodId);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = () => {
    if (periodToDelete) {
      deletePeriod(periodToDelete);
      setPeriodToDelete(null);
    }
    setIsDeleteModalOpen(false);
  };

  return (
    <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md space-y-6">
      <div className="flex flex-wrap gap-3 justify-between items-center">
        <div>
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t.myPeriods}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Périodes détaillées (notes) et historique passé synthétique (moyenne globale).'
              : 'Detailed periods (with grades) and historical summary periods (overall average).'}
          </p>
        </div>
        {!isReadOnly && !isFormOpen && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={openHistoricalForm}
              className="flex items-center gap-2 bg-indigo-600 text-white px-3.5 py-2 rounded-lg text-sm font-semibold hover:bg-indigo-700 transition-colors"
            >
              <History size={16} />
              {isFr ? 'Ajouter une période passée' : 'Add Past Period'}
            </button>
            <button
              type="button"
              onClick={openStandardForm}
              className="flex items-center gap-2 bg-green-500 text-white px-4 py-2 rounded-lg text-sm font-semibold hover:bg-green-600 transition-colors"
            >
              <Plus size={18} />
              {t.add}
            </button>
          </div>
        )}
      </div>

      {!isReadOnly && isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="p-4 border dark:border-slate-700 rounded-lg space-y-4 bg-slate-50 dark:bg-slate-800/50"
        >
          <h3 className="font-semibold text-lg">
            {editingPeriod
              ? t.editPeriodTitle
              : isHistoricalPreset
                ? isFr
                  ? 'Ajouter une période scolaire passée'
                  : 'Add Past Academic Period'
                : t.newPeriodTitle}
          </h3>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="name" className="block text-sm font-medium mb-1">
                {t.periodNamePlaceholder}
              </label>
              <input
                type="text"
                id="name"
                name="name"
                value={formData.name}
                onChange={handleInputChange}
                placeholder={t.periodNamePlaceholder}
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                required
              />
            </div>

            <div>
              <label htmlFor="academicYearLabel" className="block text-sm font-medium mb-1">
                {isFr ? 'Année scolaire' : 'Academic Year'}
              </label>
              <input
                type="text"
                id="academicYearLabel"
                name="academicYearLabel"
                value={formData.academicYearLabel}
                onChange={handleInputChange}
                placeholder="2024-2025"
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              />
            </div>

            <div>
              <label htmlFor="periodCategory" className="block text-sm font-medium mb-1">
                {isFr ? 'Catégorie' : 'Category'}
              </label>
              <select
                id="periodCategory"
                name="periodCategory"
                value={formData.periodCategory}
                onChange={handleInputChange}
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              >
                <option value="trimester">{isFr ? 'Trimestre' : 'Trimester'}</option>
                <option value="semester">{isFr ? 'Semestre' : 'Semester'}</option>
                <option value="academic_year">{isFr ? 'Année complète' : 'Full Year'}</option>
                <option value="custom">{isFr ? 'Personnalisée' : 'Custom'}</option>
              </select>
            </div>

            <div>
              <label htmlFor="recordMode" className="block text-sm font-medium mb-1">
                {isFr ? 'Mode de suivi' : 'Record Mode'}
              </label>
              <select
                id="recordMode"
                name="recordMode"
                value={formData.recordMode}
                onChange={handleInputChange}
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              >
                <option value="detailed">
                  {isFr ? 'Détaillée (matières & notes)' : 'Detailed (subjects & grades)'}
                </option>
                <option value="summary">
                  {isFr ? 'Synthétique (moyenne globale directe)' : 'Summary (direct period average)'}
                </option>
              </select>
            </div>

            <div>
              <label htmlFor="status" className="block text-sm font-medium mb-1">
                {isFr ? 'Statut' : 'Status'}
              </label>
              <select
                id="status"
                name="status"
                value={formData.status}
                onChange={handleInputChange}
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              >
                <option value="active">{isFr ? 'En cours' : 'Active'}</option>
                <option value="completed">{isFr ? 'Terminée' : 'Completed'}</option>
                <option value="upcoming">{isFr ? 'À venir' : 'Upcoming'}</option>
              </select>
            </div>

            <div>
              <label htmlFor="startDate" className="block text-sm font-medium mb-1">
                {t.startDate}
              </label>
              <input
                type="date"
                id="startDate"
                name="startDate"
                value={formData.startDate}
                onChange={handleInputChange}
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                required
              />
            </div>

            <div>
              <label htmlFor="endDate" className="block text-sm font-medium mb-1">
                {t.endDate}
              </label>
              <input
                type="date"
                id="endDate"
                name="endDate"
                value={formData.endDate}
                onChange={handleInputChange}
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                required
              />
            </div>

            <div>
              <label htmlFor="annualWeight" className="block text-sm font-medium mb-1">
                {isFr ? 'Poids dans la moyenne annuelle' : 'Weight in Annual Average'}
              </label>
              <input
                type="number"
                id="annualWeight"
                name="annualWeight"
                value={formData.annualWeight}
                onChange={handleInputChange}
                min="0.1"
                max="10"
                step="0.5"
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              />
            </div>

            {formData.recordMode === 'summary' && (
              <div>
                <label htmlFor="periodAverage" className="block text-sm font-medium mb-1">
                  {isFr ? 'Moyenne obtenue (/20)' : 'Recorded Period Average (/20)'}
                </label>
                <input
                  type="number"
                  id="periodAverage"
                  name="periodAverage"
                  value={formData.periodAverage}
                  onChange={handleInputChange}
                  min="0"
                  max="20"
                  step="0.01"
                  placeholder="Ex: 14.35"
                  className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                  required
                />
              </div>
            )}

            <div>
              <label htmlFor="goal" className="block text-sm font-medium mb-1">
                {t.periodManualGoalLabel}
              </label>
              <input
                type="number"
                id="goal"
                name="goal"
                value={formData.goal}
                onChange={handleInputChange}
                placeholder={t.periodManualGoalPlaceholder(calculatedPeriodGoal.toFixed(2))}
                min="0"
                max="20"
                step="0.5"
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              />
            </div>

            <div className="md:col-span-3">
              <label htmlFor="comment" className="block text-sm font-medium mb-1">
                {t.commentPlaceholder}
              </label>
              <input
                type="text"
                id="comment"
                name="comment"
                value={formData.comment}
                onChange={handleInputChange}
                placeholder={
                  isFr
                    ? 'Ex: Félicitations du conseil de classe (optionnel)'
                    : 'Optional comment or honors'
                }
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              />
            </div>
          </div>

          {formData.recordMode === 'summary' && (
            <p className="text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/30 p-2.5 rounded-lg">
              {isFr
                ? 'Aucune note fictive ne sera générée. Cette période apparaîtra dans la progression générale et la moyenne annuelle avec la mention « Saisie manuelle », sans polluer le suivi par matière.'
                : 'No synthetic grades will be generated. This period appears in overall progression and annual averages tagged as Manual Entry without altering per-subject charts.'}
            </p>
          )}

          {formError && <p className="text-xs text-red-600 dark:text-red-400">{formError}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeForm}
              className="bg-slate-300 dark:bg-slate-600 text-slate-800 dark:text-slate-100 px-4 py-2 rounded-lg hover:bg-slate-400 dark:hover:bg-slate-500 transition-colors"
            >
              {t.cancel}
            </button>
            <button
              type="submit"
              className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
            >
              {editingPeriod ? t.save : t.add}
            </button>
          </div>
        </form>
      )}

      {periods.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
          <div>
            <label htmlFor="active-period" className="block text-sm font-medium mb-1.5">
              {t.activePeriod}:
            </label>
            <select
              id="active-period"
              value={activePeriodId || ''}
              onChange={(e) => setActivePeriodId(e.target.value)}
              className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
            >
              {periods.map((period) => (
                <option key={period.id} value={period.id}>
                  {period.name} ({getPeriodYearKey(period)})
                </option>
              ))}
            </select>
          </div>

          {availableYears.length > 1 && (
            <div>
              <label htmlFor="year-filter" className="block text-sm font-medium mb-1.5">
                {isFr ? 'Filtrer par année scolaire' : 'Filter by Academic Year'}:
              </label>
              <select
                id="year-filter"
                value={yearFilter}
                onChange={(e) => setYearFilter(e.target.value)}
                className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
              >
                <option value="ALL">{isFr ? 'Toutes les années' : 'All Academic Years'}</option>
                {availableYears.map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Chronological Multi-Year View */}
      <div className="space-y-6">
        {visibleYearGroups.map(([yearLabel, yearPeriods]) => {
          const { annualAverage } = computeAnnualAverage(
            yearPeriods,
            yearPeriods[0],
            grades,
            subjects,
            subjectComponents
          );

          return (
            <div
              key={yearLabel}
              className="border dark:border-slate-700 rounded-xl overflow-hidden"
            >
              <div className="bg-slate-100 dark:bg-slate-900/60 px-4 py-2.5 flex flex-wrap justify-between items-center gap-2 border-b dark:border-slate-700">
                <span className="font-bold text-sm text-slate-800 dark:text-slate-100">
                  {isFr ? 'Année scolaire' : 'Academic Year'} {yearLabel}
                </span>
                <span className="text-xs font-bold tabular-nums px-2.5 py-1 rounded-md bg-purple-100 text-purple-800 dark:bg-purple-900/50 dark:text-purple-200">
                  {t.annualAverage}: {annualAverage > 0 ? `${annualAverage.toFixed(2)}/20` : '—'}
                </span>
              </div>

              <div className="divide-y dark:divide-slate-700">
                {yearPeriods.map((period) => {
                  const effectiveGoal = period.goal ?? calculatedPeriodGoal;
                  const hybrid = computePeriodAverageHybrid(
                    period,
                    grades,
                    subjects,
                    subjectComponents
                  );
                  const isSummary = period.recordMode === 'summary';

                  return (
                    <div
                      key={period.id}
                      className={`p-3 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        period.id === activePeriodId
                          ? 'bg-blue-50/70 dark:bg-blue-900/20'
                          : 'bg-white dark:bg-slate-800'
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-800 dark:text-slate-100">
                            {period.name}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-semibold rounded-md ${
                              isSummary
                                ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'
                                : 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300'
                            }`}
                          >
                            {isSummary ? <PenLine size={11} /> : <Calculator size={11} />}
                            {isSummary
                              ? isFr
                                ? 'Saisie manuelle'
                                : 'Manual entry'
                              : isFr
                                ? 'Calculée'
                                : 'Calculated'}
                          </span>
                          {period.annualWeight && period.annualWeight !== 1 && (
                            <span className="text-[11px] px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                              {isFr ? 'Poids' : 'Weight'}: {period.annualWeight}
                            </span>
                          )}
                          {period.manualSummarySnapshot && !isSummary && (
                            <span className="text-[11px] text-slate-500 dark:text-slate-400">
                              ({isFr ? 'Archive manuelle' : 'Manual snapshot'}:{' '}
                              {period.manualSummarySnapshot.periodAverage.toFixed(2)}/20)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-3">
                          <span>
                            {new Date(period.startDate).toLocaleDateString()} –{' '}
                            {new Date(period.endDate).toLocaleDateString()}
                          </span>
                          {effectiveGoal > 0 && (
                            <span>
                              {t.goal}: {effectiveGoal.toFixed(2)}/20
                            </span>
                          )}
                          {period.comment && <span className="italic">« {period.comment} »</span>}
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <div className="text-right tabular-nums">
                          <span className="text-[11px] text-slate-500 block">
                            {t.overallAverage}
                          </span>
                          <span className="font-bold text-base text-slate-900 dark:text-slate-100">
                            {hybrid.average !== null ? `${hybrid.average.toFixed(2)}/20` : '—'}
                          </span>
                        </div>

                        {!isReadOnly && !period.isArchived && (
                          <div className="flex items-center gap-1">
                            {isSummary && onConvertSummaryToDetailed && (
                              <button
                                type="button"
                                onClick={() => void onConvertSummaryToDetailed(period)}
                                className="p-2 text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-900/30 rounded-lg"
                                title={
                                  isFr
                                    ? 'Convertir en période détaillée (conserve l’archive manuelle)'
                                    : 'Convert to detailed period (preserves manual snapshot)'
                                }
                              >
                                <ArrowRightLeft size={16} />
                              </button>
                            )}
                            <button
                              onClick={() => handleEdit(period)}
                              className="p-2 text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                              aria-label={`${t.editPeriodAction} ${period.name}`}
                            >
                              <Edit size={18} />
                            </button>
                            <button
                              onClick={() => handleDeleteRequest(period.id)}
                              className="p-2 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                              aria-label={`${t.deletePeriodAction} ${period.name}`}
                            >
                              <Trash2 size={18} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}

        {periods.length === 0 && (
          <div className="text-center py-8 text-slate-500 dark:text-slate-400">
            {isFr ? 'Aucune période définie pour le moment.' : 'No periods created yet.'}
          </div>
        )}
      </div>

      <ConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title={t.deleteConfirmationTitle}
        message={t.deletePeriodConfirm}
        confirmText={t.confirmDelete}
        cancelText={t.cancel}
      />
    </div>
  );
};

export default PeriodsTab;