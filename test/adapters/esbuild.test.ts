import { describe, expect, it } from 'vitest';
import { esbuildAdapter, esbuildToGraph, type Metafile } from '../../src/adapters/esbuild.js';
import { analyze } from '../../src/analyze.js';
import { InputError } from '../../src/core/errors.js';
import { readFixture } from '../helpers.js';

const meta = readFixture<Metafile>('esbuild-meta.json');

describe('esbuildToGraph', () => {
  const graph = esbuildToGraph(meta);
  const get = (id: string) => graph.modules.find((m) => m.id === id)!;

  it('describes the bundle', () => {
    expect(graph).toMatchObject({ bundler: 'esbuild', sizeKind: 'output' });
    expect(graph.entries).toEqual([
      { name: 'src/main.js', moduleId: 'src/main.js' },
      { name: 'src/pages/admin.js', moduleId: 'src/pages/admin.js' },
    ]);
  });

  it('builds importers from input imports, skipping externals', () => {
    expect(get('node_modules/lodash/lodash.js').importers).toEqual(['src/utils/helpers.js']);
    expect(get('src/pages/admin.js').importers).toEqual(['src/main.js']);
    expect(graph.modules.some((m) => m.id === 'node:fs')).toBe(false);
  });

  it('takes sizes from bytesInOutput and ignores source maps', () => {
    expect(get('node_modules/moment/moment.js').size).toBe(60_000);
    expect(get('node_modules/unused/index.js').size).toBe(0);
  });

  it('lists the JavaScript output files with bytesInOutput per input, not source maps', () => {
    expect(graph.outputs?.map((o) => o.file)).toEqual(['dist/main.js', 'dist/chunk-A.js', 'dist/admin-B.js']);
    expect(graph.outputs?.[0]?.modules['src/main.js']).toBe(meta.outputs['dist/main.js']!.inputs!['src/main.js']!.bytesInOutput);
    expect(graph.outputDir).toBeUndefined();
  });

  it('assigns modules to every entry whose outputs (static or lazy) include them', () => {
    expect(get('node_modules/lodash/lodash.js').entries.sort()).toEqual(['src/main.js', 'src/pages/admin.js']);
    expect(get('src/components/Navbar.js').entries).toEqual(['src/main.js']);
  });
});

describe('analyze on an esbuild graph', () => {
  const report = analyze(esbuildToGraph(meta));
  const byName = Object.fromEntries(report.packages.map((p) => [p.name, p]));

  it('ranks packages and skips tree-shaken ones', () => {
    expect(report.packages.map((p) => p.name)).toEqual(['lodash', 'moment', 'dayjs']);
    expect(report.totalSize).toBe(137_800);
  });

  it('starts chains at the entry module without repeating it as the root', () => {
    expect(byName['lodash']).toMatchObject({
      chainRoot: null,
      chain: ['src/main.js', 'src/components/Navbar.js', 'src/utils/helpers.js', 'lodash'],
    });
    expect(byName['dayjs']!.chain).toEqual(['src/main.js', 'src/pages/admin.js', 'dayjs']);
  });
});

describe('esbuildAdapter', () => {
  it('detects metafiles', () => {
    expect(esbuildAdapter.detect(meta)).toBe(true);
    expect(esbuildAdapter.detect({ modules: [] })).toBe(false);
  });

  it('rejects a metafile without outputs', () => {
    expect(() => esbuildAdapter.toGraph({ inputs: {}, outputs: {} })).toThrow(InputError);
  });
});
