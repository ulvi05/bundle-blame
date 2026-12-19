import { beforeAll, describe, expect, it } from 'vitest';
import { buildDemo, packageNamed, runCli, runCliFailure, suggestionsOf, type CliReport } from './helpers.js';

describe('esbuild demo', () => {
  let dir: string;
  let report: CliReport;

  beforeAll(() => {
    dir = buildDemo('esbuild-demo', { outputs: ['meta.json', 'dist'] });
    report = runCli(dir);
  });

  it('--max: exits with code 1 when the bundle is over the limit, after the full report', () => {
    const { status, stdout } = runCliFailure(dir, ['--max', '1kb']);
    expect(status).toBe(1);
    expect(stdout).toContain('lodash');
    expect(stdout).toMatch(/✖ Bundle size [\d.]+ KB is over the --max limit of 1\.0 KB by [\d.]+ KB \(output file size/);
  });

  it('--max: exits with code 0 and reports the budget in JSON when within the limit', () => {
    const within = runCli(dir, ['--max', '10mb']) as CliReport & { budget: unknown };
    expect(within.budget).toEqual({ max: 10 * 1024 * 1024, size: report.totalSize, sizeKind: 'output', exceeded: false });
  });

  it('--max: rejects a size it cannot read', () => {
    const { status, stderr } = runCliFailure(dir, ['--max', 'big']);
    expect(status).toBe(1);
    expect(stderr).toContain('--max must be a size such as 300kb');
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
