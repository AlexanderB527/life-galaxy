import {
  changeTaskStatus,
  computeGoalProgress,
  computeTaskStats,
  createTask,
  ensureHabitDay,
  getMeasurementHistory,
  getQuarterRange,
  getTasksInRange,
  goalSubtreeIds,
  isValidDateKey,
  newId,
  nextSphereDefaults,
  nowIso,
  rescheduleTask,
  searchNotes,
  setHabitDayMode,
  toDateKey,
  toggleHabitMark,
  validateGoal,
  validateHabit,
  validateMeasurement,
  validateNote,
  validateSphere,
  validateTask,
} from '../src/domain';
import type {
  Backup,
  DataSnapshot,
  DateKey,
  Goal,
  GoalDirection,
  GoalMetricType,
  GoalStage,
  GoalStatus,
  Habit,
  HabitDay,
  HabitMode,
  Horizon,
  ID,
  Measurement,
  Note,
  Sphere,
  Task,
  TaskStatus,
} from '../src/domain';
import type { FileStore } from './fileStore';

type StageInput = { id?: string; title: string; completed?: boolean };

export interface CreateSphereInput {
  name: string;
  description?: string;
  color?: string;
  patternIndex?: number;
  archived?: boolean;
}

export interface UpdateSphereInput {
  id: string;
  name?: string;
  description?: string;
  color?: string;
  patternIndex?: number;
  archived?: boolean;
}

export interface ArchiveSphereInput {
  id: string;
  archived?: boolean;
}

export interface CreateGoalInput {
  title: string;
  sphereId?: string | null;
  sphere?: string | null;
  parentId?: string | null;
  horizon?: Horizon;
  description?: string;
  reason?: string;
  startState?: string;
  targetState?: string;
  metricType?: GoalMetricType;
  unit?: string;
  direction?: GoalDirection;
  baseline?: number | null;
  target?: number | null;
  stages?: StageInput[];
  startDate?: string | null;
  targetDate?: string | null;
  status?: GoalStatus;
}

export interface UpdateGoalInput extends Partial<Omit<CreateGoalInput, 'title'>> {
  id: string;
  title?: string;
}

export interface AddMeasurementInput {
  goalId: string;
  value: number;
  measuredOn: string;
  comment?: string;
}

export interface UpdateMeasurementInput {
  id: string;
  value?: number;
  measuredOn?: string;
  comment?: string;
}

export interface CreateTaskInput {
  title: string;
  date: string;
  description?: string;
  goalId?: string | null;
  sphereId?: string | null;
  sphere?: string | null;
}

export interface SetTaskStatusInput {
  id: string;
  status: TaskStatus;
}

export interface RescheduleTaskInput {
  id: string;
  date?: string;
  newDate?: string;
}

export interface CreateHabitInput {
  name: string;
  description?: string;
  modes?: HabitMode[];
}

export interface UpdateHabitInput {
  id: string;
  name?: string;
  description?: string;
  modes?: HabitMode[];
  archived?: boolean;
}

export interface SetHabitModeInput {
  date: string;
  mode: HabitMode;
}

export interface SetHabitMarkInput {
  date: string;
  habitId: string;
  completed: boolean;
}

export interface CreateNoteInput {
  title?: string;
  body?: string;
  sphereId?: string | null;
  goalId?: string | null;
}

export interface UpdateNoteInput {
  id: string;
  title?: string;
  body?: string;
  sphereId?: string | null;
  goalId?: string | null;
}

export interface ListGoalsInput {
  sphere?: string;
  sphereId?: string;
  status?: GoalStatus;
}

export interface ListMeasurementsInput {
  goalId?: string;
}

export interface ListTasksInput {
  date?: string;
  from?: string;
  to?: string;
  status?: TaskStatus;
  goalId?: string;
  sphereId?: string;
  sphere?: string;
}

export interface ListNotesInput {
  query?: string;
  sphereId?: string;
  goalId?: string;
}

function requireDateKey(value: unknown, field: string): DateKey {
  if (typeof value !== 'string' || !isValidDateKey(value)) {
    throw new Error(`Некорректная дата в поле «${field}»: ожидается YYYY-MM-DD`);
  }
  return value;
}

function resolveSphere(data: DataSnapshot, ref: string, field = 'sphereId'): Sphere {
  if (typeof ref !== 'string' || ref.trim() === '') {
    throw new Error(`Не указана сфера (${field})`);
  }
  const trimmed = ref.trim();
  const found =
    data.spheres.find((sphere) => sphere.id === ref) ??
    data.spheres.find((sphere) => sphere.name === ref) ??
    data.spheres.find((sphere) => sphere.id === trimmed) ??
    data.spheres.find((sphere) => sphere.name === trimmed);
  if (!found) throw new Error(`Сфера не найдена: ${ref}`);
  return found;
}

function findGoal(data: DataSnapshot, id: ID): Goal {
  const goal = data.goals.find((item) => item.id === id);
  if (!goal) throw new Error(`Цель не найдена: ${id}`);
  return goal;
}

function findSphere(data: DataSnapshot, id: ID): Sphere {
  const sphere = data.spheres.find((item) => item.id === id);
  if (!sphere) throw new Error(`Сфера не найдена: ${id}`);
  return sphere;
}

function findTask(data: DataSnapshot, id: ID): Task {
  const task = data.tasks.find((item) => item.id === id);
  if (!task) throw new Error(`Задача не найдена: ${id}`);
  return task;
}

function findHabit(data: DataSnapshot, id: ID): Habit {
  const habit = data.habits.find((item) => item.id === id);
  if (!habit) throw new Error(`Привычка не найдена: ${id}`);
  return habit;
}

function findNote(data: DataSnapshot, id: ID): Note {
  const note = data.notes.find((item) => item.id === id);
  if (!note) throw new Error(`Заметка не найдена: ${id}`);
  return note;
}

function nextHorizon(horizon: Horizon): Horizon | null {
  const order: Horizon[] = ['global', 'year', 'quarter', 'month', 'week', 'day'];
  const index = order.indexOf(horizon);
  return index >= 0 && index < order.length - 1 ? order[index + 1] : null;
}

function normalizeStages(stages: StageInput[]): GoalStage[] {
  return stages.map((stage) => ({
    id: stage.id ?? newId(),
    title: stage.title,
    completed: stage.completed ?? false,
  }));
}

function goalView(goal: Goal, measurements: Measurement[]) {
  const progress = computeGoalProgress(goal, measurements);
  return {
    progress: progress ? progress.percent : null,
    overachieved: progress ? progress.overachieved : false,
  };
}

function taskSphereId(data: DataSnapshot, task: Task): ID | null {
  if (task.sphereId !== undefined && task.sphereId !== null) return task.sphereId;
  if (task.goalId === null) return null;
  return data.goals.find((goal) => goal.id === task.goalId)?.sphereId ?? null;
}

function noteSphereId(data: DataSnapshot, note: Note): ID | null {
  if (note.sphereId !== null) return note.sphereId;
  if (note.goalId === null) return null;
  return data.goals.find((goal) => goal.id === note.goalId)?.sphereId ?? null;
}

export class AgentTools {
  constructor(private readonly store: FileStore) {}

  // ---------- Read tools ----------

  async getState(): Promise<Backup> {
    return this.store.readBackup();
  }

  async getOverview(input: { date?: string } = {}) {
    const data = await this.store.read();
    const date = input.date !== undefined ? requireDateKey(input.date, 'date') : toDateKey();
    const day = ensureHabitDay(data.habitDays, date);
    const tasksToday = data.tasks.filter((task) => task.date === date);
    const recentNotes = [...data.notes]
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .slice(0, 5);

    return {
      date,
      spheres: data.spheres.map((sphere) => ({
        id: sphere.id,
        name: sphere.name,
        color: sphere.color,
        archived: sphere.archived,
        goalsCount: data.goals.filter((goal) => goal.sphereId === sphere.id).length,
        tasksCount: data.tasks.filter((task) => taskSphereId(data, task) === sphere.id).length,
        notesCount: data.notes.filter((note) => noteSphereId(data, note) === sphere.id).length,
      })),
      totals: {
        spheres: data.spheres.length,
        goals: data.goals.length,
        measurements: data.measurements.length,
        tasks: data.tasks.length,
        habits: data.habits.length,
        habitDays: data.habitDays.length,
        notes: data.notes.length,
      },
      goals: data.goals.map((goal) => ({
        id: goal.id,
        sphereId: goal.sphereId,
        parentId: goal.parentId,
        title: goal.title,
        horizon: goal.horizon,
        status: goal.status,
        metricType: goal.metricType,
        ...goalView(goal, data.measurements),
      })),
      tasksToday: tasksToday.map((task) => ({
        id: task.id,
        title: task.title,
        status: task.status,
        date: task.date,
        goalId: task.goalId,
        sphereId: taskSphereId(data, task),
      })),
      taskStatsToday: computeTaskStats(tasksToday),
      habitDay: {
        date: day.date,
        mode: day.mode,
        completedHabitIds: day.completedHabitIds,
        updatedAt: day.updatedAt,
      },
      habits: data.habits.map((habit) => ({
        id: habit.id,
        name: habit.name,
        modes: habit.modes,
        archived: habit.archived,
        applicable: !habit.archived && habit.modes.includes(day.mode),
        completed: day.completedHabitIds.includes(habit.id),
      })),
      recentNotes: recentNotes.map((note) => ({
        id: note.id,
        title: note.title,
        sphereId: note.sphereId,
        goalId: note.goalId,
        updatedAt: note.updatedAt,
      })),
    };
  }

  async listSpheres(input: { includeArchived?: boolean } = {}): Promise<Sphere[]> {
    const data = await this.store.read();
    const includeArchived = input.includeArchived ?? true;
    return data.spheres.filter((sphere) => includeArchived || !sphere.archived);
  }

  async listGoals(input: ListGoalsInput = {}) {
    const data = await this.store.read();
    let goals = data.goals;
    const sphereRef = input.sphereId ?? input.sphere;
    if (sphereRef !== undefined) {
      const sphereId = resolveSphere(data, sphereRef).id;
      goals = goals.filter((goal) => goal.sphereId === sphereId);
    }
    if (input.status !== undefined) {
      goals = goals.filter((goal) => goal.status === input.status);
    }
    return goals.map((goal) => ({ ...goal, ...goalView(goal, data.measurements) }));
  }

  async listMeasurements(input: ListMeasurementsInput = {}): Promise<Measurement[]> {
    const data = await this.store.read();
    if (input.goalId !== undefined) {
      return getMeasurementHistory(input.goalId, data.measurements);
    }
    return data.measurements;
  }

  async listTasks(input: ListTasksInput = {}): Promise<Task[]> {
    const data = await this.store.read();
    const date = input.date !== undefined ? requireDateKey(input.date, 'date') : null;
    const from = input.from !== undefined ? requireDateKey(input.from, 'from') : null;
    const to = input.to !== undefined ? requireDateKey(input.to, 'to') : null;
    const sphereRef = input.sphereId ?? input.sphere;
    const sphereId = sphereRef !== undefined ? resolveSphere(data, sphereRef).id : null;

    return data.tasks.filter((task) => {
      if (date !== null && task.date !== date) return false;
      if (from !== null && task.date < from) return false;
      if (to !== null && task.date > to) return false;
      if (input.status !== undefined && task.status !== input.status) return false;
      if (input.goalId !== undefined && task.goalId !== input.goalId) return false;
      if (sphereId !== null && taskSphereId(data, task) !== sphereId) return false;
      return true;
    });
  }

  async listHabits(input: { includeArchived?: boolean } = {}): Promise<Habit[]> {
    const data = await this.store.read();
    const includeArchived = input.includeArchived ?? true;
    return data.habits.filter((habit) => includeArchived || !habit.archived);
  }

  async getHabitDay(input: { date: string }): Promise<HabitDay> {
    const date = requireDateKey(input.date, 'date');
    const data = await this.store.read();
    return ensureHabitDay(data.habitDays, date);
  }

  async listNotes(input: ListNotesInput = {}): Promise<Note[]> {
    const data = await this.store.read();
    let notes = data.notes;
    if (input.sphereId !== undefined) {
      const sphereId = resolveSphere(data, input.sphereId).id;
      notes = notes.filter((note) => noteSphereId(data, note) === sphereId);
    }
    if (input.goalId !== undefined) {
      notes = notes.filter((note) => note.goalId === input.goalId);
    }
    return searchNotes(notes, input.query ?? '');
  }

  async quarterReview(input: { year: number; quarter: number }) {
    const { year, quarter } = input;
    if (!Number.isInteger(year) || year < 1 || year > 9999) {
      throw new Error('Год должен быть целым числом от 1 до 9999');
    }
    if (![1, 2, 3, 4].includes(quarter)) {
      throw new Error('Квартал должен быть числом от 1 до 4');
    }
    const startMonth = (quarter - 1) * 3 + 1;
    const startKey = `${String(year).padStart(4, '0')}-${String(startMonth).padStart(2, '0')}-01`;
    const range = getQuarterRange(startKey);
    const data = await this.store.read();
    const tasks = getTasksInRange(data.tasks, range);
    return {
      year,
      quarter,
      range,
      taskStats: computeTaskStats(tasks),
      goals: data.goals
        .filter((goal) => goal.status !== 'archived')
        .map((goal) => ({
          id: goal.id,
          sphereId: goal.sphereId,
          title: goal.title,
          horizon: goal.horizon,
          status: goal.status,
          ...goalView(goal, data.measurements),
        })),
    };
  }

  // ---------- Spheres ----------

  async createSphere(input: CreateSphereInput): Promise<Sphere> {
    return this.store.mutate((data) => {
      const now = nowIso();
      const defaults = nextSphereDefaults(data.spheres);
      const sphere: Sphere = {
        id: newId(),
        name: input.name,
        description: input.description ?? '',
        color: input.color ?? defaults.color,
        patternIndex: input.patternIndex ?? defaults.patternIndex,
        archived: input.archived ?? false,
        createdAt: now,
        updatedAt: now,
      };
      const errors = validateSphere(sphere);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.spheres.push(sphere);
      return sphere;
    });
  }

  async updateSphere(input: UpdateSphereInput): Promise<Sphere> {
    return this.store.mutate((data) => {
      const index = data.spheres.findIndex((sphere) => sphere.id === input.id);
      if (index < 0) throw new Error(`Сфера не найдена: ${input.id}`);
      const current = data.spheres[index];
      const updated: Sphere = {
        ...current,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.color !== undefined ? { color: input.color } : {}),
        ...(input.patternIndex !== undefined ? { patternIndex: input.patternIndex } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
        updatedAt: nowIso(),
      };
      const errors = validateSphere(updated);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.spheres[index] = updated;
      return updated;
    });
  }

  async archiveSphere(input: ArchiveSphereInput): Promise<Sphere> {
    return this.store.mutate((data) => {
      const sphere = findSphere(data, input.id);
      const updated: Sphere = {
        ...sphere,
        archived: input.archived ?? true,
        updatedAt: nowIso(),
      };
      const errors = validateSphere(updated);
      if (errors.length > 0) throw new Error(errors.join('; '));
      const index = data.spheres.findIndex((item) => item.id === sphere.id);
      data.spheres[index] = updated;
      return updated;
    });
  }

  async deleteSphere(input: { id: string }) {
    return this.store.mutate((data) => {
      findSphere(data, input.id);
      const deletedGoalIds = new Set<ID>();
      for (const goal of data.goals) {
        if (goal.sphereId !== input.id) continue;
        for (const id of goalSubtreeIds(data.goals, goal.id)) deletedGoalIds.add(id);
      }
      data.spheres = data.spheres.filter((sphere) => sphere.id !== input.id);
      data.goals = data.goals.filter((goal) => !deletedGoalIds.has(goal.id));
      data.measurements = data.measurements.filter(
        (measurement) => !deletedGoalIds.has(measurement.goalId),
      );
      data.tasks = data.tasks.filter(
        (task) =>
          task.sphereId !== input.id &&
          !(task.goalId !== null && deletedGoalIds.has(task.goalId)),
      );
      for (const note of data.notes) {
        if (note.sphereId === input.id) note.sphereId = null;
        if (note.goalId !== null && deletedGoalIds.has(note.goalId)) note.goalId = null;
      }
      return { ok: true, id: input.id, deletedGoalIds: [...deletedGoalIds] };
    });
  }

  // ---------- Goals ----------

  async createGoal(input: CreateGoalInput): Promise<Goal> {
    return this.store.mutate((data) => {
      const sphereRef = input.sphereId ?? input.sphere;
      if (sphereRef === undefined || sphereRef === null || String(sphereRef).trim() === '') {
        throw new Error('Необходимо указать sphereId или имя сферы');
      }
      const sphere = resolveSphere(data, String(sphereRef));

      const parentId = input.parentId ?? null;
      let parent: Goal | null = null;
      if (parentId !== null) {
        parent = data.goals.find((goal) => goal.id === parentId) ?? null;
        if (!parent) throw new Error(`Родительская цель не найдена: ${parentId}`);
      }

      let horizon: Horizon;
      if (input.horizon !== undefined) {
        horizon = input.horizon;
      } else if (parent) {
        const next = nextHorizon(parent.horizon);
        if (!next) throw new Error('Нельзя создать подцель для цели с горизонтом «День»');
        horizon = next;
      } else {
        horizon = 'quarter';
      }

      const now = nowIso();
      const goal: Goal = {
        id: newId(),
        sphereId: sphere.id,
        parentId,
        horizon,
        title: input.title,
        description: input.description ?? '',
        reason: input.reason ?? '',
        startState: input.startState ?? '',
        targetState: input.targetState ?? '',
        metricType: input.metricType ?? 'stages',
        unit: input.unit ?? '',
        direction: input.direction ?? 'increase',
        baseline: input.baseline ?? null,
        target: input.target ?? null,
        stages: input.stages ? normalizeStages(input.stages) : [],
        status: input.status ?? 'active',
        startDate: input.startDate ?? null,
        targetDate: input.targetDate ?? null,
        createdAt: now,
        updatedAt: now,
      };
      const errors = validateGoal(goal, [...data.goals, goal]);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.goals.push(goal);
      return goal;
    });
  }

  async updateGoal(input: UpdateGoalInput): Promise<Goal> {
    return this.store.mutate((data) => {
      const index = data.goals.findIndex((goal) => goal.id === input.id);
      if (index < 0) throw new Error(`Цель не найдена: ${input.id}`);
      const current = data.goals[index];
      const updated: Goal = {
        ...current,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.parentId !== undefined ? { parentId: input.parentId } : {}),
        ...(input.horizon !== undefined ? { horizon: input.horizon } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.reason !== undefined ? { reason: input.reason } : {}),
        ...(input.startState !== undefined ? { startState: input.startState } : {}),
        ...(input.targetState !== undefined ? { targetState: input.targetState } : {}),
        ...(input.metricType !== undefined ? { metricType: input.metricType } : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.direction !== undefined ? { direction: input.direction } : {}),
        ...(input.baseline !== undefined ? { baseline: input.baseline } : {}),
        ...(input.target !== undefined ? { target: input.target } : {}),
        ...(input.stages !== undefined ? { stages: normalizeStages(input.stages) } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
        ...(input.targetDate !== undefined ? { targetDate: input.targetDate } : {}),
        updatedAt: nowIso(),
      };
      const sphereRef = input.sphereId ?? input.sphere;
      if (sphereRef !== undefined) {
        if (sphereRef === null || String(sphereRef).trim() === '') {
          throw new Error('sphereId цели не может быть пустым');
        }
        updated.sphereId = resolveSphere(data, String(sphereRef)).id;
      }
      const allGoals = data.goals.map((goal) => (goal.id === updated.id ? updated : goal));
      const errors = validateGoal(updated, allGoals);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.goals[index] = updated;
      return updated;
    });
  }

  async deleteGoal(input: { id: string }) {
    return this.store.mutate((data) => {
      const ids = goalSubtreeIds(data.goals, input.id);
      if (ids.length === 0) throw new Error(`Цель не найдена: ${input.id}`);
      const deleted = new Set(ids);
      data.goals = data.goals.filter((goal) => !deleted.has(goal.id));
      data.measurements = data.measurements.filter(
        (measurement) => !deleted.has(measurement.goalId),
      );
      data.tasks = data.tasks.filter(
        (task) => task.goalId === null || !deleted.has(task.goalId),
      );
      for (const note of data.notes) {
        if (note.goalId !== null && deleted.has(note.goalId)) note.goalId = null;
      }
      return { ok: true, id: input.id, deletedGoalIds: ids };
    });
  }

  // ---------- Measurements ----------

  async addMeasurement(input: AddMeasurementInput): Promise<Measurement> {
    return this.store.mutate((data) => {
      const goal = findGoal(data, input.goalId);
      const now = nowIso();
      const measurement: Measurement = {
        id: newId(),
        goalId: goal.id,
        value: input.value,
        measuredOn: input.measuredOn,
        comment: input.comment ?? '',
        createdAt: now,
        updatedAt: now,
      };
      const errors = validateMeasurement(measurement, goal);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.measurements.push(measurement);
      return measurement;
    });
  }

  async updateMeasurement(input: UpdateMeasurementInput): Promise<Measurement> {
    return this.store.mutate((data) => {
      const index = data.measurements.findIndex((item) => item.id === input.id);
      if (index < 0) throw new Error(`Измерение не найдено: ${input.id}`);
      const current = data.measurements[index];
      const goal = findGoal(data, current.goalId);
      const updated: Measurement = {
        ...current,
        ...(input.value !== undefined ? { value: input.value } : {}),
        ...(input.measuredOn !== undefined ? { measuredOn: input.measuredOn } : {}),
        ...(input.comment !== undefined ? { comment: input.comment } : {}),
        updatedAt: nowIso(),
      };
      const errors = validateMeasurement(updated, goal);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.measurements[index] = updated;
      return updated;
    });
  }

  async deleteMeasurement(input: { id: string }) {
    return this.store.mutate((data) => {
      const exists = data.measurements.some((item) => item.id === input.id);
      if (!exists) throw new Error(`Измерение не найдено: ${input.id}`);
      data.measurements = data.measurements.filter((item) => item.id !== input.id);
      return { ok: true, id: input.id };
    });
  }

  // ---------- Tasks ----------

  async createTask(input: CreateTaskInput): Promise<Task> {
    return this.store.mutate((data) => {
      const now = nowIso();
      const goalId = input.goalId ?? null;
      let goalSphereId: ID | null = null;
      if (goalId !== null) {
        goalSphereId = findGoal(data, goalId).sphereId;
      }
      const sphereRef = input.sphereId ?? input.sphere;
      let sphereId: ID | null = null;
      if (typeof sphereRef === 'string' && sphereRef.trim() !== '') {
        sphereId = resolveSphere(data, sphereRef).id;
      } else if (goalSphereId !== null) {
        sphereId = goalSphereId;
      }
      const task = createTask(
        {
          title: input.title,
          description: input.description ?? '',
          date: input.date,
          goalId,
          sphereId,
        },
        now,
      );
      const errors = validateTask(task, data.goals, data.spheres);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.tasks.push(task);
      return task;
    });
  }

  async setTaskStatus(input: SetTaskStatusInput): Promise<Task> {
    return this.store.mutate((data) => {
      const index = data.tasks.findIndex((task) => task.id === input.id);
      if (index < 0) throw new Error(`Задача не найдена: ${input.id}`);
      const updated = changeTaskStatus(data.tasks[index], input.status, nowIso());
      const errors = validateTask(updated, data.goals, data.spheres);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.tasks[index] = updated;
      return updated;
    });
  }

  async rescheduleTask(input: RescheduleTaskInput): Promise<Task> {
    return this.store.mutate((data) => {
      const newDate = input.newDate ?? input.date;
      if (typeof newDate !== 'string' || newDate.trim() === '') {
        throw new Error('Укажите новую дату задачи (date или newDate)');
      }
      const index = data.tasks.findIndex((task) => task.id === input.id);
      if (index < 0) throw new Error(`Задача не найдена: ${input.id}`);
      const updated = rescheduleTask(data.tasks[index], newDate, nowIso());
      const errors = validateTask(updated, data.goals, data.spheres);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.tasks[index] = updated;
      return updated;
    });
  }

  async deleteTask(input: { id: string }) {
    return this.store.mutate((data) => {
      const exists = data.tasks.some((task) => task.id === input.id);
      if (!exists) throw new Error(`Задача не найдена: ${input.id}`);
      data.tasks = data.tasks.filter((task) => task.id !== input.id);
      return { ok: true, id: input.id };
    });
  }

  // ---------- Habits ----------

  async createHabit(input: CreateHabitInput): Promise<Habit> {
    return this.store.mutate((data) => {
      const now = nowIso();
      const habit: Habit = {
        id: newId(),
        name: input.name,
        description: input.description ?? '',
        modes: input.modes ?? ['standard'],
        archived: false,
        createdAt: now,
        updatedAt: now,
      };
      const errors = validateHabit(habit);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.habits.push(habit);
      return habit;
    });
  }

  async updateHabit(input: UpdateHabitInput): Promise<Habit> {
    return this.store.mutate((data) => {
      const index = data.habits.findIndex((habit) => habit.id === input.id);
      if (index < 0) throw new Error(`Привычка не найдена: ${input.id}`);
      const current = data.habits[index];
      const updated: Habit = {
        ...current,
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.modes !== undefined ? { modes: [...input.modes] } : {}),
        ...(input.archived !== undefined ? { archived: input.archived } : {}),
        updatedAt: nowIso(),
      };
      const errors = validateHabit(updated);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.habits[index] = updated;
      return updated;
    });
  }

  async deleteHabit(input: { id: string }) {
    return this.store.mutate((data) => {
      findHabit(data, input.id);
      data.habits = data.habits.filter((habit) => habit.id !== input.id);
      for (const day of data.habitDays) {
        if (day.completedHabitIds.includes(input.id)) {
          day.completedHabitIds = day.completedHabitIds.filter((id) => id !== input.id);
        }
      }
      return { ok: true, id: input.id };
    });
  }

  async setHabitMode(input: SetHabitModeInput): Promise<HabitDay> {
    return this.store.mutate((data) => {
      const date = requireDateKey(input.date, 'date');
      const index = data.habitDays.findIndex((day) => day.date === date);
      const base = index >= 0 ? data.habitDays[index] : ensureHabitDay(data.habitDays, date);
      const updated = setHabitDayMode(base, input.mode, nowIso());
      if (index >= 0) data.habitDays[index] = updated;
      else data.habitDays.push(updated);
      return updated;
    });
  }

  async setHabitMark(input: SetHabitMarkInput): Promise<HabitDay> {
    return this.store.mutate((data) => {
      const date = requireDateKey(input.date, 'date');
      findHabit(data, input.habitId);
      const index = data.habitDays.findIndex((day) => day.date === date);
      const base = index >= 0 ? data.habitDays[index] : ensureHabitDay(data.habitDays, date);
      const marked = base.completedHabitIds.includes(input.habitId);
      const updated =
        marked === input.completed ? base : toggleHabitMark(base, input.habitId, nowIso());
      if (index >= 0) data.habitDays[index] = updated;
      else data.habitDays.push(updated);
      return updated;
    });
  }

  // ---------- Notes ----------

  async createNote(input: CreateNoteInput): Promise<Note> {
    return this.store.mutate((data) => {
      let sphereId: ID | null = null;
      if (typeof input.sphereId === 'string' && input.sphereId.trim() !== '') {
        sphereId = resolveSphere(data, input.sphereId).id;
      }
      let goalId: ID | null = null;
      if (typeof input.goalId === 'string' && input.goalId.trim() !== '') {
        goalId = findGoal(data, input.goalId).id;
      }
      const now = nowIso();
      const note: Note = {
        id: newId(),
        title: input.title ?? '',
        body: input.body ?? '',
        sphereId,
        goalId,
        createdAt: now,
        updatedAt: now,
      };
      const errors = validateNote(note, data.spheres, data.goals);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.notes.push(note);
      return note;
    });
  }

  async updateNote(input: UpdateNoteInput): Promise<Note> {
    return this.store.mutate((data) => {
      const index = data.notes.findIndex((note) => note.id === input.id);
      if (index < 0) throw new Error(`Заметка не найдена: ${input.id}`);
      const current = data.notes[index];
      const updated: Note = {
        ...current,
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.body !== undefined ? { body: input.body } : {}),
        updatedAt: nowIso(),
      };
      if (input.sphereId !== undefined) {
        if (input.sphereId === null || input.sphereId.trim() === '') {
          updated.sphereId = null;
        } else {
          updated.sphereId = resolveSphere(data, input.sphereId).id;
        }
      }
      if (input.goalId !== undefined) {
        if (input.goalId === null || input.goalId.trim() === '') {
          updated.goalId = null;
        } else {
          updated.goalId = findGoal(data, input.goalId).id;
        }
      }
      const errors = validateNote(updated, data.spheres, data.goals);
      if (errors.length > 0) throw new Error(errors.join('; '));
      data.notes[index] = updated;
      return updated;
    });
  }

  async deleteNote(input: { id: string }) {
    return this.store.mutate((data) => {
      findNote(data, input.id);
      data.notes = data.notes.filter((note) => note.id !== input.id);
      return { ok: true, id: input.id };
    });
  }

  // ---------- Import ----------

  async importState(input: unknown): Promise<{ ok: true; data: DataSnapshot }> {
    let raw: unknown = input;
    if (typeof input === 'string') {
      try {
        raw = JSON.parse(input);
      } catch {
        throw new Error('Некорректный JSON бэкапа');
      }
    } else if (input && typeof input === 'object' && !Array.isArray(input)) {
      const record = input as Record<string, unknown>;
      if (record.backup !== undefined) raw = record.backup;
      else if (record.raw !== undefined) raw = record.raw;
      else if (record.state !== undefined) raw = record.state;
      else if (record.format === undefined && record.data === undefined) {
        throw new Error('Ожидается JSON бэкапа (format, schemaVersion, exportedAt, data)');
      }
    }
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch {
        throw new Error('Некорректный JSON бэкапа');
      }
    }
    const data = await this.store.replace(raw);
    return { ok: true, data };
  }
}
