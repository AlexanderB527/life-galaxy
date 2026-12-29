import { describe, expect, it } from 'vitest';
import {
  computeGoalProgress,
  computeNumericProgress,
  computeStagesProgress,
  DEFAULT_SPHERE_PRESETS,
  getLatestMeasurement,
  getMeasurementHistory,
  goalSubtreeIds,
  nextSphereDefaults,
  SPHERE_COLORS,
  SPHERE_PATTERNS_COUNT,
  validateGoal,
  validateMeasurement,
  validateSphere,
} from './index';
import type { Goal, Measurement, Sphere } from './index';

const T0 = '2026-01-01T00:00:00.000Z';

function makeSphere(overrides: Partial<Sphere> = {}): Sphere {
  return {
    id: 's1',
    name: 'Здоровье',
    description: '',
    color: SPHERE_COLORS[0],
    patternIndex: 0,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'g1',
    sphereId: 's1',
    parentId: null,
    horizon: 'year',
    title: 'Цель',
    description: '',
    reason: '',
    startState: '',
    targetState: '',
    metricType: 'numeric',
    unit: 'кг',
    direction: 'increase',
    baseline: 0,
    target: 100,
    stages: [],
    status: 'active',
    startDate: null,
    targetDate: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeMeasurement(overrides: Partial<Measurement> = {}): Measurement {
  return {
    id: 'm1',
    goalId: 'g1',
    value: 25,
    measuredOn: '2026-01-10',
    comment: '',
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

describe('validateSphere', () => {
  it('requires non-empty trimmed name', () => {
    expect(validateSphere(makeSphere())).toEqual([]);
    expect(validateSphere(makeSphere({ name: '' })).length).toBeGreaterThan(0);
    expect(validateSphere(makeSphere({ name: '   ' })).length).toBeGreaterThan(0);
  });
});

describe('validateGoal', () => {
  it('accepts a valid goal', () => {
    expect(validateGoal(makeGoal(), [])).toEqual([]);
    expect(
      validateGoal(makeGoal({ startDate: '2026-01-01', targetDate: '2026-12-31' }), []),
    ).toEqual([]);
  });

  it('requires title and sphereId', () => {
    expect(validateGoal(makeGoal({ title: '  ' }), []).length).toBeGreaterThan(0);
    expect(validateGoal(makeGoal({ sphereId: '' }), []).length).toBeGreaterThan(0);
  });

  it('rejects self-parent, missing parent and cycles', () => {
    const self = makeGoal({ id: 'a', parentId: 'a' });
    expect(validateGoal(self, [self]).some((e) => e.includes('самой себе'))).toBe(true);

    const orphan = makeGoal({ id: 'b', parentId: 'missing' });
    expect(validateGoal(orphan, []).some((e) => e.includes('не найдена'))).toBe(true);

    const a = makeGoal({ id: 'a', horizon: 'global', parentId: null });
    const b = makeGoal({ id: 'b', horizon: 'year', parentId: 'a' });
    const c = makeGoal({ id: 'c', horizon: 'quarter', parentId: 'b' });
    // Editing a to become a child of c creates a cycle a -> c -> b -> a.
    const cyclic = { ...a, parentId: 'c' };
    const errors = validateGoal(cyclic, [cyclic, b, c]);
    expect(errors.some((e) => e.toLowerCase().includes('цикл'))).toBe(true);

    const twoA = makeGoal({ id: 'x', horizon: 'year', parentId: 'y' });
    const twoB = makeGoal({ id: 'y', horizon: 'quarter', parentId: 'x' });
    expect(validateGoal(twoA, [twoA, twoB]).some((e) => e.includes('цикл'))).toBe(true);
  });

  it('requires child horizon strictly smaller than parent horizon, allowing skipped levels', () => {
    const year = makeGoal({ id: 'p', horizon: 'year' });
    expect(validateGoal(makeGoal({ id: 'c', horizon: 'year', parentId: 'p' }), [year]).length).toBe(1);
    expect(
      validateGoal(makeGoal({ id: 'c', horizon: 'global', parentId: 'p' }), [year]).length,
    ).toBeGreaterThan(0);
    expect(validateGoal(makeGoal({ id: 'c', horizon: 'quarter', parentId: 'p' }), [year])).toEqual(
      [],
    );
    expect(validateGoal(makeGoal({ id: 'c', horizon: 'day', parentId: 'p' }), [year])).toEqual([]);
    const day = makeGoal({ id: 'd', horizon: 'day' });
    expect(
      validateGoal(makeGoal({ id: 'c', horizon: 'week', parentId: 'd' }), [day]).length,
    ).toBeGreaterThan(0);
    const global = makeGoal({ id: 'gl', horizon: 'global' });
    expect(validateGoal(makeGoal({ id: 'c', horizon: 'day', parentId: 'gl' }), [global])).toEqual(
      [],
    );
  });

  it('validates dates and date ordering', () => {
    expect(validateGoal(makeGoal({ startDate: '2026-02-30' }), []).length).toBeGreaterThan(0);
    expect(validateGoal(makeGoal({ targetDate: 'abc' }), []).length).toBeGreaterThan(0);
    expect(
      validateGoal(makeGoal({ startDate: '2026-06-01', targetDate: '2026-05-01' }), []).length,
    ).toBeGreaterThan(0);
    expect(
      validateGoal(makeGoal({ startDate: '2026-05-01', targetDate: '2026-05-01' }), []),
    ).toEqual([]);
  });

  it("rejects child targetDate later than parent's targetDate", () => {
    const parent = makeGoal({ id: 'p', horizon: 'year', targetDate: '2026-12-31' });
    expect(
      validateGoal(
        makeGoal({ id: 'c', horizon: 'quarter', parentId: 'p', targetDate: '2027-01-01' }),
        [parent],
      ).length,
    ).toBe(1);
    expect(
      validateGoal(
        makeGoal({ id: 'c', horizon: 'quarter', parentId: 'p', targetDate: '2026-12-31' }),
        [parent],
      ),
    ).toEqual([]);
    expect(
      validateGoal(
        makeGoal({ id: 'c', horizon: 'quarter', parentId: 'p', targetDate: null }),
        [parent],
      ),
    ).toEqual([]);
    expect(
      validateGoal(
        makeGoal({ id: 'c', horizon: 'quarter', parentId: 'p', targetDate: '2026-01-01' }),
        [makeGoal({ id: 'p', horizon: 'year', targetDate: null })],
      ),
    ).toEqual([]);
  });

  it('validates numeric baseline/target/direction', () => {
    expect(validateGoal(makeGoal({ direction: 'increase', baseline: 10, target: 10 }), []).length).toBe(1);
    expect(validateGoal(makeGoal({ direction: 'increase', baseline: 10, target: 5 }), []).length).toBe(1);
    expect(validateGoal(makeGoal({ direction: 'decrease', baseline: 10, target: 10 }), []).length).toBe(1);
    expect(validateGoal(makeGoal({ direction: 'decrease', baseline: 10, target: 15 }), []).length).toBe(1);
    expect(validateGoal(makeGoal({ direction: 'decrease', baseline: 100, target: 80 }), [])).toEqual([]);
    expect(validateGoal(makeGoal({ baseline: null }), []).length).toBe(1);
    expect(validateGoal(makeGoal({ target: null }), []).length).toBe(1);
    expect(validateGoal(makeGoal({ target: Number.NaN }), []).length).toBe(1);
    expect(validateGoal(makeGoal({ baseline: Number.POSITIVE_INFINITY }), []).length).toBe(1);
  });

  it('validates stages ids and titles', () => {
    const ok = makeGoal({
      metricType: 'stages',
      baseline: null,
      target: null,
      stages: [
        { id: 'st1', title: 'Первый', completed: false },
        { id: 'st2', title: 'Второй', completed: true },
      ],
    });
    expect(validateGoal(ok, [])).toEqual([]);
    const duplicate = {
      ...ok,
      stages: [
        { id: 'st1', title: 'Первый', completed: false },
        { id: 'st1', title: 'Второй', completed: false },
      ],
    };
    expect(validateGoal(duplicate, []).length).toBeGreaterThan(0);
    expect(
      validateGoal({ ...ok, stages: [{ id: '  ', title: 'Этап', completed: false }] }, []).length,
    ).toBeGreaterThan(0);
    expect(
      validateGoal({ ...ok, stages: [{ id: 'st1', title: ' ', completed: false }] }, []).length,
    ).toBeGreaterThan(0);
    expect(validateGoal({ ...ok, stages: [] }, [])).toEqual([]);
  });
});

describe('measurements', () => {
  it('validateMeasurement checks goal match, finite value, date and stages', () => {
    const goal = makeGoal();
    expect(validateMeasurement(makeMeasurement(), goal)).toEqual([]);
    expect(validateMeasurement(makeMeasurement({ goalId: 'other' }), goal).length).toBeGreaterThan(0);
    expect(validateMeasurement(makeMeasurement({ value: Number.NaN }), goal).length).toBeGreaterThan(0);
    expect(validateMeasurement(makeMeasurement({ value: Number.POSITIVE_INFINITY }), goal).length).toBeGreaterThan(0);
    expect(validateMeasurement(makeMeasurement({ measuredOn: '2025-02-29' }), goal).length).toBeGreaterThan(0);
    const stagesGoal = makeGoal({ metricType: 'stages', baseline: null, target: null, stages: [] });
    expect(validateMeasurement(makeMeasurement(), stagesGoal).length).toBeGreaterThan(0);
  });

  it('getLatestMeasurement and getMeasurementHistory sort by measuredOn then createdAt', () => {
    const list: Measurement[] = [
      makeMeasurement({ id: 'a', measuredOn: '2026-01-10', createdAt: '2026-01-10T10:00:00.000Z', value: 10 }),
      makeMeasurement({ id: 'b', measuredOn: '2026-01-12', createdAt: '2026-01-12T08:00:00.000Z', value: 20 }),
      makeMeasurement({ id: 'c', measuredOn: '2026-01-12', createdAt: '2026-01-12T09:00:00.000Z', value: 30 }),
      makeMeasurement({ id: 'd', measuredOn: '2026-01-11', createdAt: '2026-01-11T09:00:00.000Z', value: 15 }),
      makeMeasurement({ id: 'x', goalId: 'g2', measuredOn: '2026-02-01', value: 999 }),
    ];
    const originalOrder = list.map((m) => m.id);
    expect(getLatestMeasurement('g1', list)?.id).toBe('c');
    expect(getMeasurementHistory('g1', list).map((m) => m.id)).toEqual(['a', 'd', 'b', 'c']);
    expect(getLatestMeasurement('missing', list)).toBeNull();
    expect(getMeasurementHistory('missing', list)).toEqual([]);
    expect(list.map((m) => m.id)).toEqual(originalOrder);
  });
});

describe('progress', () => {
  it('100 -> 80 at 90 gives 50%', () => {
    const goal = makeGoal({ direction: 'decrease', baseline: 100, target: 80 });
    const latest = makeMeasurement({ value: 90 });
    const progress = computeNumericProgress(goal, latest);
    expect(progress).not.toBeNull();
    expect(progress?.percent).toBe(50);
    expect(progress?.rawPercent).toBe(50);
    expect(progress?.overachieved).toBe(false);
  });

  it('0 -> 100 at 25 gives 25%', () => {
    const goal = makeGoal({ direction: 'increase', baseline: 0, target: 100 });
    const latest = makeMeasurement({ value: 25 });
    expect(computeNumericProgress(goal, latest)).toEqual({
      percent: 25,
      rawPercent: 25,
      overachieved: false,
    });
  });

  it('returns null for no data and invalid inputs without NaN', () => {
    const goal = makeGoal();
    expect(computeNumericProgress(goal, null)).toBeNull();
    expect(computeNumericProgress(makeGoal({ target: 0, baseline: 0 }), makeMeasurement())).toBeNull();
    expect(computeNumericProgress(makeGoal({ baseline: null }), makeMeasurement())).toBeNull();
    expect(computeNumericProgress(makeGoal({ target: null }), makeMeasurement())).toBeNull();
    expect(
      computeNumericProgress(makeGoal(), makeMeasurement({ value: Number.NaN })),
    ).toBeNull();
    expect(
      computeNumericProgress(
        makeGoal({ baseline: Number.NaN }),
        makeMeasurement(),
      ),
    ).toBeNull();
    expect(
      computeNumericProgress(
        makeGoal({ target: Number.POSITIVE_INFINITY }),
        makeMeasurement(),
      ),
    ).toBeNull();
  });

  it('clamps percent to 0..100 and reports overachievement separately', () => {
    const increase = makeGoal({ direction: 'increase', baseline: 0, target: 100 });
    const below = computeNumericProgress(increase, makeMeasurement({ value: -20 }));
    expect(below).toEqual({ percent: 0, rawPercent: -20, overachieved: false });
    const exactly = computeNumericProgress(increase, makeMeasurement({ value: 100 }));
    expect(exactly).toEqual({ percent: 100, rawPercent: 100, overachieved: false });
    const above = computeNumericProgress(increase, makeMeasurement({ value: 150 }));
    expect(above).toEqual({ percent: 100, rawPercent: 150, overachieved: true });

    const decrease = makeGoal({ direction: 'decrease', baseline: 100, target: 80 });
    const beyond = computeNumericProgress(decrease, makeMeasurement({ value: 70 }));
    expect(beyond?.percent).toBe(100);
    expect(beyond?.rawPercent).toBe(150);
    expect(beyond?.overachieved).toBe(true);
    expect(Number.isFinite(beyond?.percent)).toBe(true);
  });

  it('stages progress is completed/total and null without stages', () => {
    expect(computeStagesProgress(makeGoal({ metricType: 'stages', baseline: null, target: null }))).toBeNull();
    const goal = makeGoal({
      metricType: 'stages',
      baseline: null,
      target: null,
      stages: [
        { id: 's1', title: '1', completed: true },
        { id: 's2', title: '2', completed: false },
        { id: 's3', title: '3', completed: false },
      ],
    });
    const progress = computeStagesProgress(goal);
    expect(progress?.percent).toBeCloseTo(100 / 3);
    expect(progress?.rawPercent).toBe(progress?.percent);
    expect(progress?.overachieved).toBe(false);
    const allDone = computeStagesProgress({
      ...goal,
      stages: goal.stages.map((stage) => ({ ...stage, completed: true })),
    });
    expect(allDone).toEqual({ percent: 100, rawPercent: 100, overachieved: false });
  });

  it('computeGoalProgress dispatches on metric type and uses latest measurement of the goal', () => {
    const numeric = makeGoal({ direction: 'decrease', baseline: 100, target: 80 });
    const measurements = [
      makeMeasurement({ id: 'old', value: 100, measuredOn: '2026-01-01' }),
      makeMeasurement({ id: 'new', value: 90, measuredOn: '2026-01-10' }),
      makeMeasurement({ id: 'other', goalId: 'g2', value: 1000, measuredOn: '2026-02-01' }),
    ];
    expect(computeGoalProgress(numeric, measurements)?.percent).toBe(50);
    expect(computeGoalProgress(numeric, [])).toBeNull();

    // Task completion is separate from metric progress: no measurements => no data.
    expect(computeGoalProgress(numeric, [])).toBeNull();

    const stages = makeGoal({
      id: 'g3',
      metricType: 'stages',
      baseline: null,
      target: null,
      stages: [
        { id: 'a', title: 'A', completed: true },
        { id: 'b', title: 'B', completed: false },
      ],
    });
    expect(computeGoalProgress(stages, measurements)?.percent).toBe(50);
  });
});

describe('default spiral galaxy spheres v1.5', () => {
  it('exports 6 presets with names, descriptions, colors and preserved pattern indexes', () => {
    expect(DEFAULT_SPHERE_PRESETS).toHaveLength(6);
    expect(SPHERE_PATTERNS_COUNT).toBe(8);
    expect(SPHERE_COLORS).toHaveLength(6);
    expect(DEFAULT_SPHERE_PRESETS.map((preset) => preset.name)).toEqual([
      'Здоровье',
      'Карьера и финансы',
      'Личностный рост',
      'Отдых',
      'Отношения',
      'Семья',
    ]);
    expect(DEFAULT_SPHERE_PRESETS.map((preset) => preset.color)).toEqual([...SPHERE_COLORS]);
    expect([...SPHERE_COLORS]).toEqual([
      '#1FAF5B',
      '#F51B23',
      '#8FD94F',
      '#CBC3A4',
      '#B0127A',
      '#F2E735',
    ]);
    expect(DEFAULT_SPHERE_PRESETS.map((preset) => preset.patternIndex)).toEqual([
      0, 2, 3, 5, 6, 7,
    ]);
    expect(DEFAULT_SPHERE_PRESETS.map((preset) => preset.description)).toEqual([
      'Энергия, самочувствие, оздоровление',
      'Навыки, место работы, карьерный рост, доходы, расходы, активы, пассивы',
      'Личностное развитие, реализация потенциала',
      'Хобби, путешествия, чтение книг, развлечения, сон',
      'Отношения с партнёром',
      'Дети, родители, родственники, близкие друзья',
    ]);
    expect(DEFAULT_SPHERE_PRESETS.some((preset) => preset.name === 'Духовность')).toBe(false);
    expect(DEFAULT_SPHERE_PRESETS.some((preset) => preset.name === 'Финансы')).toBe(false);
    for (const preset of DEFAULT_SPHERE_PRESETS) {
      expect(preset.description.trim().length).toBeGreaterThan(0);
      expect(preset.patternIndex).toBeGreaterThanOrEqual(0);
      expect(preset.patternIndex).toBeLessThan(SPHERE_PATTERNS_COUNT);
    }
  });
});

describe('nextSphereDefaults', () => {
  it('validateSphere and nextSphereDefaults pick free colors then fall back', () => {
    expect(validateSphere(makeSphere({ name: ' ' })).length).toBeGreaterThan(0);
    expect(validateSphere(makeSphere())).toEqual([]);

    expect(nextSphereDefaults([])).toEqual({ color: SPHERE_COLORS[0], patternIndex: 0 });
    const firstTwo = [
      makeSphere({ id: 'a', color: SPHERE_COLORS[0] }),
      makeSphere({ id: 'b', color: SPHERE_COLORS[1] }),
    ];
    expect(nextSphereDefaults(firstTwo)).toEqual({ color: SPHERE_COLORS[2], patternIndex: 2 });

    const custom = [makeSphere({ id: 'x', color: '#123456' })];
    expect(nextSphereDefaults(custom)).toEqual({ color: SPHERE_COLORS[0], patternIndex: 0 });

    const allSeven: Sphere[] = SPHERE_COLORS.map((color, index) =>
      makeSphere({ id: `s${index}`, color, patternIndex: index }),
    );
    expect(nextSphereDefaults(allSeven)).toEqual({
      color: SPHERE_COLORS[0],
      patternIndex: 0,
    });
    const eight = [...allSeven, makeSphere({ id: 'extra', color: SPHERE_COLORS[0] })];
    expect(nextSphereDefaults(eight)).toEqual({ color: SPHERE_COLORS[1], patternIndex: 1 });
  });

  it('goalSubtreeIds returns root and all descendants, [] for unknown root', () => {
    const goals = [
      makeGoal({ id: 'root' }),
      makeGoal({ id: 'y1', parentId: 'root' }),
      makeGoal({ id: 'y2', parentId: 'root' }),
      makeGoal({ id: 'm1', parentId: 'y1' }),
      makeGoal({ id: 'd1', parentId: 'm1' }),
      makeGoal({ id: 'other' }),
    ];
    const ids = goalSubtreeIds(goals, 'root');
    expect(new Set(ids)).toEqual(new Set(['root', 'y1', 'y2', 'm1', 'd1']));
    expect(ids[0]).toBe('root');
    expect(goalSubtreeIds(goals, 'missing')).toEqual([]);
    expect(goalSubtreeIds(goals, 'm1')).toEqual(['m1', 'd1']);
    expect(goalSubtreeIds(goals, 'other')).toEqual(['other']);
  });

  it('goalSubtreeIds tolerates existing cycles without looping forever', () => {
    const goals = [
      makeGoal({ id: 'a', parentId: 'b' }),
      makeGoal({ id: 'b', parentId: 'a' }),
    ];
    expect(new Set(goalSubtreeIds(goals, 'a'))).toEqual(new Set(['a', 'b']));
  });
});
