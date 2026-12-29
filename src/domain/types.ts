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
  /** Optional sphere link (e.g. tasks created from the Life Wheel without a goal). */
  sphereId?: ID | null;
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
  '#1FAF5B',
  '#6A2C91',
  '#F51B23',
  '#8FD94F',
  '#35B6F2',
  '#CBC3A4',
  '#B0127A',
  '#F2E735',
] as const;

export const SPHERE_PATTERNS_COUNT = 8;

export interface SpherePreset {
  name: string;
  description: string;
  color: string;
  patternIndex: number;
}

/** Eight editable starting spheres of an empty profile, clockwise from the top. */
export const DEFAULT_SPHERE_PRESETS: SpherePreset[] = [
  {
    name: 'Здоровье',
    description: 'Энергия, самочувствие, оздоровление',
    color: '#1FAF5B',
    patternIndex: 0,
  },
  {
    name: 'Финансы',
    description: 'Доходы, расходы, активы, пассивы и т.д.',
    color: '#6A2C91',
    patternIndex: 1,
  },
  {
    name: 'Карьера',
    description: 'Навыки, место работы, карьерный рост',
    color: '#F51B23',
    patternIndex: 2,
  },
  {
    name: 'Личностный рост',
    description: 'Личностное развитие, реализация потенциала',
    color: '#8FD94F',
    patternIndex: 3,
  },
  {
    name: 'Духовность',
    description: 'Душевное состояние, эмоции и пр.',
    color: '#35B6F2',
    patternIndex: 4,
  },
  {
    name: 'Отдых',
    description: 'Хобби, путешествия, чтение книг, развлечения, сон',
    color: '#CBC3A4',
    patternIndex: 5,
  },
  {
    name: 'Отношения',
    description: 'Отношения с партнёром',
    color: '#B0127A',
    patternIndex: 6,
  },
  {
    name: 'Семья',
    description: 'Дети, родители, родственники, близкие друзья',
    color: '#F2E735',
    patternIndex: 7,
  },
];
