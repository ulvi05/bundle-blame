import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import {
  createGraph,
  isJavaScriptFile,
  type BundleGraph,
  type GraphEntry,
  type GraphModule,
  type GraphOutput,
} from '../core/graph.js';

/*
 * Structural types for the Rollup/Vite plugin API this file uses, so
 * bundle-blame does not depend on rollup, vite or rolldown. Hooks use method
 * syntax, which keeps the plugin assignable to each bundler's Plugin type.
 */

export interface ModuleInfoLike {
  id: string;
  importers: readonly string[];
  dynamicImporters: readonly string[];
}

export interface PluginContextLike {
  getModuleIds(): Iterable<string>;
  getModuleInfo(id: string): ModuleInfoLike | null;
}

export interface OutputChunkLike {
  type: 'chunk';
  fileName: string;
  name: string;
  isEntry: boolean;
  facadeModuleId: string | null;
  imports: readonly string[];
  dynamicImports: readonly string[];
  modules: Record<string, { renderedLength: number }>;
}

export interface OutputAssetLike {
  type: 'asset';
}

export type OutputBundleLike = Record<string, OutputChunkLike | OutputAssetLike>;

export interface BundleBlameOptions {
  /** Where to write the graph, relative to the project root. Default: `bundle-blame.json`. */
  fileName?: string;
  /** Also write the graph for Vite SSR builds (it would overwrite the client one). */
  includeSsr?: boolean;
}

export interface BundleBlamePlugin {
  name: string;
  apply: 'build';
  configResolved(config: { root: string; build?: { ssr?: unknown } }): void;
  writeBundle(this: PluginContextLike, outputOptions: { dir?: string; file?: string }, bundle: OutputBundleLike): void;
}

export interface CollectOptions {
  /** Project root; module names are shown relative to it. */
  root: string;
  bundler: string;
  /** Folder the chunk files were written to, absolute or relative to `root`. */
  outputDir?: string;
}

function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}

/**
 * File path of a module id, or '' for virtual modules. Drops the `\0` marker and
 * the query, so `\0/abs/node_modules/x/index.js?commonjs-proxy` keeps its path.
 */
function moduleFilePath(id: string): string {
  const file = toPosix(id.replace(/^\0/, '').replace(/\?.*$/, ''));
  return path.isAbsolute(file) || /^[a-z]:\//i.test(file) ? file : '';
}

function displayName(id: string, root: string): string {
  const file = moduleFilePath(id);
  if (!file || !path.isAbsolute(file)) return id.replace(/^\0/, '');
  return toPosix(path.relative(root, file));
}

function isChunk(output: OutputChunkLike | OutputAssetLike): output is OutputChunkLike {
  return output.type === 'chunk';
}

/** Builds the BundleGraph from Rollup's module graph and the generated bundle. */
export function collectGraph(
  context: PluginContextLike,
  bundle: OutputBundleLike,
  { root, bundler, outputDir }: CollectOptions,
): BundleGraph {
  const chunks = Object.values(bundle).filter(isChunk);

  // Sizes and chunk membership come from the output: modules dropped by tree-shaking are in no chunk.
  const sizes = new Map<string, number>();
  const chunksOfModule = new Map<string, string[]>();
  for (const chunk of chunks) {
    for (const [id, rendered] of Object.entries(chunk.modules)) {
      sizes.set(id, (sizes.get(id) ?? 0) + rendered.renderedLength);
      const list = chunksOfModule.get(id) ?? [];
      list.push(chunk.fileName);
      chunksOfModule.set(id, list);
    }
  }

  // An entry ships its own chunk plus every chunk it imports, statically or lazily.
  const chunkByFile = new Map(chunks.map((c) => [c.fileName, c]));
  const entriesOfChunk = new Map<string, string[]>();
  const entries: GraphEntry[] = [];
  for (const chunk of chunks) {
    if (!chunk.isEntry) continue;
    const name = chunk.facadeModuleId ? displayName(chunk.facadeModuleId, root) : chunk.name;
    entries.push({ name, moduleId: chunk.facadeModuleId });

    const seen = new Set([chunk.fileName]);
    const stack = [chunk.fileName];
    while (stack.length > 0) {
      const file = stack.pop()!;
      const list = entriesOfChunk.get(file) ?? [];
      list.push(name);
      entriesOfChunk.set(file, list);
      const current = chunkByFile.get(file);
      for (const next of [...(current?.imports ?? []), ...(current?.dynamicImports ?? [])]) {
        if (chunkByFile.has(next) && !seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
  }

  const modules: GraphModule[] = [];
  for (const id of context.getModuleIds()) {
    const info = context.getModuleInfo(id);
    if (!info) continue;
    const moduleEntries = new Set<string>();
    for (const file of chunksOfModule.get(id) ?? []) {
      for (const entry of entriesOfChunk.get(file) ?? []) moduleEntries.add(entry);
    }
    modules.push({
      id,
      name: displayName(id, root),
      path: moduleFilePath(id),
      size: sizes.get(id) ?? 0,
      importers: [...new Set([...info.importers, ...info.dynamicImporters])],
      entries: [...moduleEntries],
    });
  }

  // Chunk file names are relative to the output folder; bundle-blame.json lives in `root`.
  const outputs: GraphOutput[] = chunks
    .filter((c) => isJavaScriptFile(c.fileName))
    .map((c) => ({
      file: c.fileName,
      modules: Object.fromEntries(Object.entries(c.modules).map(([id, m]) => [id, m.renderedLength])),
    }));
  const dir = outputDir === undefined ? undefined : toPosix(path.relative(root, path.resolve(root, outputDir))) || '.';
  return createGraph(bundler, 'rendered', modules, entries, { outputs, outputDir: dir });
}

/**
 * Vite and Rollup plugin that writes the module graph bundle-blame reads.
 * The file goes to the project root, not the output directory, so it is never deployed.
 *
 * ```js
 * // vite.config.js
 * import { bundleBlame } from 'bundle-blame/plugin';
 * export default { plugins: [bundleBlame()] };
 * ```
 */
export function bundleBlame(options: BundleBlameOptions = {}): BundleBlamePlugin {
  let root = process.cwd();
  let bundler = 'rollup';
  let skip = false;

  return {
    name: 'bundle-blame',
    apply: 'build',
    // Only Vite calls this hook.
    configResolved(config) {
      root = config.root;
      bundler = 'vite';
      skip = Boolean(config.build?.ssr) && !options.includeSsr;
    },
    writeBundle(outputOptions, bundle) {
      if (skip) return;
      // `file` is used instead of `dir` for single-file Rollup builds.
      const outputDir = outputOptions.dir ?? (outputOptions.file ? path.dirname(outputOptions.file) : undefined);
      const graph = collectGraph(this, bundle, { root, bundler, outputDir });
      const file = path.resolve(root, options.fileName ?? 'bundle-blame.json');
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(graph));
      console.log(`bundle-blame: module graph written to ${toPosix(path.relative(root, file))}`);
    },
  };
}
