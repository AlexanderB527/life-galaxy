import type { DateKey } from './types';

export interface DateRange {
  start: DateKey;
  end: DateKey;
}

const DATE_KEY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

function formatDate(year: number, month: number, day: number): DateKey {
  return `${pad(year, 4)}-${pad(month)}-${pad(day)}`;
}

interface DateParts {
  year: number;
  month: number;
  day: number;
}

function parseParts(key: string): DateParts | null {
  if (typeof key !== 'string') return null;
  const match = DATE_KEY_RE.exec(key);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const probe = new Date(2000, 0, 1);
  probe.setHours(0, 0, 0, 0);
  probe.setFullYear(year, month - 1, day);
  if (
    probe.getFullYear() !== year ||
    probe.getMonth() !== month - 1 ||
    probe.getDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function toDateKey(date: Date = new Date()): DateKey {
  return formatDate(date.getFullYear(), date.getMonth() + 1, date.getDate());
}

export function isValidDateKey(value: string): boolean {
  return parseParts(value) !== null;
}

export function parseDateKey(key: DateKey): Date {
  const parts = parseParts(key);
  if (!parts) throw new Error(`Некорректная дата: "${key}"`);
  const date = new Date(2000, 0, 1);
  date.setHours(0, 0, 0, 0);
  date.setFullYear(parts.year, parts.month - 1, parts.day);
  return date;
}

export function addDays(key: DateKey, days: number): DateKey {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function getWeekRange(key: DateKey): DateRange {
  const date = parseDateKey(key);
  const offset = (date.getDay() + 6) % 7; // Monday = 0
  const start = addDays(key, -offset);
  return { start, end: addDays(start, 6) };
}

export function getMonthRange(key: DateKey): DateRange {
  const date = parseDateKey(key);
  const year = date.getFullYear();
  const month = date.getMonth();
  const lastDay = new Date(2000, 0, 1);
  lastDay.setFullYear(year, month + 1, 0);
  return {
    start: formatDate(year, month + 1, 1),
    end: formatDate(year, month + 1, lastDay.getDate()),
  };
}

export function getQuarterNumber(key: DateKey): 1 | 2 | 3 | 4 {
  const date = parseDateKey(key);
  return (Math.floor(date.getMonth() / 3) + 1) as 1 | 2 | 3 | 4;
}

export function getQuarterRange(key: DateKey): DateRange {
  const date = parseDateKey(key);
  const year = date.getFullYear();
  const quarter = getQuarterNumber(key);
  const startMonth = (quarter - 1) * 3;
  const endDate = new Date(2000, 0, 1);
  endDate.setFullYear(year, startMonth + 3, 0);
  return {
    start: formatDate(year, startMonth + 1, 1),
    end: formatDate(year, startMonth + 3, endDate.getDate()),
  };
}

export function isDateInRange(key: DateKey, range: DateRange): boolean {
  return key >= range.start && key <= range.end;
}

export function eachDateInRange(range: DateRange): DateKey[] {
  if (!isValidDateKey(range.start) || !isValidDateKey(range.end) || range.start > range.end) {
    return [];
  }
  const result: DateKey[] = [];
  let current = range.start;
  while (current <= range.end) {
    result.push(current);
    if (current === range.end) break;
    const next = addDays(current, 1);
    if (next <= current) break; // safety guard against unexpected date anomalies
    current = next;
  }
  return result;
}
