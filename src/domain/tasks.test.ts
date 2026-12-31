import { describe, expect, it } from 'vitest';
import {
  changeTaskStatus,
  computeTaskStats,
  createRoutineTasks,
  createTask,
  getTasksForDate,
  getTasksInRange,
  rescheduleTask,
  taskReminderAt,
  validateTask,
} from './index';
import type { Goal, Task } from './index';

const T0 = '2026-01-01T09:00:00.000Z';
const T1 = '2026-01-02T10:00:00.000Z';
const T2 = '2026-01-03T11:00:00.000Z';

function makeGoal(id = 'g1'): Goal {
  return {
    id,
    sphereId: 's1',
    parentId: null,
    horizon: 'year',
    title: 'Цель',
    description: '',
    reason: '',
    startState: '',
    targetState: '',
    metricType: 'numeric',
    unit: '',
    direction: 'increase',
    baseline: 0,
    target: 100,
    stages: [],
    status: 'active',
    startDate: null,
    targetDate: null,
    createdAt: T0,
    updatedAt: T0,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Задача',
    description: '',
    date: '2026-01-10',
    goalId: null,
    status: 'planned',
    history: [],
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

describe('createTask and validateTask', () => {
  it('createTask applies defaults', () => {
    const task = createTask({ title: 'Сделать зарядку', date: '2026-01-10' }, T0);
    expect(task.id.trim().length).toBeGreaterThan(0);
    expect(task.title).toBe('Сделать зарядку');
    expect(task.description).toBe('');
    expect(task.goalId).toBeNull();
    expect(task.date).toBe('2026-01-10');
    expect(task.status).toBe('planned');
    expect(task.history).toEqual([]);
    expect(task.createdAt).toBe(T0);
    expect(task.updatedAt).toBe(T0);
    expect(task.sphereId).toBeNull();
  });

  it('keeps optional sphereId and validates the sphere link when spheres are provided', () => {
    const sphere = {
      id: 's1',
      name: 'Здоровье',
      description: '',
      color: '#1FAF5B',
      patternIndex: 0,
      archived: false,
      createdAt: T0,
      updatedAt: T0,
    };
    const task = createTask({ title: 'Зарядка', date: '2026-01-10', sphereId: 's1' }, T0);
    expect(task.sphereId).toBe('s1');
    expect(task.goalId).toBeNull();

    const goals = [makeGoal('g1')];
    expect(validateTask(task, goals, [sphere])).toEqual([]);
    expect(validateTask(task, goals)).toEqual([]);
    expect(validateTask(task, goals, []).length).toBeGreaterThan(0);
    expect(validateTask(task, goals, [{ ...sphere, id: 's2' }]).length).toBeGreaterThan(0);

    // Optional field may be absent on old tasks; null and undefined are valid.
    const legacyTask = makeTask();
    expect(legacyTask.sphereId).toBeUndefined();
    expect(validateTask(legacyTask, goals, [sphere])).toEqual([]);
    expect(validateTask(makeTask({ sphereId: null }), goals, [sphere])).toEqual([]);
    expect(validateTask(makeTask({ sphereId: 'missing' }), goals, [sphere]).length).toBeGreaterThan(0);
    expect(
      validateTask(makeTask({ sphereId: '  ' }), goals, [sphere]).length,
    ).toBeGreaterThan(0);
  });

  it('createTask keeps provided description and goalId and uses current time by default', () => {
    const task = createTask({
      title: 'Задача',
      description: 'Описание',
      date: '2026-02-01',
      goalId: 'g1',
    });
    expect(task.description).toBe('Описание');
    expect(task.goalId).toBe('g1');
    expect(Number.isNaN(Date.parse(task.createdAt))).toBe(false);
    expect(task.createdAt).toBe(task.updatedAt);
  });

  it('createTask throws on invalid date', () => {
    expect(() => createTask({ title: 'x', date: '2025-02-29' })).toThrow();
    expect(() => createTask({ title: 'x', date: '10.01.2026' })).toThrow();
    expect(() => createTask({ title: 'x', date: '' })).toThrow();
  });

  it('validateTask checks title, date, goal link and status', () => {
    const goals = [makeGoal('g1')];
    expect(validateTask(makeTask(), goals)).toEqual([]);
    expect(validateTask(makeTask({ goalId: 'g1' }), goals)).toEqual([]);
    expect(validateTask(makeTask({ title: '  ' }), goals).length).toBeGreaterThan(0);
    expect(validateTask(makeTask({ date: '2026-02-30' }), goals).length).toBeGreaterThan(0);
    expect(validateTask(makeTask({ goalId: 'missing' }), goals).length).toBeGreaterThan(0);
    expect(
      validateTask(makeTask({ status: 'unknown' as unknown as Task['status'] }), goals).length,
    ).toBeGreaterThan(0);
  });
});

describe('task status and reschedule history', () => {
  it('changeTaskStatus returns the same object for the same status', () => {
    const task = makeTask();
    expect(changeTaskStatus(task, 'planned', T1)).toBe(task);
  });

  it('changeTaskStatus appends a status history event and does not mutate the original', () => {
    const task = makeTask();
    const done = changeTaskStatus(task, 'done', T1);
    expect(done).not.toBe(task);
    expect(done.status).toBe('done');
    expect(done.updatedAt).toBe(T1);
    expect(done.history).toHaveLength(1);
    expect(done.history[0]).toMatchObject({
      type: 'status',
      at: T1,
      from: 'planned',
      to: 'done',
    });
    expect(done.history[0].id.trim().length).toBeGreaterThan(0);
    expect(task.status).toBe('planned');
    expect(task.history).toEqual([]);

    const cancelled = changeTaskStatus(done, 'cancelled', T2);
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.history).toHaveLength(2);
    expect(cancelled.history[1]).toMatchObject({
      type: 'status',
      at: T2,
      from: 'done',
      to: 'cancelled',
    });
    expect(cancelled.history[0].id).not.toBe(cancelled.history[1].id);
  });

  it('rescheduleTask records old and new date and keeps status', () => {
    const task = makeTask({ date: '2026-01-10' });
    const moved = rescheduleTask(task, '2026-01-11', T1);
    expect(moved).not.toBe(task);
    expect(moved.date).toBe('2026-01-11');
    expect(moved.status).toBe('planned');
    expect(moved.updatedAt).toBe(T1);
    expect(moved.history).toHaveLength(1);
    expect(moved.history[0]).toMatchObject({
      type: 'reschedule',
      at: T1,
      fromDate: '2026-01-10',
      toDate: '2026-01-11',
    });
    expect(moved.history[0].id.trim().length).toBeGreaterThan(0);
    expect(task.date).toBe('2026-01-10');
    expect(task.history).toEqual([]);
  });

  it('rescheduleTask returns same object for same date and throws for done or invalid date', () => {
    const task = makeTask();
    expect(rescheduleTask(task, '2026-01-10', T1)).toBe(task);
    expect(() => rescheduleTask(task, '2025-02-29', T1)).toThrow();

    const done = changeTaskStatus(task, 'done', T1);
    expect(() => rescheduleTask(done, '2026-01-12', T2)).toThrow(
      'Выполненную задачу нельзя переносить',
    );
    // Cancelled tasks may still be rescheduled.
    const cancelled = changeTaskStatus(task, 'cancelled', T1);
    expect(rescheduleTask(cancelled, '2026-01-12', T2).date).toBe('2026-01-12');
    expect(rescheduleTask(cancelled, '2026-01-12', T2).status).toBe('cancelled');
  });
});

describe('task stats and queries', () => {
  it('computeTaskStats excludes cancelled from denominator and handles empty', () => {
    expect(computeTaskStats([])).toEqual({
      planned: 0,
      done: 0,
      cancelled: 0,
      active: 0,
      percent: null,
    });
    const tasks = [
      makeTask({ id: 'a', status: 'planned' }),
      makeTask({ id: 'b', status: 'done' }),
      makeTask({ id: 'c', status: 'cancelled' }),
    ];
    expect(computeTaskStats(tasks)).toEqual({
      planned: 1,
      done: 1,
      cancelled: 1,
      active: 2,
      percent: 50,
    });
    const allCancelled = [
      makeTask({ id: 'a', status: 'cancelled' }),
      makeTask({ id: 'b', status: 'cancelled' }),
    ];
    expect(computeTaskStats(allCancelled)).toEqual({
      planned: 0,
      done: 0,
      cancelled: 2,
      active: 0,
      percent: null,
    });
    const plannedOnly = [makeTask({ id: 'a', status: 'planned' })];
    expect(computeTaskStats(plannedOnly).percent).toBe(0);
    const twoOfThree = [
      makeTask({ id: 'a', status: 'done' }),
      makeTask({ id: 'b', status: 'done' }),
      makeTask({ id: 'c', status: 'planned' }),
    ];
    expect(computeTaskStats(twoOfThree).percent).toBeCloseTo(200 / 3);
  });

  it('getTasksForDate and getTasksInRange filter by date inclusively', () => {
    const tasks = [
      makeTask({ id: 'jan14', date: '2026-01-14' }),
      makeTask({ id: 'jan15', date: '2026-01-15' }),
      makeTask({ id: 'jan20', date: '2026-01-20' }),
      makeTask({ id: 'feb15', date: '2026-02-15' }),
      makeTask({ id: 'feb16', date: '2026-02-16' }),
    ];
    expect(getTasksForDate(tasks, '2026-01-20').map((t) => t.id)).toEqual(['jan20']);
    expect(getTasksForDate(tasks, '2026-03-01')).toEqual([]);
    const range = { start: '2026-01-15', end: '2026-02-15' };
    expect(getTasksInRange(tasks, range).map((t) => t.id)).toEqual(['jan15', 'jan20', 'feb15']);
    const week = { start: '2026-01-19', end: '2026-01-25' };
    expect(getTasksInRange(tasks, week).map((t) => t.id)).toEqual(['jan20']);
  });
});


describe('routines and task reminders', () => {
  it('creates independent occurrences for the chosen weekdays', () => {
    const source = makeTask({ date: '2026-01-05', goalId: 'goal-1', reminderTime: '08:15' });
    const batch = createRoutineTasks(source, '2026-01-12', [1, 4]);
    expect(batch.map((task) => task.date)).toEqual(['2026-01-05', '2026-01-08', '2026-01-12']);
    expect(new Set(batch.map((task) => task.id)).size).toBe(3);
    expect(batch.every((task) => task.routineId === source.id && task.goalId === 'goal-1')).toBe(true);
    expect(changeTaskStatus(batch[0], 'done').status).toBe('done');
    expect(batch[1].status).toBe('planned');
    expect(() => createRoutineTasks(source, '2027-01-06')).toThrow('366');
    expect(() => createRoutineTasks(source, '2026-01-05', [4])).toThrow('нет подходящих');
  });

  it('uses the scheduled task date and ignores cancelled or finished tasks', () => {
    const source = makeTask({ date: '2026-01-05', reminderTime: '08:15' });
    expect(taskReminderAt(source)).toBe(new Date(2026, 0, 5, 8, 15).getTime());
    expect(taskReminderAt(rescheduleTask(source, '2026-01-07'))).toBe(new Date(2026, 0, 7, 8, 15).getTime());
    expect(taskReminderAt(changeTaskStatus(source, 'done'))).toBeNull();
    expect(taskReminderAt(changeTaskStatus(source, 'cancelled'))).toBeNull();
    expect(validateTask({ ...source, reminderTime: '24:00' }, [])).toContain('Укажите время напоминания в формате ЧЧ:ММ');
  });
});
