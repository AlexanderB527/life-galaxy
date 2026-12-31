import { isValidDateKey } from './dates';
import { newId, nowIso } from './ids';
import type { DateKey, Goal } from './types';

export interface DailyGoalDraft {
  id: string;
  sphereId: string;
  title: string;
  date: DateKey;
  subgoal: string;
  task: string;
  status: 'active' | 'reserve';
  expectedUpdatedAt?: Goal['updatedAt'];
}

export function dailyGoalFromDraft(draft: DailyGoalDraft): Goal {
  const title = draft.title.trim();
  const subgoal = draft.subgoal.trim();
  if (!title) throw new Error('Введите название цели');
  if (!isValidDateKey(draft.date)) throw new Error('Укажите корректную дату');
  if (draft.status === 'active' && (!subgoal || !draft.task.trim())) {
    throw new Error('Для цели в работе укажите подцель и связанную задачу');
  }
  const stamp = nowIso();
  return {
    id: draft.id, dailyPlan: true, dailyTaskTitle: draft.task.trim(), sphereId: draft.sphereId, parentId: null,
    horizon: 'day', title, description: '', reason: '', startState: '', targetState: '',
    metricType: 'stages', unit: '', direction: 'increase', baseline: null, target: null,
    stages: subgoal ? [{ id: newId(), title: subgoal, completed: false }] : [],
    status: draft.status, startDate: draft.date, targetDate: draft.date,
    createdAt: stamp, updatedAt: stamp,
  };
}
