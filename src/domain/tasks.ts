import { addDays, eachDateInRange, isDateInRange, isValidDateKey, parseDateKey } from './dates';
import type { DateRange } from './dates';
import { newId, nowIso } from './ids';
import type { DateKey, Goal, ID, ISODateTime, Sphere, Task, TaskStatus } from './types';

export interface TaskStats {
  planned: number;
  done: number;
  cancelled: number;
  active: number;
  percent: number | null;
}

export function isReminderTime(time: unknown): time is string {
  return typeof time === 'string' && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);
}

export function taskReminderAt(task: Task): number | null {
  if (task.status !== 'planned' || !isReminderTime(task.reminderTime)) return null;
  const [hours, minutes] = task.reminderTime.split(':').map(Number);
  const localDate = parseDateKey(task.date);
  localDate.setHours(hours, minutes);
  return localDate.getTime();
}

export function createRoutineTasks(task: Task, end: DateKey, weekdays: readonly number[] = []): Task[] {
  const maxEnd = addDays(task.date, 365);
  if (!isValidDateKey(end) || end < task.date || (isValidDateKey(maxEnd) && end > maxEnd)) {
    throw new Error('Дата окончания серии должна быть в пределах 366 дней от начала.');
  }
  if (weekdays.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
    throw new Error('Выберите корректные дни недели.');
  }
  const dates = eachDateInRange({ start: task.date, end }).filter(
    (date) => weekdays.length === 0 || weekdays.includes(parseDateKey(date).getDay()),
  );
  if (dates.length === 0) throw new Error('В выбранном периоде нет подходящих дней недели.');
  return dates.map((date, index) => ({
    ...task,
    id: index === 0 ? task.id : newId(),
    routineId: task.id,
    date,
  }));
}

export function validateTask(task: Task, goals: Goal[], spheres?: Sphere[]): string[] {
  const errors: string[] = [];
  if (typeof task.title !== 'string' || task.title.trim() === '') {
    errors.push('Название задачи не может быть пустым');
  }
  if (typeof task.date !== 'string' || !isValidDateKey(task.date)) {
    errors.push('Некорректная дата задачи');
  }
  if (task.goalId !== null && !goals.some((goal) => goal.id === task.goalId)) {
    errors.push('Привязанная к задаче цель не найдена');
  }
  if (task.sphereId !== undefined && task.sphereId !== null) {
    if (typeof task.sphereId !== 'string' || task.sphereId.trim() === '') {
      errors.push('Некорректная привязка задачи к сфере');
    } else if (spheres && !spheres.some((sphere) => sphere.id === task.sphereId)) {
      errors.push('Привязанная к задаче сфера не найдена');
    }
  }
  if (task.reminderTime !== undefined && !isReminderTime(task.reminderTime)) {
    errors.push('Укажите время напоминания в формате ЧЧ:ММ');
  }
  if (task.status !== 'planned' && task.status !== 'done' && task.status !== 'cancelled') {
    errors.push('Некорректный статус задачи');
  }
  return errors;
}

export function createTask(
  input: {
    title: string;
    description?: string;
    date: DateKey;
    goalId?: ID | null;
    sphereId?: ID | null;
  },
  now?: ISODateTime,
): Task {
  if (typeof input.date !== 'string' || !isValidDateKey(input.date)) {
    throw new Error('Некорректная дата задачи');
  }
  const timestamp = now ?? nowIso();
  return {
    id: newId(),
    title: input.title,
    description: input.description ?? '',
    date: input.date,
    goalId: input.goalId ?? null,
    sphereId: input.sphereId ?? null,
    status: 'planned',
    history: [],
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function changeTaskStatus(task: Task, status: TaskStatus, at?: ISODateTime): Task {
  if (task.status === status) return task;
  const timestamp = at ?? nowIso();
  return {
    ...task,
    status,
    ...(task.inProgress ? { inProgress: false } : {}),
    updatedAt: timestamp,
    history: [
      ...task.history,
      { id: newId(), type: 'status', at: timestamp, from: task.status, to: status },
    ],
  };
}

export function rescheduleTask(task: Task, newDate: DateKey, at?: ISODateTime): Task {
  if (task.status === 'done') {
    throw new Error('Выполненную задачу нельзя переносить');
  }
  if (typeof newDate !== 'string' || !isValidDateKey(newDate)) {
    throw new Error('Некорректная дата задачи');
  }
  if (task.date === newDate) return task;
  const timestamp = at ?? nowIso();
  return {
    ...task,
    date: newDate,
    updatedAt: timestamp,
    history: [
      ...task.history,
      { id: newId(), type: 'reschedule', at: timestamp, fromDate: task.date, toDate: newDate },
    ],
  };
}

export function computeTaskStats(tasks: Task[]): TaskStats {
  let planned = 0;
  let done = 0;
  let cancelled = 0;
  for (const task of tasks) {
    if (task.status === 'planned') planned += 1;
    else if (task.status === 'done') done += 1;
    else if (task.status === 'cancelled') cancelled += 1;
  }
  const active = planned + done;
  return {
    planned,
    done,
    cancelled,
    active,
    percent: active === 0 ? null : (done / active) * 100,
  };
}

export function getTasksForDate(tasks: Task[], date: DateKey): Task[] {
  return tasks.filter((task) => task.date === date);
}

export function getTasksInRange(tasks: Task[], range: DateRange): Task[] {
  return tasks.filter((task) => isDateInRange(task.date, range));
}
