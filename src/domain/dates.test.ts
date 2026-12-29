import { describe, expect, it } from 'vitest';
import {
  addDays,
  eachDateInRange,
  getMonthRange,
  getQuarterNumber,
  getQuarterRange,
  getWeekRange,
  isDateInRange,
  isValidDateKey,
  newId,
  nowIso,
  parseDateKey,
  toDateKey,
} from './index';

describe('ids and timestamps', () => {
  it('newId returns unique non-empty ids', () => {
    const ids = new Set<string>();
    for (let i = 0; i < 50; i += 1) ids.add(newId());
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id.trim().length).toBeGreaterThan(0);
  });

  it('nowIso returns an ISO timestamp', () => {
    const iso = nowIso();
    expect(iso).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(Number.isNaN(Date.parse(iso))).toBe(false);
  });

  it('toDateKey formats local date', () => {
    expect(toDateKey(new Date(2026, 11, 29))).toBe('2026-12-29');
    expect(toDateKey(new Date(2024, 1, 29))).toBe('2024-02-29');
    expect(toDateKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('date keys', () => {
  it('validates strict format and real calendar dates', () => {
    expect(isValidDateKey('2026-12-29')).toBe(true);
    expect(isValidDateKey('2024-02-29')).toBe(true);
    expect(isValidDateKey('2025-02-29')).toBe(false);
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('2026-13-01')).toBe(false);
    expect(isValidDateKey('2026-00-10')).toBe(false);
    expect(isValidDateKey('2026-1-01')).toBe(false);
    expect(isValidDateKey('2026-12-32')).toBe(false);
    expect(isValidDateKey('not-a-date')).toBe(false);
    expect(isValidDateKey('')).toBe(false);
  });

  it('parseDateKey returns local midnight and throws on invalid key', () => {
    const date = parseDateKey('2026-12-29');
    expect(date.getFullYear()).toBe(2026);
    expect(date.getMonth()).toBe(11);
    expect(date.getDate()).toBe(29);
    expect(date.getHours()).toBe(0);
    expect(date.getMinutes()).toBe(0);
    expect(date.getSeconds()).toBe(0);
    expect(date.getMilliseconds()).toBe(0);
    expect(() => parseDateKey('2025-02-29')).toThrow();
    expect(() => parseDateKey('abc')).toThrow();
  });

  it('addDays crosses month, year and leap boundaries', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(addDays('2026-06-15', 0)).toBe('2026-06-15');
  });

  it('getWeekRange returns Monday to Sunday', () => {
    expect(getWeekRange('2026-12-29')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
    expect(getWeekRange('2026-12-28')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
    expect(getWeekRange('2027-01-03')).toEqual({ start: '2026-12-28', end: '2027-01-03' });
    expect(getWeekRange('2026-01-01')).toEqual({ start: '2025-12-29', end: '2026-01-04' });
  });

  it('getMonthRange returns first and last day of month', () => {
    expect(getMonthRange('2026-12-05')).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(getMonthRange('2024-02-15')).toEqual({ start: '2024-02-01', end: '2024-02-29' });
    expect(getMonthRange('2025-02-15')).toEqual({ start: '2025-02-01', end: '2025-02-28' });
    expect(getMonthRange('2026-04-30')).toEqual({ start: '2026-04-01', end: '2026-04-30' });
  });

  it('getQuarterNumber and getQuarterRange use calendar quarters', () => {
    expect(getQuarterNumber('2026-01-01')).toBe(1);
    expect(getQuarterNumber('2026-03-31')).toBe(1);
    expect(getQuarterNumber('2026-04-01')).toBe(2);
    expect(getQuarterNumber('2026-06-30')).toBe(2);
    expect(getQuarterNumber('2026-07-01')).toBe(3);
    expect(getQuarterNumber('2026-09-30')).toBe(3);
    expect(getQuarterNumber('2026-10-01')).toBe(4);
    expect(getQuarterNumber('2026-12-31')).toBe(4);
    expect(getQuarterRange('2026-02-15')).toEqual({ start: '2026-01-01', end: '2026-03-31' });
    expect(getQuarterRange('2026-05-20')).toEqual({ start: '2026-04-01', end: '2026-06-30' });
    expect(getQuarterRange('2024-08-10')).toEqual({ start: '2024-07-01', end: '2024-09-30' });
    expect(getQuarterRange('2026-11-20')).toEqual({ start: '2026-10-01', end: '2026-12-31' });
  });

  it('isDateInRange is inclusive and eachDateInRange enumerates dates', () => {
    const range = { start: '2026-01-30', end: '2026-02-02' };
    expect(isDateInRange('2026-01-30', range)).toBe(true);
    expect(isDateInRange('2026-02-02', range)).toBe(true);
    expect(isDateInRange('2026-01-29', range)).toBe(false);
    expect(isDateInRange('2026-02-03', range)).toBe(false);
    expect(eachDateInRange(range)).toEqual([
      '2026-01-30',
      '2026-01-31',
      '2026-02-01',
      '2026-02-02',
    ]);
    expect(eachDateInRange({ start: '2026-12-31', end: '2027-01-01' })).toEqual([
      '2026-12-31',
      '2027-01-01',
    ]);
    expect(eachDateInRange({ start: '2026-05-05', end: '2026-05-05' })).toEqual(['2026-05-05']);
    expect(eachDateInRange({ start: '2026-05-06', end: '2026-05-05' })).toEqual([]);
    expect(eachDateInRange({ start: 'bad', end: '2026-05-05' })).toEqual([]);
  });
});
