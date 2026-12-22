import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { Report } from '../src/analyze.js';
import { compareReports, readBaseReport, type BaseReport } from '../src/compare.js';
import { InputError } from '../src/core/errors.js';
import { renderMarkdown } from '../src/report/markdown.js';
import { formatChange, renderTerminal } from '../src/report/terminal.js';

const plain = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, '');

function head(packageSizes: Record<string, number>): Report {
  const names = Object.keys(packageSizes);
  const totalSize = Object.values(packageSizes).reduce((a, b) => a + b, 0) + 10_000;
  return {
    bundler: 'webpack',
    sizeKind: 'gzip',
    preset: 'none',
    entriesTitle: 'Entries',
    totalSize,
    nodeModulesSize: totalSize - 10_000,
    packageCount: names.length,
    packages: names.map((name) => ({
      name,
      size: packageSizes[name]!,
      share: packageSizes[name]! / totalSize,
      moduleCount: 1,
      chainRoot: null,
      chain: ['src/main.js', name],
      entries: ['main'],
      suggestions: [],
    })),
    packageSizes,
    hiddenFramework: [],
  };
}

const base = (extra: Partial<BaseReport> = {}): BaseReport => {
  const r = head({ moment: 20_000, dayjs: 3_000, 'react-icons': 400_000, tiny: 500 });
  return { ...r, ...extra };
};

describe('compareReports', () => {
  const now = head({ lodash: 25_000, 'react-icons': 401_500, tiny: 530, moment: 20_000 });
  const comparison = compareReports(base(), now);

  it('gives the total change and its ratio', () => {
    expect(comparison).toMatchObject({ sizeKind: 'gzip', before: 433_500, after: 457_030, delta: 23_530 });
    expect(comparison.ratio).toBeCloseTo(23_530 / 433_500);
    expect(comparison.warning).toBeUndefined();
  });

  it('lists new, removed and changed packages, largest change first, without noise', () => {
    expect(comparison.packages).toEqual([
      { name: 'lodash', before: null, after: 25_000, delta: 25_000 },
      { name: 'dayjs', before: 3_000, after: null, delta: -3_000 },
      { name: 'react-icons', before: 400_000, after: 401_500, delta: 1_500 },
    ]);
  });

  it('warns when the size kinds differ', () => {
    expect(compareReports(base({ sizeKind: 'stat' }), now).warning).toMatch(/stat sizes and this one gzip sizes/);
  });

  it('compares only the listed packages of a report without packageSizes (0.2 and earlier)', () => {
    const old = base({ packageSizes: undefined, packages: [{ name: 'react-icons', size: 400_000 }], packageCount: 4 });
    const result = compareReports(old, now);
    expect(result.packages.map((p) => p.name)).toEqual(['react-icons']);
    expect(result.warning).toMatch(/lists only its top packages/);
  });

  it('formats the change', () => {
    expect(formatChange(comparison)).toBe('+23.0 KB (+5.4%)');
    expect(formatChange({ ...comparison, delta: -2048, ratio: -0.5 })).toBe('−2.0 KB (−50.0%)');
    expect(formatChange({ ...comparison, delta: 0, ratio: 0 })).toBe('±0 B (±0.0%)');
  });
});

describe('showing a comparison', () => {
  const comparison = compareReports(base(), head({ lodash: 25_000, 'react-icons': 401_500, tiny: 530, moment: 20_000 }));
  const report = head({ lodash: 25_000 });

  it('in the terminal', () => {
    const text = plain(renderTerminal(report, { comparison }));
    expect(text).toContain('Compared with the base report: +23.0 KB (+5.4%)');
    expect(text).toContain('+ lodash        24.4 KB  new');
    expect(text).toContain('− dayjs          2.9 KB  removed');
    expect(text).toContain('▲ react-icons   +1.5 KB  390.6 KB → 392.1 KB');
  });

  it('in Markdown', () => {
    const md = renderMarkdown(report, { comparison });
    expect(md).toContain('**+23.0 KB (+5.4%)** vs base');
    expect(md).toContain('| **lodash** | — | 24.4 KB | 🆕 +24.4 KB |');
    expect(md).toContain('| **dayjs** | 2.9 KB | — | 🗑️ −2.9 KB |');
    expect(md).toContain('| **react-icons** | 390.6 KB | 392.1 KB | 🔺 +1.5 KB |');
    expect(md).toContain('### Heaviest packages');
  });

  it('says when nothing changed', () => {
    const same = compareReports(base(), head(base().packageSizes!));
    expect(renderMarkdown(report, { comparison: same })).toContain('No package changed.');
    expect(plain(renderTerminal(report, { comparison: same }))).toContain('No package changed.');
  });
});

describe('readBaseReport', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-blame-compare-'));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  it('reads a --json report and rejects anything else', async () => {
    writeFileSync(join(dir, 'base.json'), JSON.stringify({ input: 'x', format: 'y', ...base() }));
    writeFileSync(join(dir, 'other.json'), JSON.stringify({ hello: 1 }));
    writeFileSync(join(dir, 'bad.json'), '{');
    expect((await readBaseReport(join(dir, 'base.json'))).totalSize).toBe(433_500);
    await expect(readBaseReport(join(dir, 'other.json'))).rejects.toThrow(/not a bundle-blame report/);
    await expect(readBaseReport(join(dir, 'bad.json'))).rejects.toThrow(InputError);
    await expect(readBaseReport(join(dir, 'missing.json'))).rejects.toThrow(/file not found/);
  });
});
