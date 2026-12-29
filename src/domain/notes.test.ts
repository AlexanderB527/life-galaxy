import { describe, expect, it } from 'vitest';
import { searchNotes, validateNote } from './index';
import type { Goal, Note, Sphere } from './index';

const T0 = '2026-01-01T09:00:00.000Z';

function makeSphere(id = 's1'): Sphere {
  return {
    id,
    name: 'Сфера',
    description: '',
    color: '#80b7ff',
    patternIndex: 0,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
  };
}

function makeGoal(id = 'g1'): Goal {
  return {
    id,
    sphereId: 's1',
    parentId: null,
    horizon: 'year',
    title: 'Цель',
    description: '',
    reason: '',
    startState: '',
    targetState: '',
    metricType: 'numeric',
    unit: '',
    direction: 'increase',
    baseline: 0,
    target: 100,
    stages: [],
    status: 'active',
    startDate: null,
    targetDate: null,
    createdAt: T0,
    updatedAt: T0,
  };
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: 'Заголовок',
    body: 'Текст заметки',
    sphereId: null,
    goalId: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

describe('validateNote', () => {
  it('requires title or body and valid optional links', () => {
    const spheres = [makeSphere('s1')];
    const goals = [makeGoal('g1')];
    expect(validateNote(makeNote(), spheres, goals)).toEqual([]);
    expect(validateNote(makeNote({ title: '', body: '' }), spheres, goals).length).toBeGreaterThan(0);
    expect(validateNote(makeNote({ title: '  ', body: ' \n ' }), spheres, goals).length).toBeGreaterThan(0);
    expect(validateNote(makeNote({ title: '', body: 'Только текст' }), spheres, goals)).toEqual([]);
    expect(validateNote(makeNote({ title: 'Только заголовок', body: '' }), spheres, goals)).toEqual([]);
    expect(
      validateNote(makeNote({ sphereId: 'missing' }), spheres, goals).length,
    ).toBeGreaterThan(0);
    expect(validateNote(makeNote({ goalId: 'missing' }), spheres, goals).length).toBeGreaterThan(0);
    expect(
      validateNote(makeNote({ sphereId: 's1', goalId: 'g1' }), spheres, goals),
    ).toEqual([]);
  });
});

describe('searchNotes', () => {
  const notes: Note[] = [
    makeNote({ id: 'a', title: 'Планы на год', body: 'Английский и спорт', updatedAt: '2026-01-01T10:00:00.000Z' }),
    makeNote({ id: 'b', title: 'Идея', body: 'Купить <b>книгу</b> по английскому', updatedAt: '2026-03-01T10:00:00.000Z' }),
    makeNote({ id: 'c', title: 'Отчёт', body: 'Квартальный обзор', updatedAt: '2026-02-01T10:00:00.000Z' }),
  ];

  it('returns all notes sorted by updatedAt desc for empty query', () => {
    expect(searchNotes(notes, '').map((n) => n.id)).toEqual(['b', 'c', 'a']);
    expect(searchNotes(notes, '   ').map((n) => n.id)).toEqual(['b', 'c', 'a']);
    expect(notes.map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });

  it('searches title and body case-insensitively', () => {
    expect(searchNotes(notes, 'АНГЛИЙСК').map((n) => n.id)).toEqual(['b', 'a']);
    expect(searchNotes(notes, 'обзор').map((n) => n.id)).toEqual(['c']);
    expect(searchNotes(notes, 'ПЛАНЫ').map((n) => n.id)).toEqual(['a']);
    expect(searchNotes(notes, 'нет-совпадений')).toEqual([]);
  });

  it('preserves HTML text as plain string content', () => {
    const found = searchNotes(notes, '<b>книгу</b>');
    expect(found).toHaveLength(1);
    expect(found[0].body).toContain('<b>книгу</b>');
  });
});
