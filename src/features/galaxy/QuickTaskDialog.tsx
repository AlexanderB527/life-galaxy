import { useId, useState, type FormEvent } from 'react';
import {
  HORIZON_ORDER,
  createTask,
  isValidDateKey,
  toDateKey,
  validateTask,
  type Goal,
  type Sphere,
  type Task,
} from '../../domain';
import { useData } from '../../app/store';
import { readFocus, remainingTime, startTaskFocus } from '../today/focusTimer';
import { Modal } from './Modal';

interface QuickTaskDialogProps {
  sphere?: Sphere;
  goal?: Goal;
  focus?: boolean;
  onClose: () => void;
  onSaved?: (task: Task) => void;
}

function compareGoals(a: Goal, b: Goal): number {
  const byHorizon = HORIZON_ORDER[a.horizon] - HORIZON_ORDER[b.horizon];
  if (byHorizon !== 0) return byHorizon;
  return a.createdAt.localeCompare(b.createdAt);
}

export function QuickTaskDialog({ sphere, goal, focus = false, onClose, onSaved }: QuickTaskDialogProps) {
  const { data, saveItem } = useData();
  const uid = useId();
  const titleId = `${uid}-quick-task-title`;
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => toDateKey());
  const [goalId, setGoalId] = useState(goal?.id ?? '');
  const [errors, setErrors] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const allGoals = data?.goals ?? [];
  const sphereGoals = allGoals
    .filter((goal) => (!sphere || goal.sphereId === sphere.id) && goal.status !== 'archived')
    .sort(compareGoals);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const validation: string[] = [];
    if (title.trim() === '') validation.push('Название задачи не может быть пустым');
    if (!isValidDateKey(date)) validation.push('Некорректная дата задачи');
    if (goalId !== '' && !sphereGoals.some((goal) => goal.id === goalId)) {
      validation.push('Выбранная цель не относится к этой сфере');
    }
    if (focus) {
      const current = readFocus();
      if (current && remainingTime(current, Date.now()) > 0) validation.push('Сначала завершите текущую сессию Pomodoro.');
    }
    if (validation.length > 0) {
      setErrors(validation);
      return;
    }
    let task: Task;
    try {
      task = createTask({
        title: title.trim(),
        description: '',
        date,
        goalId: goalId === '' ? null : goalId,
        sphereId: sphere?.id ?? sphereGoals.find((item) => item.id === goalId)?.sphereId ?? null,
      });
    } catch (error) {
      setErrors([error instanceof Error ? error.message : String(error)]);
      return;
    }
    const domainErrors = validateTask(task, allGoals, data?.spheres ?? []);
    if (domainErrors.length > 0) {
      setErrors(domainErrors);
      return;
    }
    setErrors([]);
    setBusy(true);
    try {
      if (focus) task.inProgress = true;
      await saveItem('tasks', task);
      if (focus) startTaskFocus(task);
      onSaved?.(task);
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
        {focus ? 'Новая задача с Pomodoro' : 'Поставить задачу'}
      </h2>
      {sphere && <p className="lg-muted lg-small gx-modal-text">{sphere.name}</p>}
      <form data-testid="quick-task-form" className="gx-form" onSubmit={handleSubmit} noValidate>
        {errors.length > 0 && (
          <div role="alert" className="gx-form-errors lg-error">
            {errors.map((message, index) => (
              <p key={index}>{message}</p>
            ))}
          </div>
        )}
        <div className="lg-field">
          <label htmlFor={`${uid}-title`}>Название задачи</label>
          <input
            id={`${uid}-title`}
            className="lg-input"
            type="text"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Что нужно сделать"
            autoComplete="off"
          />
        </div>
        <div className="gx-form-grid">
          {!focus && <div className="lg-field">
            <label htmlFor={`${uid}-date`}>Дата</label>
            <input
              id={`${uid}-date`}
              className="lg-input"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>}
          <div className="lg-field">
            <label htmlFor={`${uid}-goal`}>Цель</label>
            <select
              id={`${uid}-goal`}
              className="lg-select"
              value={goalId}
              onChange={(event) => setGoalId(event.target.value)}
            >
              <option value="">Без цели</option>
              {sphereGoals.map((goal) => (
                <option key={goal.id} value={goal.id}>
                  {goal.title || 'Без названия'}
                </option>
              ))}
            </select>
          </div>
        </div>
        {focus && <div className="lg-focus-clock" aria-label="Длительность фокуса">25:00</div>}
        <div className="gx-modal-actions">
          <button type="button" className="lg-btn" onClick={onClose}>
            Отмена
          </button>
          <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>
            {focus ? 'Начать Pomodoro' : 'Добавить задачу'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
