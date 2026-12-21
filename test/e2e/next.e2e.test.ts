import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  ROOT,
  buildDemo,
  buildDemoWithLog,
  demoDir,
  packageNamed,
  LODASH_GZIP_RANGE,
  runCli,
  runCliFailure,
  suggestionsOf,
  type CliReport,
} from './helpers.js';

describe('Next.js demo (withBundleBlame, webpack)', () => {
  let dir: string;
  let report: CliReport;

  beforeAll(() => {
    dir = buildDemo('next-demo', {
      outputs: ['.next/analyze/client-stats.json'],
      env: { ANALYZE: 'true', NEXT_TELEMETRY_DISABLED: '1' },
    });
    report = runCli(dir);
  });

  it('finds the client stats and switches the Next.js preset on by itself', () => {
    expect(report.input.replace(/\\/g, '/')).toBe('.next/analyze/client-stats.json');
    expect(report).toMatchObject({ format: 'webpack stats', bundler: 'webpack', preset: 'next', entriesTitle: 'Pages' });
  });

  it('measures gzip sizes from .next/static, comparable with the other bundlers', () => {
    expect(report.sizeKind).toBe('gzip');
    expect(report.sizeWarning).toBeUndefined();
    const lodash = packageNamed(report, 'lodash');
    expect(lodash.size).toBeGreaterThan(LODASH_GZIP_RANGE[0]);
    expect(lodash.size).toBeLessThan(LODASH_GZIP_RANGE[1]);
    expect(runCli(dir, ['--raw']).sizeKind).toBe('stat');
  });

  it('hides framework packages', () => {
    expect(report.hiddenFramework).toContain('next');
    expect(report.packages.map((p) => p.name).slice(0, 3)).toEqual(['react-icons', 'lodash', 'moment']);
  });

  it('starts chains at the page or layout and hides Next loaders', () => {
    expect(packageNamed(report, 'moment')).toMatchObject({
      chainRoot: '/dashboard',
      chain: ['components/DateCell.jsx', 'moment'],
      entries: ['/dashboard'],
    });
    expect(packageNamed(report, 'lodash')).toMatchObject({
      chainRoot: '/ (layout)',
      chain: ['components/Navbar.jsx', 'utils/helpers.js', 'lodash'],
    });
    expect(packageNamed(report, 'react-icons').chain).toEqual(['components/Navbar.jsx', 'react-icons']);
  });

  it('suggests fixes, including for a namespace import in a JSX client component', () => {
    expect(suggestionsOf(report, 'react-icons')).toEqual([
      { kind: 'narrow-import', file: 'components/Navbar.jsx', line: 2 },
    ]);
    expect(suggestionsOf(report, 'lodash')).toEqual([{ kind: 'narrow-import', file: 'utils/helpers.js', line: 1 }]);
    expect(suggestionsOf(report, 'moment')).toEqual([{ kind: 'replace', file: 'components/DateCell.jsx', line: 2 }]);
  });

  it('keeps suggestions and short paths when run from another folder', () => {
    // Webpack module paths are relative to the project, not to where bundle-blame runs.
    const outside = runCli(ROOT, [join(dir, '.next', 'analyze', 'client-stats.json')]);
    expect(suggestionsOf(outside, 'react-icons')).toEqual(suggestionsOf(report, 'react-icons'));
    expect(suggestionsOf(outside, 'moment')).toEqual([{ kind: 'replace', file: 'components/DateCell.jsx', line: 2 }]);
  });

  it('shows raw entries and framework packages with --preset none --all', () => {
    const raw = runCli(dir, ['--preset', 'none', '--all']);
    expect(raw.preset).toBe('none');
    expect(raw.packages.map((p) => p.name)).toContain('next');
    expect(packageNamed(raw, 'moment').entries).toEqual(['app/dashboard/page']);
  });
});

// Runs after the webpack suite above: a Turbopack build replaces .next.
describe('Next.js demo built with Turbopack (the Next 16 default)', () => {
  let dir: string;
  let log: string;

  beforeAll(() => {
    // An analysis left from an earlier run would let the "no analysis" test pass on stale data.
    rmSync(join(demoDir('next-demo'), '.next', 'diagnostics'), { recursive: true, force: true });
    ({ dir, log } = buildDemoWithLog('next-demo', {
      command: 'npx next build',
      outputs: ['.next/turbopack'],
      env: { ANALYZE: 'true', NEXT_TELEMETRY_DISABLED: '1' },
    }));
  });

  it('builds anyway, and withBundleBlame says why there are no stats', () => {
    expect(log).toContain('bundle-blame: this build uses Turbopack');
    expect(log).not.toContain('webpack` config and no `turbopack` config');
  });

  it('without an analysis, tells the user to run next analyze or build with webpack', () => {
    const { status, stderr } = runCliFailure(dir);
    expect(status).toBe(1);
    expect(stderr).toContain('The last Next.js build used Turbopack');
    expect(stderr).toContain('next analyze -o');
    expect(stderr).toContain('ANALYZE=true next build --webpack');
  });

  describe('after next analyze -o', () => {
    let report: CliReport;

    beforeAll(() => {
      buildDemo('next-demo', {
        command: 'npx next analyze -o',
        outputs: ['.next/diagnostics/analyze/history/history.json'],
        env: { NEXT_TELEMETRY_DISABLED: '1' },
      });
      report = runCli(dir);
    });

    it('runs next analyze export itself and switches the Next.js preset on', () => {
      expect(report.input.replace(/\\/g, '/')).toBe('.next/diagnostics/analyze');
      expect(report).toMatchObject({
        format: 'Next.js analyzer (Turbopack)',
        bundler: 'turbopack',
        preset: 'next',
        entriesTitle: 'Pages',
      });
      expect(report.hiddenFramework).toContain('next');
    });

    it('measures gzip sizes from the files next build wrote, like webpack', () => {
      expect(report.sizeKind).toBe('gzip');
      expect(report.sizeWarning).toBeUndefined();
      const lodash = packageNamed(report, 'lodash');
      expect(lodash.size).toBeGreaterThan(LODASH_GZIP_RANGE[0]);
      expect(lodash.size).toBeLessThan(LODASH_GZIP_RANGE[1]);
      expect(runCli(dir, ['--raw']).sizeKind).toBe('output');
    });

    it('follows the chain from the page through server and client components', () => {
      expect(report.packages.map((p) => p.name).slice(0, 3)).toEqual(['react-icons', 'lodash', 'moment']);
      expect(packageNamed(report, 'moment')).toMatchObject({
        chainRoot: '/dashboard',
        chain: ['app/dashboard/page.jsx', 'components/DateCell.jsx', 'moment'],
        entries: ['/dashboard'],
      });
      expect(packageNamed(report, 'lodash')).toMatchObject({
        chainRoot: '/',
        chain: ['app/layout.jsx', 'components/Navbar.jsx', 'utils/helpers.js', 'lodash'],
        entries: ['/', '/dashboard'],
      });
    });

    it('suggests the same fixes as for the webpack build', () => {
      expect(suggestionsOf(report, 'react-icons')).toEqual([
        { kind: 'narrow-import', file: 'components/Navbar.jsx', line: 2 },
      ]);
      expect(suggestionsOf(report, 'lodash')).toEqual([{ kind: 'narrow-import', file: 'utils/helpers.js', line: 1 }]);
      expect(suggestionsOf(report, 'moment')).toEqual([{ kind: 'replace', file: 'components/DateCell.jsx', line: 2 }]);
    });
  });
});
