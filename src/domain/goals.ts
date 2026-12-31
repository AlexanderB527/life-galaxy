import { getQuarterRange, isValidDateKey } from './dates';
import { SPHERE_COLORS } from './types';
import type { DateKey, Goal, ID, Measurement, Sphere } from './types';

export function plannedGoalStart(goal: Pick<Goal, 'startDate' | 'targetDate' | 'horizon'>): DateKey | null {
  if (goal.startDate) return goal.startDate;
  return goal.horizon === 'quarter' && goal.targetDate && isValidDateKey(goal.targetDate)
    ? getQuarterRange(goal.targetDate).start : null;
}

export function isGoalScheduled(goal: Goal, today: DateKey): boolean {
  const start = plannedGoalStart(goal);
  return goal.status === 'active' && start !== null && start > today;
}

export function isGoalOnArm(goal: Goal, today: DateKey): boolean {
  return goal.status === 'reserve' || (goal.dailyPlan === true && goal.status === 'completed') ||
    isGoalScheduled(goal, today);
}

export interface GoalProgress {
  percent: number;
  rawPercent: number;
  overachieved: boolean;
}

export function validateSphere(sphere: Sphere): string[] {
  const errors: string[] = [];
  if (typeof sphere.name !== 'string' || sphere.name.trim() === '') {
    errors.push('Название сферы не может быть пустым');
  }
  return errors;
}

export function validateGoal(goal: Goal, allGoals: Goal[]): string[] {
  const errors: string[] = [];

  if (typeof goal.title !== 'string' || goal.title.trim() === '') {
    errors.push('Название цели не может быть пустым');
  }
  if (typeof goal.sphereId !== 'string' || goal.sphereId.trim() === '') {
    errors.push('Не выбрана сфера для цели');
  }

  const byId = new Map<ID, Goal>();
  for (const item of allGoals) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }

  if (goal.parentId !== null && goal.parentId !== undefined) {
    if (goal.parentId === goal.id) {
      errors.push('Цель не может быть родителем самой себе');
    } else {
      const parent = byId.get(goal.parentId);
      if (!parent) {
        errors.push('Родительская цель не найдена');
      } else {
        const seen = new Set<ID>([goal.id]);
        let cursor: ID | null = parent.id;
        let hasCycle = false;
        while (cursor !== null) {
          if (seen.has(cursor)) {
            hasCycle = true;
            break;
          }
          seen.add(cursor);
          const node = byId.get(cursor);
          cursor = node ? node.parentId : null;
        }
        if (hasCycle) {
          errors.push('Обнаружен цикл в иерархии целей');
        }

      }
    }
  }

  const startDateOk =
    goal.startDate === null || (typeof goal.startDate === 'string' && isValidDateKey(goal.startDate));
  const targetDateOk =
    goal.targetDate === null || (typeof goal.targetDate === 'string' && isValidDateKey(goal.targetDate));
  if (!startDateOk) errors.push('Некорректная дата начала цели');
  if (!targetDateOk) errors.push('Некорректная целевая дата цели');
  if (
    startDateOk &&
    targetDateOk &&
    goal.startDate !== null &&
    goal.targetDate !== null &&
    goal.startDate > goal.targetDate
  ) {
    errors.push('Дата начала не может быть позже целевой даты');
  }

  if (goal.metricType === 'numeric') {
    const baseline = goal.baseline;
    const target = goal.target;
    const baselineOk = typeof baseline === 'number' && Number.isFinite(baseline);
    const targetOk = typeof target === 'number' && Number.isFinite(target);
    if (!baselineOk) errors.push('Начальное значение должно быть числом');
    if (!targetOk) errors.push('Целевое значение должно быть числом');
    if (baselineOk && targetOk) {
      if (goal.direction === 'increase' && !(target > baseline)) {
        errors.push('Целевое значение должно быть больше начального');
      } else if (goal.direction === 'decrease' && !(target < baseline)) {
        errors.push('Целевое значение должно быть меньше начального');
      }
    }
  } else if (goal.metricType === 'stages') {
    if (!Array.isArray(goal.stages)) {
      errors.push('Список этапов цели некорректен');
    } else {
      const stageIds = new Set<string>();
      for (const stage of goal.stages) {
        if (typeof stage.id !== 'string' || stage.id.trim() === '') {
          errors.push('У этапа цели должен быть непустой идентификатор');
        } else if (stageIds.has(stage.id)) {
          errors.push('Идентификаторы этапов цели должны быть уникальными');
        } else {
          stageIds.add(stage.id);
        }
        if (typeof stage.title !== 'string' || stage.title.trim() === '') {
          errors.push('Название этапа цели не может быть пустым');
        }
      }
    }
  } else {
    errors.push('Неизвестный тип метрики цели');
  }

  return errors;
}

function compareMeasurements(a: Measurement, b: Measurement): number {
  const byDate = a.measuredOn.localeCompare(b.measuredOn);
  if (byDate !== 0) return byDate;
  return a.createdAt.localeCompare(b.createdAt);
}

export function getLatestMeasurement(goalId: ID, measurements: Measurement[]): Measurement | null {
  const filtered = measurements.filter((m) => m.goalId === goalId).sort(compareMeasurements);
  return filtered.length > 0 ? filtered[filtered.length - 1] : null;
}

export function getMeasurementHistory(goalId: ID, measurements: Measurement[]): Measurement[] {
  return measurements.filter((m) => m.goalId === goalId).sort(compareMeasurements);
}

export function validateMeasurement(measurement: Measurement, goal: Goal): string[] {
  const errors: string[] = [];
  if (measurement.goalId !== goal.id) {
    errors.push('Измерение относится к другой цели');
  }
  if (typeof measurement.value !== 'number' || !Number.isFinite(measurement.value)) {
    errors.push('Значение измерения должно быть конечным числом');
  }
  if (typeof measurement.measuredOn !== 'string' || !isValidDateKey(measurement.measuredOn)) {
    errors.push('Некорректная дата измерения');
  }
  if (goal.metricType === 'stages') {
    errors.push('Для цели с этапами измерения не предусмотрены');
  }
  return errors;
}

export function computeNumericProgress(goal: Goal, latest: Measurement | null): GoalProgress | null {
  if (!latest) return null;
  const baseline = goal.baseline;
  const target = goal.target;
  const value = latest.value;
  if (typeof baseline !== 'number' || !Number.isFinite(baseline)) return null;
  if (typeof target !== 'number' || !Number.isFinite(target)) return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  if (target === baseline) return null;
  const rawPercent = ((value - baseline) / (target - baseline)) * 100;
  if (!Number.isFinite(rawPercent)) return null;
  const percent = Math.min(100, Math.max(0, rawPercent));
  return { percent, rawPercent, overachieved: rawPercent > 100 };
}

export function computeStagesProgress(goal: Goal): GoalProgress | null {
  const stages = Array.isArray(goal.stages) ? goal.stages : [];
  if (stages.length === 0) return null;
  const completed = stages.filter((stage) => stage.completed === true).length;
  const percent = (completed / stages.length) * 100;
  return { percent, rawPercent: percent, overachieved: false };
}

export function computeGoalProgress(goal: Goal, measurements: Measurement[]): GoalProgress | null {
  if (goal.metricType === 'numeric') {
    return computeNumericProgress(goal, getLatestMeasurement(goal.id, measurements));
  }
  if (goal.metricType === 'stages') {
    return computeStagesProgress(goal);
  }
  return null;
}

export function explainGoalProgress(goal: Goal, measurements: Measurement[]) {
  if (goal.metricType === 'stages') {
    const progress = computeStagesProgress(goal);
    if (!progress) return { progress, basis: 'Нет данных: добавьте хотя бы один этап.' };
    const completed = goal.stages.filter((stage) => stage.completed).length;
    return {
      progress,
      basis: `Отмеченные этапы ÷ все этапы × 100%: ${completed} из ${goal.stages.length}.`,
    };
  }

  const latest = getLatestMeasurement(goal.id, measurements);
  const progress = computeNumericProgress(goal, latest);
  if (!latest) return { progress, basis: 'Нет данных: запишите измерение.' };
  if (!progress) {
    return { progress, basis: 'Нет данных: проверьте измерение, начальное и целевое значения.' };
  }
  const direction = goal.direction === 'decrease' ? 'Снижение' : 'Рост';
  const unit = goal.unit ? ` ${goal.unit}` : '';
  return {
    progress,
    basis: `${direction}. Измерение от ${latest.measuredOn}: ${latest.value}${unit}. ` +
      `Старт: ${goal.baseline}${unit}, цель: ${goal.target}${unit}. ` +
      `(Измерение − старт) ÷ (цель − старт) × 100%. ` +
      `На шкале от 0 до 100% с округлением: ${Math.round(progress.percent)}%.` +
      (progress.overachieved ? ' Целевое значение перевыполнено.' : ''),
  };
}

export function nextSphereDefaults(spheres: Sphere[]): { color: string; patternIndex: number } {
  const usedColors = new Set(spheres.map((sphere) => sphere.color));
  for (let index = 0; index < SPHERE_COLORS.length; index += 1) {
    const color = SPHERE_COLORS[index];
    if (!usedColors.has(color)) {
      return { color, patternIndex: index };
    }
  }
  const index = spheres.length % SPHERE_COLORS.length;
  return { color: SPHERE_COLORS[index], patternIndex: index };
}

export function goalSubtreeIds(goals: Goal[], rootId: ID): ID[] {
  if (!goals.some((goal) => goal.id === rootId)) return [];
  const childrenByParent = new Map<ID, ID[]>();
  for (const goal of goals) {
    if (goal.parentId === null) continue;
    const children = childrenByParent.get(goal.parentId);
    if (children) children.push(goal.id);
    else childrenByParent.set(goal.parentId, [goal.id]);
  }
  const result: ID[] = [];
  const visited = new Set<ID>();
  const queue: ID[] = [rootId];
  while (queue.length > 0) {
    const id = queue.shift() as ID;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    for (const childId of childrenByParent.get(id) ?? []) {
      if (!visited.has(childId)) queue.push(childId);
    }
  }
  return result;
}
