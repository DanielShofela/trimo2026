import React, { useState } from 'react';
import { EvaluationType, Grade, Simulation, Subject } from '../types';
import { computeRequiredGrade } from '../src/domain/academicEngine';
import { Target, Plus, Trash2, CheckCircle, AlertTriangle } from 'lucide-react';

interface ReadOnlySimulationPanelProps {
  subjects: Subject[];
  officialGrades: Grade[];
  simulations: Simulation[];
  activePeriodId: string | null;
  onAddSimulation: (sim: {
    subjectId: string;
    periodId: string;
    name: string;
    maxGrade: number;
    type: EvaluationType;
  }) => Promise<void>;
  onDeleteSimulation: (simId: string) => Promise<void>;
  t: any;
}

const evalTypes: EvaluationType[] = ['Control', 'Homework', 'Quiz', 'Project', 'Oral', 'Presentation'];

const ReadOnlySimulationPanel: React.FC<ReadOnlySimulationPanelProps> = ({
  subjects,
  officialGrades,
  simulations,
  activePeriodId,
  onAddSimulation,
  onDeleteSimulation,
  t,
}) => {
  const [subjectId, setSubjectId] = useState(subjects[0]?.id || '');
  const [name, setName] = useState('');
  const [maxGrade, setMaxGrade] = useState('20');
  const [type, setType] = useState<EvaluationType>('Control');
  const [busy, setBusy] = useState(false);

  const periodSims = simulations.filter((s) => s.periodId === activePeriodId);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activePeriodId || !(subjectId || subjects[0]?.id)) return;
    const maxNum = parseFloat(maxGrade.replace(',', '.'));
    if (isNaN(maxNum) || maxNum <= 0) return;
    setBusy(true);
    try {
      await onAddSimulation({
        subjectId: subjectId || subjects[0].id,
        periodId: activePeriodId,
        name: name.trim() || t.futureEvaluation,
        maxGrade: maxNum,
        type,
      });
      setName('');
    } finally {
      setBusy(false);
    }
  };

  if (!activePeriodId || subjects.length === 0) return null;

  return (
    <div className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 sm:p-5 space-y-4">
      <div>
        <h3 className="text-lg font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
          <Target size={20} className="text-blue-600 dark:text-blue-400" />
          {t.privateSimulatorTitle}
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{t.privateSimulatorDesc}</p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-5 gap-2">
        <select
          value={subjectId || subjects[0]?.id || ''}
          onChange={(e) => setSubjectId(e.target.value)}
          className="p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
        >
          {subjects.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t.simulationNamePlaceholder}
          required
          className="sm:col-span-2 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
        />
        <div className="flex gap-2">
          <select
            value={type}
            onChange={(e) => setType(e.target.value as EvaluationType)}
            className="min-w-0 flex-1 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm"
          >
            {evalTypes.map((et) => (
              <option key={et} value={et}>
                {t.evaluationTypes[et]}
              </option>
            ))}
          </select>
          <input
            type="text"
            inputMode="decimal"
            value={maxGrade}
            onChange={(e) => setMaxGrade(e.target.value)}
            className="w-16 p-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-sm font-mono"
            aria-label={t.maxGradeInputPlaceholder}
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700"
        >
          <Plus size={16} />
          {t.add}
        </button>
      </form>

      {periodSims.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">{t.noSimulationsYet}</p>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-700">
          {periodSims.map((sim) => {
            const subject = subjects.find((s) => s.id === sim.subjectId);
            const { score, status, bestPossible } = computeRequiredGrade(
              officialGrades,
              subject,
              sim.maxGrade
            );
            return (
              <div key={sim.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100 break-words">{sim.name}</p>
                  <p className="text-xs text-slate-500">
                    {subject?.name || t.unknownSubject} · {t.evaluationTypes[sim.type]} · /{sim.maxGrade}
                  </p>
                </div>
                <div className="flex flex-wrap items-center justify-between sm:justify-end gap-3 shrink-0">
                  {status === 'achieved' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-600 dark:text-green-400">
                      <CheckCircle size={14} />
                      {t.goalAchieved}
                    </span>
                  ) : status === 'impossible' ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 font-mono">
                      <AlertTriangle size={14} />
                      {bestPossible ? `${t.maxPossible}: ${bestPossible.toFixed(2)}/20` : t.goalImpossible}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 dark:text-blue-400 font-mono">
                      <Target size={14} />
                      {t.targetGrade}: {score?.toFixed(2)}/{sim.maxGrade}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => onDeleteSimulation(sim.id)}
                    className="p-1 text-red-500 hover:text-red-700"
                    aria-label={t.confirmDelete}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default ReadOnlySimulationPanel;
