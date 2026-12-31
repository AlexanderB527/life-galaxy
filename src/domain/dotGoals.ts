import { isValidDateKey } from './dates';
import { newId, nowIso } from './ids';
import { HORIZON_ORDER, type Goal, type Horizon, type Sphere } from './types';

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalized(text: string): string {
  return text.trim().toLocaleLowerCase('ru-RU').replace(/\s+/g, ' ');
}

export function goalDraftKey(goal: Goal): string {
  return JSON.stringify([goal.sphereId, normalized(goal.title)]);
}

export function prepareDotGoals(raw: unknown, spheres: Sphere[], existing: Goal[]): { goals: Goal[]; skipped: number } {
  if (!record(raw) || raw.format !== 'life-galaxy-dot-goals' || raw.version !== 1 ||
      !Array.isArray(raw.goals) || raw.goals.length === 0 || raw.goals.length > 50) {
    throw new Error('Ожидается пакет DOT версии 1 с 1–50 целями.');
  }
  const timestamp = nowIso();
  const keys = new Set(existing.map(goalDraftKey));
  const goals: Goal[] = [];
  let skipped = 0;
  raw.goals.forEach((value: unknown, index: number) => {
    const label = `Цель №${index + 1}`;
    if (!record(value)) throw new Error(`${label}: ожидается объект.`);
    const { sphere, title, description = '', horizon = 'quarter', targetDate = null, stages = [] } = value;
    if (typeof sphere !== 'string' || typeof title !== 'string' || !title.trim() || title.trim().length > 160) {
      throw new Error(`${label}: укажите сферу и название до 160 символов.`);
    }
    const matches = spheres.filter((item) => !item.archived && normalized(item.name) === normalized(sphere));
    if (matches.length !== 1) throw new Error(`${label}: укажите точное название одной активной сферы.`);
    if (typeof description !== 'string' || description.length > 3000 ||
        typeof horizon !== 'string' || !Object.hasOwn(HORIZON_ORDER, horizon) ||
        (targetDate !== null && (typeof targetDate !== 'string' || !isValidDateKey(targetDate))) ||
        !Array.isArray(stages) || stages.length > 20 ||
        !stages.every((stage: unknown) => typeof stage === 'string' && stage.trim() && stage.length <= 240)) {
      throw new Error(`${label}: проверьте описание, горизонт, дату и этапы.`);
    }
    const goal: Goal = {
      id: newId(), sphereId: matches[0].id, parentId: null, horizon: horizon as Horizon,
      title: title.trim(), description: description.trim(), reason: '', startState: '', targetState: '',
      metricType: 'stages', unit: '', direction: 'increase', baseline: null, target: null,
      stages: stages.map((stage: string) => ({ id: newId(), title: stage.trim(), completed: false })),
      status: 'active', startDate: null, targetDate, createdAt: timestamp, updatedAt: timestamp,
    };
    const key = goalDraftKey(goal);
    if (keys.has(key)) {
      skipped += 1;
    } else {
      goals.push(goal);
      keys.add(key);
    }
  });
  return { goals, skipped };
}
