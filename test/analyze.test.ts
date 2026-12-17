import { describe, expect, it } from 'vitest';
import { webpackToGraph, type WebpackStats } from '../src/adapters/webpack.js';
import { analyze } from '../src/analyze.js';
import { nextPreset } from '../src/presets/next.js';
import { readFixture } from './helpers.js';

const graph = webpackToGraph(readFixture<WebpackStats>('webpack-next-stats.json'));

describe('analyze with the Next.js preset (webpack fixture)', () => {
  const report = analyze(graph, { preset: nextPreset });
  const byName = Object.fromEntries(report.packages.map((p) => [p.name, p]));

  it('reports bundler, size kind and preset', () => {
    expect(report).toMatchObject({ bundler: 'webpack', sizeKind: 'stat', preset: 'next', entriesTitle: 'Pages' });
  });

  it('ranks packages by size and hides framework packages', () => {
    expect(report.packages.map((p) => p.name)).toEqual([
      'react-icons',
      'lodash',
      'moment',
      '@floating-ui/dom',
      'some-ui-lib',
    ]);
    expect(report.hiddenFramework).toEqual(['react-dom', 'next']);
  });

  it('sums every module of a package (lodash via a pnpm path)', () => {
    expect(byName['react-icons']).toMatchObject({ size: 1_205_000, moduleCount: 2 });
    expect(byName['lodash']!.size).toBe(544_000);
  });

  it('ignores runtime modules, concatenation wrappers and modules in no chunk', () => {
    // 300000 + 500000 + 120 + 140 + 1200 + 173902 + 4000 + 8000 + 50000 + 2000 + 1000 + 544000 + 1200000 + 5000
    expect(report.totalSize).toBe(2_789_362);
    expect(report.packages.find((p) => p.name === 'unused-pkg')).toBeUndefined();
  });

  it('builds chains through first-party code and other packages, hiding Next loaders', () => {
    expect(byName['moment']).toMatchObject({ chainRoot: '/dashboard', chain: ['components/DateCell.tsx', 'moment'] });
    expect(byName['lodash']).toMatchObject({
      chainRoot: '/',
      chain: ['components/Navbar.tsx', 'utils/helpers.ts', 'lodash'],
    });
    expect(byName['@floating-ui/dom']!.chain).toEqual(['components/DateCell.tsx', 'some-ui-lib', '@floating-ui/dom']);
  });

  it('lists the routes that ship each package', () => {
    expect(byName['react-icons']!.entries).toEqual(['/', '/dashboard']);
    expect(byName['moment']!.entries).toEqual(['/dashboard']);
  });

  it('respects top and includeFramework', () => {
    const all = analyze(graph, { preset: nextPreset, top: 2, includeFramework: true });
    expect(all.packages.map((p) => p.name)).toEqual(['react-icons', 'lodash']);
    expect(all.hiddenFramework).toEqual([]);
    expect(analyze(graph, { preset: nextPreset, includeFramework: true }).packages[2]!.name).toBe('react-dom');
  });
});

describe('analyze without a preset (same webpack fixture)', () => {
  const report = analyze(graph);
  const byName = Object.fromEntries(report.packages.map((p) => [p.name, p]));

  it('hides nothing and keeps raw entry names', () => {
    expect(report.preset).toBe('none');
    expect(report.hiddenFramework).toEqual([]);
    expect(report.packages.map((p) => p.name)).toContain('next');
    expect(byName['moment']!.entries).toEqual(['app/(admin)/dashboard/page']);
  });

  it('keeps framework loaders in chains', () => {
    expect(byName['moment']!.chain[0]).toBe('next');
  });
});
