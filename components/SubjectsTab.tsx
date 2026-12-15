import React, { useState, useEffect, useMemo } from 'react';
import {
  Subject,
  Grade,
  SubjectComponent,
  SubjectKind,
  TeachingUnit,
  Language,
} from '../types';
import {
  Plus,
  Edit,
  Trash2,
  TrendingUp,
  ArrowRightCircle,
  TrendingDown,
  HelpCircle,
  Layers,
  ChevronDown,
  ChevronUp,
  ArrowUp,
  ArrowDown,
  GitBranch,
  Shuffle,
} from 'lucide-react';
import { translations } from '../translations';
import ConfirmationModal from './ConfirmationModal';
import IconPicker, { availableIcons, IconName } from './IconPicker';
import {
  computeCompositeSubjectAverage,
  computeCompositeSubjectGoal,
  parseFlexibleDecimal,
  resolveEffectiveSubjectGoal,
} from '../src/domain/academicEngine';
import {
  pickUniqueRandomSubjectColor,
  suggestSubjectIcons,
} from '../src/domain/subjectPresets';

type Translation = typeof translations.fr;

interface SubjectsTabProps {
  subjects: Subject[];
  grades: Grade[];
  subjectComponents?: SubjectComponent[];
  teachingUnits?: TeachingUnit[];
  addSubject: (subject: Omit<Subject, 'id'>) => Promise<string | void> | void;
  updateSubject: (subject: Subject) => void;
  deleteSubject: (subjectId: string) => void;
  onAddComponent?: (comp: Omit<SubjectComponent, 'id' | 'createdAt' | 'updatedAt'>) => Promise<string | void>;
  onUpdateComponent?: (comp: SubjectComponent) => Promise<void>;
  onDeleteComponent?: (componentId: string) => Promise<void>;
  onConvertToComposite?: (
    subject: Subject,
    initialComponentName: string,
    internalCoefficient: number
  ) => Promise<void>;
  isReadOnly?: boolean;
  language?: Language;
  t: Translation;
}

interface DraftComponent {
  tempId: string;
  name: string;
  internalCoefficient: string;
  goal: string;
  color: string;
}

const initialFormState = {
  name: '',
  coefficient: '1',
  color: '#3b82f6',
  goal: '12',
  icon: 'Book' as IconName,
  subjectKind: 'simple' as SubjectKind,
  teachingUnitId: '',
  ecueCredits: '',
};

const SubjectsTab: React.FC<SubjectsTabProps> = ({
  subjects,
  grades,
  subjectComponents = [],
  teachingUnits = [],
  addSubject,
  updateSubject,
  deleteSubject,
  onAddComponent,
  onUpdateComponent,
  onDeleteComponent,
  onConvertToComposite,
  isReadOnly = false,
  language = 'fr',
  t,
}) => {
  const isFr = language === 'fr';
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [formData, setFormData] = useState(initialFormState);
  const [draftComponents, setDraftComponents] = useState<DraftComponent[]>([]);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [subjectToDelete, setSubjectToDelete] = useState<string | null>(null);
  const [isIconManuallySet, setIsIconManuallySet] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [expandedSubjectIds, setExpandedSubjectIds] = useState<Record<string, boolean>>({});

  // Quick component add inside expanded composite row
  const [addingCompForSubjectId, setAddingCompForSubjectId] = useState<string | null>(null);
  const [newCompName, setNewCompName] = useState('');
  const [newCompCoef, setNewCompCoef] = useState('1');
  const [newCompGoal, setNewCompGoal] = useState('');
  const [editingComp, setEditingComp] = useState<SubjectComponent | null>(null);
  const [editingCompName, setEditingCompName] = useState('');
  const [editingCompCoef, setEditingCompCoef] = useState('1');
  const [editingCompGoal, setEditingCompGoal] = useState('');

  // Convert simple -> composite modal
  const [convertingSubject, setConvertingSubject] = useState<Subject | null>(null);
  const [convertInitialName, setConvertInitialName] = useState('');
  const [convertInitialCoef, setConvertInitialCoef] = useState('1');
  const [convertBusy, setConvertBusy] = useState(false);

  useEffect(() => {
    if (editingSubject) {
      const existingComps = subjectComponents.filter((c) => c.subjectId === editingSubject.id);
      const autoGoal =
        editingSubject.subjectKind === 'composite'
          ? computeCompositeSubjectGoal(existingComps)
          : null;
      setFormData({
        name: editingSubject.name,
        coefficient: String(editingSubject.coefficient),
        color: editingSubject.color,
        goal: String(autoGoal ?? editingSubject.goal),
        icon: (editingSubject.icon as IconName) || 'Book',
        subjectKind: editingSubject.subjectKind || 'simple',
        teachingUnitId: editingSubject.teachingUnitId || '',
        ecueCredits:
          typeof editingSubject.ecueCredits === 'number'
            ? String(editingSubject.ecueCredits)
            : '',
      });
      setIsIconManuallySet(true);
      setIsFormOpen(true);
    } else {
      setFormData(initialFormState);
      setDraftComponents([]);
      setIsIconManuallySet(false);
    }
  }, [editingSubject, subjectComponents]);

  const iconSuggestionResult = useMemo(
    () => suggestSubjectIcons(formData.name),
    [formData.name]
  );

  useEffect(() => {
    if (!isFormOpen || isIconManuallySet || editingSubject) return;
    if (iconSuggestionResult.primary !== formData.icon) {
      setFormData((prev) => ({ ...prev, icon: iconSuggestionResult.primary }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [iconSuggestionResult.primary, isFormOpen, isIconManuallySet, editingSubject]);

  const compositeCalcBySubject = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeCompositeSubjectAverage>>();
    subjects.forEach((subj) => {
      map.set(subj.id, computeCompositeSubjectAverage(grades, subj, subjectComponents));
    });
    return map;
  }, [subjects, grades, subjectComponents]);

  const draftAutoGoal = useMemo(() => {
    if (formData.subjectKind !== 'composite' || editingSubject) return null;
    return computeCompositeSubjectGoal(draftComponents);
  }, [formData.subjectKind, editingSubject, draftComponents]);

  const editingAutoGoal = useMemo(() => {
    if (formData.subjectKind !== 'composite' || !editingSubject) return null;
    const existing = subjectComponents.filter((c) => c.subjectId === editingSubject.id);
    return computeCompositeSubjectGoal(existing);
  }, [formData.subjectKind, editingSubject, subjectComponents]);

  const effectiveFormAutoGoal = editingSubject ? editingAutoGoal : draftAutoGoal;

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }));
  };

  const handleIconChange = (iconName: IconName) => {
    setIsIconManuallySet(true);
    setFormData((prev) => ({ ...prev, icon: iconName }));
  };

  const handleShuffleColor = () => {
    const usedColors = [
      ...subjects
        .filter((s) => !editingSubject || s.id !== editingSubject.id)
        .map((s) => s.color),
      formData.color,
    ];
    const nextColor = pickUniqueRandomSubjectColor(usedColors);
    setFormData((prev) => ({ ...prev, color: nextColor }));
  };

  const handleAddDraftComponent = () => {
    setDraftComponents((prev) => {
      const nextColor = pickUniqueRandomSubjectColor([
        ...subjects.map((s) => s.color),
        formData.color,
        ...prev.map((d) => d.color),
      ]);
      return [
        ...prev,
        {
          tempId: `draft_${Date.now()}_${prev.length}`,
          name: '',
          internalCoefficient: '1',
          goal: '',
          color: nextColor,
        },
      ];
    });
  };

  const handleUpdateDraftComponent = (
    tempId: string,
    patch: Partial<DraftComponent>
  ) => {
    setDraftComponents((prev) =>
      prev.map((d) => (d.tempId === tempId ? { ...d, ...patch } : d))
    );
  };

  const handleRemoveDraftComponent = (tempId: string) => {
    setDraftComponents((prev) => prev.filter((d) => d.tempId !== tempId));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isReadOnly || formData.name.trim() === '') return;

    const coefNum = parseFlexibleDecimal(formData.coefficient);
    if (coefNum === null || coefNum < 0.01 || coefNum > 1000) {
      setFormError(
        isFr
          ? 'Le coefficient doit être un nombre valide compris entre 0,01 et 1000.'
          : 'Coefficient must be a valid number between 0.01 and 1000.'
      );
      return;
    }

    const manualGoalNum = parseFlexibleDecimal(formData.goal);
    const resolvedGoal = effectiveFormAutoGoal !== null ? effectiveFormAutoGoal : manualGoalNum;
    if (resolvedGoal === null || resolvedGoal < 0 || resolvedGoal > 20) {
      setFormError(t.goalValidationError);
      return;
    }

    if (formData.subjectKind === 'composite' && !editingSubject) {
      const validDrafts = draftComponents.filter((d) => d.name.trim().length > 0);
      if (validDrafts.length === 0) {
        setFormError(
          isFr
            ? 'Une matière composée doit contenir au moins une composante.'
            : 'A composite subject must have at least one component.'
        );
        return;
      }
      const normalizedNames = validDrafts.map((d) => d.name.trim().toLowerCase());
      if (normalizedNames.includes(formData.name.trim().toLowerCase())) {
        setFormError(
          isFr
            ? 'Une composante ne peut pas porter exactement le même nom circulaire que la matière parente.'
            : 'A component cannot reference or duplicate the parent subject itself.'
        );
        return;
      }
      for (const d of validDrafts) {
        const dCoef = parseFlexibleDecimal(d.internalCoefficient);
        if (dCoef === null || dCoef < 0.01 || dCoef > 1000) {
          setFormError(
            isFr
              ? `Le coefficient de "${d.name.trim()}" doit être compris entre 0,01 et 1000.`
              : `Coefficient for "${d.name.trim()}" must be between 0.01 and 1000.`
          );
          return;
        }
        const dGoal = parseFlexibleDecimal(d.goal);
        if (d.goal.trim() !== '' && (dGoal === null || dGoal < 0 || dGoal > 20)) {
          setFormError(
            isFr
              ? `Le sous-objectif de "${d.name.trim()}" doit être compris entre 0 et 20.`
              : `Sub-objective for "${d.name.trim()}" must be between 0 and 20.`
          );
          return;
        }
      }
    }

    setFormError(null);
    const creditsNum = parseFlexibleDecimal(formData.ecueCredits);
    const payload: Omit<Subject, 'id'> = {
      name: formData.name.trim(),
      coefficient: coefNum,
      color: formData.color,
      goal: resolvedGoal,
      icon: formData.icon,
      subjectKind: formData.subjectKind,
      teachingUnitId: formData.teachingUnitId || null,
      ecueCredits: creditsNum !== null && creditsNum >= 0 ? creditsNum : undefined,
    };

    if (editingSubject) {
      updateSubject({ ...editingSubject, ...payload });
    } else {
      const createdId = await addSubject(payload);
      if (
        createdId &&
        formData.subjectKind === 'composite' &&
        onAddComponent
      ) {
        const validDrafts = draftComponents.filter((d) => d.name.trim().length > 0);
        for (let idx = 0; idx < validDrafts.length; idx++) {
          const d = validDrafts[idx];
          const cCoef = parseFlexibleDecimal(d.internalCoefficient);
          const gNum = parseFlexibleDecimal(d.goal);
          await onAddComponent({
            subjectId: createdId,
            name: d.name.trim(),
            internalCoefficient: cCoef !== null && cCoef >= 0.01 ? cCoef : 1,
            order: idx,
            goal: gNum !== null && gNum >= 0 && gNum <= 20 ? gNum : undefined,
            color: d.color || formData.color,
          });
        }
        setExpandedSubjectIds((prev) => ({ ...prev, [createdId]: true }));
      }
    }
    closeForm();
  };

  const openForm = () => {
    const existingColors = subjects.map((s) => s.color);
    const parentColor = pickUniqueRandomSubjectColor(existingColors);
    const draft0Color = pickUniqueRandomSubjectColor([...existingColors, parentColor]);
    const draft1Color = pickUniqueRandomSubjectColor([
      ...existingColors,
      parentColor,
      draft0Color,
    ]);

    setEditingSubject(null);
    setFormData({
      ...initialFormState,
      color: parentColor,
    });
    setDraftComponents([
      {
        tempId: 'draft_0',
        name: isFr ? 'Grammaire' : 'Grammar',
        internalCoefficient: '1',
        goal: '',
        color: draft0Color,
      },
      {
        tempId: 'draft_1',
        name: isFr ? 'Expression écrite' : 'Written Expression',
        internalCoefficient: '1',
        goal: '',
        color: draft1Color,
      },
    ]);
    setIsFormOpen(true);
  };

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingSubject(null);
    setFormData(initialFormState);
    setDraftComponents([]);
    setFormError(null);
  };

  const handleEdit = (subject: Subject) => {
    setEditingSubject(subject);
  };

  const handleDeleteRequest = (subjectId: string) => {
    setSubjectToDelete(subjectId);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = () => {
    if (subjectToDelete) {
      deleteSubject(subjectToDelete);
      setSubjectToDelete(null);
    }
    setIsDeleteModalOpen(false);
  };

  const handleSaveNewComponent = async (subject: Subject) => {
    if (!onAddComponent || !newCompName.trim()) return;
    const existing = subjectComponents.filter((c) => c.subjectId === subject.id);
    const coef = parseFlexibleDecimal(newCompCoef);
    const goal = parseFlexibleDecimal(newCompGoal);
    const uniqueCompColor = pickUniqueRandomSubjectColor([
      ...subjects.map((s) => s.color),
      ...subjectComponents.map((c) => c.color),
    ]);
    await onAddComponent({
      subjectId: subject.id,
      name: newCompName.trim(),
      internalCoefficient: coef !== null && coef >= 0.01 ? coef : 1,
      order: existing.length,
      goal: goal !== null && goal >= 0 && goal <= 20 ? goal : undefined,
      color: uniqueCompColor,
    });
    setAddingCompForSubjectId(null);
    setNewCompName('');
    setNewCompCoef('1');
    setNewCompGoal('');
  };

  const handleMoveComponent = async (
    comps: SubjectComponent[],
    index: number,
    direction: -1 | 1
  ) => {
    if (!onUpdateComponent) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= comps.length) return;
    const current = comps[index];
    const target = comps[targetIdx];
    await onUpdateComponent({ ...current, order: targetIdx });
    await onUpdateComponent({ ...target, order: index });
  };

  const handleConfirmConvert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!convertingSubject || !onConvertToComposite) return;
    const coef = parseFlexibleDecimal(convertInitialCoef);
    setConvertBusy(true);
    try {
      await onConvertToComposite(
        convertingSubject,
        convertInitialName.trim() ||
          (isFr ? `${convertingSubject.name} — Tronc commun` : `${convertingSubject.name} — Core`),
        coef !== null && coef >= 0.01 ? coef : 1
      );
      setExpandedSubjectIds((prev) => ({ ...prev, [convertingSubject.id]: true }));
      setConvertingSubject(null);
    } finally {
      setConvertBusy(false);
    }
  };

  const getAverageColorClasses = (average: number | null, goal: number): string => {
    if (average === null) {
      return 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400';
    }
    if (average >= goal) {
      return 'bg-green-100 text-green-800 dark:bg-green-900/60 dark:text-green-200';
    }
    if (average >= 10) {
      return 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200';
    }
    return 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200';
  };

  const getGoalStatusIndicator = (
    average: number | null,
    goal: number
  ): { Icon: React.ElementType; colorClass: string; title: string } => {
    if (average === null) {
      return {
        Icon: HelpCircle,
        colorClass: 'text-slate-400 dark:text-slate-500',
        title: t.noGradesYet,
      };
    }
    const avgStr = average.toFixed(2);
    const goalStr = goal.toString();
    if (average >= goal) {
      return {
        Icon: TrendingUp,
        colorClass: 'text-green-500',
        title: t.goalStatusTitleOnTrack(avgStr, goalStr),
      };
    }
    if (average >= 10) {
      return {
        Icon: ArrowRightCircle,
        colorClass: 'text-blue-500',
        title: t.goalStatusTitleSatisfactory(avgStr, goalStr),
      };
    }
    return {
      Icon: TrendingDown,
      colorClass: 'text-red-500',
      title: t.goalStatusTitleNeedsImprovement(avgStr),
    };
  };

  return (
    <div className="bg-white dark:bg-slate-800 p-4 sm:p-6 rounded-xl shadow-md">
      <div className="flex flex-wrap gap-3 justify-between items-center mb-6">
        <div className="min-w-0">
          <h2 className="text-xl font-bold text-slate-800 dark:text-slate-100">{t.mySubjects}</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isFr
              ? 'Matières simples ou composées avec sous-matières pondérées sans double comptage.'
              : 'Simple or composite subjects with weighted components and zero double-counting.'}
          </p>
        </div>
        {!isReadOnly && !isFormOpen && (
          <button
            onClick={openForm}
            className="flex items-center gap-2 bg-green-500 text-white px-4 py-2 min-h-[40px] rounded-lg font-semibold hover:bg-green-600 transition-colors shrink-0"
          >
            <Plus size={18} />
            {t.add}
          </button>
        )}
      </div>

      {!isReadOnly && isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="mb-6 p-4 border dark:border-slate-700 rounded-lg space-y-4 bg-slate-50 dark:bg-slate-800/50"
        >
          <h3 className="font-semibold text-lg">
            {editingSubject ? t.editSubjectTitle : t.newSubjectTitle}
          </h3>
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="name" className="block text-sm font-medium mb-1">
                  {t.subjectTableHeader}
                </label>
                <input
                  type="text"
                  id="name"
                  name="name"
                  value={formData.name}
                  onChange={handleInputChange}
                  placeholder={t.subjectNamePlaceholder}
                  className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                  required
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">
                  {isFr ? 'Structure de la matière' : 'Subject Structure'}
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, subjectKind: 'simple' }))
                    }
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      formData.subjectKind === 'simple'
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'bg-white dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    {isFr ? 'Matière simple' : 'Simple Subject'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, subjectKind: 'composite' }))
                    }
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors ${
                      formData.subjectKind === 'composite'
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-white dark:bg-slate-700 border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <Layers size={14} />
                    {isFr ? 'Matière composée' : 'Composite Subject'}
                  </button>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label htmlFor="coefficient" className="block text-sm font-medium mb-1">
                  {t.coefficient} ({isFr ? 'bulletin' : 'report'})
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  id="coefficient"
                  name="coefficient"
                  value={formData.coefficient}
                  onChange={handleInputChange}
                  placeholder="Ex: 1,5"
                  className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                  required
                />
              </div>
              <div>
                <label htmlFor="goal" className="flex items-center justify-between gap-2 text-sm font-medium mb-1">
                  <span>{t.goal} (/20)</span>
                  {effectiveFormAutoGoal !== null && (
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                      {isFr ? 'Auto' : 'Auto'}
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  id="goal"
                  name="goal"
                  value={effectiveFormAutoGoal !== null ? String(effectiveFormAutoGoal) : formData.goal}
                  onChange={handleInputChange}
                  readOnly={effectiveFormAutoGoal !== null}
                  placeholder="Ex: 14,75"
                  className={`p-2 border rounded dark:border-slate-600 w-full ${
                    effectiveFormAutoGoal !== null
                      ? 'bg-indigo-50/70 dark:bg-indigo-950/30 text-indigo-900 dark:text-indigo-100 font-semibold cursor-not-allowed'
                      : 'dark:bg-slate-700'
                  }`}
                  required
                />
                {formData.subjectKind === 'composite' && (
                  <p className="text-[11px] text-indigo-600 dark:text-indigo-300 mt-1">
                    {effectiveFormAutoGoal !== null
                      ? isFr
                        ? 'Calculé automatiquement selon les sous-objectifs pondérés.'
                        : 'Auto-calculated from weighted sub-objectives.'
                      : isFr
                        ? 'Calculé automatiquement dès qu’un sous-objectif est saisi.'
                        : 'Auto-calculated once sub-objectives are filled.'}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="color" className="block text-sm font-medium mb-1">
                  {t.color}
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    id="color"
                    name="color"
                    value={formData.color}
                    onChange={handleInputChange}
                    className="h-10 flex-1 p-1 border rounded dark:bg-slate-700 dark:border-slate-600 cursor-pointer"
                  />
                  <button
                    type="button"
                    onClick={handleShuffleColor}
                    title={isFr ? 'Autre couleur aléatoire unique' : 'Pick another unique random color'}
                    aria-label={isFr ? 'Autre couleur aléatoire unique' : 'Pick another unique random color'}
                    className="h-10 px-2.5 rounded border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 text-slate-600 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-600 transition-colors shrink-0"
                  >
                    <Shuffle size={16} />
                  </button>
                </div>
              </div>
            </div>

            {teachingUnits.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="teachingUnitId" className="block text-sm font-medium mb-1">
                    {isFr ? 'Unité d’Enseignement (UE / LMD)' : 'Teaching Unit (UE / ECTS)'}
                  </label>
                  <select
                    id="teachingUnitId"
                    name="teachingUnitId"
                    value={formData.teachingUnitId}
                    onChange={handleInputChange}
                    className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full text-sm"
                  >
                    <option value="">
                      {isFr ? 'Aucune UE (matière autonome)' : 'No UE (standalone subject)'}
                    </option>
                    {teachingUnits.map((ue) => (
                      <option key={ue.id} value={ue.id}>
                        {ue.code ? `${ue.code} — ` : ''}
                        {ue.name} ({ue.credits} ECTS)
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="ecueCredits" className="block text-sm font-medium mb-1">
                    {isFr ? 'Crédits ECTS de l’ECUE (optionnel)' : 'ECUE ECTS Credits (optional)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    id="ecueCredits"
                    name="ecueCredits"
                    value={formData.ecueCredits}
                    onChange={handleInputChange}
                    placeholder="Ex: 3"
                    className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full text-sm"
                  />
                </div>
              </div>
            )}

            {/* Composite initial components editor for new composite subjects */}
            {formData.subjectKind === 'composite' && !editingSubject && (
              <div className="p-3.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50/60 dark:bg-indigo-950/20 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-bold text-indigo-950 dark:text-indigo-200 flex items-center gap-1.5">
                      <Layers size={15} />
                      {isFr
                        ? 'Composantes internes de la matière'
                        : 'Subject Internal Components'}
                    </p>
                    <p className="text-xs text-indigo-700 dark:text-indigo-300">
                      {isFr
                        ? 'Les composantes sans note ne comptent jamais comme 0.'
                        : 'Components without grades are never counted as 0.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddDraftComponent}
                    className="px-2.5 py-1 rounded-md bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 inline-flex items-center gap-1"
                  >
                    <Plus size={14} />
                    {isFr ? 'Composante' : 'Component'}
                  </button>
                </div>

                <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-2 text-[11px] font-semibold text-indigo-800 dark:text-indigo-300">
                  <span className="col-span-6">{isFr ? 'Sous-matière' : 'Component'}</span>
                  <span className="col-span-2">{isFr ? 'Coef' : 'Coef'}</span>
                  <span className="col-span-2">{isFr ? 'Obj. /20' : 'Goal /20'}</span>
                  <span className="col-span-2 text-right">{isFr ? 'Couleur' : 'Color'}</span>
                </div>
                <div className="space-y-2">
                  {draftComponents.map((comp, idx) => (
                    <div
                      key={comp.tempId}
                      className="grid grid-cols-12 gap-2 items-center bg-white dark:bg-slate-800 p-2 rounded-md border border-slate-200 dark:border-slate-700"
                    >
                      <input
                        type="text"
                        value={comp.name}
                        onChange={(e) =>
                          handleUpdateDraftComponent(comp.tempId, { name: e.target.value })
                        }
                        placeholder={`${isFr ? 'Composante' : 'Component'} ${idx + 1}`}
                        className="col-span-12 sm:col-span-6 p-2 sm:p-1.5 text-xs border rounded dark:bg-slate-700 dark:border-slate-600 min-w-0"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={comp.internalCoefficient}
                        onChange={(e) =>
                          handleUpdateDraftComponent(comp.tempId, {
                            internalCoefficient: e.target.value,
                          })
                        }
                        placeholder={isFr ? 'Coef' : 'Coef'}
                        title={isFr ? 'Coefficient interne' : 'Internal coefficient'}
                        className="col-span-4 sm:col-span-2 p-2 sm:p-1.5 text-xs border rounded dark:bg-slate-700 dark:border-slate-600 min-w-0"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        value={comp.goal}
                        onChange={(e) =>
                          handleUpdateDraftComponent(comp.tempId, { goal: e.target.value })
                        }
                        placeholder={isFr ? 'Obj.' : 'Goal'}
                        title={isFr ? 'Sous-objectif /20' : 'Sub-objective /20'}
                        className="col-span-4 sm:col-span-2 p-2 sm:p-1.5 text-xs border rounded dark:bg-slate-700 dark:border-slate-600 min-w-0"
                      />
                      <input
                        type="color"
                        value={comp.color}
                        onChange={(e) =>
                          handleUpdateDraftComponent(comp.tempId, { color: e.target.value })
                        }
                        className="col-span-2 sm:col-span-1 h-8 sm:h-7 w-full p-0.5 border rounded dark:bg-slate-700 dark:border-slate-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftComponent(comp.tempId)}
                        className="col-span-2 sm:col-span-1 p-2 sm:p-1 text-red-500 hover:text-red-700 flex justify-center items-center"
                        aria-label={t.confirmDelete}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <IconPicker
              value={formData.icon}
              onChange={handleIconChange}
              suggestedIcons={iconSuggestionResult.suggestions}
              language={language}
              t={t}
            />
          </div>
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
              {editingSubject ? t.save : t.add}
            </button>
          </div>
        </form>
      )}

      <div>
        <div className="hidden sm:grid grid-cols-12 gap-4 px-3 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 border-b-2 dark:border-slate-700">
          <div className="col-span-5">{t.subjectTableHeader}</div>
          <div className="col-span-2 text-center">{t.coefficient}</div>
          <div className="col-span-2 text-center">{t.goal}</div>
          <div className="col-span-1 text-center">{t.average}</div>
          <div className="col-span-2 text-right">{t.actions}</div>
        </div>

        <div className="space-y-2 sm:space-y-0 mt-2">
          {subjects.map((subject) => {
            const calc = compositeCalcBySubject.get(subject.id);
            const average = calc ? calc.average : null;
            const isComposite = subject.subjectKind === 'composite';
            const comps = subjectComponents
              .filter((c) => c.subjectId === subject.id)
              .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
            const isExpanded = Boolean(expandedSubjectIds[subject.id]);
            const effectiveGoal = resolveEffectiveSubjectGoal(subject, subjectComponents);
            const hasAutoGoal = isComposite && computeCompositeSubjectGoal(comps) !== null;
            const averageColorClasses = getAverageColorClasses(average, effectiveGoal);
            const { Icon: GoalIcon, colorClass: goalColorClass, title: goalTitle } =
              getGoalStatusIndicator(average, effectiveGoal);
            const Icon =
              (subject.icon && availableIcons[subject.icon as IconName]) || availableIcons.Book;

            return (
              <div
                key={subject.id}
                className="bg-slate-50 dark:bg-slate-700/50 rounded-lg p-3 sm:bg-transparent sm:dark:bg-transparent sm:p-0 sm:rounded-none sm:border-b sm:dark:border-slate-700"
              >
                <div className="sm:grid sm:grid-cols-12 sm:gap-4 sm:items-center sm:py-2 sm:px-3">
                  {/* Desktop */}
                  <div className="hidden sm:flex col-span-5 items-center gap-2.5 min-w-0">
                    {isComposite && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedSubjectIds((prev) => ({
                            ...prev,
                            [subject.id]: !prev[subject.id],
                          }))
                        }
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-indigo-600 dark:text-indigo-400"
                        aria-label={
                          isFr ? 'Déplier les composantes' : 'Expand subject components'
                        }
                      >
                        {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                      </button>
                    )}
                    <Icon size={20} style={{ color: subject.color }} className="flex-shrink-0" />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {subject.name}
                        </span>
                        {isComposite && (
                          <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[11px] font-semibold rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300">
                            <Layers size={11} />
                            {comps.length} {isFr ? 'comp.' : 'comp.'}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="hidden sm:block col-span-2 text-center text-slate-600 dark:text-slate-400 tabular-nums">
                    {subject.coefficient}
                  </div>
                  <div className="hidden sm:flex col-span-2 text-center text-slate-600 dark:text-slate-400 justify-center items-center gap-2 tabular-nums">
                    <span title={hasAutoGoal ? (isFr ? 'Calculé automatiquement selon les sous-objectifs' : 'Auto-calculated from sub-objectives') : undefined}>
                      {effectiveGoal}/20
                    </span>
                    <GoalIcon size={16} className={goalColorClass} title={goalTitle} />
                  </div>
                  <div className="hidden sm:flex col-span-1 justify-center items-center tabular-nums">
                    {average !== null ? (
                      <span
                        className={`px-2 py-1 text-xs font-bold rounded-full ${averageColorClasses}`}
                      >
                        {average.toFixed(2)}
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">—</span>
                    )}
                  </div>
                  <div className="hidden sm:flex col-span-2 justify-end items-center gap-0.5">
                    {!isReadOnly && !isComposite && onConvertToComposite && (
                      <button
                        type="button"
                        onClick={() => {
                          setConvertingSubject(subject);
                          setConvertInitialName(
                            isFr ? 'Évaluation générale' : 'Core Evaluation'
                          );
                          setConvertInitialCoef('1');
                        }}
                        className="p-2 text-indigo-500 hover:text-indigo-700 dark:text-indigo-400 dark:hover:text-indigo-300"
                        title={
                          isFr
                            ? 'Convertir en matière composée'
                            : 'Convert to composite subject'
                        }
                        aria-label={
                          isFr
                            ? `Convertir ${subject.name} en matière composée`
                            : `Convert ${subject.name} to composite`
                        }
                      >
                        <GitBranch size={16} />
                      </button>
                    )}
                    {!isReadOnly && (
                      <>
                        <button
                          onClick={() => handleEdit(subject)}
                          className="p-2 text-blue-500 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300"
                          aria-label={`${t.editSubjectTitle} ${subject.name}`}
                        >
                          <Edit size={18} />
                        </button>
                        <button
                          onClick={() => handleDeleteRequest(subject.id)}
                          className="p-2 text-red-500 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300"
                          aria-label={`${t.deleteSubjectAction} ${subject.name}`}
                        >
                          <Trash2 size={18} />
                        </button>
                      </>
                    )}
                  </div>

                  {/* Mobile */}
                  <div className="sm:hidden">
                    <div className="flex justify-between items-start gap-2">
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {isComposite && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSubjectIds((prev) => ({
                                ...prev,
                                [subject.id]: !prev[subject.id],
                              }))
                            }
                            className="p-1.5 rounded bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300 shrink-0"
                          >
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        )}
                        <Icon
                          size={22}
                          style={{ color: subject.color }}
                          className="flex-shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="font-semibold text-slate-800 dark:text-slate-200 break-words">
                            {subject.name}
                          </span>
                          {isComposite && (
                            <span className="ml-1.5 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                              ({comps.length} {isFr ? 'comp.' : 'comp.'})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="tabular-nums shrink-0">
                        {average !== null ? (
                          <span
                            className={`px-3 py-1 text-sm font-bold rounded-full ${averageColorClasses}`}
                          >
                            {average.toFixed(2)}
                          </span>
                        ) : (
                          <span className="font-bold text-lg text-slate-500 dark:text-slate-400">
                            —
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap justify-between items-center gap-2 mt-2">
                      <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                        <span>
                          {t.coefficient}:{' '}
                          <span className="font-medium">{subject.coefficient}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          {t.goal}: <span className="font-medium">{effectiveGoal}/20</span>
                          <GoalIcon size={14} className={goalColorClass} title={goalTitle} />
                        </span>
                      </div>
                      {!isReadOnly && (
                        <div className="flex items-center -my-2">
                          {!isComposite && onConvertToComposite && (
                            <button
                              type="button"
                              onClick={() => {
                                setConvertingSubject(subject);
                                setConvertInitialName(
                                  isFr ? 'Évaluation générale' : 'Core Evaluation'
                                );
                                setConvertInitialCoef('1');
                              }}
                              className="p-2 text-indigo-500 hover:text-indigo-700"
                              title={
                                isFr
                                  ? 'Convertir en matière composée'
                                  : 'Convert to composite'
                              }
                            >
                              <GitBranch size={16} />
                            </button>
                          )}
                          <button
                            onClick={() => handleEdit(subject)}
                            className="p-2 text-blue-500 hover:text-blue-700"
                            aria-label={`${t.editSubjectTitle} ${subject.name}`}
                          >
                            <Edit size={18} />
                          </button>
                          <button
                            onClick={() => handleDeleteRequest(subject.id)}
                            className="p-2 text-red-500 hover:text-red-700"
                            aria-label={`${t.deleteSubjectAction} ${subject.name}`}
                          >
                            <Trash2 size={18} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Expanded Composite Breakdown Panel */}
                {isComposite && isExpanded && (
                  <div className="mt-2 sm:mt-0 sm:mb-2 sm:mx-6 p-3 rounded-lg bg-slate-100/80 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-700 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                          <Layers size={13} />
                          {isFr
                            ? 'Détail des composantes (non notées = exclues du calcul)'
                            : 'Components Breakdown (ungraded excluded, never zero)'}
                        </span>
                        {hasAutoGoal && (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-200 tabular-nums">
                            {isFr
                              ? `Objectif global calculé : ${effectiveGoal}/20`
                              : `Auto parent goal: ${effectiveGoal}/20`}
                          </span>
                        )}
                      </div>
                      {!isReadOnly && onAddComponent && (
                        <button
                          type="button"
                          onClick={() => setAddingCompForSubjectId(subject.id)}
                          className="text-xs font-semibold px-2.5 py-1 rounded bg-indigo-600 text-white hover:bg-indigo-700 inline-flex items-center gap-1"
                        >
                          <Plus size={12} />
                          {isFr ? 'Ajouter composante' : 'Add Component'}
                        </button>
                      )}
                    </div>

                    {calc && calc.breakdown.length > 0 ? (
                      <div className="space-y-1.5">
                        {calc.breakdown.map(({ component, average: compAvg, gradedCount }, idx) => (
                          <div
                            key={component.id}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-md bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs"
                          >
                            {editingComp?.id === component.id ? (
                              <div className="flex flex-wrap items-center gap-2 w-full">
                                <input
                                  type="text"
                                  value={editingCompName}
                                  onChange={(e) => setEditingCompName(e.target.value)}
                                  placeholder={isFr ? 'Nom' : 'Name'}
                                  className="p-1.5 border rounded dark:bg-slate-700 dark:border-slate-600 flex-1 min-w-[140px]"
                                />
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={editingCompCoef}
                                  onChange={(e) => setEditingCompCoef(e.target.value)}
                                  placeholder={isFr ? 'Coef' : 'Coef'}
                                  title={isFr ? 'Coefficient interne' : 'Internal coefficient'}
                                  className="p-1.5 border rounded w-20 dark:bg-slate-700 dark:border-slate-600"
                                />
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  value={editingCompGoal}
                                  onChange={(e) => setEditingCompGoal(e.target.value)}
                                  placeholder={isFr ? 'Obj. /20' : 'Goal /20'}
                                  title={isFr ? 'Sous-objectif /20' : 'Sub-objective /20'}
                                  className="p-1.5 border rounded w-20 dark:bg-slate-700 dark:border-slate-600"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!onUpdateComponent || !editingCompName.trim()) return;
                                    const parsedCoef = parseFlexibleDecimal(editingCompCoef);
                                    const parsedGoal = parseFlexibleDecimal(editingCompGoal);
                                    if (parsedCoef === null || parsedCoef < 0.01 || parsedCoef > 1000) {
                                      return;
                                    }
                                    if (
                                      editingCompGoal.trim() !== '' &&
                                      (parsedGoal === null || parsedGoal < 0 || parsedGoal > 20)
                                    ) {
                                      return;
                                    }
                                    await onUpdateComponent({
                                      ...editingComp,
                                      name: editingCompName.trim(),
                                      internalCoefficient: parsedCoef,
                                      goal:
                                        parsedGoal !== null && parsedGoal >= 0 && parsedGoal <= 20
                                          ? parsedGoal
                                          : undefined,
                                    });
                                    setEditingComp(null);
                                  }}
                                  className="px-2.5 py-1 rounded bg-blue-600 text-white font-semibold"
                                >
                                  {t.save}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingComp(null)}
                                  className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-700"
                                >
                                  {t.cancel}
                                </button>
                              </div>
                            ) : (
                              <>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{
                                      backgroundColor: component.color || subject.color,
                                    }}
                                  />
                                  <span className="font-semibold text-slate-800 dark:text-slate-100">
                                    {component.name}
                                  </span>
                                  <span className="text-slate-500 dark:text-slate-400">
                                    · {isFr ? 'Coef' : 'Coef'}:{' '}
                                    <strong>{component.internalCoefficient}</strong>
                                  </span>
                                  {typeof component.goal === 'number' && !isNaN(component.goal) && (
                                    <span className="text-indigo-600 dark:text-indigo-300 font-medium tabular-nums">
                                      · {isFr ? 'Obj.' : 'Goal'}: {component.goal}/20
                                    </span>
                                  )}
                                  <span className="text-slate-500 dark:text-slate-400">
                                    ({gradedCount} {isFr ? 'note(s)' : 'grade(s)'})
                                  </span>
                                </div>
                                <div className="flex items-center gap-2">
                                  <span className="tabular-nums font-bold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-700 text-slate-800 dark:text-slate-100">
                                    {compAvg !== null
                                      ? `${compAvg.toFixed(2)}/20`
                                      : isFr
                                        ? 'Non notée'
                                        : 'Ungraded'}
                                  </span>
                                  {!isReadOnly && onUpdateComponent && (
                                    <div className="flex items-center gap-0.5">
                                      <button
                                        type="button"
                                        disabled={idx === 0}
                                        onClick={() =>
                                          void handleMoveComponent(comps, idx, -1)
                                        }
                                        className="p-1 text-slate-500 disabled:opacity-30"
                                        title={isFr ? 'Monter' : 'Move up'}
                                      >
                                        <ArrowUp size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        disabled={idx === comps.length - 1}
                                        onClick={() =>
                                          void handleMoveComponent(comps, idx, 1)
                                        }
                                        className="p-1 text-slate-500 disabled:opacity-30"
                                        title={isFr ? 'Descendre' : 'Move down'}
                                      >
                                        <ArrowDown size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingComp(component);
                                          setEditingCompName(component.name);
                                          setEditingCompCoef(String(component.internalCoefficient));
                                          setEditingCompGoal(
                                            typeof component.goal === 'number'
                                              ? String(component.goal)
                                              : ''
                                          );
                                        }}
                                        className="p-1 text-blue-500 hover:text-blue-700"
                                      >
                                        <Edit size={13} />
                                      </button>
                                      {onDeleteComponent && (
                                        <button
                                          type="button"
                                          onClick={() => void onDeleteComponent(component.id)}
                                          className="p-1 text-red-500 hover:text-red-700"
                                        >
                                          <Trash2 size={13} />
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isFr
                          ? 'Aucune composante configurée.'
                          : 'No components configured yet.'}
                      </p>
                    )}

                    {addingCompForSubjectId === subject.id && (
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2 border-t dark:border-slate-700">
                        <input
                          type="text"
                          value={newCompName}
                          onChange={(e) => setNewCompName(e.target.value)}
                          placeholder={
                            isFr ? 'Nom de la composante (ex: Oral)' : 'Component name'
                          }
                          className="sm:col-span-5 p-1.5 text-xs border rounded dark:bg-slate-800 dark:border-slate-600"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={newCompCoef}
                          onChange={(e) => setNewCompCoef(e.target.value)}
                          placeholder={isFr ? 'Coef (ex: 1,5)' : 'Coef'}
                          className="sm:col-span-2 p-1.5 text-xs border rounded dark:bg-slate-800 dark:border-slate-600"
                        />
                        <input
                          type="text"
                          inputMode="decimal"
                          value={newCompGoal}
                          onChange={(e) => setNewCompGoal(e.target.value)}
                          placeholder={isFr ? 'Obj. /20' : 'Goal /20'}
                          className="sm:col-span-2 p-1.5 text-xs border rounded dark:bg-slate-800 dark:border-slate-600"
                        />
                        <div className="sm:col-span-3 flex gap-1 justify-end">
                          <button
                            type="button"
                            onClick={() => void handleSaveNewComponent(subject)}
                            className="px-2.5 py-1 rounded bg-blue-600 text-white text-xs font-semibold"
                          >
                            {t.add}
                          </button>
                          <button
                            type="button"
                            onClick={() => setAddingCompForSubjectId(null)}
                            className="px-2.5 py-1 rounded bg-slate-200 dark:bg-slate-700 text-xs"
                          >
                            {t.cancel}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        {subjects.length === 0 && (
          <div className="text-center py-8 text-slate-500 dark:text-slate-400">
            {t.noSubjectsYet}
          </div>
        )}
      </div>

      {/* Convert Simple -> Composite Modal */}
      {convertingSubject && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          onClick={() => setConvertingSubject(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setConvertingSubject(null);
          }}
        >
          <form
            onSubmit={handleConfirmConvert}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-800 rounded-xl p-4 sm:p-5 shadow-xl border dark:border-slate-700 space-y-4"
          >
            <h3 className="font-bold text-base text-slate-900 dark:text-slate-100">
              {isFr
                ? `Convertir « ${convertingSubject.name} » en matière composée`
                : `Convert "${convertingSubject.name}" to Composite`}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {isFr
                ? 'Toutes les notes existantes seront automatiquement rattachées à la première composante ci-dessous sans aucune perte.'
                : 'All existing grades will be safely assigned to the initial component below without data loss.'}
            </p>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {isFr ? 'Nom de la première composante' : 'Initial Component Name'}
              </label>
              <input
                type="text"
                value={convertInitialName}
                onChange={(e) => setConvertInitialName(e.target.value)}
                required
                className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                {isFr ? 'Coefficient interne' : 'Internal Coefficient'}
              </label>
              <input
                type="text"
                inputMode="decimal"
                value={convertInitialCoef}
                onChange={(e) => setConvertInitialCoef(e.target.value)}
                required
                className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConvertingSubject(null)}
                className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 text-xs font-semibold"
              >
                {t.cancel}
              </button>
              <button
                type="submit"
                disabled={convertBusy}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {isFr ? 'Convertir et conserver les notes' : 'Convert & Preserve Grades'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmationModal
        isOpen={isDeleteModalOpen}
        onClose={() => setIsDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
        title={t.deleteConfirmationTitle}
        message={t.deleteSubjectConfirm}
        confirmText={t.confirmDelete}
        cancelText={t.cancel}
      />
    </div>
  );
};

export default SubjectsTab;
