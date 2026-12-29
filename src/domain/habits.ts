import { nowIso } from './ids';
import type { DateKey, Habit, HabitDay, HabitMode, ID, ISODateTime } from './types';

const HABIT_MODES: readonly HabitMode[] = ['minimal', 'standard', 'intense'];

export function validateHabit(habit: Habit): string[] {
  const errors: string[] = [];
  if (typeof habit.name !== 'string' || habit.name.trim() === '') {
    errors.push('Название привычки не может быть пустым');
  }
  if (!Array.isArray(habit.modes) || habit.modes.length === 0) {
    errors.push('Выберите хотя бы один режим для привычки');
  } else {
    let invalidMode = false;
    for (const mode of habit.modes) {
      if (!HABIT_MODES.includes(mode)) invalidMode = true;
    }
    if (invalidMode) errors.push('Недопустимый режим привычки');
  }
  return errors;
}

export function ensureHabitDay(habitDays: HabitDay[], date: DateKey, now?: ISODateTime): HabitDay {
  const existing = habitDays.find((day) => day.date === date);
  if (existing) return existing;
  return {
    date,
    mode: 'standard',
    completedHabitIds: [],
    updatedAt: now ?? nowIso(),
  };
}

export function setHabitDayMode(day: HabitDay, mode: HabitMode, at?: ISODateTime): HabitDay {
  return { ...day, mode, updatedAt: at ?? nowIso() };
}

export function toggleHabitMark(day: HabitDay, habitId: ID, at?: ISODateTime): HabitDay {
  const marked = day.completedHabitIds.includes(habitId);
  const completedHabitIds = marked
    ? day.completedHabitIds.filter((id) => id !== habitId)
    : [...day.completedHabitIds, habitId];
  return { ...day, completedHabitIds, updatedAt: at ?? nowIso() };
}

export function applicableHabits(habits: Habit[], mode: HabitMode): Habit[] {
  return habits.filter((habit) => !habit.archived && habit.modes.includes(mode));
}
