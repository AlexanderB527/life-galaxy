import { DailyLifeReport } from './DailyLifeReport';
import { useEffect, useState, type FormEvent } from 'react';
import { useData } from '../../app/store';
import { GoalMeasurements } from '../measurements/GoalMeasurements';
import { buildGalaxyHash } from '../galaxy/hash';
import {
  addDays,
  changeTaskStatus,
  createRoutineTasks,
  createTask,
  getMonthRange,
  getQuarterRange,
  getTasksForDate,
  getTasksInRange,
  getWeekRange,
  isReminderTime,
  isValidDateKey,
  nowIso,
  rescheduleTask,
  toDateKey,
  validateTask,
  type DateKey,
  type DateRange,
  type Task,
  type TaskStatus,
} from '../../domain';
import { HabitsSection } from '../habits/HabitsSection';
import { DailyGoalPanel } from '../galaxy/DailyGoalPanel';
import { ConfirmDialog } from './ConfirmDialog';
import { TaskStatsView } from './TaskStatsView';
import { startTaskFocus } from './focusTimer';
import { hasNativeReminders } from '../../native/taskNotifications';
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
function readTodayQuery(hash: string): { date: DateKey; period: Period; goalId: string } {
  const queryIndex = hash.indexOf('?');
  const params = new URLSearchParams(queryIndex >= 0 ? hash.slice(queryIndex + 1) : '');
  const rawDate = params.get('date') ?? '';
  const rawPeriod = params.get('period') ?? '';
  return {
    goalId: params.get('goal') ?? '',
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
  const { data, saveItem, saveMany, removeItem, cancelRoutine } = useData();
  const [agentOpen, setAgentOpen] = useState(false);
  const [openedGoal, setOpenedGoal] = useState<{ id: string; sphereId: string; completed: boolean } | null>(null);
  const [selectedDate, setSelectedDate] = useState<DateKey>(() => readTodayQuery(window.location.hash).date);
  const [period, setPeriod] = useState<Period>(() => readTodayQuery(window.location.hash).period);

  const [taskTitle, setTaskTitle] = useState('');
  const [repeat, setRepeat] = useState('');
  const [reminderTime, setReminderTime] = useState('');
  const [routineToStop, setRoutineToStop] = useState<Task | null>(null);
  const [taskDescription, setTaskDescription] = useState('');
  const [taskDate, setTaskDate] = useState<DateKey>(selectedDate);
  const [taskGoalId, setTaskGoalId] = useState(() => readTodayQuery(window.location.hash).goalId);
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
      if (parsed.goalId) setTaskGoalId(parsed.goalId);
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
  const dailyGoals = data.goals.filter((goal) => goal.dailyPlan && goal.targetDate === selectedDate && (goal.status === 'active' || goal.status === 'completed'));

  const range = rangeFor(period, selectedDate);
  const visibleTasks =
    period === 'day' ? getTasksForDate(data.tasks, selectedDate) : getTasksInRange(data.tasks, range);
  const sortedTasks = [...visibleTasks].sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    return a.createdAt.localeCompare(b.createdAt);
  });
  const goalsById = new Map(data.goals.map((goal) => [goal.id, goal]));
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
    const fields = new FormData(event.currentTarget);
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
      if (reminderTime) task.reminderTime = reminderTime;
      const errors = validateTask(task, snapshot.goals, snapshot.spheres);
      if (errors.length > 0) {
        setTaskFormError(errors.join('; '));
        return;
      }
      if (repeat) {
        const weekdays = fields.getAll('routine-weekday').map(Number);
        if (repeat === 'weekdays' && !weekdays.length) throw new Error('Выберите дни недели.');
        const occurrences = createRoutineTasks(task, String(fields.get('routine-end') ?? ''), weekdays);
        await saveMany('tasks', occurrences);
      } else {
        await saveItem('tasks', task);
      }
      setRepeat('');
      setReminderTime('');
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

  async function saveReminder(event: FormEvent<HTMLFormElement>, task: Task) {
    event.preventDefault();
    const time = String(new FormData(event.currentTarget).get('reminder') ?? '');
    if (time && !isReminderTime(time)) return;
    setPageError(null);
    const fresh = snapshot.tasks.find((item) => item.id === task.id);
    if (!fresh || fresh.status !== 'planned') return;
    try {
      await saveItem('tasks', { ...fresh, reminderTime: time || undefined, updatedAt: nowIso() });
    } catch (error) {
      setPageError(errorText(error));
    }
  }

  async function stopRoutine() {
    if (!routineToStop?.routineId) return;
    setPageError(null);
    try {
      const today = toDateKey();
      await cancelRoutine(routineToStop.routineId, routineToStop.date > today ? routineToStop.date : today);
      setRoutineToStop(null);
    } catch (error) {
      setPageError(errorText(error));
      setRoutineToStop(null);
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
        <button type="button" className="lg-btn" onClick={() => setAgentOpen(true)}>Агент</button>
      </div>

      {dailyGoals.length > 0 && <section className="lg-card daily-stack" aria-label="Дневные цели">
        <h2>Дневные цели</h2>
        {dailyGoals.map((goal) => <button key={goal.id} type="button" className="lg-btn" onClick={() => setOpenedGoal({
          id: goal.id, sphereId: goal.sphereId, completed: goal.status === 'completed',
        })}>{goal.title} · {goal.status === 'completed' ? 'Выполнена' : 'В работе'}</button>)}
      </section>}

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

      <DailyLifeReport key={selectedDate} date={selectedDate} />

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
          <details open={repeat || reminderTime ? true : undefined}>
            <summary className="lg-btn lg-btn-sm">Повтор и напоминание</summary>
            <div className="daily-form-grid">
              <div className="lg-field">
                <label htmlFor="task-repeat">Повторять</label>
                <select id="task-repeat" className="lg-select" value={repeat}
                  onChange={(event) => setRepeat(event.target.value)}>
                  <option value="">Один раз</option>
                  <option value="daily">Каждый день</option>
                  <option value="weekdays">По дням недели</option>
                </select>
              </div>
              <div className="lg-field">
                <label htmlFor="task-reminder">Напомнить в</label>
                <input id="task-reminder" className="lg-input" type="time" value={reminderTime}
                  onChange={(event) => setReminderTime(event.target.value)} />
              </div>
              {repeat && isValidDateKey(taskDate) && (
                <div className="lg-field">
                  <label htmlFor="routine-end">Повторять до</label>
                  <input key={taskDate} id="routine-end" name="routine-end" className="lg-input"
                    type="date" min={taskDate} defaultValue={addDays(taskDate, 29)} />
                </div>
              )}
              {repeat === 'weekdays' && (
                <fieldset className="lg-field">
                  <legend>Дни недели</legend>
                  <div className="lg-row">
                    {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((day, index) => (
                      <label key={day} className="lg-btn lg-btn-sm">
                        <input type="checkbox" name="routine-weekday" value={(index + 1) % 7} />
                        {day}
                      </label>
                    ))}
                  </div>
                </fieldset>
              )}
            </div>
            <p className="lg-muted lg-small">
              {hasNativeReminders ? 'Системные напоминания требуют разрешения Android.' : 'В браузере напоминания работают, пока приложение открыто.'}
            </p>
          </details>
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
              const linkedGoal = task.goalId ? goalsById.get(task.goalId) : undefined;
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
                    {task.routineId && <span className="lg-badge">По расписанию</span>}
                    {task.reminderTime && task.status === 'planned' && <span>Напоминание: {task.reminderTime}</span>}
                    {linkedSphereName ? (
                      <span className="lg-badge" data-testid="task-sphere">
                        Сфера: {linkedSphereName}
                      </span>
                    ) : null}
                    {linkedGoal && (
                      <a className="lg-btn lg-btn-sm" href={buildGalaxyHash(linkedGoal.sphereId, linkedGoal.id)}>
                        Цель: {linkedGoal.title}
                      </a>
                    )}
                  </div>

                  {task.status === 'done' && linkedGoal?.metricType === 'numeric' && linkedGoal.status === 'active' && (
                    <details>
                      <summary className="lg-btn">Записать результат цели</summary>
                      <GoalMeasurements goal={linkedGoal} color={data.spheres.find((sphere) => sphere.id === linkedGoal.sphereId)?.color ?? '#1FAF5B'} />
                      <a className="lg-btn" href="#/results">Открыть итоги</a>
                    </details>
                  )}
                  {task.status === 'planned' && (
                    <details>
                      <summary className="lg-btn lg-btn-sm">Настроить напоминание</summary>
                      <form key={task.reminderTime ?? ''} className="lg-row" onSubmit={(event) => void saveReminder(event, task)}>
                        <label className="lg-field">
                          Напомнить в
                          <input name="reminder" className="lg-input" type="time" defaultValue={task.reminderTime ?? ''} />
                        </label>
                        <button type="submit" className="lg-btn lg-btn-sm">Сохранить время</button>
                      </form>
                    </details>
                  )}
                  <div className="lg-row">
                    {task.status === 'planned' && (
                      <button type="button" className="lg-btn lg-btn-sm" onClick={() => {
                        try {
                          const started = startTaskFocus(task);
                          setPageError(started ? null : 'Сначала завершите или сбросьте текущий Pomodoro.');
                          window.requestAnimationFrame(() => document.getElementById('task-focus')?.focus());
                        } catch (error) {
                          setPageError(errorText(error, 'Не удалось запустить Pomodoro'));
                        }
                      }}>Pomodoro</button>
                    )}
                    {task.routineId && task.status === 'planned' && (
                      <button type="button" className="lg-btn lg-btn-sm" onClick={() => setRoutineToStop(task)}>
                        Остановить серию
                      </button>
                    )}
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
      {agentOpen && <DailyGoalPanel mode="agent" date={selectedDate} onClose={() => setAgentOpen(false)} />}
      {openedGoal && <DailyGoalPanel mode={openedGoal.completed ? 'arm' : 'sphere'} sphereId={openedGoal.sphereId} goalId={openedGoal.id} date={selectedDate} onClose={() => setOpenedGoal(null)} />}

      {routineToStop && (
        <ConfirmDialog
          title="Остановить серию задач?"
          confirmLabel="Остановить серию"
          message="Задачи этой серии начиная с выбранной даты (или с сегодняшнего дня, если дата прошла) будут отменены. История сохранится."
          onConfirm={() => void stopRoutine()}
          onCancel={() => setRoutineToStop(null)}
        />
      )}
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
