import { useId, useState, type FormEvent } from 'react';
import {
  HORIZON_LABELS,
  HORIZON_ORDER,
  computeGoalProgress,
  goalSubtreeIds,
  newId,
  nowIso,
  validateGoal,
  type Goal,
  type GoalDirection,
  type GoalMetricType,
  type GoalStage,
  type GoalStatus,
  type Horizon,
  type Sphere,
} from '../../domain';
import { useData } from '../../app/store';
import { Modal } from '../galaxy/Modal';

interface GoalFormDialogProps {
  sphere: Sphere;
  goal?: Goal;
  /** Create-mode presets used by the star "+" buttons. */
  presetParentId?: string | null;
  presetHorizon?: Horizon;
  onClose: () => void;
  onSaved?: (goal: Goal) => void;
}

interface FormState {
  title: string;
  description: string;
  reason: string;
  startState: string;
  targetState: string;
  metricType: GoalMetricType;
  unit: string;
  direction: GoalDirection;
  baseline: string;
  target: string;
  horizon: Horizon;
  parentId: string;
  startDate: string;
  targetDate: string;
  status: GoalStatus;
  stages: GoalStage[];
}

const HORIZON_OPTIONS: Horizon[] = ['global', 'year', 'quarter', 'month', 'week', 'day'];

function parentCandidates(allGoals: Goal[], goalId: string, horizon: Horizon): Goal[] {
  const excluded = new Set<string>();
  if (allGoals.some((item) => item.id === goalId)) {
    for (const id of goalSubtreeIds(allGoals, goalId)) excluded.add(id);
  }
  return allGoals.filter(
    (item) => !excluded.has(item.id) && HORIZON_ORDER[item.horizon] < HORIZON_ORDER[horizon],
  );
}

function parseNumberField(raw: string): number | null {
  const trimmed = raw.trim().replace(',', '.');
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : Number.NaN;
}

export function GoalFormDialog({
  sphere,
  goal,
  presetParentId,
  presetHorizon,
  onClose,
  onSaved,
}: GoalFormDialogProps) {
  const { data, saveItem } = useData();
  const allGoals = data?.goals ?? [];
  const uid = useId();
  const titleId = `${uid}-dialog-title`;
  const isCreate = !goal;
  const [goalId] = useState(() => goal?.id ?? newId());
  const [values, setValues] = useState<FormState>(() => ({
    title: goal?.title ?? '',
    description: goal?.description ?? '',
    reason: goal?.reason ?? '',
    startState: goal?.startState ?? '',
    targetState: goal?.targetState ?? '',
    metricType: goal?.metricType ?? 'stages',
    unit: goal?.unit ?? '',
    direction: goal?.direction ?? 'increase',
    baseline:
      goal?.baseline !== null && goal?.baseline !== undefined ? String(goal.baseline) : '',
    target: goal?.target !== null && goal?.target !== undefined ? String(goal.target) : '',
    horizon: goal?.horizon ?? presetHorizon ?? 'year',
    parentId: goal?.parentId ?? (presetParentId ?? ''),
    startDate: goal?.startDate ?? '',
    targetDate: goal?.targetDate ?? '',
    status: goal?.status ?? 'active',
    stages: goal
      ? goal.stages.map((stage) => ({ ...stage }))
      : [{ id: newId(), title: '', completed: false }],
  }));
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const fieldId = (name: string) => `${uid}-${name}`;

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  function changeHorizon(horizon: Horizon) {
    setValues((prev) => {
      const candidates = parentCandidates(allGoals, goalId, horizon);
      const parentStillValid =
        prev.parentId !== '' && candidates.some((item) => item.id === prev.parentId);
      return { ...prev, horizon, parentId: parentStillValid ? prev.parentId : '' };
    });
  }

  function changeMetric(metricType: GoalMetricType) {
    setValues((prev) => ({
      ...prev,
      metricType,
      stages:
        metricType === 'stages' && prev.stages.length === 0
          ? [{ id: newId(), title: '', completed: false }]
          : prev.stages,
    }));
  }

  function addStage() {
    setValues((prev) => ({
      ...prev,
      stages: [...prev.stages, { id: newId(), title: '', completed: false }],
    }));
  }

  function removeStage(stageId: string) {
    setValues((prev) => ({ ...prev, stages: prev.stages.filter((stage) => stage.id !== stageId) }));
  }

  function changeStageTitle(stageId: string, title: string) {
    setValues((prev) => ({
      ...prev,
      stages: prev.stages.map((stage) => (stage.id === stageId ? { ...stage, title } : stage)),
    }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const now = nowIso();
    const preparedStages = values.stages.map((stage) => ({
      id: stage.id || newId(),
      title: stage.title.trim(),
      completed: stage.completed,
    }));
    // Creating from a star only needs a title: blank starter stage rows are ignored.
    const stages = isCreate
      ? preparedStages.filter((stage) => stage.title !== '')
      : preparedStages;
    const candidate: Goal = {
      id: goalId,
      sphereId: sphere.id,
      parentId: values.parentId === '' ? null : values.parentId,
      horizon: values.horizon,
      title: values.title.trim(),
      description: values.description.trim(),
      reason: values.reason.trim(),
      startState: values.startState.trim(),
      targetState: values.targetState.trim(),
      metricType: values.metricType,
      unit: values.unit.trim(),
      direction: values.direction,
      baseline: parseNumberField(values.baseline),
      target: parseNumberField(values.target),
      stages: values.metricType === 'stages' ? stages : goal?.stages ?? [],
      status: values.status,
      startDate: values.startDate === '' ? null : values.startDate,
      targetDate: values.targetDate === '' ? null : values.targetDate,
      createdAt: goal?.createdAt ?? now,
      updatedAt: now,
    };
    const allForValidation = [...allGoals.filter((item) => item.id !== candidate.id), candidate];
    const validation = validateGoal(candidate, allForValidation);
    if (validation.length > 0) {
      setErrors(validation);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      await saveItem('goals', candidate);
      onSaved?.(candidate);
      onClose();
    } catch (error) {
      setErrors([error instanceof Error ? error.message : String(error)]);
    } finally {
      setBusy(false);
    }
  }

  const candidates = parentCandidates(allGoals, goalId, values.horizon);
  const parentValue = candidates.some((item) => item.id === values.parentId) ? values.parentId : '';
  const progress = goal ? computeGoalProgress(goal, data?.measurements ?? []) : null;

  return (
    <Modal labelledBy={titleId} onClose={onClose} className="gx-modal--wide">
      <h2 id={titleId} className="gx-modal-title">
        {goal ? 'Редактировать цель' : 'Новая цель'}
      </h2>
      <form data-testid="goal-form" className="gx-form" onSubmit={handleSubmit} noValidate>
        {errors.length > 0 && (
          <div role="alert" className="gx-form-errors lg-error">
            {errors.map((message, index) => (
              <p key={index}>{message}</p>
            ))}
          </div>
        )}

        <div className="goal-form-progress-row">
          <span className="goal-form-progress-caption">Прогресс</span>
          <strong data-testid="goal-form-progress" className="goal-form-progress-value">
            {progress ? `${Math.round(progress.percent)}%` : 'нет данных'}
            {progress?.overachieved ? ' · перевыполнена' : ''}
          </strong>
        </div>

        <div className="gx-form-grid">
          <div className="lg-field gx-field-wide">
            <label htmlFor={fieldId('title')}>Название</label>
            <input
              id={fieldId('title')}
              className="lg-input"
              type="text"
              value={values.title}
              onChange={(event) => update('title', event.target.value)}
              autoComplete="off"
            />
          </div>

          <div className="lg-field gx-field-wide">
            <label htmlFor={fieldId('description')}>Описание</label>
            <textarea
              id={fieldId('description')}
              className="lg-textarea gx-textarea-sm"
              value={values.description}
              onChange={(event) => update('description', event.target.value)}
            />
          </div>

          <div className="lg-field gx-field-wide">
            <label htmlFor={fieldId('reason')}>Причина</label>
            <textarea
              id={fieldId('reason')}
              className="lg-textarea gx-textarea-sm"
              value={values.reason}
              onChange={(event) => update('reason', event.target.value)}
            />
          </div>

          <div className="lg-field">
            <label htmlFor={fieldId('startState')}>Исходное состояние</label>
            <textarea
              id={fieldId('startState')}
              className="lg-textarea gx-textarea-sm"
              value={values.startState}
              onChange={(event) => update('startState', event.target.value)}
            />
          </div>

          <div className="lg-field">
            <label htmlFor={fieldId('targetState')}>Целевое состояние</label>
            <textarea
              id={fieldId('targetState')}
              className="lg-textarea gx-textarea-sm"
              value={values.targetState}
              onChange={(event) => update('targetState', event.target.value)}
            />
          </div>

          <div className="lg-field">
            <label htmlFor={fieldId('metricType')}>Тип метрики</label>
            <select
              id={fieldId('metricType')}
              className="lg-select"
              value={values.metricType}
              onChange={(event) => changeMetric(event.target.value as GoalMetricType)}
            >
              <option value="numeric">Числовая</option>
              <option value="stages">Этапы</option>
            </select>
          </div>

          <div className="lg-field">
            <label htmlFor={fieldId('horizon')}>Горизонт</label>
            <select
              id={fieldId('horizon')}
              className="lg-select"
              value={values.horizon}
              onChange={(event) => changeHorizon(event.target.value as Horizon)}
            >
              {HORIZON_OPTIONS.map((horizon) => (
                <option key={horizon} value={horizon}>
                  {HORIZON_LABELS[horizon]}
                </option>
              ))}
            </select>
          </div>

          <div className="lg-field">
            <label htmlFor={fieldId('parentId')}>Родитель</label>
            <select
              id={fieldId('parentId')}
              className="lg-select"
              value={parentValue}
              onChange={(event) => update('parentId', event.target.value)}
            >
              <option value="">Без родителя</option>
              {candidates.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title || 'Без названия'}
                </option>
              ))}
            </select>
          </div>

          <div className="lg-field">
            <label htmlFor={fieldId('status')}>Статус</label>
            <select
              id={fieldId('status')}
              className="lg-select"
              value={values.status}
              onChange={(event) => update('status', event.target.value as GoalStatus)}
            >
              <option value="active">Активна</option>
              <option value="completed">Завершена</option>
              <option value="archived">В архиве</option>
            </select>
          </div>

          {values.metricType === 'numeric' && (
            <>
              <div className="lg-field">
                <label htmlFor={fieldId('unit')}>Единица измерения</label>
                <input
                  id={fieldId('unit')}
                  className="lg-input"
                  type="text"
                  value={values.unit}
                  onChange={(event) => update('unit', event.target.value)}
                  autoComplete="off"
                />
              </div>

              <div className="lg-field">
                <label htmlFor={fieldId('direction')}>Направление</label>
                <select
                  id={fieldId('direction')}
                  className="lg-select"
                  value={values.direction}
                  onChange={(event) => update('direction', event.target.value as GoalDirection)}
                >
                  <option value="increase">Рост</option>
                  <option value="decrease">Снижение</option>
                </select>
              </div>

              <div className="lg-field">
                <label htmlFor={fieldId('baseline')}>Базовое значение</label>
                <input
                  id={fieldId('baseline')}
                  className="lg-input"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={values.baseline}
                  onChange={(event) => update('baseline', event.target.value)}
                />
              </div>

              <div className="lg-field">
                <label htmlFor={fieldId('target')}>Целевое значение</label>
                <input
                  id={fieldId('target')}
                  className="lg-input"
                  type="number"
                  step="any"
                  inputMode="decimal"
                  value={values.target}
                  onChange={(event) => update('target', event.target.value)}
                />
              </div>
            </>
          )}

          <div className="lg-field">
            <label htmlFor={fieldId('startDate')}>Дата начала</label>
            <input
              id={fieldId('startDate')}
              className="lg-input"
              type="date"
              value={values.startDate}
              onChange={(event) => update('startDate', event.target.value)}
            />
          </div>

          <div className="lg-field">
            <label htmlFor={fieldId('targetDate')}>Целевая дата</label>
            <input
              id={fieldId('targetDate')}
              className="lg-input"
              type="date"
              value={values.targetDate}
              onChange={(event) => update('targetDate', event.target.value)}
            />
          </div>
        </div>

        {values.metricType === 'stages' && (
          <div className="goal-stage-editor">
            <p className="lg-label">Этапы цели</p>
            {values.stages.length === 0 && (
              <p className="lg-muted lg-small">Добавьте этапы, чтобы отслеживать прогресс.</p>
            )}
            {values.stages.map((stage, index) => (
              <div key={stage.id} className="goal-stage-editor-row">
                <input
                  data-testid="stage-title-input"
                  className="lg-input"
                  type="text"
                  aria-label={`Этап ${index + 1}`}
                  placeholder={`Этап ${index + 1}`}
                  value={stage.title}
                  onChange={(event) => changeStageTitle(stage.id, event.target.value)}
                />
                <button
                  type="button"
                  className="lg-btn lg-btn-sm lg-btn-ghost"
                  aria-label={`Убрать этап ${index + 1}`}
                  onClick={() => removeStage(stage.id)}
                >
                  ✕
                </button>
              </div>
            ))}
            <button type="button" className="lg-btn lg-btn-sm" onClick={addStage}>
              Добавить этап
            </button>
          </div>
        )}

        <div className="gx-modal-actions">
          <button type="button" className="lg-btn" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>
            {goal ? 'Сохранить' : 'Создать цель'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
