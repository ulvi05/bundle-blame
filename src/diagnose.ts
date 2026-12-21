import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { hasDependency, readNearestPackageJson } from './core/package-json.js';
import { NEXT_ANALYZE } from './next-analyze.js';

const NEXT_CONFIGS = ['next.config.ts', 'next.config.mjs', 'next.config.js', 'next.config.mts', 'next.config.cjs'];
const VITE_CONFIGS = ['vite.config.ts', 'vite.config.mjs', 'vite.config.js', 'vite.config.mts', 'vite.config.cjs'];
const ROLLUP_CONFIGS = ['rollup.config.ts', 'rollup.config.mjs', 'rollup.config.js', 'rollup.config.cjs'];

/** Next.js writes this empty file at the start of every Turbopack build; webpack builds do not. */
export const TURBOPACK_MARKER = join('.next', 'turbopack');

export const NEXT_BUILD_WITH_STATS = `  ANALYZE=true next build --webpack           # macOS / Linux
  $env:ANALYZE="true"; next build --webpack   # Windows PowerShell`;

function firstExisting(dir: string, names: readonly string[]): string | null {
  return names.find((name) => existsSync(join(dir, name))) ?? null;
}

/** True when `file` in `dir` exists and contains `text`. Unreadable files count as not containing it. */
function mentions(dir: string, file: string | null, text: string): boolean {
  if (!file) return false;
  try {
    return readFileSync(join(dir, file), 'utf8').includes(text);
  } catch {
    return false;
  }
}

function nextAdvice(cwd: string): string {
  const config = firstExisting(cwd, NEXT_CONFIGS);
  const lines: string[] = [];
  const turbopack = existsSync(join(cwd, TURBOPACK_MARKER));

  if (turbopack) {
    lines.push(
      'The last Next.js build used Turbopack, but there is no analysis of it.',
      'bundle-blame reads Turbopack builds through the Next.js analyzer (Next.js 16.4 or later):',
      '',
      NEXT_ANALYZE,
      '',
      'Or use webpack instead.',
    );
  } else {
    lines.push('This is a Next.js project, but .next/analyze/client-stats.json does not exist.');
  }

  const wrapped = mentions(cwd, config, 'withBundleBlame');
  if (!wrapped) {
    lines.push(
      '',
      `Wrap the config in ${config ?? 'next.config.mjs'} with withBundleBlame():`,
      '',
      "  import { withBundleBlame } from 'bundle-blame/next';",
      '  export default withBundleBlame({ /* your config */ });',
    );
  }
  lines.push('', `${wrapped ? 'Build' : 'Then build'} with webpack and stats:`, '', NEXT_BUILD_WITH_STATS);
  if (!turbopack) lines.push('', `With Turbopack (Next.js 16.4 or later), run instead:`, '', NEXT_ANALYZE);
  return lines.join('\n');
}

function pluginAdvice(cwd: string, tool: 'Vite' | 'Rollup', configs: readonly string[]): string {
  const config = firstExisting(cwd, configs);
  const fallback = tool === 'Vite' ? 'vite.config.js' : 'rollup.config.js';
  const lines = [`This is a ${tool} project, but bundle-blame.json does not exist.`];
  const hasPlugin = mentions(cwd, config, 'bundleBlame');
  if (!hasPlugin) {
    lines.push(
      '',
      `Add the plugin to ${config ?? fallback}:`,
      '',
      "  import { bundleBlame } from 'bundle-blame/plugin';",
      '  export default { plugins: [bundleBlame()] };',
    );
  }
  lines.push('', `${hasPlugin ? 'Build' : 'Then build'} the project: the plugin writes bundle-blame.json on every build.`);
  return lines.join('\n');
}

const ESBUILD_ADVICE = `This project uses esbuild, but no metafile was found.

Build with a metafile:

  esbuild src/main.js --bundle --outdir=dist --metafile=meta.json

With the JavaScript API, pass metafile: true and save result.metafile as meta.json.`;

/**
 * Explains, for the project in `cwd`, why no bundle data was found and how to
 * produce it: a Turbopack build without an analysis, a missing withBundleBlame() or bundleBlame(), or
 * a missing esbuild metafile. Returns null when the bundler cannot be told.
 */
export async function explainMissingInput(cwd: string): Promise<string | null> {
  const pkg = await readNearestPackageJson(cwd);

  if (hasDependency(pkg, 'next') || firstExisting(cwd, NEXT_CONFIGS) || existsSync(join(cwd, '.next'))) {
    return nextAdvice(cwd);
  }
  if (hasDependency(pkg, 'vite') || firstExisting(cwd, VITE_CONFIGS)) {
    return pluginAdvice(cwd, 'Vite', VITE_CONFIGS);
  }
  if (hasDependency(pkg, 'rollup') || firstExisting(cwd, ROLLUP_CONFIGS)) {
    return pluginAdvice(cwd, 'Rollup', ROLLUP_CONFIGS);
  }
  if (hasDependency(pkg, 'esbuild')) return ESBUILD_ADVICE;
  return null;
}
