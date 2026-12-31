import { describe, expect, it } from 'vitest';
import {
  BACKUP_FORMAT,
  SCHEMA_VERSION,
  createBackup,
  createEmptyData,
  validateBackup,
} from './index';
import type { Backup, DataSnapshot } from './index';

const T0 = '2026-01-01T09:00:00.000Z';
const T1 = '2026-01-02T09:00:00.000Z';

function makeData(): DataSnapshot {
  return {
    spheres: [
      {
        id: 's1',
        name: 'Здоровье',
        description: 'Описание',
        color: '#83d6ae',
        patternIndex: 1,
        archived: false,
        createdAt: T0,
        updatedAt: T0,
      },
    ],
    goals: [
      {
        id: 'g1',
        sphereId: 's1',
        parentId: null,
        horizon: 'year',
        title: 'Похудеть',
        description: '',
        reason: 'Здоровье',
        startState: '100',
        targetState: '80',
        metricType: 'numeric',
        unit: 'кг',
        direction: 'decrease',
        baseline: 100,
        target: 80,
        stages: [],
        status: 'active',
        startDate: '2026-01-01',
        targetDate: '2026-12-31',
        createdAt: T0,
        updatedAt: T0,
      },
      {
        id: 'g2',
        sphereId: 's1',
        parentId: 'g1',
        horizon: 'quarter',
        title: 'Квартальная цель',
        description: '',
        reason: '',
        startState: '',
        targetState: '',
        metricType: 'stages',
        unit: '',
        direction: 'increase',
        baseline: null,
        target: null,
        stages: [
          { id: 'st1', title: 'Этап 1', completed: true },
          { id: 'st2', title: 'Этап 2', completed: false },
        ],
        status: 'active',
        startDate: null,
        targetDate: null,
        createdAt: T0,
        updatedAt: T0,
      },
    ],
    measurements: [
      {
        id: 'm1',
        goalId: 'g1',
        value: 90,
        measuredOn: '2026-01-15',
        comment: 'Утро',
        createdAt: T0,
        updatedAt: T0,
      },
    ],
    tasks: [
      {
        id: 't1',
        title: 'Задача',
        description: '',
        date: '2026-01-10',
        goalId: 'g1',
        status: 'planned',
        history: [
          { id: 'e1', type: 'status', at: T1, from: 'planned', to: 'done' },
          { id: 'e2', type: 'reschedule', at: T1, fromDate: '2026-01-10', toDate: '2026-01-12' },
        ],
        createdAt: T0,
        updatedAt: T1,
      },
      {
        id: 't2',
        title: 'Без цели',
        description: '',
        date: '2026-01-11',
        goalId: null,
        status: 'cancelled',
        history: [],
        createdAt: T0,
        updatedAt: T0,
      },
    ],
    habits: [
      {
        id: 'h1',
        name: 'Вода',
        description: '',
        modes: ['minimal', 'standard', 'intense'],
        archived: false,
        createdAt: T0,
        updatedAt: T0,
      },
    ],
    habitDays: [
      {
        date: '2026-01-10',
        mode: 'standard',
        completedHabitIds: ['h1'],
        updatedAt: T1,
      },
    ],
    notes: [
      {
        id: 'n1',
        title: 'Заметка',
        body: '<b>текст</b>',
        sphereId: 's1',
        goalId: 'g1',
        createdAt: T0,
        updatedAt: T1,
      },
    ],
  };
}

function validBackup(): Backup {
  return createBackup(makeData(), T0);
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function expectInvalid(raw: unknown, messagePart?: string): string[] {
  const result = validateBackup(raw);
  expect(result.ok).toBe(false);
  if (result.ok) return [];
  expect(result.errors.length).toBeGreaterThan(0);
  if (messagePart) {
    expect(result.errors.some((error) => error.toLowerCase().includes(messagePart.toLowerCase()))).toBe(true);
  }
  return result.errors;
}

describe('createBackup and createEmptyData', () => {
  it('createEmptyData has all seven empty collections', () => {
    const empty = createEmptyData();
    expect(empty).toEqual({
      spheres: [],
      goals: [],
      measurements: [],
      tasks: [],
      habits: [],
      habitDays: [],
      notes: [],
    });
  });

  it('createBackup builds a versioned backup and deep-clones data', () => {
    const data = makeData();
    const backup = createBackup(data, T0);
    expect(backup.format).toBe(BACKUP_FORMAT);
    expect(backup.schemaVersion).toBe(SCHEMA_VERSION);
    expect(backup.exportedAt).toBe(T0);
    expect(backup.data).toEqual(data);
    expect(backup.data).not.toBe(data);

    data.spheres[0].name = 'Изменено';
    data.tasks[0].history.push({ id: 'e3', type: 'status', at: T1, from: 'done', to: 'planned' });
    data.habitDays[0].completedHabitIds.push('h2');
    expect(backup.data.spheres[0].name).toBe('Здоровье');
    expect(backup.data.tasks[0].history).toHaveLength(2);
    expect(backup.data.habitDays[0].completedHabitIds).toEqual(['h1']);

    const defaultTime = createBackup(createEmptyData());
    expect(Number.isNaN(Date.parse(defaultTime.exportedAt))).toBe(false);
  });
});

describe('validateBackup valid input', () => {
  it('accepts a full valid backup', () => {
    const backup = validBackup();
    const result = validateBackup(backup);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.backup.format).toBe(BACKUP_FORMAT);
      expect(result.backup.data).toEqual(backup.data);
    }
  });

  it('preserves task routine and reminder fields in backup v1 and v2', () => {
    const original = validBackup().data;
    original.tasks[0] = { ...original.tasks[0], routineId: 'series-a', reminderTime: '08:15' };
    const review = {
      id: 'test-review', periodStart: '2026-01-01', asOf: '2026-01-10',
      createdAt: T0, facts: [], conclusion: 'Итог',
    };
    for (const data of [original, { ...original, reviews: [review] }]) {
      const backup = createBackup(data);
      expect(validateBackup(backup)).toEqual({ ok: true, backup });
      backup.data.tasks[0].reminderTime = '25:01';
      expect(validateBackup(backup).ok).toBe(false);
    }
  });

  it('accepts optional task sphereId when absent, null, or existing', () => {
    const withValidSphere = clone(validBackup());
    withValidSphere.data.tasks[0].sphereId = 's1';
    withValidSphere.data.tasks[1].sphereId = null;
    expect(validateBackup(withValidSphere).ok).toBe(true);

    const absent = clone(validBackup());
    expect('sphereId' in absent.data.tasks[0]).toBe(false);
    expect(validateBackup(absent).ok).toBe(true);
  });

  it('accepts empty data and unknown extra fields', () => {
    const empty = createBackup(createEmptyData(), T0);
    expect(validateBackup(empty).ok).toBe(true);

    const withExtras = clone(validBackup()) as Backup & { extraRoot?: string };
    withExtras.extraRoot = 'ok';
    (withExtras.data as unknown as Record<string, unknown>).extraCollection = [];
    (withExtras.data.spheres[0] as unknown as Record<string, unknown>).extraField = { anything: true };
    (withExtras.data.tasks[0].history[0] as unknown as Record<string, unknown>).extraEventField = 1;
    expect(validateBackup(withExtras).ok).toBe(true);
  });
});

describe('validateBackup structural failures', () => {
  it('rejects non-object roots, wrong format, version and missing fields', () => {
    expectInvalid(null, 'объект');
    expectInvalid('string', 'объект');
    expectInvalid([], 'объект');

    const wrongFormat = clone(validBackup()) as unknown as Record<string, unknown>;
    wrongFormat.format = 'other';
    expectInvalid(wrongFormat, 'формат');

    const noFormat = clone(validBackup()) as unknown as Record<string, unknown>;
    delete noFormat.format;
    expectInvalid(noFormat, 'формат');

    for (const badVersion of [2, 0, '1', null]) {
      const wrongVersion = clone(validBackup()) as unknown as Record<string, unknown>;
      wrongVersion.schemaVersion = badVersion;
      expectInvalid(wrongVersion, 'версия');
    }

    const missingExportedAt = clone(validBackup()) as unknown as Record<string, unknown>;
    delete missingExportedAt.exportedAt;
    expectInvalid(missingExportedAt, 'exportedAt');
    const numericExportedAt = clone(validBackup()) as unknown as Record<string, unknown>;
    numericExportedAt.exportedAt = 123;
    expectInvalid(numericExportedAt, 'exportedAt');

    const missingData = clone(validBackup()) as unknown as Record<string, unknown>;
    delete missingData.data;
    expectInvalid(missingData, 'data');
    const arrayData = clone(validBackup()) as unknown as Record<string, unknown>;
    arrayData.data = [];
    expectInvalid(arrayData, 'data');
  });

  it('requires all seven collections to be arrays', () => {
    const names = ['spheres', 'goals', 'measurements', 'tasks', 'habits', 'habitDays', 'notes'];
    for (const name of names) {
      const missing = clone(validBackup()) as unknown as { data: Record<string, unknown> };
      delete missing.data[name];
      expectInvalid(missing, name);
      const wrong = clone(validBackup()) as unknown as { data: Record<string, unknown> };
      wrong.data[name] = {};
      expectInvalid(wrong, name);
    }
  });

  it('rejects malformed records and fields', () => {
    const cases: Array<(backup: Backup) => void> = [
      (b) => {
        (b.data.spheres as unknown[])[0] = null;
      },
      (b) => {
        (b.data.spheres[0] as unknown as Record<string, unknown>).archived = 'yes';
      },
      (b) => {
        (b.data.spheres[0] as unknown as Record<string, unknown>).patternIndex = '1';
      },
      (b) => {
        (b.data.goals[0] as unknown as Record<string, unknown>).horizon = 'decade';
      },
      (b) => {
        (b.data.goals[0] as unknown as Record<string, unknown>).metricType = 'other';
      },
      (b) => {
        (b.data.goals[0] as unknown as Record<string, unknown>).direction = 'up';
      },
      (b) => {
        (b.data.goals[0] as unknown as Record<string, unknown>).baseline = '100';
      },
      (b) => {
        (b.data.goals[0] as unknown as Record<string, unknown>).target = Number.NaN;
      },
      (b) => {
        (b.data.goals[0] as unknown as Record<string, unknown>).stages = 'none';
      },
      (b) => {
        (b.data.goals[1].stages[0] as unknown as Record<string, unknown>).completed = 1;
      },
      (b) => {
        (b.data.goals[0] as unknown as Record<string, unknown>).status = 'paused';
      },
      (b) => {
        (b.data.measurements[0] as unknown as Record<string, unknown>).value = '90';
      },
      (b) => {
        (b.data.measurements[0] as unknown as Record<string, unknown>).comment = null;
      },
      (b) => {
        (b.data.tasks[0] as unknown as Record<string, unknown>).status = 'weird';
      },
      (b) => {
        (b.data.tasks[0] as unknown as Record<string, unknown>).goalId = 5;
      },
      (b) => {
        (b.data.tasks[0] as unknown as Record<string, unknown>).sphereId = 5;
      },
      (b) => {
        (b.data.tasks[0] as unknown as Record<string, unknown>).sphereId = '';
      },
      (b) => {
        (b.data.tasks[0] as unknown as Record<string, unknown>).history = 'none';
      },
      (b) => {
        (b.data.tasks[0].history[0] as unknown as Record<string, unknown>).type = 'other';
      },
      (b) => {
        (b.data.tasks[0].history[0] as unknown as Record<string, unknown>).from = 'paused';
      },
      (b) => {
        (b.data.habits[0] as unknown as Record<string, unknown>).modes = ['standard', 'extreme'];
      },
      (b) => {
        (b.data.habits[0] as unknown as Record<string, unknown>).modes = 'standard';
      },
      (b) => {
        (b.data.habitDays[0] as unknown as Record<string, unknown>).mode = 'turbo';
      },
      (b) => {
        (b.data.habitDays[0] as unknown as Record<string, unknown>).completedHabitIds = 'h1';
      },
      (b) => {
        (b.data.habitDays[0] as unknown as Record<string, unknown>).completedHabitIds = [1];
      },
      (b) => {
        (b.data.notes[0] as unknown as Record<string, unknown>).sphereId = 7;
      },
      (b) => {
        (b.data.notes[0] as unknown as Record<string, unknown>).title = null;
      },
    ];
    for (const mutate of cases) {
      const backup = clone(validBackup());
      mutate(backup);
      expectInvalid(backup);
    }
  });
});

describe('validateBackup uniqueness, dates and references', () => {
  it('rejects duplicate ids and duplicate habit day dates', () => {
    const dupSphere = clone(validBackup());
    dupSphere.data.spheres.push(clone(dupSphere.data.spheres[0]));
    expectInvalid(dupSphere, 'Дублирующийся');

    const dupGoal = clone(validBackup());
    dupGoal.data.goals.push({ ...clone(dupGoal.data.goals[0]) });
    expectInvalid(dupGoal, 'Дублирующийся');

    const dupMeasurement = clone(validBackup());
    dupMeasurement.data.measurements.push(clone(dupMeasurement.data.measurements[0]));
    expectInvalid(dupMeasurement, 'Дублирующийся');

    const dupTask = clone(validBackup());
    dupTask.data.tasks.push(clone(dupTask.data.tasks[0]));
    expectInvalid(dupTask, 'Дублирующийся');

    const dupHabit = clone(validBackup());
    dupHabit.data.habits.push(clone(dupHabit.data.habits[0]));
    expectInvalid(dupHabit, 'Дублирующийся');

    const dupNote = clone(validBackup());
    dupNote.data.notes.push(clone(dupNote.data.notes[0]));
    expectInvalid(dupNote, 'Дублирующийся');

    const dupDay = clone(validBackup());
    dupDay.data.habitDays.push({ ...clone(dupDay.data.habitDays[0]) });
    expectInvalid(dupDay, 'Дублирующаяся');
  });

  it('rejects invalid dates everywhere', () => {
    const cases: Array<(backup: Backup) => void> = [
      (b) => {
        b.data.measurements[0].measuredOn = '2025-02-29';
      },
      (b) => {
        b.data.tasks[0].date = '2026-13-01';
      },
      (b) => {
        b.data.tasks[0].history[1] = {
          id: 'e2',
          type: 'reschedule',
          at: T1,
          fromDate: 'bad',
          toDate: '2026-01-12',
        };
      },
      (b) => {
        b.data.goals[0].startDate = '2026-02-30';
      },
      (b) => {
        b.data.goals[0].targetDate = '31.12.2026';
      },
      (b) => {
        b.data.habitDays[0].date = '2026-00-10';
      },
    ];
    for (const mutate of cases) {
      const backup = clone(validBackup());
      mutate(backup);
      expectInvalid(backup);
    }
  });

  it('rejects broken references', () => {
    const cases: Array<[(backup: Backup) => void, string]> = [
      [(b) => { b.data.goals[0].sphereId = 'missing'; }, 'сферу'],
      [(b) => { b.data.goals[1].parentId = 'missing'; }, 'родительскую'],
      [(b) => { b.data.measurements[0].goalId = 'missing'; }, 'цель'],
      [(b) => { b.data.tasks[0].goalId = 'missing'; }, 'цель'],
      [(b) => { b.data.tasks[0].sphereId = 'missing'; }, 'сферу'],
      [(b) => { b.data.notes[0].sphereId = 'missing'; }, 'сферу'],
      [(b) => { b.data.notes[0].goalId = 'missing'; }, 'цель'],
      [(b) => { b.data.habitDays[0].completedHabitIds = ['missing']; }, 'привычку'],
    ];
    for (const [mutate, part] of cases) {
      const backup = clone(validBackup());
      mutate(backup);
      expectInvalid(backup, part);
    }
  });

  it('rejects cycles in goal hierarchy including self-parent', () => {
    const twoCycle = clone(validBackup());
    twoCycle.data.goals[0].parentId = 'g2';
    expectInvalid(twoCycle, 'цикл');

    const selfCycle = clone(validBackup());
    selfCycle.data.goals[0].parentId = 'g1';
    expectInvalid(selfCycle, 'цикл');

    const threeCycle = clone(validBackup());
    threeCycle.data.goals.push({
      ...clone(threeCycle.data.goals[1]),
      id: 'g3',
      horizon: 'month',
      parentId: 'g2',
      stages: [],
    });
    threeCycle.data.goals[1].parentId = 'g3';
    threeCycle.data.goals[0].parentId = 'g2';
    expectInvalid(threeCycle, 'цикл');
  });

  it('limits the number of reported errors to 20', () => {
    const backup = clone(validBackup());
    for (let i = 0; i < 30; i += 1) {
      backup.data.spheres.push(null as unknown as DataSnapshot['spheres'][number]);
    }
    const errors = expectInvalid(backup);
    expect(errors.length).toBeLessThanOrEqual(20);
  });
});
