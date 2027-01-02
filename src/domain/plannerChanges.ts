import { isValidDateKey } from './dates';
import { newId, nowIso } from './ids';
import { isGoalScheduled, plannedGoalStart, validateGoal, validateMeasurement } from './goals';
import { changeTaskStatus, createTask, rescheduleTask, validateTask } from './tasks';
import { HORIZON_LABELS, type DataSnapshot, type DateKey, type Goal, type Horizon, type Measurement, type Note, type Task } from './types';

type State = Pick<DataSnapshot, 'goals' | 'tasks' | 'measurements' | 'spheres'>;
export type PlannerChange = {
  sphereId: string;
  version: string;
  summary: string[];
  goal?: Goal;
  task?: Task;
  measurement?: Measurement;
  note?: Note;
  remove?: string;
};

// No private text or record IDs are required from the model. Indices refer to the displayed snapshot.
export function scopeVersion(data: State, sphereId: string) {
  const goals = data.goals.filter(g => g.sphereId === sphereId);
  const ids = new Set(goals.map(g => g.id));
  return JSON.stringify([goals, data.tasks.filter(t => t.goalId && ids.has(t.goalId)),
    data.measurements.filter(m => ids.has(m.goalId))].map(rows => rows.map(r => [r.id, r.updatedAt])));
}

function label(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 300) throw Error('Уточните название.');
  return value.trim();
}

function entry<T>(list: T[], index: unknown): T {
  if (typeof index !== 'number' || !Number.isInteger(index) || !list[index]) {
    throw Error('Объект не найден в выбранном контексте.');
  }
  return list[index];
}

function dateValue(value: unknown): DateKey {
  if (typeof value !== 'string' || !isValidDateKey(value)) throw Error('Нужна корректная дата.');
  return value;
}

const statuses = { active: 'В работе', completed: 'Выполнена', archived: 'В архиве' } as const;

export function prepareChange(raw: unknown, data: State, sphereId: string, date: DateKey,
  offeredIds?: string[]): PlannerChange {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error('Неизвестная команда.');
  const a = raw as Record<string, unknown>;
  const sphere = data.spheres.find(s => s.id === sphereId && !s.archived);
  if (!sphere) throw Error('Сфера недоступна.');
  const goals = data.goals.filter(g => g.sphereId === sphereId);
  const offered = offeredIds ? offeredIds.map(id => goals.find(g => g.id === id)) : goals;
  function find(index: unknown) {
    const goal = entry(offered, index);
    if (!goal) throw Error('Цель изменилась.');
    return goal;
  }
  const now = nowIso();
  const summary = [sphere.name];
  const change: PlannerChange = { sphereId, version: scopeVersion(data, sphereId), summary };
  if (a.type === 'create') {
    if (typeof a.horizon !== 'string' || !Object.hasOwn(HORIZON_LABELS, a.horizon)) throw Error('Уточните горизонт цели.');
    const horizon = a.horizon as Horizon;
    const parent = a.parent == null ? null : find(a.parent);
    if (parent && parent.status !== 'active') throw Error('Сначала верните родительскую цель в работу.');
    const stages = Array.isArray(a.stages) ? a.stages.map(title => ({ id: newId(), title: label(title), completed: false })) : [];
    if (stages.length > 12) throw Error('Разбейте план на несколько частей.');
    const numeric = typeof a.target === 'number' && typeof a.baseline === 'number';
    if ((a.target != null || a.baseline != null) && (!numeric || stages.length)) throw Error('Укажите одну метрику и начальное значение.');
    const due = a.date == null ? (horizon === 'day' ? date : null) : dateValue(a.date);
    const start = a.startDate == null ? null : dateValue(a.startDate);
    const task = a.task == null ? '' : label(a.task);
    const daily = horizon === 'day';
    if (daily && (stages.length !== 1 || !task)) throw Error('Для дневной цели нужны одна подцель и задача.');
    const goal: Goal = {
      id: newId(), sphereId, parentId: parent?.id ?? null, title: label(a.title), horizon,
      description: '', reason: '', startState: '', targetState: '', status: 'active',
      metricType: numeric ? 'numeric' : 'stages', stages, unit: numeric && a.unit ? label(a.unit) : '',
      direction: numeric && Number(a.target) < Number(a.baseline) ? 'decrease' : 'increase',
      baseline: numeric ? Number(a.baseline) : null, target: numeric ? Number(a.target) : null,
      startDate: daily ? due : start, targetDate: due, createdAt: now, updatedAt: now,
      ...(daily ? { dailyPlan: true, dailyTaskTitle: task } : {}),
    };
    change.goal = goal;
    summary.push('Создать · ' + HORIZON_LABELS[horizon] + ' · ' + goal.title);
    if (parent) summary.push('Родитель · ' + parent.title);
    if (isGoalScheduled(goal, date)) summary.push('На рукаве · начало ' + plannedGoalStart(goal));
    if (due) summary.push('Срок · ' + due);
    if (numeric) summary.push('Метрика · ' + goal.baseline + ' → ' + goal.target + ' ' + goal.unit);
    for (const stage of stages) summary.push('Этап · ' + stage.title);
    if (task) {
      change.task = createTask({ title: task, date: daily ? due! : dateValue(a.taskDate ?? (isGoalScheduled(goal, date) ? plannedGoalStart(goal) : date)), goalId: goal.id, sphereId });
      if (daily) change.task.id = goal.id + ':daily-task';
      summary.push('Задача · ' + task + ' · ' + change.task.date);
    }
  } else {
    const current = find(a.index);
    const linked = data.tasks.filter(t => t.goalId === current.id);
    const goal = { ...current, updatedAt: now };
    summary.push(HORIZON_LABELS[goal.horizon] + ' · ' + goal.title);
    if (a.type === 'update') {
      if (a.parent !== undefined) {
        const parent = a.parent === null ? null : find(a.parent);
        goal.parentId = parent?.id ?? null;
        summary.push('Родитель · ' + (parent?.title ?? 'без родителя'));
      }
      if (a.startDate !== undefined) {
        if (goal.dailyPlan) throw Error('Для дневного плана измените его дату.');
        goal.startDate = a.startDate === null ? null : dateValue(a.startDate);
        summary.push('Начало · ' + (goal.startDate ?? 'без даты'));
      }
      if (a.title !== undefined) {
        goal.title = label(a.title);
        summary.push('Новое название · ' + goal.title);
      }
      if (a.date !== undefined) {
        goal.targetDate = dateValue(a.date);
        summary.push('Новый срок · ' + goal.targetDate);
        if (goal.dailyPlan) {
          goal.startDate = goal.targetDate;
          const task = linked.find(t => t.id === goal.id + ':daily-task' && t.status === 'planned');
          if (task) {
            change.task = rescheduleTask(task, goal.targetDate);
            summary.push('Перенести задачу · ' + task.title);
          }
        }
      }
      if (a.status !== undefined) {
        if (typeof a.status !== 'string' || !Object.hasOwn(statuses, a.status)) throw Error('Статус недоступен.');
        if (goal.status === 'reserve') throw Error('Используйте «В работу» на рукаве.');
        goal.status = a.status as keyof typeof statuses;
        summary.push('Статус · ' + statuses[goal.status]);
      }
      if (summary.length === 2) throw Error('Уточните изменения.');
      change.goal = goal;
    } else if (a.type === 'stage') {
      if (goal.metricType !== 'stages') throw Error('Для этой цели нужно измерение.');
      goal.stages = [...goal.stages];
      if (a.stage == null) {
        if (goal.dailyPlan) throw Error('У дневной цели уже есть подцель.');
        const title = label(a.title);
        goal.stages.push({ id: newId(), title, completed: false });
        summary.push('Добавить этап · ' + title);
      } else {
        const stage = entry(goal.stages.slice(0, 8), a.stage);
        if (typeof a.done !== 'boolean') throw Error('Уточните статус этапа.');
        goal.stages[Number(a.stage)] = { ...stage, completed: a.done };
        summary.push((a.done ? 'Выполнить этап · ' : 'Вернуть этап · ') + stage.title);
      }
      change.goal = goal;
    } else if (a.type === 'measure') {
      if (typeof a.value !== 'number') throw Error('Нужно числовое значение.');
      change.measurement = { id: newId(), goalId: current.id, value: a.value, measuredOn: dateValue(a.date ?? date),
        createdAt: now, updatedAt: now, comment: '' };
      summary.push('Измерение · ' + a.value + ' ' + goal.unit + ' · ' + change.measurement.measuredOn);
    } else if (a.type === 'task') {
      if (goal.status !== 'active') throw Error('Задачи можно менять у активной цели.');
      if (a.task == null) {
        change.task = createTask({ title: label(a.title), date: dateValue(a.date ?? date), sphereId, goalId: goal.id });
        summary.push('Добавить задачу · ' + change.task.title + ' · ' + change.task.date);
      } else {
        const task = entry(linked.slice(0, 5), a.task);
        if (a.date !== undefined) {
          change.task = rescheduleTask(task, dateValue(a.date));
          summary.push('Перенести задачу · ' + task.title + ' · ' + change.task.date);
        } else {
          if (typeof a.done !== 'boolean') throw Error('Уточните статус задачи.');
          change.task = changeTaskStatus(task, a.done ? 'done' : 'planned');
          summary.push((a.done ? 'Выполнить задачу · ' : 'Вернуть задачу · ') + task.title);
        }
      }
    } else if (a.type === 'delete') {
      if (data.goals.some(g => g.parentId === current.id) || linked.length || data.measurements.some(m => m.goalId === current.id)) {
        throw Error('У цели есть связанные данные. Можно перенести её в архив.');
      }
      change.remove = current.id;
      summary.push('Удалить без возможности отмены');
    } else throw Error('Неизвестная команда.');
  }
  const next = change.goal;
  const updated = next ? [...data.goals.filter(g => g.id !== next.id), next] : data.goals;
  const errors = next ? [next, ...updated.filter(g => g.parentId === next.id)].flatMap(g => validateGoal(g, updated)) : [];
  if (change.task) errors.push(...validateTask(change.task, updated, data.spheres));
  if (change.measurement) errors.push(...validateMeasurement(change.measurement, find(a.index)));
  if (errors.length) throw Error(errors[0]);
  return change;
}
