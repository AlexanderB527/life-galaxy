import { useEffect, useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import {
  addDays,
  changeTaskStatus,
  createTask,
  getMonthRange,
  getQuarterRange,
  getTasksForDate,
  getTasksInRange,
  getWeekRange,
  isValidDateKey,
  rescheduleTask,
  toDateKey,
  validateTask,
  type DateKey,
  type DateRange,
  type Task,
  type TaskStatus,
} from '../../domain';
import { HabitsSection } from '../habits/HabitsSection';
import { ConfirmDialog } from './ConfirmDialog';
import { TaskStatsView } from './TaskStatsView';
import './daily-ui.css';

type Period = 'day' | 'week' | 'month' | 'quarter';

const PERIODS: { id: Period; label: string }[] = [
  { id: 'day', label: 'День' },
  { id: 'week', label: 'Неделя' },
  { id: 'month', label: 'Месяц' },
  { id: 'quarter', label: 'Квартал' },
];

const PERIOD_IDS: Period[] = PERIODS.map((item) => item.id);

function isTodayHash(hash: string): boolean {
  const route = hash.replace(/^#\/?/, '').split('?')[0]?.replace(/\/+$/, '');
  return route === 'today';
}

/** Parses `#/today?date=YYYY-MM-DD&period=...`; invalid/missing values fall back to today/day. */
function readTodayQuery(hash: string): { date: DateKey; period: Period } {
  const queryIndex = hash.indexOf('?');
  const params = new URLSearchParams(queryIndex >= 0 ? hash.slice(queryIndex + 1) : '');
  const rawDate = params.get('date') ?? '';
  const rawPeriod = params.get('period') ?? '';
  return {
    date: isValidDateKey(rawDate) ? rawDate : toDateKey(),
    period: PERIOD_IDS.includes(rawPeriod as Period) ? (rawPeriod as Period) : 'day',
  };
}

function todayHash(date: DateKey, period: Period): string {
  return `#/today?date=${date}&period=${period}`;
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  planned: 'В плане',
  done: 'Выполнено',
  cancelled: 'Отменено',
};

function errorText(error: unknown, fallback = 'Не удалось сохранить изменения'): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function rangeFor(period: Period, date: DateKey): DateRange {
  if (period === 'week') return getWeekRange(date);
  if (period === 'month') return getMonthRange(date);
  if (period === 'quarter') return getQuarterRange(date);
  return { start: date, end: date };
}

function rangeLabel(period: Period, range: DateRange): string {
  if (period === 'day') return `Дата: ${range.start}`;
  return `Период: ${range.start} — ${range.end}`;
}

function formatEventTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function TodayPage() {
  const { data, saveItem, removeItem } = useData();
  const [selectedDate, setSelectedDate] = useState<DateKey>(() => readTodayQuery(window.location.hash).date);
  const [period, setPeriod] = useState<Period>(() => readTodayQuery(window.location.hash).period);

  const [taskTitle, setTaskTitle] = useState('');
  const [taskDescription, setTaskDescription] = useState('');
  const [taskDate, setTaskDate] = useState<DateKey>(selectedDate);
  const [taskGoalId, setTaskGoalId] = useState('');
  const [taskFormError, setTaskFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [rescheduleTaskId, setRescheduleTaskId] = useState<string | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState<DateKey>(selectedDate);
  const [rescheduleError, setRescheduleError] = useState<string | null>(null);

  const [deleteTask, setDeleteTask] = useState<Task | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);

  useEffect(() => {
    setTaskDate(selectedDate);
  }, [selectedDate]);

  useEffect(() => {
    const onLocationChange = () => {
      if (!isTodayHash(window.location.hash)) return;
      const parsed = readTodayQuery(window.location.hash);
      setSelectedDate(parsed.date);
      setPeriod(parsed.period);
    };
    window.addEventListener('popstate', onLocationChange);
    window.addEventListener('hashchange', onLocationChange);
    return () => {
      window.removeEventListener('popstate', onLocationChange);
      window.removeEventListener('hashchange', onLocationChange);
    };
  }, []);

  if (!data) return null;
  const snapshot = data;

  const range = rangeFor(period, selectedDate);
  const visibleTasks =
    period === 'day' ? getTasksForDate(data.tasks, selectedDate) : getTasksInRange(data.tasks, range);
  const sortedTasks = [...visibleTasks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt.localeCompare(b.createdAt);
  });
  const goalTitles = new Map(data.goals.map((goal) => [goal.id, goal.title]));
  const goalSphereIds = new Map(data.goals.map((goal) => [goal.id, goal.sphereId]));
  const sphereNames = new Map(data.spheres.map((sphere) => [sphere.id, sphere.name]));
  const goalOptions = [...data.goals].sort((a, b) => a.title.localeCompare(b.title, 'ru'));

  function syncUrl(date: DateKey, nextPeriod: Period) {
    const nextHash = todayHash(date, nextPeriod);
    if (window.location.hash === nextHash) return;
    window.history.pushState(null, '', `${window.location.pathname}${window.location.search}${nextHash}`);
  }

  function changeDate(value: DateKey) {
    if (!isValidDateKey(value)) return;
    if (value !== selectedDate) setSelectedDate(value);
    syncUrl(value, period);
  }

  function changePeriod(nextPeriod: Period) {
    if (nextPeriod !== period) setPeriod(nextPeriod);
    syncUrl(selectedDate, nextPeriod);
  }

  function handleDateInput(value: string) {
    if (isValidDateKey(value)) changeDate(value);
  }

  async function handleAddTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setTaskFormError(null);
    setPageError(null);
    const title = taskTitle.trim();
    if (!title) {
      setTaskFormError('Введите название задачи');
      return;
    }
    if (!isValidDateKey(taskDate)) {
      setTaskFormError('Выберите корректную дату задачи');
      return;
    }
    setBusy(true);
    try {
      const goalId = taskGoalId || null;
      const selectedGoal = goalId ? snapshot.goals.find((goal) => goal.id === goalId) : undefined;
      const task = createTask({
        title,
        description: taskDescription.trim(),
        date: taskDate,
        goalId,
        sphereId: selectedGoal?.sphereId ?? null,
      });
      const errors = validateTask(task, snapshot.goals, snapshot.spheres);
      if (errors.length > 0) {
        setTaskFormError(errors.join('; '));
        return;
      }
      await saveItem('tasks', task);
      setTaskTitle('');
      setTaskDescription('');
      setTaskGoalId('');
      setTaskDate(selectedDate);
    } catch (error) {
      setTaskFormError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function handleStatus(task: Task, status: TaskStatus) {
    setPageError(null);
    try {
      const fresh = snapshot.tasks.find((item) => item.id === task.id) ?? task;
      const next = changeTaskStatus(fresh, status);
      if (next === fresh) return;
      await saveItem('tasks', next);
    } catch (error) {
      setPageError(errorText(error));
    }
  }

  function toggleReschedule(task: Task) {
    setRescheduleError(null);
    if (rescheduleTaskId === task.id) {
      setRescheduleTaskId(null);
      return;
    }
    setRescheduleTaskId(task.id);
    setRescheduleDate(addDays(task.date, 1));
  }

  async function handleRescheduleSubmit(event: FormEvent<HTMLFormElement>, task: Task) {
    event.preventDefault();
    setRescheduleError(null);
    setPageError(null);
    try {
      const fresh = snapshot.tasks.find((item) => item.id === task.id) ?? task;
      const next = rescheduleTask(fresh, rescheduleDate);
      if (next !== fresh) await saveItem('tasks', next);
      setRescheduleTaskId(null);
    } catch (error) {
      setRescheduleError(errorText(error, 'Не удалось перенести задачу'));
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTask) return;
    setBusy(true);
    setPageError(null);
    try {
      await removeItem('tasks', deleteTask.id);
    } catch (error) {
      setPageError(errorText(error));
    } finally {
      setBusy(false);
      setDeleteTask(null);
    }
  }

  return (
    <section className="lg-page daily-ui" aria-labelledby="today-title">
      <div className="lg-page-head">
        <div>
          <h1 id="today-title">Сегодня</h1>
          <p className="lg-page-subtitle">План дня, задачи и ежедневный минимум</p>
        </div>
      </div>

      <div className="lg-card daily-stack">
        <div className="daily-date-controls">
          <div className="lg-field">
            <label htmlFor="today-date-input">Дата</label>
            <input
              id="today-date-input"
              data-testid="today-date"
              className="lg-input"
              type="date"
              value={selectedDate}
              onChange={(event) => handleDateInput(event.target.value)}
            />
          </div>
          <button
            type="button"
            className="lg-btn"
            aria-label="Предыдущий день"
            onClick={() => changeDate(addDays(selectedDate, -1))}
          >
            ←
          </button>
          <button
            type="button"
            className="lg-btn"
            aria-label="Следующий день"
            onClick={() => changeDate(addDays(selectedDate, 1))}
          >
            →
          </button>
          <button type="button" className="lg-btn" onClick={() => changeDate(toDateKey())}>
            Сегодня
          </button>
        </div>

        <div className="lg-tabs" role="group" aria-label="Период">
          {PERIODS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`lg-tab${period === item.id ? ' is-active' : ''}`}
              data-testid={`period-${item.id}`}
              aria-pressed={period === item.id}
              onClick={() => changePeriod(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <p className="daily-period-range">{rangeLabel(period, range)}</p>
      </div>

      <section className="lg-card daily-section" aria-labelledby="tasks-title">
        <div className="daily-section-head">
          <div>
            <h2 id="tasks-title">Задачи</h2>
            <p className="lg-muted lg-small">Отменённые задачи не входят в расчёт процента.</p>
          </div>
        </div>

        <form className="lg-card-soft daily-stack" data-testid="task-form" onSubmit={handleAddTask} noValidate>
          <h3>Новая задача</h3>
          <div className="daily-form-grid">
            <div className="lg-field">
              <label htmlFor="task-title">Название задачи</label>
              <input
                id="task-title"
                className="lg-input"
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder="Что нужно сделать"
              />
            </div>
            <div className="lg-field">
              <label htmlFor="task-date">Дата</label>
              <input
                id="task-date"
                className="lg-input"
                type="date"
                value={taskDate}
                onChange={(event) => setTaskDate(event.target.value)}
              />
            </div>
            <div className="lg-field">
              <label htmlFor="task-goal">Цель</label>
              <select
                id="task-goal"
                className="lg-select"
                value={taskGoalId}
                onChange={(event) => setTaskGoalId(event.target.value)}
              >
                <option value="">Без цели</option>
                {goalOptions.map((goal) => (
                  <option key={goal.id} value={goal.id}>
                    {goal.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="lg-field">
              <label htmlFor="task-description">Описание</label>
              <input
                id="task-description"
                className="lg-input"
                value={taskDescription}
                onChange={(event) => setTaskDescription(event.target.value)}
                placeholder="Необязательно"
              />
            </div>
          </div>
          {taskFormError ? (
            <div className="lg-error" role="alert">
              {taskFormError}
            </div>
          ) : null}
          <div className="daily-form-actions">
            <button type="submit" className="lg-btn lg-btn-primary" disabled={busy}>
              Добавить задачу
            </button>
          </div>
        </form>

        <TaskStatsView tasks={visibleTasks} />

        {pageError ? (
          <div className="lg-error" role="alert">
            {pageError}
          </div>
        ) : null}

        {sortedTasks.length === 0 ? (
          <div className="lg-empty">Задач за выбранный период нет — нет данных.</div>
        ) : (
          <ul className="daily-stack" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {sortedTasks.map((task) => {
              const linkedGoalTitle = task.goalId ? goalTitles.get(task.goalId) : undefined;
              const linkedSphereId =
                task.sphereId ?? (task.goalId ? goalSphereIds.get(task.goalId) : null) ?? undefined;
              const linkedSphereName = linkedSphereId ? sphereNames.get(linkedSphereId) : undefined;
              const rescheduleOpen = rescheduleTaskId === task.id;
              return (
                <li
                  key={task.id}
                  className="lg-card daily-task"
                  data-testid="task-item"
                  data-task-id={task.id}
                  data-status={task.status}
                  data-sphere-id={linkedSphereId}
                >
                  <div className="daily-task-head">
                    <div className="daily-task-title daily-stack" style={{ gap: 4 }}>
                      <h3 className="daily-break">{task.title}</h3>
                      {task.description ? <p className="lg-muted lg-small daily-break">{task.description}</p> : null}
                    </div>
                    <span className="lg-badge">{STATUS_LABELS[task.status]}</span>
                  </div>

                  <div className="daily-meta">
                    <span>Дата: {task.date}</span>
                    {linkedSphereName ? (
                      <span className="lg-badge" data-testid="task-sphere">
                        Сфера: {linkedSphereName}
                      </span>
                    ) : null}
                    {linkedGoalTitle ? <span>Цель: {linkedGoalTitle}</span> : null}
                  </div>

                  <div className="lg-row">
                    {task.status !== 'done' ? (
                      <button
                        type="button"
                        className="lg-btn lg-btn-sm"
                        onClick={() => void handleStatus(task, 'done')}
                      >
                        Выполнено
                      </button>
                    ) : null}
                    {task.status !== 'cancelled' ? (
                      <button
                        type="button"
                        className="lg-btn lg-btn-sm"
                        onClick={() => void handleStatus(task, 'cancelled')}
                      >
                        Отменить
                      </button>
                    ) : null}
                    {task.status !== 'planned' ? (
                      <button
                        type="button"
                        className="lg-btn lg-btn-sm"
                        onClick={() => void handleStatus(task, 'planned')}
                      >
                        Вернуть в план
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="lg-btn lg-btn-sm"
                      data-testid="task-reschedule"
                      disabled={task.status === 'done'}
                      onClick={() => toggleReschedule(task)}
                    >
                      Перенести
                    </button>
                    <button
                      type="button"
                      className="lg-btn lg-btn-sm lg-btn-danger"
                      data-testid="task-delete"
                      onClick={() => setDeleteTask(task)}
                    >
                      Удалить
                    </button>
                  </div>

                  {rescheduleOpen ? (
                    <form
                      className="lg-card-soft daily-stack"
                      data-testid="task-reschedule-form"
                      onSubmit={(event) => void handleRescheduleSubmit(event, task)}
                      noValidate
                    >
                      <div className="lg-field">
                        <label htmlFor={`task-reschedule-date-${task.id}`}>Новая дата</label>
                        <input
                          id={`task-reschedule-date-${task.id}`}
                          className="lg-input"
                          type="date"
                          value={rescheduleDate}
                          onChange={(event) => setRescheduleDate(event.target.value)}
                        />
                      </div>
                      {rescheduleError ? (
                        <div className="lg-error" role="alert">
                          {rescheduleError}
                        </div>
                      ) : null}
                      <div className="daily-form-actions">
                        <button
                          type="submit"
                          className="lg-btn lg-btn-primary lg-btn-sm"
                          data-testid="task-reschedule-submit"
                        >
                          Перенести
                        </button>
                        <button
                          type="button"
                          className="lg-btn lg-btn-sm"
                          onClick={() => setRescheduleTaskId(null)}
                        >
                          Отмена
                        </button>
                      </div>
                    </form>
                  ) : null}

                  {task.history.length > 0 ? (
                    <details className="daily-history" data-testid="task-history">
                      <summary>История изменений ({task.history.length})</summary>
                      <ul className="daily-history-list">
                        {task.history.map((event) =>
                          event.type === 'reschedule' ? (
                            <li
                              key={event.id}
                              data-testid="task-history-item"
                              data-event-type="reschedule"
                              data-from-date={event.fromDate}
                              data-to-date={event.toDate}
                            >
                              Перенос: {event.fromDate} → {event.toDate} ({formatEventTime(event.at)})
                            </li>
                          ) : (
                            <li
                              key={event.id}
                              data-testid="task-history-item"
                              data-event-type="status"
                            >
                              Статус: {STATUS_LABELS[event.from]} → {STATUS_LABELS[event.to]} (
                              {formatEventTime(event.at)})
                            </li>
                          ),
                        )}
                      </ul>
                    </details>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <HabitsSection selectedDate={selectedDate} />

      {deleteTask ? (
        <ConfirmDialog
          title="Удалить задачу?"
          message={
            <>
              Задача «{deleteTask.title}» будет удалена вместе с историей изменений. Действие нельзя отменить.
            </>
          }
          busy={busy}
          onConfirm={() => void handleDeleteConfirm()}
          onCancel={() => setDeleteTask(null)}
        />
      ) : null}
    </section>
  );
}
