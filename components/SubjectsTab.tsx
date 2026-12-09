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
} from 'lucide-react';
import { translations } from '../translations';
import ConfirmationModal from './ConfirmationModal';
import IconPicker, { availableIcons, IconName } from './IconPicker';
import { computeCompositeSubjectAverage } from '../src/domain/academicEngine';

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

const iconSuggestions: { [key: string]: IconName } = {
  math: 'Calculator',
  calcul: 'Calculator',
  physique: 'FlaskConical',
  chimie: 'FlaskConical',
  science: 'FlaskConical',
  svt: 'Microscope',
  biologie: 'Microscope',
  histoire: 'Landmark',
  géo: 'Globe',
  français: 'Pencil',
  littérature: 'Book',
  philo: 'Book',
  langue: 'Languages',
  anglais: 'Languages',
  espagnol: 'Languages',
  allemand: 'Languages',
  art: 'Palette',
  dessin: 'Palette',
  musique: 'Music',
  sport: 'Dumbbell',
  eps: 'Dumbbell',
  informatique: 'Code',
  techno: 'Code',
  numérique: 'Code',
  éco: 'Landmark',
  ses: 'Landmark',
  physics: 'FlaskConical',
  chemistry: 'FlaskConical',
  biology: 'Microscope',
  history: 'Landmark',
  geography: 'Globe',
  french: 'Languages',
  english: 'Languages',
  spanish: 'Languages',
  german: 'Languages',
  language: 'Languages',
  literature: 'Book',
  philosophy: 'Book',
  drawing: 'Palette',
  pe: 'Dumbbell',
  gym: 'Dumbbell',
  computer: 'Code',
  tech: 'Code',
  code: 'Code',
  economics: 'Landmark',
  social: 'Landmark',
};

const getSuggestedIcon = (name: string): IconName => {
  const lowerCaseName = name.toLowerCase();
  const sortedKeywords = Object.keys(iconSuggestions).sort((a, b) => b.length - a.length);
  for (const keyword of sortedKeywords) {
    if (lowerCaseName.includes(keyword)) {
      return iconSuggestions[keyword];
    }
  }
  return 'Book';
};

interface DraftComponent {
  tempId: string;
  name: string;
  internalCoefficient: number;
  goal: string;
  color: string;
}

const initialFormState = {
  name: '',
  coefficient: 1,
  color: '#3b82f6',
  goal: 12,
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

  // Convert simple -> composite modal
  const [convertingSubject, setConvertingSubject] = useState<Subject | null>(null);
  const [convertInitialName, setConvertInitialName] = useState('');
  const [convertInitialCoef, setConvertInitialCoef] = useState('1');
  const [convertBusy, setConvertBusy] = useState(false);

  useEffect(() => {
    if (editingSubject) {
      setFormData({
        name: editingSubject.name,
        coefficient: editingSubject.coefficient,
        color: editingSubject.color,
        goal: editingSubject.goal,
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
  }, [editingSubject]);

  useEffect(() => {
    if (!isFormOpen || isIconManuallySet || editingSubject) return;
    const suggestedIcon = getSuggestedIcon(formData.name);
    if (suggestedIcon !== formData.icon) {
      setFormData((prev) => ({ ...prev, icon: suggestedIcon }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formData.name, isFormOpen, isIconManuallySet, editingSubject]);

  const compositeCalcBySubject = useMemo(() => {
    const map = new Map<string, ReturnType<typeof computeCompositeSubjectAverage>>();
    subjects.forEach((subj) => {
      map.set(subj.id, computeCompositeSubjectAverage(grades, subj, subjectComponents));
    });
    return map;
  }, [subjects, grades, subjectComponents]);

  const handleInputChange = (
    e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>
  ) => {
    const { name, value } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: name === 'coefficient' || name === 'goal' ? parseFloat(value) : value,
    }));
  };

  const handleIconChange = (iconName: IconName) => {
    setIsIconManuallySet(true);
    setFormData((prev) => ({ ...prev, icon: iconName }));
  };

  const handleAddDraftComponent = () => {
    setDraftComponents((prev) => [
      ...prev,
      {
        tempId: `draft_${Date.now()}_${prev.length}`,
        name: '',
        internalCoefficient: 1,
        goal: '',
        color: formData.color,
      },
    ]);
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

    if (formData.goal < 0 || formData.goal > 20) {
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
    }

    setFormError(null);
    const creditsNum = parseFloat(formData.ecueCredits);
    const payload: Omit<Subject, 'id'> = {
      name: formData.name.trim(),
      coefficient: Number(formData.coefficient) || 1,
      color: formData.color,
      goal: Number(formData.goal) || 12,
      icon: formData.icon,
      subjectKind: formData.subjectKind,
      teachingUnitId: formData.teachingUnitId || null,
      ecueCredits: !isNaN(creditsNum) && creditsNum >= 0 ? creditsNum : undefined,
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
          const gNum = parseFloat(d.goal);
          await onAddComponent({
            subjectId: createdId,
            name: d.name.trim(),
            internalCoefficient: Math.max(0.1, Number(d.internalCoefficient) || 1),
            order: idx,
            goal: !isNaN(gNum) && gNum >= 0 && gNum <= 20 ? gNum : undefined,
            color: d.color || formData.color,
          });
        }
        setExpandedSubjectIds((prev) => ({ ...prev, [createdId]: true }));
      }
    }
    closeForm();
  };

  const openForm = () => {
    setEditingSubject(null);
    setFormData(initialFormState);
    setDraftComponents([
      {
        tempId: 'draft_0',
        name: isFr ? 'Grammaire' : 'Grammar',
        internalCoefficient: 1,
        goal: '',
        color: '#3b82f6',
      },
      {
        tempId: 'draft_1',
        name: isFr ? 'Expression écrite' : 'Written Expression',
        internalCoefficient: 1,
        goal: '',
        color: '#6366f1',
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
    const coef = parseFloat(newCompCoef.replace(',', '.'));
    const goal = parseFloat(newCompGoal.replace(',', '.'));
    await onAddComponent({
      subjectId: subject.id,
      name: newCompName.trim(),
      internalCoefficient: !isNaN(coef) && coef > 0 ? coef : 1,
      order: existing.length,
      goal: !isNaN(goal) && goal >= 0 && goal <= 20 ? goal : undefined,
      color: subject.color,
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
    const coef = parseFloat(convertInitialCoef.replace(',', '.'));
    setConvertBusy(true);
    try {
      await onConvertToComposite(
        convertingSubject,
        convertInitialName.trim() ||
          (isFr ? `${convertingSubject.name} — Tronc commun` : `${convertingSubject.name} — Core`),
        !isNaN(coef) && coef > 0 ? coef : 1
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
      <div className="flex justify-between items-center mb-6">
        <div>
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
            className="flex items-center gap-2 bg-green-500 text-white px-4 py-2 rounded-lg font-semibold hover:bg-green-600 transition-colors"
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
                  type="number"
                  id="coefficient"
                  name="coefficient"
                  value={formData.coefficient}
                  onChange={handleInputChange}
                  min="0.5"
                  max="20"
                  step="0.5"
                  className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                  required
                />
              </div>
              <div>
                <label htmlFor="goal" className="block text-sm font-medium mb-1">
                  {t.goal} (/20)
                </label>
                <input
                  type="number"
                  id="goal"
                  name="goal"
                  value={formData.goal}
                  onChange={handleInputChange}
                  min="0"
                  max="20"
                  step="0.5"
                  className="p-2 border rounded dark:bg-slate-700 dark:border-slate-600 w-full"
                  required
                />
              </div>
              <div>
                <label htmlFor="color" className="block text-sm font-medium mb-1">
                  {t.color}
                </label>
                <input
                  type="color"
                  id="color"
                  name="color"
                  value={formData.color}
                  onChange={handleInputChange}
                  className="h-10 w-full p-1 border rounded dark:bg-slate-700 dark:border-slate-600"
                />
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
                    type="number"
                    id="ecueCredits"
                    name="ecueCredits"
                    min="0"
                    max="60"
                    step="0.5"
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
                        className="col-span-6 p-1.5 text-xs border rounded dark:bg-slate-700 dark:border-slate-600"
                      />
                      <input
                        type="number"
                        min="0.1"
                        max="20"
                        step="0.5"
                        value={comp.internalCoefficient}
                        onChange={(e) =>
                          handleUpdateDraftComponent(comp.tempId, {
                            internalCoefficient: parseFloat(e.target.value) || 1,
                          })
                        }
                        title={isFr ? 'Coefficient interne' : 'Internal coefficient'}
                        className="col-span-2 p-1.5 text-xs border rounded dark:bg-slate-700 dark:border-slate-600"
                      />
                      <input
                        type="number"
                        min="0"
                        max="20"
                        step="0.5"
                        value={comp.goal}
                        onChange={(e) =>
                          handleUpdateDraftComponent(comp.tempId, { goal: e.target.value })
                        }
                        placeholder={isFr ? 'Obj.' : 'Goal'}
                        className="col-span-2 p-1.5 text-xs border rounded dark:bg-slate-700 dark:border-slate-600"
                      />
                      <input
                        type="color"
                        value={comp.color}
                        onChange={(e) =>
                          handleUpdateDraftComponent(comp.tempId, { color: e.target.value })
                        }
                        className="col-span-1 h-7 w-full p-0.5 border rounded dark:bg-slate-700 dark:border-slate-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleRemoveDraftComponent(comp.tempId)}
                        className="col-span-1 p-1 text-red-500 hover:text-red-700 flex justify-center"
                        aria-label={t.confirmDelete}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <IconPicker value={formData.icon} onChange={handleIconChange} t={t} />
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
            const averageColorClasses = getAverageColorClasses(average, subject.goal);
            const { Icon: GoalIcon, colorClass: goalColorClass, title: goalTitle } =
              getGoalStatusIndicator(average, subject.goal);
            const Icon = subject.icon ? availableIcons[subject.icon as IconName] : availableIcons.Book;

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
                    <span>{subject.goal}/20</span>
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
                      <div className="flex items-center gap-2.5">
                        {isComposite && (
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedSubjectIds((prev) => ({
                                ...prev,
                                [subject.id]: !prev[subject.id],
                              }))
                            }
                            className="p-1 rounded bg-indigo-50 dark:bg-indigo-900/40 text-indigo-600 dark:text-indigo-300"
                          >
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        )}
                        <Icon
                          size={22}
                          style={{ color: subject.color }}
                          className="flex-shrink-0"
                        />
                        <div>
                          <span className="font-semibold text-slate-800 dark:text-slate-200">
                            {subject.name}
                          </span>
                          {isComposite && (
                            <span className="ml-2 text-[11px] font-semibold text-indigo-600 dark:text-indigo-300">
                              ({comps.length} {isFr ? 'composantes' : 'components'})
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="tabular-nums">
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
                    <div className="flex justify-between items-end mt-2">
                      <div className="text-xs text-slate-500 dark:text-slate-400 space-x-4">
                        <span>
                          {t.coefficient}:{' '}
                          <span className="font-medium">{subject.coefficient}</span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          {t.goal}: <span className="font-medium">{subject.goal}/20</span>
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
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-700 dark:text-indigo-300 flex items-center gap-1.5">
                        <Layers size={13} />
                        {isFr
                          ? 'Détail des composantes (non notées = exclues du calcul)'
                          : 'Components Breakdown (ungraded excluded, never zero)'}
                      </span>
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
                                  value={editingComp.name}
                                  onChange={(e) =>
                                    setEditingComp({ ...editingComp, name: e.target.value })
                                  }
                                  className="p-1 border rounded dark:bg-slate-700 dark:border-slate-600 flex-1 min-w-[140px]"
                                />
                                <input
                                  type="number"
                                  min="0.1"
                                  step="0.5"
                                  value={editingComp.internalCoefficient}
                                  onChange={(e) =>
                                    setEditingComp({
                                      ...editingComp,
                                      internalCoefficient: parseFloat(e.target.value) || 1,
                                    })
                                  }
                                  className="p-1 border rounded w-16 dark:bg-slate-700 dark:border-slate-600"
                                />
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (onUpdateComponent && editingComp.name.trim()) {
                                      await onUpdateComponent(editingComp);
                                      setEditingComp(null);
                                    }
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
                                <div className="flex items-center gap-2">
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
                                    · {isFr ? 'Coef interne' : 'Internal coef'}:{' '}
                                    <strong>{component.internalCoefficient}</strong>
                                  </span>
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
                                        onClick={() => setEditingComp(component)}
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
                          type="number"
                          min="0.1"
                          step="0.5"
                          value={newCompCoef}
                          onChange={(e) => setNewCompCoef(e.target.value)}
                          placeholder={isFr ? 'Coef' : 'Coef'}
                          className="sm:col-span-2 p-1.5 text-xs border rounded dark:bg-slate-800 dark:border-slate-600"
                        />
                        <input
                          type="number"
                          min="0"
                          max="20"
                          step="0.5"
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
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form
            onSubmit={handleConfirmConvert}
            className="w-full max-w-md bg-white dark:bg-slate-800 rounded-xl p-5 shadow-xl border dark:border-slate-700 space-y-4"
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
                type="number"
                min="0.1"
                step="0.5"
                value={convertInitialCoef}
                onChange={(e) => setConvertInitialCoef(e.target.value)}
                required
                className="w-full p-2 text-sm border rounded dark:bg-slate-700 dark:border-slate-600"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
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
