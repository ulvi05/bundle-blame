import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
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

  it('reads a saved next analyze export (JSON Lines)', async () => {
    const jsonl = readFileSync(fileURLToPath(new URL('./fixtures/turbopack-export.jsonl', import.meta.url)), 'utf8');
    const dir = project({ 'analysis.jsonl': `a notice on stdout\n${jsonl}` });
    const loaded = await loadInput('analysis.jsonl', dir);
    expect(loaded.adapter.name).toBe('Next.js analyzer (Turbopack)');
    expect(loaded.graph.bundler).toBe('turbopack');
  });

  it('rejects a folder that holds no Next.js analysis', async () => {
    const dir = project({ 'out/x.txt': '' });
    await expect(loadInput('out', dir)).rejects.toThrow(/is a folder/);
  });

  it('runs next analyze export only with a Next.js that has it', async () => {
    const dir = project({
      'package.json': { name: 'app', dependencies: { next: '16.2.0' } },
      'node_modules/next/package.json': { name: 'next', version: '16.2.0' },
      'node_modules/next/dist/bin/next': '',
      '.next/diagnostics/analyze/history/history.json': '[]',
    });
    await expect(loadInput(undefined, dir)).rejects.toThrow(/Next.js 16.2.0 cannot export it: that needs Next.js 16.4/);
  });

  it('explains a Next.js analysis without Next.js installed', async () => {
    const dir = project({ 'package.json': { name: 'app' }, '.next/diagnostics/analyze/history/history.json': '[]' });
    await expect(loadInput('.', dir)).rejects.toThrow(/Next.js is not installed/);
  });

  it('rejects unknown formats, missing files and invalid JSON', async () => {
    const dir = project({ 'x.json': { hello: 'world' }, 'bad.json': '{nope' });
    await expect(loadInput('x.json', dir)).rejects.toThrow(InputError);
    await expect(loadInput('missing.json', dir)).rejects.toThrow(/File not found/);
    await expect(loadInput('bad.json', dir)).rejects.toThrow(/not valid JSON/);
  });
});
