import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { turbopackAdapter, turbopackToGraph, type TurbopackRecord } from '../../src/adapters/turbopack.js';
import { analyze } from '../../src/analyze.js';
import { InputError } from '../../src/core/errors.js';
import { parseJsonLines } from '../../src/next-analyze.js';
import { nextPreset } from '../../src/presets/next.js';

const records = parseJsonLines(
  readFileSync(fileURLToPath(new URL('../fixtures/turbopack-export.jsonl', import.meta.url)), 'utf8'),
) as TurbopackRecord[];

const CLIENT = (path: string) => `[project]/${path} [app-client] (ecmascript)`;
const LODASH = CLIENT('node_modules/lodash/lodash.js');

describe('turbopackToGraph', () => {
  const graph = turbopackToGraph(records);
  const get = (id: string) => graph.modules.find((m) => m.id === id)!;

  it('describes the bundle', () => {
    expect(graph).toMatchObject({ bundler: 'turbopack', sizeKind: 'output', outputDir: '.next' });
    expect(graph.entries.map((e) => e.name)).toEqual(['/', '/_not-found']);
  });

  it('names every layer of a file by its project path', () => {
    expect(get(LODASH)).toMatchObject({ name: 'node_modules/lodash/lodash.js', path: 'node_modules/lodash/lodash.js' });
    expect(get('[project]/components/Navbar.jsx [app-rsc] (client reference proxy)').name).toBe('components/Navbar.jsx');
  });

  it('builds importers from sync and async dependencies, not traced files', () => {
    expect(get(CLIENT('components/Navbar.jsx')).importers).toEqual([
      '[project]/components/Navbar.jsx [app-rsc] (client reference proxy)',
    ]);
    expect(get(CLIENT('components/Chart.jsx')).importers).toEqual([CLIENT('components/Navbar.jsx')]);
    expect(graph.modules.some((m) => m.path.includes('posts.json'))).toBe(false);
  });

  it('sizes client modules from their parts, counting a part shared by routes once', () => {
    expect(get(LODASH)).toMatchObject({ size: 70_000, compressedSize: 25_000 });
    expect(get(LODASH).entries.sort()).toEqual(['/', '/_not-found']);
    // The server layer never reaches the browser.
    expect(get('[project]/node_modules/lodash/lodash.js [app-ssr] (ecmascript)').size).toBe(0);
  });

  it('lists the client JavaScript files relative to the build folder, without CSS or server files', () => {
    expect(graph.outputs?.map((o) => o.file)).toEqual(['static/chunks/main.js', 'static/chunks/page.js', 'static/chunks/chart.js']);
    expect(graph.outputs?.[1]?.modules[LODASH]).toBe(70_000);
  });

  it('gives route entry modules the route', () => {
    expect(get(CLIENT('node_modules/next/dist/client/app-next-turbopack.js')).entries).toContain('/');
  });

  it('rejects other schema versions', () => {
    const other = [{ type: 'meta', schema_version: 2 }, ...records.slice(1)];
    expect(() => turbopackToGraph(other)).toThrow(InputError);
    expect(() => turbopackToGraph(other)).toThrow(/schema version 2/);
  });
});

describe('turbopackAdapter', () => {
  it('detects analyzer records', () => {
    expect(turbopackAdapter.detect(records)).toBe(true);
    expect(turbopackAdapter.detect([{ type: 'module' }])).toBe(false);
    expect(turbopackAdapter.detect({ type: 'meta', schema_version: 1 })).toBe(false);
  });

  it('gives page → component → package chains with the Next preset', () => {
    const report = analyze(turbopackAdapter.toGraph(records), { preset: nextPreset });
    const lodash = report.packages.find((p) => p.name === 'lodash')!;
    expect(lodash.chainRoot).toBe('/');
    expect(lodash.chain).toEqual(['app/layout.jsx', 'components/Navbar.jsx', 'utils/helpers.js', 'lodash']);
    expect(lodash.entries).toEqual(['/']);
    const moment = report.packages.find((p) => p.name === 'moment')!;
    expect(moment.chain).toEqual(['app/layout.jsx', 'components/Navbar.jsx', 'components/Chart.jsx', 'moment']);
  });
});
