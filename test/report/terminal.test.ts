import { describe, expect, it } from 'vitest';
import { analyze } from '../../src/analyze.js';
import { createGraph } from '../../src/core/graph.js';
import { formatSuggestion, renderTerminal } from '../../src/report/terminal.js';
import { mod } from '../helpers.js';

/** Removes ANSI colour codes so assertions do not depend on the terminal. */
const plain = (s: string): string => s.replace(/\x1b\[[0-9;]*m/g, '');

const graph = createGraph(
  'webpack',
  'stat',
  [
    mod({ id: 'main', name: 'main.js', path: '/proj/src/main.js', size: 0, entries: ['main'] }),
    mod({
      id: 'moment',
      name: 'moment',
      path: '/proj/node_modules/moment/moment.js',
      size: 200 * 1024,
      importers: ['main'],
      entries: ['main'],
    }),
  ],
  [{ name: 'main', moduleId: 'main' }],
);

describe('formatSuggestion', () => {
  it('shows the message, then location and estimated saving', () => {
    const lines = formatSuggestion({
      kind: 'replace',
      message: 'Replace moment with dayjs.',
      savingBytes: 160 * 1024,
      file: 'src/main.js',
      line: 3,
    }).map(plain);
    expect(lines).toEqual(['💡 Replace moment with dayjs.', '   src/main.js:3 · saves ~160.0 KB (estimate)']);
  });

  it('omits the detail line when there is no location or saving', () => {
    expect(formatSuggestion({ kind: 'barrel', message: 'Import directly.' }).map(plain)).toEqual([
      '💡 Import directly.',
    ]);
  });

  it('shows a file without a line', () => {
    const lines = formatSuggestion({ kind: 'barrel', message: 'x', file: 'src/utils/index.js' }).map(plain);
    expect(lines[1]).toBe('   src/utils/index.js');
  });
});

describe('renderTerminal suggestions', () => {
  it('prints suggestions under their package', () => {
    const base = analyze(graph);
    const report = {
      ...base,
      packages: base.packages.map((p) => ({
        ...p,
        suggestions: [{ kind: 'replace' as const, message: 'Replace moment with dayjs.', file: 'src/main.js', line: 1 }],
      })),
    };
    const out = plain(renderTerminal(report));
    const pkgLine = out.indexOf('moment');
    const tip = out.indexOf('💡 Replace moment with dayjs.');
    expect(pkgLine).toBeGreaterThanOrEqual(0);
    expect(tip).toBeGreaterThan(pkgLine);
    expect(out).toContain('src/main.js:1');
  });

  it('prints no 💡 line when there are no suggestions', () => {
    expect(renderTerminal(analyze(graph))).not.toContain('💡');
  });
});

describe('renderTerminal sizes', () => {
  it('shows gzip with the size on disk, and gzip thresholds for the colour', () => {
    const gzipped = createGraph('webpack', 'gzip', [
      mod({ id: 'main', path: '/proj/src/main.js', size: 1024, outputSize: 3072, entries: ['main'] }),
      mod({
        id: 'moment',
        path: '/proj/node_modules/moment/moment.js',
        size: 20 * 1024,
        outputSize: 60 * 1024,
        importers: ['main'],
        entries: ['main'],
      }),
    ], [{ name: 'main', moduleId: 'main' }]);
    const text = plain(renderTerminal(analyze(gzipped)));
    expect(text).toContain('📦 Bundle: 21.0 KB gzip · 63.0 KB on disk');
    // 20 KB gzip is orange; the same number as a raw size would be yellow.
    expect(text).toMatch(/1\. 🟠 moment\s+20\.0 KB gzip ·\s+60\.0 KB on disk/);
    expect(text).toContain('Sizes are gzip sizes of the output files on disk.');
  });

  it('says why the sizes are not gzip', () => {
    const report = { ...analyze(graph), sizeWarning: 'The output files are not on disk, so sizes are webpack stat sizes, not gzip.' };
    const text = plain(renderTerminal(report));
    expect(text).toContain('⚠ The output files are not on disk');
    expect(text).not.toContain('on disk ·');
  });
});
