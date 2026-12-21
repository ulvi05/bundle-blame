import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { graphAdapter } from '../../src/adapters/graph.js';
import { createGraph, type BundleGraph } from '../../src/core/graph.js';
import { gzipSize, measureOutputs } from '../../src/core/measure.js';
import { mod } from '../helpers.js';

const dir = mkdtempSync(join(tmpdir(), 'bundle-blame-measure-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

/** A file of `bytes` pseudo-random characters, so its gzip size is not trivial. */
function write(relative: string, bytes: number): Buffer {
  let text = '';
  let seed = bytes;
  while (text.length < bytes) {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    text += seed.toString(36);
  }
  const buffer = Buffer.from(text.slice(0, bytes));
  mkdirSync(join(dir, relative, '..'), { recursive: true });
  writeFileSync(join(dir, relative), buffer);
  return buffer;
}

const main = write('dist/main.js', 3000);
const runtime = write('dist/runtime.js', 500);

function graph(extra: Partial<BundleGraph> = {}): BundleGraph {
  return {
    ...createGraph(
      'webpack',
      'stat',
      [
        mod({ id: 'app', path: '/p/src/app.js', size: 1000 }),
        mod({ id: 'lodash', path: '/p/node_modules/lodash/lodash.js', size: 3000 }),
        mod({ id: 'unused', path: '/p/node_modules/x/x.js', size: 50 }),
      ],
      [],
      {
        outputs: [
          { file: 'main.js', modules: { app: 1000, lodash: 3000 } },
          { file: 'runtime.js', modules: {} },
        ],
        outputDir: 'dist',
      },
    ),
    ...extra,
  };
}

const options = { dataFile: join(dir, 'stats.json'), projectRoot: dir };

describe('measureOutputs', () => {
  it('shares each file out between its modules by their bundler size', () => {
    const { graph: measured, warning } = measureOutputs(graph(), options);
    expect(warning).toBeNull();
    expect(measured.sizeKind).toBe('gzip');
    const byId = new Map(measured.modules.map((m) => [m.id, m]));
    expect(byId.get('lodash')).toMatchObject({ outputSize: 2250, size: Math.round(gzipSize(main) * 0.75) });
    expect(byId.get('app')).toMatchObject({ outputSize: 750 });
    // In no output file: not shipped.
    expect(byId.get('unused')).toMatchObject({ size: 0, outputSize: 0 });
  });

  it('keeps files with no known module, such as the runtime, in the total', () => {
    const { graph: measured } = measureOutputs(graph(), options);
    const total = measured.modules.reduce((sum, m) => sum + (m.outputSize ?? 0), 0);
    expect(total).toBe(main.length + runtime.length);
    expect(measured.modules.find((m) => m.id === 'output:runtime.js')).toMatchObject({ path: '', outputSize: 500 });
  });

  it('finds the files next to the data file, or one folder up, when outputDir is wrong or missing', () => {
    const nested = { dataFile: join(dir, 'dist', 'analyze', 'stats.json'), projectRoot: '/nowhere' };
    expect(measureOutputs(graph({ outputDir: '/moved/away' }), nested).warning).toBeNull();
  });

  it('keeps the bundler sizes, and says why, when the files are not on disk', () => {
    const missing = graph({ outputs: [{ file: 'gone-123.js', modules: { app: 1 } }] });
    const { graph: kept, warning } = measureOutputs(missing, options);
    expect(kept).toBe(missing);
    expect(warning).toBe(
      'The output files are not on disk (looked for gone-123.js); rebuild, then run bundle-blame again, so sizes are webpack stat sizes, not gzip.',
    );
  });

  it("uses the bundler's compressed sizes, and says so, when the files are missing but it reports them", () => {
    const turbopack = createGraph(
      'turbopack',
      'output',
      [
        mod({ id: 'lodash', path: 'node_modules/lodash/lodash.js', size: 70_000, compressedSize: 25_000 }),
        mod({ id: 'server', path: 'app/page.jsx', size: 0 }),
      ],
      [],
      { outputs: [{ file: 'static/chunks/gone.js', modules: { lodash: 70_000 } }] },
    );
    const { graph: measured, warning } = measureOutputs(turbopack, options);
    expect(measured.sizeKind).toBe('compressed');
    expect(measured.modules.map((m) => [m.size, m.outputSize])).toEqual([
      [25_000, 70_000],
      [0, 0],
    ]);
    expect(warning).toBe(
      'The output files are not on disk (looked for static/chunks/gone.js), so sizes are compressed sizes, not gzip; run next build, then run bundle-blame again, for gzip sizes.',
    );
    expect(measureOutputs(measured, options)).toEqual({ graph: measured, warning: null });
  });

  it('keeps the bundler sizes when the data lists no output files (bundle-blame.json version 1)', () => {
    const v1 = graphAdapter.toGraph({ format: 'bundle-blame', version: 1, sizeKind: 'rendered', modules: [], entries: [] });
    const { warning } = measureOutputs(v1, options);
    expect(warning).toContain('does not list its output files');
    expect(warning).toContain('sizes are rendered sizes, not gzip');
  });
});
