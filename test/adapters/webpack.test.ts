import { describe, expect, it } from 'vitest';
import {
  cleanModuleName,
  pickCompilation,
  resourcePath,
  webpackAdapter,
  webpackToGraph,
  type WebpackStats,
} from '../../src/adapters/webpack.js';
import { InputError } from '../../src/core/errors.js';
import { readFixture } from '../helpers.js';

const stats = readFixture<WebpackStats>('webpack-next-stats.json');

describe('resourcePath', () => {
  it('strips loaders, query and layer', () => {
    expect(resourcePath('/n/next-swc-loader.js??ruleSet[1]!/proj/a.tsx?x=1|app-pages-browser')).toBe('/proj/a.tsx');
  });

  it('strips the module-type prefix of webpack ≥5.9x identifiers', () => {
    expect(resourcePath('javascript/esm|C:\\proj\\node_modules\\@swc\\helpers\\x.js|pages-dir-browser')).toBe(
      'C:/proj/node_modules/@swc/helpers/x.js',
    );
    expect(resourcePath('javascript/auto|/n/loader.js!/proj/node_modules/moment/moment.js|app-pages-browser')).toBe(
      '/proj/node_modules/moment/moment.js',
    );
  });

  it('returns empty for a bare loader request', () => {
    expect(resourcePath('next-flight-client-entry-loader?modules=x!')).toBe('');
  });
});

describe('cleanModuleName', () => {
  it('removes layer prefix, ./ and the concatenation suffix', () => {
    expect(cleanModuleName('(app-pages-browser)/./components/Navbar.tsx + 3 modules')).toBe('components/Navbar.tsx');
  });
});

describe('pickCompilation', () => {
  it('picks the client compilation from multi-compiler stats', () => {
    const multi: WebpackStats = {
      children: [
        { name: 'server', modules: [{ identifier: 's' }] },
        { name: 'client', modules: [{ identifier: 'c' }] },
      ],
    };
    expect(pickCompilation(multi).name).toBe('client');
  });

  it('throws when there are no modules at all', () => {
    expect(() => pickCompilation({})).toThrow(InputError);
  });
});

describe('webpackToGraph', () => {
  const graph = webpackToGraph(stats);
  const byName = (name: string) => graph.modules.find((m) => m.name === name)!;

  it('describes the bundle', () => {
    expect(graph).toMatchObject({ format: 'bundle-blame', bundler: 'webpack', sizeKind: 'stat' });
    expect(graph.entries.map((e) => e.name)).toContain('app/(admin)/dashboard/page');
  });

  it('skips runtime modules', () => {
    expect(graph.modules.some((m) => m.name.startsWith('webpack/runtime'))).toBe(false);
  });

  it('gives concatenation wrappers no size and their inner modules the wrapper as importer', () => {
    const wrapper = graph.modules.find((m) => m.id.endsWith('|5f3a9c'))!;
    expect(wrapper.size).toBe(0);
    expect(byName('utils/helpers.ts').importers).toEqual([wrapper.id]);
    expect(byName('utils/helpers.ts').size).toBe(1000);
  });

  it('prefers the resolved (inner) module as importer and drops self references', () => {
    const lodash = graph.modules.find((m) => m.path.endsWith('lodash/lodash.js'))!;
    expect(lodash.importers).toEqual([byName('utils/helpers.ts').id]);
    const moment = graph.modules.find((m) => m.path.endsWith('moment/moment.js'))!;
    expect(moment.importers).toEqual([byName('components/DateCell.tsx').id]);
  });

  it('maps chunks to entries and zeroes modules that were not emitted', () => {
    expect(byName('components/DateCell.tsx').entries).toEqual(['app/(admin)/dashboard/page']);
    expect(byName('utils/helpers.ts').entries.sort()).toEqual(['app/(admin)/dashboard/page', 'app/page']);
    expect(byName('node_modules/unused-pkg/index.js').size).toBe(0);
  });

  it('lists every JavaScript chunk file with the stat size of its modules', () => {
    const graph = webpackToGraph({
      outputPath: '/app/.next',
      modules: [
        { identifier: '/app/page.js', name: './page.js', size: 100, chunks: [1], reasons: [] },
        {
          identifier: '/app/node_modules/lodash/lodash.js',
          name: './node_modules/lodash/lodash.js',
          size: 900,
          chunks: [1, 2],
          reasons: [{ moduleIdentifier: '/app/page.js' }],
        },
      ],
      chunks: [
        { id: 1, files: ['static/chunks/page.js', 'static/css/page.css'] },
        { id: 2, files: ['static/chunks/shared.js', 'static/chunks/shared.js.map'] },
        { id: 3, files: ['static/chunks/webpack.js'] },
      ],
    });
    expect(graph.outputDir).toBe('/app/.next');
    expect(graph.outputs).toEqual([
      { file: 'static/chunks/page.js', modules: { '/app/page.js': 100, '/app/node_modules/lodash/lodash.js': 900 } },
      { file: 'static/chunks/shared.js', modules: { '/app/node_modules/lodash/lodash.js': 900 } },
      // The runtime chunk has no modules in the stats, but its file still ships.
      { file: 'static/chunks/webpack.js', modules: {} },
    ]);
  });

  it('fails clearly when stats lack reasons', () => {
    const noReasons: WebpackStats = { modules: [{ identifier: '/p/node_modules/a/i.js', size: 1, chunks: [1] }] };
    expect(() => webpackToGraph(noReasons)).toThrow(/reasons/);
  });
});

describe('webpackAdapter.detect', () => {
  it('recognises webpack stats but not an esbuild metafile', () => {
    expect(webpackAdapter.detect(stats)).toBe(true);
    expect(webpackAdapter.detect({ children: [] })).toBe(true);
    expect(webpackAdapter.detect({ inputs: {}, outputs: {} })).toBe(false);
    expect(webpackAdapter.detect([])).toBe(false);
  });
});
