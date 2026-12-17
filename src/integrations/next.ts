import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/*
 * Structural types for the parts of Next.js and webpack this file touches,
 * so bundle-why does not depend on either package.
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

export interface WithBundleWhyOptions {
  /** Write stats on this build. Default: `ANALYZE=true` or `BUNDLE_WHY=true` in the environment. */
  enabled?: boolean;
  /** Output file, relative to the project. Default: `<distDir>/analyze/client-stats.json`. */
  outputFile?: string;
}

/**
 * The webpack stats fields bundle-why needs, and nothing else, which keeps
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
  chunks: true,
  chunkModules: false, // modules are already listed once at the top level
  entrypoints: true, // chunk → page mapping
  chunkGroups: true,
} as const;

/**
 * Wraps a Next.js config so the client webpack build writes the stats file
 * bundle-why reads. Has no effect unless enabled, and never on dev or server builds.
 *
 * ```js
 * // next.config.mjs
 * import { withBundleWhy } from 'bundle-why/next';
 * export default withBundleWhy({ reactStrictMode: true });
 * ```
 */
export function withBundleWhy<T extends NextConfigLike>(
  nextConfig: T = {} as T,
  options: WithBundleWhyOptions = {},
): T {
  const enabled =
    options.enabled ?? (process.env.ANALYZE === 'true' || process.env.BUNDLE_WHY === 'true');
  if (!enabled) return nextConfig;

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
          compiler.hooks.done.tap('bundle-why', (stats) => {
            mkdirSync(path.dirname(outFile), { recursive: true });
            writeFileSync(outFile, JSON.stringify(stats.toJson(STATS_OPTIONS)));
            console.log(`bundle-why: stats written to ${path.relative(context.dir, outFile)}`);
          });
        },
      });
      return result;
    },
  };
}
