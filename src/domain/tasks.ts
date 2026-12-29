import { isDateInRange, isValidDateKey } from './dates';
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
