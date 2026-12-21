import { describe, expect, it } from 'vitest';
import { graphAdapter } from '../../src/adapters/graph.js';
import { analyze } from '../../src/analyze.js';
import {
  bundleBlame,
  collectGraph,
  type ModuleInfoLike,
  type OutputBundleLike,
  type PluginContextLike,
} from '../../src/integrations/rollup.js';

const root = '/proj';

const infos: ModuleInfoLike[] = [
  { id: '/proj/index.html', importers: [], dynamicImporters: [] },
  { id: '/proj/src/main.js', importers: ['/proj/index.html'], dynamicImporters: [] },
  { id: '/proj/src/utils/helpers.js', importers: ['/proj/src/main.js'], dynamicImporters: [] },
  { id: '/proj/node_modules/lodash/lodash.js', importers: ['/proj/src/utils/helpers.js'], dynamicImporters: [] },
  { id: '/proj/src/pages/admin.js', importers: [], dynamicImporters: ['/proj/src/main.js'] },
  { id: '/proj/node_modules/dayjs/dayjs.min.js', importers: ['/proj/src/pages/admin.js'], dynamicImporters: [] },
  { id: '\0vite/preload-helper.js', importers: ['/proj/src/main.js'], dynamicImporters: [] },
  { id: '/proj/node_modules/tree-shaken/index.js', importers: ['/proj/src/main.js'], dynamicImporters: [] },
];

const context: PluginContextLike = {
  getModuleIds: () => infos.map((i) => i.id),
  getModuleInfo: (id) => infos.find((i) => i.id === id) ?? null,
};

const bundle: OutputBundleLike = {
  'assets/index.js': {
    type: 'chunk',
    fileName: 'assets/index.js',
    name: 'index',
    isEntry: true,
    facadeModuleId: '/proj/index.html',
    imports: [],
    dynamicImports: ['assets/admin.js'],
    modules: {
      '/proj/src/main.js': { renderedLength: 400 },
      '/proj/src/utils/helpers.js': { renderedLength: 80 },
      '/proj/node_modules/lodash/lodash.js': { renderedLength: 540_000 },
      '\0vite/preload-helper.js': { renderedLength: 1200 },
    },
  },
  'assets/admin.js': {
    type: 'chunk',
    fileName: 'assets/admin.js',
    name: 'admin',
    isEntry: false,
    facadeModuleId: '/proj/src/pages/admin.js',
    imports: ['assets/index.js'],
    dynamicImports: [],
    modules: {
      '/proj/src/pages/admin.js': { renderedLength: 150 },
      '/proj/node_modules/dayjs/dayjs.min.js': { renderedLength: 7000 },
    },
  },
  'assets/index.css': { type: 'asset' },
};

describe('collectGraph', () => {
  const graph = collectGraph(context, bundle, { root, bundler: 'vite' });
  const get = (name: string) => graph.modules.find((m) => m.name === name)!;

  it('writes a valid bundle-blame graph', () => {
    expect(graph).toMatchObject({ format: 'bundle-blame', version: 2, bundler: 'vite', sizeKind: 'rendered' });
    expect(graphAdapter.detect(graph)).toBe(true);
    expect(graph.entries).toEqual([{ name: 'index.html', moduleId: '/proj/index.html' }]);
  });

  it('lists the JavaScript chunk files and their modules, relative to the output folder', () => {
    const withDir = collectGraph(context, bundle, { root, bundler: 'vite', outputDir: '/proj/dist' });
    expect(withDir.outputDir).toBe('dist');
    expect(withDir.outputs?.map((o) => o.file)).toEqual(['assets/index.js', 'assets/admin.js']);
    expect(withDir.outputs?.[1]?.modules).toEqual({
      '/proj/src/pages/admin.js': 150,
      '/proj/node_modules/dayjs/dayjs.min.js': 7000,
    });
    expect(graph.outputDir).toBeUndefined();
  });

  it('uses project-relative names and drops the virtual-module marker', () => {
    expect(get('src/utils/helpers.js').path).toBe('/proj/src/utils/helpers.js');
    expect(get('vite/preload-helper.js').path).toBe('');
  });

  it('merges static and dynamic importers', () => {
    expect(get('src/pages/admin.js').importers).toEqual(['/proj/src/main.js']);
  });

  it('takes sizes from rendered chunks; tree-shaken modules get 0', () => {
    expect(get('node_modules/lodash/lodash.js').size).toBe(540_000);
    expect(get('node_modules/tree-shaken/index.js').size).toBe(0);
  });

  it('assigns lazily loaded chunks to the entry that imports them', () => {
    expect(get('node_modules/dayjs/dayjs.min.js').entries).toEqual(['index.html']);
  });

  it('round-trips through JSON and the graph adapter into a report', () => {
    const report = analyze(graphAdapter.toGraph(JSON.parse(JSON.stringify(graph))));
    expect(report.packages.map((p) => p.name)).toEqual(['lodash', 'dayjs']);
    expect(report.packages[0]).toMatchObject({
      chainRoot: null,
      chain: ['index.html', 'src/main.js', 'src/utils/helpers.js', 'lodash'],
      entries: ['index.html'],
    });
  });
});

describe('bundleBlame plugin', () => {
  it('only runs on builds', () => {
    const plugin = bundleBlame();
    expect(plugin).toMatchObject({ name: 'bundle-blame', apply: 'build' });
  });
});

describe('graphAdapter', () => {
  it('rejects other versions', () => {
    expect(() => graphAdapter.toGraph({ format: 'bundle-blame', version: 99, modules: [] })).toThrow(/version 99/);
  });
});
