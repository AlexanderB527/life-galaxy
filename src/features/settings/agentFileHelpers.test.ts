import { describe, expect, it } from 'vitest';
import { createBackup, createEmptyData } from '../../domain';
import {
  canonicalJson,
  classifyAgentFileContent,
  formatSyncTime,
  serializeBackupForAgent,
} from './agentFileHelpers';

function sampleBackup() {
  const data = createEmptyData();
  data.spheres.push({
    id: 's1',
    name: 'Здоровье',
    description: 'Энергия',
    color: '#1FAF5B',
    patternIndex: 0,
    archived: false,
    createdAt: '2026-12-29T10:00:00.000Z',
    updatedAt: '2026-12-29T10:00:00.000Z',
  });
  return createBackup(data, '2026-12-29T10:00:00.000Z');
}

describe('agentFileHelpers', () => {
  it('treats empty and whitespace-only files as empty', () => {
    expect(classifyAgentFileContent('')).toEqual({ kind: 'empty' });
    expect(classifyAgentFileContent('  \n\t ')).toEqual({ kind: 'empty' });
  });

  it('classifies broken JSON and non-backup JSON as invalid', () => {
    const broken = classifyAgentFileContent('{not json');
    expect(broken.kind).toBe('invalid');
    if (broken.kind === 'invalid') expect(broken.errors[0]).toMatch(/JSON/i);

    const wrong = classifyAgentFileContent(JSON.stringify({ format: 'other', schemaVersion: 1 }));
    expect(wrong.kind).toBe('invalid');
    if (wrong.kind === 'invalid') expect(wrong.errors.length).toBeGreaterThan(0);
  });

  it('accepts a valid backup and returns raw data', () => {
    const backup = sampleBackup();
    const text = serializeBackupForAgent(backup);
    expect(text).toContain('\n  ');
    const result = classifyAgentFileContent(text);
    expect(result.kind).toBe('valid');
    if (result.kind === 'valid') {
      expect(result.backup.format).toBe('life-galaxy-backup');
      expect(result.backup.data.spheres[0].name).toBe('Здоровье');
    }
  });

  it('canonicalJson ignores object key order but keeps array order', () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: [3, { z: 1, y: 2 }] } })).toBe(
      canonicalJson({ a: { c: [3, { y: 2, z: 1 }], d: 2 }, b: 1 }),
    );
    expect(canonicalJson([1, 2])).not.toBe(canonicalJson([2, 1]));
    expect(canonicalJson({ a: undefined, b: null })).toBe('{"b":null}');
  });

  it('formats sync time as a non-empty string', () => {
    expect(formatSyncTime(new Date('2026-12-29T10:11:12Z')).length).toBeGreaterThan(0);
  });
});
