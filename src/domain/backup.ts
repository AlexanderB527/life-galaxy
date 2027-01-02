import { getQuarterRange, isValidDateKey } from './dates';
import { nowIso } from './ids';
import { isReminderTime } from './tasks';
import { BACKUP_FORMAT, SCHEMA_VERSION } from './types';
import type {
  Backup,
  DataSnapshot,
  HabitMode,
  Horizon,
  ISODateTime,
  TaskStatus,
} from './types';

export type BackupValidation = { ok: true; backup: Backup } | { ok: false; errors: string[] };

export function createEmptyData(): DataSnapshot {
  return {
    spheres: [],
    goals: [],
    measurements: [],
    tasks: [],
    habits: [],
    habitDays: [],
    notes: [],
  };
}

export function createBackup(data: DataSnapshot, exportedAt?: ISODateTime): Backup {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: data.reviews?.length ? 2 : SCHEMA_VERSION,
    exportedAt: exportedAt ?? nowIso(),
    data: JSON.parse(JSON.stringify(data)) as DataSnapshot,
  };
}

const MAX_ERRORS = 20;
const COLLECTION_NAMES = [
  'spheres',
  'goals',
  'measurements',
  'tasks',
  'habits',
  'habitDays',
  'notes',
] as const;
const HORIZONS: readonly Horizon[] = ['global', 'year', 'quarter', 'month', 'week', 'day'];
const HABIT_MODES: readonly HabitMode[] = ['minimal', 'standard', 'intense'];
const TASK_STATUSES: readonly TaskStatus[] = ['planned', 'done', 'cancelled'];

type AddError = (message: string) => void;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function expectString(
  obj: Record<string, unknown>,
  key: string,
  label: string,
  add: AddError,
  nonEmpty = false,
): string | null {
  const value = obj[key];
  if (typeof value !== 'string' || (nonEmpty && value.trim() === '')) {
    add(`${label}: поле «${key}» должно быть ${nonEmpty ? 'непустой строкой' : 'строкой'}`);
    return null;
  }
  return value;
}

function expectBoolean(
  obj: Record<string, unknown>,
  key: string,
  label: string,
  add: AddError,
): boolean | null {
  const value = obj[key];
  if (typeof value !== 'boolean') {
    add(`${label}: поле «${key}» должно быть true или false`);
    return null;
  }
  return value;
}

function expectEnum<T extends string>(
  obj: Record<string, unknown>,
  key: string,
  allowed: readonly T[],
  label: string,
  add: AddError,
): T | null {
  const value = obj[key];
  if (typeof value !== 'string' || !(allowed as readonly string[]).includes(value)) {
    add(`${label}: поле «${key}» имеет недопустимое значение`);
    return null;
  }
  return value as T;
}

function expectDateKey(
  obj: Record<string, unknown>,
  key: string,
  label: string,
  add: AddError,
): string | null {
  const value = obj[key];
  if (typeof value !== 'string' || !isValidDateKey(value)) {
    add(`${label}: поле «${key}» должно быть корректной датой в формате YYYY-MM-DD`);
    return null;
  }
  return value;
}

function expectNullableId(
  obj: Record<string, unknown>,
  key: string,
  label: string,
  add: AddError,
): string | null | undefined {
  const value = obj[key];
  if (value === null) return null;
  if (!isNonEmptyString(value)) {
    add(`${label}: поле «${key}» должно быть непустой строкой или null`);
    return undefined;
  }
  return value;
}

function expectNullableDateKey(
  obj: Record<string, unknown>,
  key: string,
  label: string,
  add: AddError,
): string | null | undefined {
  const value = obj[key];
  if (value === null) return null;
  if (typeof value !== 'string' || !isValidDateKey(value)) {
    add(`${label}: поле «${key}» должно быть корректной датой YYYY-MM-DD или null`);
    return undefined;
  }
  return value;
}

export function validateBackup(raw: unknown): BackupValidation {
  const errors: string[] = [];
  const add: AddError = (message) => {
    if (errors.length < MAX_ERRORS) errors.push(message);
  };

  if (!isRecord(raw)) {
    return { ok: false, errors: ['Файл бэкапа должен быть объектом JSON'] };
  }
  if (raw.format !== BACKUP_FORMAT) {
    add(`Неверный формат бэкапа: ожидается «${BACKUP_FORMAT}»`);
  }
  if (raw.schemaVersion !== SCHEMA_VERSION && raw.schemaVersion !== 2) {
    add(`Неподдерживаемая версия схемы бэкапа: ожидается 1 или 2`);
  }
  if (typeof raw.exportedAt !== 'string') {
    add('Поле «exportedAt» должно быть строкой');
  }

  const data = raw.data;
  if (!isRecord(data)) {
    add('Поле «data» должно быть объектом с коллекциями');
    return { ok: false, errors };
  }
  let arraysOk = true;
  for (const name of COLLECTION_NAMES) {
    if (!Array.isArray(data[name])) {
      add(`Коллекция «data.${name}» должна быть массивом`);
      arraysOk = false;
    }
  }
  if (!arraysOk) return { ok: false, errors };

  if (raw.schemaVersion === 2 || data.reviews !== undefined) {
    if (!Array.isArray(data.reviews) || (raw.schemaVersion === 1 && data.reviews.length > 0)) {
      add('Коллекция обзоров должна быть массивом, для сохранённых обзоров требуется версия 2');
    } else {
      const reviewIds = new Set<string>();
      data.reviews.forEach((review, index) => {
        const label = `Обзор #${index + 1}`;
        if (!isRecord(review)) {
          add(`${label}: должен быть объектом`);
          return;
        }
        const id = expectString(review, 'id', label, add, true);
        if (id !== null) {
          if (reviewIds.has(id)) add(`${label}: дублирующийся идентификатор`);
          reviewIds.add(id);
        }
        const start = expectDateKey(review, 'periodStart', label, add);
        const asOf = expectDateKey(review, 'asOf', label, add);
        if (start && asOf && (asOf < start || asOf > getQuarterRange(start).end ||
            start !== getQuarterRange(start).start)) {
          add(`${label}: дата среза должна входить в указанный квартал`);
        }
        expectString(review, 'createdAt', label, add, true);
        expectString(review, 'conclusion', label, add, true);
        if (!Array.isArray(review.facts) || !review.facts.every(isNonEmptyString)) {
          add(`${label}: факты должны быть массивом непустых строк`);
        }
      });
    }
  }

  // Spheres
  const sphereIds = new Set<string>();
  const rawSpheres = data.spheres as unknown[];
  rawSpheres.forEach((item, index) => {
    const label = `Сфера #${index + 1}`;
    if (!isRecord(item)) {
      add(`${label}: запись должна быть объектом`);
      return;
    }
    const id = expectString(item, 'id', label, add, true);
    expectString(item, 'name', label, add);
    expectString(item, 'description', label, add);
    expectString(item, 'color', label, add);
    const patternIndex = item.patternIndex;
    if (
      typeof patternIndex !== 'number' ||
      !Number.isInteger(patternIndex) ||
      patternIndex < 0
    ) {
      add(`${label}: поле «patternIndex» должно быть неотрицательным целым числом`);
    }
    expectBoolean(item, 'archived', label, add);
    expectString(item, 'createdAt', label, add);
    expectString(item, 'updatedAt', label, add);
    if (id !== null) {
      if (sphereIds.has(id)) add(`Дублирующийся идентификатор сферы: «${id}»`);
      else sphereIds.add(id);
    }
  });

  // Goals
  const goalIds = new Set<string>();
  const goalRefs: Array<{ id: string; sphereId: string | null; parentId: string | null }> = [];
  const rawGoals = data.goals as unknown[];
  rawGoals.forEach((item, index) => {
    const label = `Цель #${index + 1}`;
    if (!isRecord(item)) {
      add(`${label}: запись должна быть объектом`);
      return;
    }
    const id = expectString(item, 'id', label, add, true);
    const sphereId = expectString(item, 'sphereId', label, add, true);
    const parentId = expectNullableId(item, 'parentId', label, add);
    expectEnum(item, 'horizon', HORIZONS, label, add);
    expectString(item, 'title', label, add);
    expectString(item, 'description', label, add);
    expectString(item, 'reason', label, add);
    expectString(item, 'startState', label, add);
    expectString(item, 'targetState', label, add);
    expectEnum(item, 'metricType', ['numeric', 'stages'] as const, label, add);
    expectString(item, 'unit', label, add);
    expectEnum(item, 'direction', ['increase', 'decrease'] as const, label, add);
    for (const key of ['baseline', 'target'] as const) {
      const value = item[key];
      if (value !== null && (typeof value !== 'number' || !Number.isFinite(value))) {
        add(`${label}: поле «${key}» должно быть числом или null`);
      }
    }
    const stages = item.stages;
    if (!Array.isArray(stages)) {
      add(`${label}: поле «stages» должно быть массивом`);
    } else {
      stages.forEach((stage, stageIndex) => {
        const stageLabel = `${label}, этап #${stageIndex + 1}`;
        if (!isRecord(stage)) {
          add(`${stageLabel}: должен быть объектом`);
          return;
        }
        expectString(stage, 'id', stageLabel, add, true);
        expectString(stage, 'title', stageLabel, add);
        expectBoolean(stage, 'completed', stageLabel, add);
      });
    }
    expectEnum(item, 'status', ['active', 'completed', 'archived', 'reserve'] as const, label, add);
    if (item.achievement !== undefined) {
      if (!isRecord(item.achievement)) {
        add(`${label}: подтверждение достижения должно быть объектом`);
      } else {
        const confirmedAt = expectString(item.achievement, 'confirmedAt', label, add, true);
        if (confirmedAt !== null && !Number.isFinite(Date.parse(confirmedAt))) {
          add(`${label}: дата подтверждения достижения некорректна`);
        }
        expectString(item.achievement, 'basis', label, add, true);
        expectString(item.achievement, 'reason', label, add);
      }
    }
    if (item.dailyPlan !== undefined) expectBoolean(item, 'dailyPlan', label, add);
    if (item.dailyTaskTitle !== undefined) expectString(item, 'dailyTaskTitle', label, add);
    expectNullableDateKey(item, 'startDate', label, add);
    expectNullableDateKey(item, 'targetDate', label, add);
    expectString(item, 'createdAt', label, add);
    expectString(item, 'updatedAt', label, add);
    if (id !== null) {
      if (goalIds.has(id)) {
        add(`Дублирующийся идентификатор цели: «${id}»`);
      } else {
        goalIds.add(id);
        goalRefs.push({ id, sphereId, parentId: parentId ?? null });
      }
    }
  });

  // Measurements
  const measurementIds = new Set<string>();
  const measurementRefs: Array<{ id: string; goalId: string }> = [];
  const rawMeasurements = data.measurements as unknown[];
  rawMeasurements.forEach((item, index) => {
    const label = `Измерение #${index + 1}`;
    if (!isRecord(item)) {
      add(`${label}: запись должна быть объектом`);
      return;
    }
    const id = expectString(item, 'id', label, add, true);
    const goalId = expectString(item, 'goalId', label, add, true);
    const value = item.value;
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      add(`${label}: поле «value» должно быть конечным числом`);
    }
    expectDateKey(item, 'measuredOn', label, add);
    expectString(item, 'comment', label, add);
    expectString(item, 'createdAt', label, add);
    expectString(item, 'updatedAt', label, add);
    if (id !== null) {
      if (measurementIds.has(id)) add(`Дублирующийся идентификатор измерения: «${id}»`);
      else {
        measurementIds.add(id);
        if (goalId !== null) measurementRefs.push({ id, goalId });
      }
    }
  });

  // Tasks
  const taskIds = new Set<string>();
  const taskRefs: Array<{ id: string; goalId: string | null; sphereId: string | null }> = [];
  const rawTasks = data.tasks as unknown[];
  rawTasks.forEach((item, index) => {
    const label = `Задача #${index + 1}`;
    if (!isRecord(item)) {
      add(`${label}: запись должна быть объектом`);
      return;
    }
    const id = expectString(item, 'id', label, add, true);
    expectString(item, 'title', label, add);
    expectString(item, 'description', label, add);
    expectDateKey(item, 'date', label, add);
    const goalId = expectNullableId(item, 'goalId', label, add);
    let sphereId: string | null = null;
    if (item.sphereId !== undefined) {
      const parsedSphereId = expectNullableId(item, 'sphereId', label, add);
      if (typeof parsedSphereId === 'string') sphereId = parsedSphereId;
    }
    if (item.routineId !== undefined) expectString(item, 'routineId', label, add, true);
    if (item.reminderTime !== undefined && !isReminderTime(item.reminderTime)) {
      add(`${label}: время напоминания должно быть в формате ЧЧ:ММ`);
    }
    expectEnum(item, 'status', TASK_STATUSES, label, add);
    if (item.inProgress !== undefined) expectBoolean(item, 'inProgress', label, add);
    const history = item.history;
    if (!Array.isArray(history)) {
      add(`${label}: поле «history» должно быть массивом`);
    } else {
      history.forEach((event, eventIndex) => {
        const eventLabel = `${label}, событие #${eventIndex + 1}`;
        if (!isRecord(event)) {
          add(`${eventLabel}: должно быть объектом`);
          return;
        }
        expectString(event, 'id', eventLabel, add, true);
        const type = expectEnum(event, 'type', ['status', 'reschedule'] as const, eventLabel, add);
        if (type === 'status') {
          expectString(event, 'at', eventLabel, add);
          expectEnum(event, 'from', TASK_STATUSES, eventLabel, add);
          expectEnum(event, 'to', TASK_STATUSES, eventLabel, add);
        } else if (type === 'reschedule') {
          expectString(event, 'at', eventLabel, add);
          expectDateKey(event, 'fromDate', eventLabel, add);
          expectDateKey(event, 'toDate', eventLabel, add);
        }
      });
    }
    expectString(item, 'createdAt', label, add);
    expectString(item, 'updatedAt', label, add);
    if (id !== null) {
      if (taskIds.has(id)) add(`Дублирующийся идентификатор задачи: «${id}»`);
      else {
        taskIds.add(id);
        taskRefs.push({
          id,
          goalId: typeof goalId === 'string' ? goalId : null,
          sphereId,
        });
      }
    }
  });

  // Habits
  const habitIds = new Set<string>();
  const rawHabits = data.habits as unknown[];
  rawHabits.forEach((item, index) => {
    const label = `Привычка #${index + 1}`;
    if (!isRecord(item)) {
      add(`${label}: запись должна быть объектом`);
      return;
    }
    const id = expectString(item, 'id', label, add, true);
    expectString(item, 'name', label, add);
    expectString(item, 'description', label, add);
    const modes = item.modes;
    if (!Array.isArray(modes)) {
      add(`${label}: поле «modes» должно быть массивом`);
    } else {
      for (const mode of modes) {
        if (typeof mode !== 'string' || !(HABIT_MODES as readonly string[]).includes(mode)) {
          add(`${label}: поле «modes» содержит недопустимый режим`);
          break;
        }
      }
    }
    expectBoolean(item, 'archived', label, add);
    expectString(item, 'createdAt', label, add);
    expectString(item, 'updatedAt', label, add);
    if (id !== null) {
      if (habitIds.has(id)) add(`Дублирующийся идентификатор привычки: «${id}»`);
      else habitIds.add(id);
    }
  });

  // Habit days
  const habitDayDates = new Set<string>();
  const habitDayRefs: Array<{ date: string; completed: string[] }> = [];
  const rawHabitDays = data.habitDays as unknown[];
  rawHabitDays.forEach((item, index) => {
    const label = `День привычек #${index + 1}`;
    if (!isRecord(item)) {
      add(`${label}: запись должна быть объектом`);
      return;
    }
    const date = expectDateKey(item, 'date', label, add);
    expectEnum(item, 'mode', HABIT_MODES, label, add);
    const completed = item.completedHabitIds;
    const completedIds: string[] = [];
    if (!Array.isArray(completed)) {
      add(`${label}: поле «completedHabitIds» должно быть массивом`);
    } else {
      completed.forEach((habitId, habitIndex) => {
        if (!isNonEmptyString(habitId)) {
          add(`${label}: элемент #${habitIndex + 1} в «completedHabitIds» должен быть непустой строкой`);
        } else {
          completedIds.push(habitId);
        }
      });
    }
    expectString(item, 'updatedAt', label, add);
    if (date !== null) {
      if (habitDayDates.has(date)) add(`Дублирующаяся дата дня привычек: «${date}»`);
      else {
        habitDayDates.add(date);
        habitDayRefs.push({ date, completed: completedIds });
      }
    }
  });

  // Notes
  const noteIds = new Set<string>();
  const noteRefs: Array<{ id: string; sphereId: string | null; goalId: string | null }> = [];
  const rawNotes = data.notes as unknown[];
  rawNotes.forEach((item, index) => {
    const label = `Заметка #${index + 1}`;
    if (!isRecord(item)) {
      add(`${label}: запись должна быть объектом`);
      return;
    }
    const id = expectString(item, 'id', label, add, true);
    expectString(item, 'title', label, add);
    expectString(item, 'body', label, add);
    if (item.journalKind !== undefined) expectEnum(item, 'journalKind', ['rest', 'review', 'agent', 'schedule'] as const, label, add);
    if (item.occurredOn !== undefined && (typeof item.occurredOn !== 'string' || !isValidDateKey(item.occurredOn))) {
      add(`${label}: некорректная дата события`);
    }
    if (item.boardStatus !== undefined) expectEnum(item, 'boardStatus', ['inbox', 'working', 'ready'] as const, label, add);
    const sphereId = expectNullableId(item, 'sphereId', label, add);
    const goalId = expectNullableId(item, 'goalId', label, add);
    expectString(item, 'createdAt', label, add);
    expectString(item, 'updatedAt', label, add);
    if (id !== null) {
      if (noteIds.has(id)) add(`Дублирующийся идентификатор заметки: «${id}»`);
      else {
        noteIds.add(id);
        noteRefs.push({
          id,
          sphereId: typeof sphereId === 'string' ? sphereId : null,
          goalId: typeof goalId === 'string' ? goalId : null,
        });
      }
    }
  });

  // Referential integrity
  for (const ref of goalRefs) {
    if (ref.sphereId !== null && !sphereIds.has(ref.sphereId)) {
      add(`Цель «${ref.id}» ссылается на несуществующую сферу «${ref.sphereId}»`);
    }
    if (ref.parentId !== null && !goalIds.has(ref.parentId)) {
      add(`Цель «${ref.id}» ссылается на несуществующую родительскую цель «${ref.parentId}»`);
    }
  }

  // Goal hierarchy cycles
  const parentById = new Map<string, string | null>();
  for (const ref of goalRefs) parentById.set(ref.id, ref.parentId);
  const reportedCycles = new Set<string>();
  for (const ref of goalRefs) {
    const seen = new Set<string>();
    let cursor: string | null = ref.id;
    while (cursor !== null) {
      if (seen.has(cursor)) {
        if (!reportedCycles.has(cursor)) {
          reportedCycles.add(cursor);
          add(`Обнаружен цикл в иерархии целей (цель «${cursor}»)`);
        }
        break;
      }
      seen.add(cursor);
      cursor = parentById.has(cursor) ? (parentById.get(cursor) as string | null) : null;
    }
  }

  for (const ref of measurementRefs) {
    if (!goalIds.has(ref.goalId)) {
      add(`Измерение «${ref.id}» ссылается на несуществующую цель «${ref.goalId}»`);
    }
  }
  for (const ref of taskRefs) {
    if (ref.goalId !== null && !goalIds.has(ref.goalId)) {
      add(`Задача «${ref.id}» ссылается на несуществующую цель «${ref.goalId}»`);
    }
    if (ref.sphereId !== null && !sphereIds.has(ref.sphereId)) {
      add(`Задача «${ref.id}» ссылается на несуществующую сферу «${ref.sphereId}»`);
    }
  }
  for (const ref of noteRefs) {
    if (ref.sphereId !== null && !sphereIds.has(ref.sphereId)) {
      add(`Заметка «${ref.id}» ссылается на несуществующую сферу «${ref.sphereId}»`);
    }
    if (ref.goalId !== null && !goalIds.has(ref.goalId)) {
      add(`Заметка «${ref.id}» ссылается на несуществующую цель «${ref.goalId}»`);
    }
  }
  for (const ref of habitDayRefs) {
    for (const habitId of ref.completed) {
      if (!habitIds.has(habitId)) {
        add(`День привычек «${ref.date}» отмечает несуществующую привычку «${habitId}»`);
      }
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, backup: raw as unknown as Backup };
}
