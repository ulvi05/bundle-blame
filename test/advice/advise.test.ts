import { describe, expect, it } from 'vitest';
import { analyze } from '../../src/analyze.js';
import { advise } from '../../src/advice/advise.js';
import { createGraph } from '../../src/core/graph.js';
import { parseRules } from '../../src/rules/index.js';
import type { SourceScan } from '../../src/scan/files.js';
import { mod } from '../helpers.js';

const ROOT = '/proj';

/** main.js → components/DateCell.js → moment (node_modules), plus main → utils/index.js → chart-lib. */
const graph = createGraph(
  'webpack',
  'stat',
  [
    mod({ id: 'main', name: 'main.js', path: `${ROOT}/src/main.js`, size: 0, entries: ['main'] }),
    mod({
      id: 'cell',
      name: 'components/DateCell.js',
      path: `${ROOT}/src/components/DateCell.js`,
      size: 0,
      importers: ['main'],
      entries: ['main'],
    }),
    mod({
      id: 'moment',
      name: 'moment',
      path: `${ROOT}/node_modules/moment/moment.js`,
      size: 1000,
      importers: ['cell'],
      entries: ['main'],
    }),
    mod({
      id: 'barrel',
      name: 'utils/index.js',
      path: `${ROOT}/src/utils/index.js`,
      size: 0,
      importers: ['main'],
      entries: ['main'],
    }),
    mod({
      id: 'chart',
      name: 'chart-lib',
      path: `${ROOT}/node_modules/chart-lib/index.js`,
      size: 500,
      importers: ['barrel'],
      entries: ['main'],
    }),
    mod({
      id: 'icons',
      name: 'react-icons',
      path: `${ROOT}/node_modules/react-icons/fa/index.js`,
      size: 2000,
      importers: ['main'],
      entries: ['main'],
    }),
  ],
  [{ name: 'main', moduleId: 'main' }],
);

const scans: SourceScan[] = [
  {
    file: `${ROOT}/src/main.js`,
    moduleName: 'main.js',
    imports: [{ specifier: 'react-icons/fa', kind: 'namespace', line: 1 }],
    reexports: 0,
    firstReexportLine: null,
  },
  {
    file: `${ROOT}/src/components/DateCell.js`,
    moduleName: 'components/DateCell.js',
    imports: [{ specifier: 'moment', kind: 'default', line: 3 }],
    reexports: 0,
    firstReexportLine: null,
  },
  {
    file: `${ROOT}/src/utils/index.js`,
    moduleName: 'utils/index.js',
    imports: [
      { specifier: './a', kind: 'reexport', line: 2 },
      { specifier: './b', kind: 'reexport', line: 3 },
      { specifier: './c', kind: 'reexport', line: 4 },
    ],
    reexports: 3,
    firstReexportLine: 2,
  },
];

const rules = parseRules([
  { package: 'moment', kind: 'replace', alternative: 'dayjs', savingRatio: 0.8 },
  { package: 'react-icons', kind: 'narrow-import', alternative: 'named imports', savingRatio: 0.9 },
]);

describe('advise', () => {
  const report = advise(analyze(graph), scans, { root: ROOT, rules });
  const pkg = (name: string) => report.packages.find((p) => p.name === name)!;

  it('suggests replacing a package from a rule, with the first import location', () => {
    expect(pkg('moment').suggestions).toEqual([
      expect.objectContaining({
        kind: 'replace',
        savingRatio: 0.8,
        savingBytes: 800,
        file: 'src/components/DateCell.js',
        line: 3,
      }),
    ]);
    expect(pkg('moment').suggestions[0]!.message).toContain('Replace moment with dayjs.');
  });

  it('applies a narrow-import rule to a namespace import', () => {
    expect(pkg('react-icons').suggestions).toEqual([
      expect.objectContaining({ kind: 'narrow-import', file: 'src/main.js', line: 1 }),
    ]);
  });

  it('flags a barrel file on the packages whose import chain goes through it', () => {
    expect(pkg('chart-lib').suggestions).toEqual([
      expect.objectContaining({
        kind: 'barrel',
        file: 'src/utils/index.js',
        line: 2,
      }),
    ]);
    expect(pkg('chart-lib').suggestions[0]!.message).toContain('re-exports 3 modules');
  });

  it('gives a package with no rule a namespace-import hint only when it uses one', () => {
    const noRule = advise(
      analyze(graph),
      [
        {
          file: `${ROOT}/src/main.js`,
          moduleName: 'main.js',
          imports: [{ specifier: 'chart-lib', kind: 'namespace', line: 9 }],
          reexports: 0,
          firstReexportLine: null,
        },
      ],
      { root: ROOT, rules: [] },
    );
    expect(noRule.packages.find((p) => p.name === 'chart-lib')!.suggestions).toEqual([
      expect.objectContaining({ kind: 'namespace-import', file: 'src/main.js', line: 9 }),
    ]);
    expect(noRule.packages.find((p) => p.name === 'moment')!.suggestions).toEqual([]);
  });

  it('does not change the packages themselves', () => {
    const withoutSuggestions = ({ suggestions: _s, ...rest }: (typeof report.packages)[number]) => rest;
    expect(report.packages.map(withoutSuggestions)).toEqual(analyze(graph).packages.map(withoutSuggestions));
  });
});
