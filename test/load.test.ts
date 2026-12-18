import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { InputError } from '../src/core/errors.js';
import { createGraph } from '../src/core/graph.js';
import { loadInput } from '../src/load.js';
import { readFixture } from './helpers.js';

const dirs: string[] = [];
function project(files: Record<string, unknown>): string {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-blame-'));
  dirs.push(dir);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), typeof content === 'string' ? content : JSON.stringify(content));
  }
  return dir;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('loadInput', () => {
  it('finds a Next.js stats file first', async () => {
    const dir = project({
      '.next/analyze/client-stats.json': readFixture('webpack-next-stats.json'),
      'meta.json': readFixture('esbuild-meta.json'),
    });
    const loaded = await loadInput(undefined, dir);
    expect(loaded.adapter.name).toBe('webpack stats');
    expect(loaded.file).toBe(join(dir, '.next/analyze/client-stats.json'));
  });

  it('finds an esbuild metafile', async () => {
    const dir = project({ 'meta.json': readFixture('esbuild-meta.json') });
    expect((await loadInput(undefined, dir)).graph.bundler).toBe('esbuild');
  });

  it('finds the plugin graph', async () => {
    const dir = project({ 'bundle-blame.json': createGraph('vite', 'rendered', [], []) });
    expect((await loadInput(undefined, dir)).adapter.name).toBe('bundle-blame graph');
  });

  it('skips candidates in unknown formats', async () => {
    const dir = project({ 'stats.json': { someOtherTool: true }, 'dist/meta.json': readFixture('esbuild-meta.json') });
    expect((await loadInput(undefined, dir)).graph.bundler).toBe('esbuild');
  });

  it('detects the format of an explicit path regardless of its name', async () => {
    const dir = project({ 'whatever.json': readFixture('esbuild-meta.json') });
    expect((await loadInput('whatever.json', dir)).graph.bundler).toBe('esbuild');
  });

  it('explains how to get input when nothing is found', async () => {
    await expect(loadInput(undefined, project({}))).rejects.toThrow(/bundle-blame\/plugin/);
  });

  it('rejects unknown formats, missing files and invalid JSON', async () => {
    const dir = project({ 'x.json': { hello: 'world' }, 'bad.json': '{nope' });
    await expect(loadInput('x.json', dir)).rejects.toThrow(InputError);
    await expect(loadInput('missing.json', dir)).rejects.toThrow(/File not found/);
    await expect(loadInput('bad.json', dir)).rejects.toThrow(/not valid JSON/);
  });
});
