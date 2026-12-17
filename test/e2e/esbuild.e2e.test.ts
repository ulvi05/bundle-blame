import { beforeAll, describe, expect, it } from 'vitest';
import { buildDemo, packageNamed, runCli, suggestionsOf, type CliReport } from './helpers.js';

describe('esbuild demo', () => {
  let report: CliReport;

  beforeAll(() => {
    const dir = buildDemo('esbuild-demo', { outputs: ['meta.json', 'dist'] });
    report = runCli(dir);
  });

  it('finds meta.json and reads it as an esbuild metafile', () => {
    expect(report).toMatchObject({ input: 'meta.json', format: 'esbuild metafile', bundler: 'esbuild', preset: 'none' });
    expect(report.sizeKind).toBe('output');
  });

  it('ranks the heavy packages', () => {
    expect(report.packages.map((p) => p.name)).toEqual(['lodash', 'moment', 'dayjs']);
  });

  it('explains each package with its import chain', () => {
    expect(packageNamed(report, 'moment')).toMatchObject({
      chainRoot: null,
      chain: ['src/main.js', 'src/components/DateCell.js', 'moment'],
    });
    expect(packageNamed(report, 'lodash').chain).toEqual([
      'src/main.js',
      'src/components/Navbar.js',
      'src/utils/helpers.js',
      'lodash',
    ]);
    expect(packageNamed(report, 'dayjs').chain).toEqual(['src/main.js', 'src/pages/admin.js', 'dayjs']);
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
});
