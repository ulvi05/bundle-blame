import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { explainMissingInput } from '../src/diagnose.js';
import { loadInput } from '../src/load.js';

const dirs: string[] = [];
function project(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'bundle-why-diag-'));
  dirs.push(dir);
  for (const [file, content] of Object.entries(files)) {
    mkdirSync(join(dir, file, '..'), { recursive: true });
    writeFileSync(join(dir, file), content);
  }
  return dir;
}

const pkg = (deps: Record<string, string>): string => JSON.stringify({ name: 'app', dependencies: deps });
const WRAPPED_NEXT_CONFIG = "import { withBundleWhy } from '@ulvidev/bundle-why/next';\nexport default withBundleWhy({});\n";

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('explainMissingInput', () => {
  it('says the last Next.js build used Turbopack', async () => {
    const dir = project({
      'package.json': pkg({ next: '^16.0.0' }),
      'next.config.mjs': WRAPPED_NEXT_CONFIG,
      '.next/turbopack': '',
    });
    const advice = await explainMissingInput(dir);
    expect(advice).toMatch(/last Next\.js build used Turbopack/);
    expect(advice).toContain('ANALYZE=true next build --webpack');
    // The config is already wrapped, so there is no need to ask for it again.
    expect(advice).not.toContain('Wrap the config');
    expect(advice).toContain('\nBuild with webpack and stats:');
  });

  it('asks to wrap next.config when withBundleWhy is missing', async () => {
    const dir = project({ 'package.json': pkg({ next: '^16.0.0' }), 'next.config.ts': 'export default {};\n' });
    const advice = await explainMissingInput(dir);
    expect(advice).toMatch(/client-stats\.json does not exist/);
    expect(advice).toContain('Wrap the config in next.config.ts with withBundleWhy()');
    expect(advice).toContain('Then build with webpack and stats:');
    expect(advice).not.toMatch(/Turbopack, which/);
  });

  it('asks a Vite project to add the plugin, unless it is there', async () => {
    const bare = project({ 'package.json': pkg({ vite: '^8.0.0' }), 'vite.config.ts': 'export default {};\n' });
    expect(await explainMissingInput(bare)).toContain('Add the plugin to vite.config.ts');

    const withPlugin = project({
      'package.json': pkg({ vite: '^8.0.0' }),
      'vite.config.js': "import { bundleWhy } from '@ulvidev/bundle-why/plugin';\nexport default { plugins: [bundleWhy()] };\n",
    });
    const advice = await explainMissingInput(withPlugin);
    expect(advice).toMatch(/Vite project, but bundle-why\.json does not exist/);
    expect(advice).not.toContain('Add the plugin');
  });

  it('recognises Rollup and esbuild projects', async () => {
    expect(await explainMissingInput(project({ 'package.json': pkg({ rollup: '^4.0.0' }) }))).toMatch(/Rollup project/);
    expect(await explainMissingInput(project({ 'package.json': pkg({ esbuild: '^0.25.0' }) }))).toContain(
      '--metafile=meta.json',
    );
  });

  it('returns null when the bundler cannot be told', async () => {
    expect(await explainMissingInput(project({ 'package.json': pkg({ react: '^19.0.0' }) }))).toBeNull();
  });
});

describe('loadInput without bundle data', () => {
  it('explains a Turbopack build instead of only listing file names', async () => {
    const dir = project({ 'package.json': pkg({ next: '^16.0.0' }), '.next/turbopack': '' });
    await expect(loadInput(undefined, dir)).rejects.toThrow(/No bundle data found[\s\S]*used Turbopack/);
  });
});
