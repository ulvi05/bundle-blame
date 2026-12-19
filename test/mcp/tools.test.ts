import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { InputError } from '../../src/core/errors.js';
import { checkBudgetTool, explainPackage, getEntry, getReport, similarNames } from '../../src/mcp/tools.js';

const FIXTURES = fileURLToPath(new URL('../fixtures', import.meta.url));
const NEXT = { input: 'webpack-next-stats.json' };
const ESBUILD = { input: 'esbuild-meta.json' };

describe('getReport', () => {
  it('returns the --json report, with what the sizes measure', async () => {
    const report = await getReport(FIXTURES, { ...NEXT, top: 2 });
    expect(report).toMatchObject({
      input: 'webpack-next-stats.json',
      format: 'webpack stats',
      bundler: 'webpack',
      sizeKind: 'stat',
      sizeNote: 'Sizes are webpack stat sizes: before minification and gzip.',
      preset: 'next',
      hiddenFramework: ['react-dom', 'next'],
    });
    expect(report.packages.map((p) => p.name)).toEqual(['react-icons', 'lodash']);
  });

  it('includes framework packages with all: true', async () => {
    const report = await getReport(FIXTURES, { ...NEXT, top: 20, all: true });
    expect(report.packages.map((p) => p.name)).toContain('react-dom');
    expect(report.hiddenFramework).toEqual([]);
  });
});

describe('explainPackage', () => {
  it('explains a package below the default top 10 too', async () => {
    const result = await explainPackage(FIXTURES, { ...NEXT, name: 'moment' });
    expect(result).toMatchObject({ sizeKind: 'stat', framework: false, packageCount: 7 });
    expect(result.rank).toBeGreaterThan(1);
    expect(result.package).toMatchObject({ name: 'moment', size: 177902, entries: ['/dashboard'] });
    expect(result.package.chain.at(-1)).toBe('moment');
  });

  it('marks framework packages the default report hides', async () => {
    const result = await explainPackage(FIXTURES, { ...NEXT, name: 'react-dom' });
    expect(result.framework).toBe(true);
  });

  it('suggests similar names when the package is not in the bundle', async () => {
    await expect(explainPackage(FIXTURES, { ...ESBUILD, name: 'lodash-es' })).rejects.toThrow(
      'Package "lodash-es" is not in the bundle (esbuild-meta.json). Similar names in the bundle: lodash.',
    );
    await expect(explainPackage(FIXTURES, { ...ESBUILD, name: 'axios' })).rejects.toThrow(
      'The heaviest packages are: lodash, moment, dayjs.',
    );
  });
});

describe('getEntry', () => {
  it('lists the packages one page pulls in, heaviest first', async () => {
    const result = await getEntry(FIXTURES, { ...NEXT, entry: '/dashboard' });
    expect(result.entriesTitle).toBe('Pages');
    expect(result.packages.map((p) => p.name)).toEqual([
      'react-icons',
      'lodash',
      'moment',
      '@floating-ui/dom',
      'some-ui-lib',
    ]);
    expect((await getEntry(FIXTURES, { ...NEXT, entry: '/' })).packages.map((p) => p.name)).not.toContain('moment');
  });

  it('names the known entries when the entry is unknown', async () => {
    await expect(getEntry(FIXTURES, { ...NEXT, entry: '/settings' })).rejects.toThrow(
      'No package in the bundle (webpack-next-stats.json) belongs to "/settings". Pages with packages: /, /dashboard.',
    );
  });
});

describe('checkBudgetTool', () => {
  it('compares the whole bundle with the limit and says by how much it is over', async () => {
    const over = await checkBudgetTool(FIXTURES, { ...ESBUILD, max: '100kb' });
    expect(over).toMatchObject({ sizeKind: 'output', max: 102400, exceeded: true });
    expect(over.overBy).toBe(over.size - 102400);
    const within = await checkBudgetTool(FIXTURES, { ...ESBUILD, max: '10mb' });
    expect(within).toMatchObject({ exceeded: false, overBy: 0 });
  });

  it('rejects a limit it cannot read before reading the bundle', async () => {
    await expect(checkBudgetTool(FIXTURES, { input: 'missing.json', max: 'big' })).rejects.toThrow(
      '--max must be a size such as 300kb',
    );
  });
});

describe('missing bundle data', () => {
  const empty = mkdtempSync(join(tmpdir(), 'bundle-blame-mcp-'));
  afterAll(() => rmSync(empty, { recursive: true, force: true }));

  it('throws an InputError that says how to get the data', async () => {
    const error = await getReport(empty).catch((err: unknown) => err);
    expect(error).toBeInstanceOf(InputError);
    expect((error as Error).message).toContain('No bundle data found');
  });
});

describe('similarNames', () => {
  it('matches containment and the same name under another scope', () => {
    const names = ['lodash', 'lodash.debounce', '@mui/material', 'react'];
    expect(similarNames('lodash-es', names)).toEqual(['lodash']);
    expect(similarNames('debounce', names)).toEqual(['lodash.debounce']);
    expect(similarNames('@other/material', names)).toEqual(['@mui/material']);
    expect(similarNames('vue', names)).toEqual([]);
  });
});
