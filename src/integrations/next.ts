import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/*
 * Structural types for the parts of Next.js and webpack this file touches,
 * so bundle-blame does not depend on either package.
 */

interface WebpackStatsLike {
  toJson(options: Record<string, unknown>): unknown;
}

interface WebpackCompilerLike {
  hooks: { done: { tap(name: string, callback: (stats: WebpackStatsLike) => void): void } };
}

interface WebpackConfigLike {
  plugins?: unknown[];
}

interface NextWebpackContext {
  isServer: boolean;
  dev: boolean;
  dir: string;
  config: { distDir?: string };
}

export interface NextConfigLike {
  webpack?: ((config: any, context: any) => any) | null;
  [key: string]: unknown;
}

export interface WithBundleBlameOptions {
  /** Write stats on this build. Default: `ANALYZE=true` or `BUNDLE_BLAME=true` in the environment. */
  enabled?: boolean;
  /** Output file, relative to the project. Default: `<distDir>/analyze/client-stats.json`. */
  outputFile?: string;
}

/**
 * The webpack stats fields bundle-blame needs, and nothing else, which keeps
 * the file small. `cachedModules` matters: Next restores most modules from its
 * build cache, and webpack would otherwise leave them out.
 */
export const STATS_OPTIONS = {
  all: false,
  ids: true, // module.chunks
  modules: true,
  nestedModules: true, // inner modules of concatenated modules
  reasons: true, // who imports whom: the import chain
  cachedModules: true,
  orphanModules: false,
  runtimeModules: false,
  chunks: true, // chunk.files: the output files bundle-blame measures
  outputPath: true, // the folder chunk.files are relative to
  chunkModules: false, // modules are already listed once at the top level
  entrypoints: true, // chunk → page mapping
  chunkGroups: true,
} as const;

export const TURBOPACK_WARNING = `bundle-blame: this build uses Turbopack, so withBundleBlame() writes no webpack stats.
bundle-blame: after the build, run next analyze -o (Next.js 16.4+), then bundle-blame; or build with webpack: ANALYZE=true next build --webpack`;

let turbopackWarned = false;

/** Next can load the config more than once per build; say it once. */
function warnTurbopackOnce(): void {
  if (turbopackWarned) return;
  turbopackWarned = true;
  console.warn(TURBOPACK_WARNING);
}

/**
 * Wraps a Next.js config so the client webpack build writes the stats file
 * bundle-blame reads. Has no effect unless enabled, and never on dev or server builds.
 * Under Turbopack it leaves the config unchanged and prints a warning.
 *
 * ```js
 * // next.config.mjs
 * import { withBundleBlame } from 'bundle-blame/next';
 * export default withBundleBlame({ reactStrictMode: true });
 * ```
 */
export function withBundleBlame<T extends NextConfigLike>(
  nextConfig: T = {} as T,
  options: WithBundleBlameOptions = {},
): T {
  const enabled =
    options.enabled ?? (process.env.ANALYZE === 'true' || process.env.BUNDLE_BLAME === 'true');
  if (!enabled) return nextConfig;

  // Next sets TURBOPACK ('auto' or '1') before it loads the config. Turbopack has no
  // webpack stats, and adding a webpack function would make Next 16 stop the build
  // with an error about a webpack config, so leave the config alone and say why.
  if (process.env.TURBOPACK) {
    warnTurbopackOnce();
    return nextConfig;
  }

  return {
    ...nextConfig,
    webpack(config: WebpackConfigLike, context: NextWebpackContext) {
      const result: WebpackConfigLike =
        typeof nextConfig.webpack === 'function' ? nextConfig.webpack(config, context) : config;
      if (context.isServer || context.dev) return result;

      const outFile = path.resolve(
        context.dir,
        options.outputFile ?? path.join(context.config.distDir ?? '.next', 'analyze', 'client-stats.json'),
      );
      (result.plugins ??= []).push({
        apply(compiler: WebpackCompilerLike) {
          compiler.hooks.done.tap('bundle-blame', (stats) => {
            mkdirSync(path.dirname(outFile), { recursive: true });
            writeFileSync(outFile, JSON.stringify(stats.toJson(STATS_OPTIONS)));
            console.log(`bundle-blame: stats written to ${path.relative(context.dir, outFile)}`);
          });
        },
      });
      return result;
    },
  };
}
