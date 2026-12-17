import { describe, expect, it } from 'vitest';
import { InputError } from '../src/core/errors.js';
import { builtinRules, parseRules } from '../src/rules/index.js';

const valid = { package: 'moment', kind: 'replace', alternative: 'dayjs', savingRatio: 0.8 };

describe('built-in rules', () => {
  it('cover the packages the demos use', () => {
    const names = builtinRules.map((r) => r.package);
    expect(names).toEqual(expect.arrayContaining(['moment', 'lodash', 'react-icons']));
  });

  it('have a saving ratio between 0 and 1 and a non-empty alternative', () => {
    for (const r of builtinRules) {
      expect(r.savingRatio).toBeGreaterThan(0);
      expect(r.savingRatio).toBeLessThanOrEqual(1);
      expect(r.alternative.length).toBeGreaterThan(0);
    }
  });
});

describe('parseRules', () => {
  it('accepts a valid list and keeps the optional note only when given', () => {
    expect(parseRules([valid, { ...valid, package: 'lodash', kind: 'narrow-import', note: 'CJS' }])).toEqual([
      valid,
      { package: 'lodash', kind: 'narrow-import', alternative: 'dayjs', savingRatio: 0.8, note: 'CJS' },
    ]);
  });

  it('rejects a value that is not an array', () => {
    expect(() => parseRules({ package: 'moment' })).toThrow(InputError);
  });

  it.each<[string, unknown]>([
    ['an entry that is not an object', 'moment'],
    ['a missing package', { ...valid, package: '' }],
    ['an unknown kind', { ...valid, kind: 'remove' }],
    ['a missing alternative', { ...valid, alternative: '' }],
    ['a saving ratio above 1', { ...valid, savingRatio: 1.5 }],
    ['a saving ratio of 0', { ...valid, savingRatio: 0 }],
    ['a non-string note', { ...valid, note: 3 }],
  ])('rejects %s', (_label, entry) => {
    expect(() => parseRules([entry])).toThrow(InputError);
  });

  it('rejects two rules for the same package', () => {
    expect(() => parseRules([valid, { ...valid, alternative: 'date-fns' }])).toThrow(/duplicate rule for "moment"/);
  });
});
