import { describe, expect, it } from 'vitest';
import { parseJsonLines, predatesExport } from '../src/next-analyze.js';

describe('predatesExport', () => {
  it.each([
    ['16.3.9', true],
    ['15.5.0', true],
    ['16.4.0', false],
    ['16.5.1', false],
    ['17.0.0-canary.1', false],
    [null, false],
  ])('%s → %s', (version, expected) => {
    expect(predatesExport(version)).toBe(expected);
  });
});

describe('parseJsonLines', () => {
  it('reads one record per line and skips lines that are not records', () => {
    expect(parseJsonLines('Next.js notice\n{"a":1}\r\n\n{"b":2}\n')).toEqual([{ a: 1 }, { b: 2 }]);
  });

  it('returns null for broken records or no records', () => {
    expect(parseJsonLines('{"a":1}\n{nope')).toBeNull();
    expect(parseJsonLines('just text\n')).toBeNull();
  });
});
