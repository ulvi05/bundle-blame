import { beforeAll, describe, expect, it } from 'vitest';
import { LODASH_GZIP_RANGE, buildDemo, packageNamed, runCli, runCliText, suggestionsOf, type CliReport } from './helpers.js';

describe('Vite demo (bundleBlame plugin)', () => {
  let dir: string;
  let report: CliReport;

  beforeAll(() => {
    dir = buildDemo('vite-demo', { outputs: ['bundle-blame.json', 'dist'] });
    report = runCli(dir);
  });

  it('finds the graph the plugin wrote', () => {
    expect(report).toMatchObject({ input: 'bundle-blame.json', format: 'bundle-blame graph', bundler: 'vite' });
    expect(report.sizeKind).toBe('gzip');
    expect(report.sizeWarning).toBeUndefined();
  });

  it('measures gzip sizes from the chunk files, comparable with the other bundlers', () => {
    const lodash = packageNamed(report, 'lodash');
    expect(lodash.size).toBeGreaterThan(LODASH_GZIP_RANGE[0]);
    expect(lodash.size).toBeLessThan(LODASH_GZIP_RANGE[1]);
    expect(runCli(dir, ['--raw']).sizeKind).toBe('rendered');
  });

  it('ranks the heavy packages', () => {
    expect(report.packages.map((p) => p.name)).toEqual(['lodash', 'moment', 'dayjs']);
  });

  it('explains each package from the HTML entry down', () => {
    expect(packageNamed(report, 'moment')).toMatchObject({
      chainRoot: null,
      chain: ['index.html', 'src/main.js', 'src/components/DateCell.js', 'moment'],
      entries: ['index.html'],
    });
    expect(packageNamed(report, 'lodash').chain).toEqual([
      'index.html',
      'src/main.js',
      'src/components/Navbar.js',
      'src/utils/helpers.js',
      'lodash',
    ]);
  });

  it('follows dynamic imports into lazy chunks', () => {
    expect(packageNamed(report, 'dayjs').chain).toEqual(['index.html', 'src/main.js', 'src/pages/admin.js', 'dayjs']);
  });

  it('suggests fixes that point at the importing source line', () => {
    expect(suggestionsOf(report, 'lodash')).toEqual([
      { kind: 'narrow-import', file: 'src/utils/helpers.js', line: 2 },
    ]);
    expect(suggestionsOf(report, 'moment')).toEqual([
      { kind: 'replace', file: 'src/components/DateCell.js', line: 1 },
    ]);
    expect(suggestionsOf(report, 'dayjs')).toEqual([]);
  });

  it('prints the suggestions in the terminal report', () => {
    const text = runCliText(dir);
    expect(text).toContain('💡 Replace moment with dayjs.');
    expect(text).toMatch(/src\/components\/DateCell\.js:1 · saves ~[\d.]+ KB \(estimate\)/);
    expect(text).toContain('💡 Import only what you use from lodash');
  });
});
