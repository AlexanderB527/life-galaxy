import type { Task } from '../../domain';

export const FOCUS_STORAGE = 'life-galaxy:focus-timer';
export const FOCUS_EVENT = 'life-galaxy:focus-timer-change';

export interface FocusSession {
  taskId: string;
  phase: 'focus' | 'break';
  endsAt: number | null;
  remainingMs: number;
}

export function remainingTime(session: FocusSession, now: number): number {
  return Math.max(0, session.endsAt === null ? session.remainingMs : session.endsAt - now);
}

export function readFocus(): FocusSession | null {
  try {
    const session = JSON.parse(localStorage.getItem(FOCUS_STORAGE) ?? 'null') as FocusSession | null;
    if (session && typeof session.taskId === 'string' &&
        (session.phase === 'focus' || session.phase === 'break') &&
        Number.isFinite(session.remainingMs) &&
        (session.endsAt === null || Number.isFinite(session.endsAt))) return session;
  } catch {
    // Invalid local state can be replaced by starting a new session.
  }
  return null;
}

export function saveFocus(session: FocusSession | null): void {
  if (session) localStorage.setItem(FOCUS_STORAGE, JSON.stringify(session));
  else localStorage.removeItem(FOCUS_STORAGE);
  window.dispatchEvent(new Event(FOCUS_EVENT));
}

export function startTaskFocus(task: Task): boolean {
  const session = readFocus();
  if (session && remainingTime(session, Date.now()) > 0) return session.taskId === task.id;
  startFocusPhase(task.id, 'focus');
  return true;
}

export function startFocusPhase(taskId: string, phase: FocusSession['phase']): void {
  const remainingMs = (phase === 'focus' ? 25 : 5) * 60_000;
  saveFocus({ taskId, phase, endsAt: Date.now() + remainingMs, remainingMs });
}
