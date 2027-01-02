import { isValidDateKey } from './dates';
import { newId, nowIso } from './ids';
import type { DateKey, Goal, Note, Sphere } from './types';

export function createLifeEvent(sphereId: string, date: DateKey, title: string, body = ''): Note {
  if (!isValidDateKey(date)) throw Error('Укажите дату события.');
  const text = title.trim();
  if (!text || text.length > 300) throw Error('Опишите событие в пределах 300 символов.');
  const timestamp = nowIso();
  return { id: newId(), sphereId, goalId: null, occurredOn: date, title: text, body: body.trim(),
    createdAt: timestamp, updatedAt: timestamp };
}

export function validateNote(note: Note, spheres: Sphere[], goals: Goal[]): string[] {
  const errors: string[] = [];
  if (note.occurredOn !== undefined && !isValidDateKey(note.occurredOn)) errors.push('Некорректная дата события');
  const title = typeof note.title === 'string' ? note.title.trim() : '';
  const body = typeof note.body === 'string' ? note.body.trim() : '';
  if (title === '' && body === '') {
    errors.push('Заметка не может быть пустой: заполните заголовок или текст');
  }
  if (note.sphereId !== null && !spheres.some((sphere) => sphere.id === note.sphereId)) {
    errors.push('Привязанная к заметке сфера не найдена');
  }
  if (note.goalId !== null && !goals.some((goal) => goal.id === note.goalId)) {
    errors.push('Привязанная к заметке цель не найдена');
  }
  return errors;
}

export function searchNotes(notes: Note[], query: string): Note[] {
  const needle = typeof query === 'string' ? query.trim().toLowerCase() : '';
  const filtered =
    needle === ''
      ? [...notes]
      : notes.filter(
          (note) =>
            (typeof note.title === 'string' && note.title.toLowerCase().includes(needle)) ||
            (typeof note.body === 'string' && note.body.toLowerCase().includes(needle)),
        );
  return filtered.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function journalEntry(kind: NonNullable<Note['journalKind']>, date: DateKey, title: string, body = ''): Note {
  const timestamp = nowIso();
  return { id: kind === 'agent' ? newId() : `life-journal:${kind}:${date}`, journalKind: kind,
    occurredOn: date, title, body, sphereId: null, goalId: null, createdAt: timestamp, updatedAt: timestamp };
}

export const EVENING_SCHEDULE_ID = 'life-journal:evening-schedule';

export function eveningJournal(data: Pick<import('./types').DataSnapshot, 'tasks' | 'notes'>, date: DateKey): Note | null {
  if (data.notes.some(note => note.journalKind === 'review' && note.occurredOn === date)) return null;
  const tasks = data.tasks.filter(task => task.date === date);
  const done = tasks.filter(task => task.status === 'done').length;
  const open = tasks.filter(task => task.status === 'planned').length;
  const rest = data.notes.some(note => note.journalKind === 'rest' && note.occurredOn === date);
  const events = data.notes.filter(note => !note.journalKind && note.occurredOn === date).length;
  const body = [rest ? 'Записан день отдыха.' : '', `Задачи: ${done} выполнено, ${open} осталось в плане.`,
    `Записей о событиях: ${events}.`, open ? 'Что получилось? Что помешало?' : 'Как прошёл день?'].filter(Boolean).join('\n');
  const timestamp = date + 'T00:00:00.000Z';
  return { ...journalEntry('review', date, 'Вечерняя сверка', body), createdAt: timestamp, updatedAt: timestamp };
}
