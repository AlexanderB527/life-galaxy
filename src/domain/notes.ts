import type { Goal, Note, Sphere } from './types';

export function validateNote(note: Note, spheres: Sphere[], goals: Goal[]): string[] {
  const errors: string[] = [];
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
