// Domain contract shared by core, persistence and UI streams.
// Owned by Lead: changes only through Lead (see docs/CONTRACTS.md).

export type ID = string;
/** Local calendar date in YYYY-MM-DD format. */
export type DateKey = string;
export type ISODateTime = string;

export type Horizon = 'global' | 'year' | 'quarter' | 'month' | 'week' | 'day';

export const HORIZON_ORDER: Record<Horizon, number> = {
  global: 0,
  year: 1,
  quarter: 2,
  month: 3,
  week: 4,
  day: 5,
};

export const HORIZON_LABELS: Record<Horizon, string> = {
  global: 'Глобальная',
  year: 'Год',
  quarter: 'Квартал',
  month: 'Месяц',
  week: 'Неделя',
  day: 'День',
};

export interface Sphere {
  id: ID;
  name: string;
  description: string;
  /** Hex color from SPHERE_COLORS. */
  color: string;
  /** Index of distinct constellation drawing pattern (0..SPHERE_PATTERNS_COUNT-1). */
  patternIndex: number;
  archived: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type GoalStatus = 'active' | 'completed' | 'archived';
export type GoalMetricType = 'numeric' | 'stages';
export type GoalDirection = 'increase' | 'decrease';

export interface GoalStage {
  id: ID;
  title: string;
  completed: boolean;
}

export interface Goal {
  id: ID;
  sphereId: ID;
  parentId: ID | null;
  horizon: Horizon;
  title: string;
  description: string;
  reason: string;
  /** Text description of the initial state. */
  startState: string;
  /** Text description of the target state. */
  targetState: string;
  metricType: GoalMetricType;
  unit: string;
  /** Numeric metric direction; ignored for stages. */
  direction: GoalDirection;
  /** Numeric baseline; null when not set. */
  baseline: number | null;
  /** Numeric target; null when not set. */
  target: number | null;
  stages: GoalStage[];
  status: GoalStatus;
  startDate: DateKey | null;
  targetDate: DateKey | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Measurement {
  id: ID;
  goalId: ID;
  value: number;
  measuredOn: DateKey;
  comment: string;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type TaskStatus = 'planned' | 'done' | 'cancelled';

export type TaskHistoryEvent =
  | {
      id: ID;
      type: 'status';
      at: ISODateTime;
      from: TaskStatus;
      to: TaskStatus;
    }
  | {
      id: ID;
      type: 'reschedule';
      at: ISODateTime;
      fromDate: DateKey;
      toDate: DateKey;
    };

export interface Task {
  id: ID;
  title: string;
  description: string;
  date: DateKey;
  goalId: ID | null;
  status: TaskStatus;
  history: TaskHistoryEvent[];
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export type HabitMode = 'minimal' | 'standard' | 'intense';

export const HABIT_MODE_LABELS: Record<HabitMode, string> = {
  minimal: 'Минимальный',
  standard: 'Стандартный',
  intense: 'Интенсивный',
};

export interface Habit {
  id: ID;
  name: string;
  description: string;
  /** Modes in which this habit is applicable. */
  modes: HabitMode[];
  archived: boolean;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

/** One record per calendar date. */
export interface HabitDay {
  date: DateKey;
  mode: HabitMode;
  completedHabitIds: ID[];
  updatedAt: ISODateTime;
}

export interface Note {
  id: ID;
  title: string;
  body: string;
  sphereId: ID | null;
  goalId: ID | null;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface DataSnapshot {
  spheres: Sphere[];
  goals: Goal[];
  measurements: Measurement[];
  tasks: Task[];
  habits: Habit[];
  habitDays: HabitDay[];
  notes: Note[];
}

export type CollectionName = keyof DataSnapshot;

export type CollectionItem<K extends CollectionName> = DataSnapshot[K][number];

export interface BackupData extends DataSnapshot {}

export interface Backup {
  format: 'life-galaxy-backup';
  schemaVersion: 1;
  exportedAt: ISODateTime;
  data: BackupData;
}

export const BACKUP_FORMAT = 'life-galaxy-backup' as const;
export const SCHEMA_VERSION = 1 as const;

export const SPHERE_COLORS = [
  '#80b7ff',
  '#83d6ae',
  '#e6c17d',
  '#b7a0ff',
  '#efa1c2',
  '#7dd5e6',
  '#b2c7a6',
] as const;

export const SPHERE_PATTERNS_COUNT = 7;

export interface SpherePreset {
  name: string;
  color: string;
  patternIndex: number;
}

/** Seven editable starting spheres of an empty profile. */
export const DEFAULT_SPHERE_PRESETS: SpherePreset[] = [
  { name: 'Карьера', color: '#80b7ff', patternIndex: 0 },
  { name: 'Здоровье', color: '#83d6ae', patternIndex: 1 },
  { name: 'Финансы', color: '#e6c17d', patternIndex: 2 },
  { name: 'Английский', color: '#b7a0ff', patternIndex: 3 },
  { name: 'Отношения', color: '#efa1c2', patternIndex: 4 },
  { name: 'Досуг', color: '#7dd5e6', patternIndex: 5 },
  { name: 'Гармония', color: '#b2c7a6', patternIndex: 6 },
];
