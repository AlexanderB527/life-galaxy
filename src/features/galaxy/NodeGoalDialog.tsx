import { useId, useState, type FormEvent } from 'react';
import {
  HORIZON_LABELS,
  newId,
  nowIso,
  validateGoal,
  type Goal,
  type Horizon,
  type Sphere,
} from '../../domain';
import { useData } from '../../app/store';
import { Modal } from './Modal';

const NEXT_HORIZON: Record<Horizon, Horizon | null> = {
  global: 'year',
  year: 'quarter',
  quarter: 'month',
  month: 'week',
  week: 'day',
  day: null,
};

export function nextHorizonAfter(parentHorizon: Horizon): Horizon | null {
  return NEXT_HORIZON[parentHorizon];
}

interface NodeGoalDialogProps {
  sphere: Sphere;
  /** null = top-level goal attached to the constellation root star. */
  parent: Goal | null;
  onClose: () => void;
  onSaved?: (goal: Goal) => void;
}

export function NodeGoalDialog({ sphere, parent, onClose, onSaved }: NodeGoalDialogProps) {
  const { data, saveItem } = useData();
  const uid = useId();
  const titleId = `${uid}-node-goal-title`;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const horizon: Horizon | null = parent ? NEXT_HORIZON[parent.horizon] : 'quarter';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    if (horizon === null) {
      setErrors(['Для цели с горизонтом «День» подцель создать нельзя']);
      return;
    }
    const allGoals = data?.goals ?? [];
    const now = nowIso();
    const candidate: Goal = {
      id: newId(),
      sphereId: sphere.id,
      parentId: parent ? parent.id : null,
      horizon,
      title: title.trim(),
      description: description.trim(),
      reason: '',
      startState: '',
      targetState: '',
      metricType: 'stages',
      unit: '',
      direction: 'increase',
      baseline: null,
      target: null,
      stages: [],
      status: 'active',
      startDate: null,
      targetDate: null,
      createdAt: now,
      updatedAt: now,
    };
    const validation = validateGoal(candidate, [...allGoals, candidate]);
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

  return (
    <Modal labelledBy={titleId} onClose={onClose}>
      <h2 id={titleId} className="gx-modal-title">
        {parent ? 'Новая подцель' : 'Новая цель'}
      </h2>
      <div className="node-goal-context" data-testid="node-goal-context">
        <p>
          <span className="lg-muted">Сфера: </span>
          {sphere.name}
        </p>
        <p>
          <span className="lg-muted">Родитель: </span>
          {parent ? parent.title : 'корневая цель созвездия'}
        </p>
        <p>
          <span className="lg-muted">Горизонт: </span>
          {horizon ? HORIZON_LABELS[horizon] : '—'}
        </p>
      </div>
      <form data-testid="node-goal-form" className="gx-form" onSubmit={handleSubmit} noValidate>
        {errors.length > 0 && (
          <div role="alert" className="gx-form-errors lg-error">
            {errors.map((message, index) => (
              <p key={index}>{message}</p>
            ))}
          </div>
        )}
        <div className="lg-field">
          <label htmlFor={`${uid}-title`}>Название</label>
          <input
            id={`${uid}-title`}
            className="lg-input"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Например, Запустить проект"
            autoComplete="off"
          />
        </div>
        <div className="lg-field">
          <label htmlFor={`${uid}-description`}>Описание</label>
          <textarea
            id={`${uid}-description`}
            className="gx-textarea-sm lg-textarea"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Необязательно"
          />
        </div>
        <div className="gx-modal-actions">
          <button type="button" className="lg-btn" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="lg-btn lg-btn-primary" disabled={busy || horizon === null}>
            Создать
          </button>
        </div>
      </form>
    </Modal>
  );
}
