import { describe, expect, it } from 'vitest';
import {
  applicableHabits,
  ensureHabitDay,
  setHabitDayMode,
  toggleHabitMark,
  validateHabit,
} from './index';
import type { Habit, HabitDay } from './index';

const T0 = '2026-01-01T09:00:00.000Z';
const T1 = '2026-01-02T10:00:00.000Z';

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    name: 'Вода',
    description: '',
    modes: ['minimal', 'standard', 'intense'],
    archived: false,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeDay(overrides: Partial<HabitDay> = {}): HabitDay {
  return {
    date: '2026-01-05',
    mode: 'standard',
    completedHabitIds: [],
    updatedAt: T0,
    ...overrides,
  };
}

describe('validateHabit', () => {
  it('requires name and at least one valid mode', () => {
    expect(validateHabit(makeHabit())).toEqual([]);
    expect(validateHabit(makeHabit({ name: '' })).length).toBeGreaterThan(0);
    expect(validateHabit(makeHabit({ name: '   ' })).length).toBeGreaterThan(0);
    expect(validateHabit(makeHabit({ modes: [] })).length).toBeGreaterThan(0);
    expect(
      validateHabit(makeHabit({ modes: ['standard', 'turbo' as unknown as HabitDay['mode']] })).length,
    ).toBeGreaterThan(0);
    expect(validateHabit(makeHabit({ modes: ['minimal'] }))).toEqual([]);
  });
});

describe('daily habit records', () => {
  it('ensureHabitDay returns existing day or creates a standard day', () => {
    const existing = makeDay({ date: '2026-01-05', mode: 'intense', completedHabitIds: ['h1'] });
    const days = [existing];
    expect(ensureHabitDay(days, '2026-01-05', T1)).toBe(existing);

    const created = ensureHabitDay(days, '2026-01-06', T1);
    expect(created).toEqual({
      date: '2026-01-06',
      mode: 'standard',
      completedHabitIds: [],
      updatedAt: T1,
    });
    const defaultNow = ensureHabitDay([], '2026-01-07');
    expect(Number.isNaN(Date.parse(defaultNow.updatedAt))).toBe(false);
    expect(defaultNow.mode).toBe('standard');
  });

  it('setHabitDayMode changes only mode and updatedAt, preserving marks', () => {
    const day = makeDay({ mode: 'standard', completedHabitIds: ['h1', 'h2'] });
    const intense = setHabitDayMode(day, 'intense', T1);
    expect(intense).not.toBe(day);
    expect(intense.mode).toBe('intense');
    expect(intense.updatedAt).toBe(T1);
    expect(intense.completedHabitIds).toEqual(['h1', 'h2']);
    expect(intense.date).toBe(day.date);
    expect(day.mode).toBe('standard');
    expect(day.updatedAt).toBe(T0);

    const minimal = setHabitDayMode(intense, 'minimal', T0);
    expect(minimal.completedHabitIds).toEqual(['h1', 'h2']);
    expect(minimal.mode).toBe('minimal');
  });

  it('toggleHabitMark adds and removes habit ids with updatedAt', () => {
    const day = makeDay();
    const added = toggleHabitMark(day, 'h1', T1);
    expect(added).not.toBe(day);
    expect(added.completedHabitIds).toEqual(['h1']);
    expect(added.updatedAt).toBe(T1);
    expect(day.completedHabitIds).toEqual([]);

    const addedSecond = toggleHabitMark(added, 'h2', T0);
    expect(addedSecond.completedHabitIds).toEqual(['h1', 'h2']);

    const removed = toggleHabitMark(addedSecond, 'h1', T1);
    expect(removed.completedHabitIds).toEqual(['h2']);
    expect(removed.updatedAt).toBe(T1);

    const toggledAgain = toggleHabitMark(removed, 'h2', T0);
    expect(toggledAgain.completedHabitIds).toEqual([]);

    // Toggling a mark survives mode switches.
    const switched = setHabitDayMode(addedSecond, 'minimal', T1);
    expect(switched.completedHabitIds).toEqual(['h1', 'h2']);
  });

  it('applicableHabits filters archived and mode, preserving order', () => {
    const habits = [
      makeHabit({ id: 'a', modes: ['standard', 'intense'] }),
      makeHabit({ id: 'b', modes: ['minimal'] }),
      makeHabit({ id: 'c', modes: ['minimal', 'standard'], archived: true }),
      makeHabit({ id: 'd', modes: ['minimal', 'standard'] }),
      makeHabit({ id: 'e', modes: ['intense'] }),
    ];
    expect(applicableHabits(habits, 'minimal').map((h) => h.id)).toEqual(['b', 'd']);
    expect(applicableHabits(habits, 'standard').map((h) => h.id)).toEqual(['a', 'd']);
    expect(applicableHabits(habits, 'intense').map((h) => h.id)).toEqual(['a', 'e']);
  });
});
