/**
 * Bundler-independent module graph.
 *
 * Every adapter converts its bundler's output into this shape, and the
 * Vite/Rollup plugin writes it to disk as-is (`bundle-blame.json`). The rest of
 * bundle-blame (chains, analysis, report) only ever sees this format.
 */

export const GRAPH_FORMAT = 'bundle-blame';
/** Version 2 added `outputs` and `outputDir`; version 1 files are still read. */
export const GRAPH_VERSION = 2;

/** What `GraphModule.size` measures; it differs per bundler. */
export type SizeKind =
  /** webpack: module source after loaders, before minification. */
  | 'stat'
  /** Rollup/Vite: code left after tree-shaking, before minification. */
  | 'rendered'
  /** esbuild: bytes the module occupies in the final output files. */
  | 'output'
  /**
   * Any bundler, after `measureOutputs()`: gzip size of the output files on disk,
   * shared out between their modules. The same for every bundler.
   */
  | 'gzip'
  /**
   * Turbopack, when the output files are not on disk: its own compressed size of each
   * module. Each module is compressed on its own, so this is a little above gzip.
   */
  | 'compressed';

export interface GraphModule {
  /** Unique id within the graph. */
  id: string;
  /** Short display name, e.g. `components/Navbar.tsx`. */
  name: string;
  /** File path used to detect the npm package; '' for virtual modules. */
  path: string;
  /** Bytes the module adds to the bundle; 0 if tree-shaken, not emitted or a container. */
  size: number;
  /** Ids of the modules that import this one, statically or dynamically. */
  importers: string[];
  /** Names of the entries whose output includes this module. */
  entries: string[];
  /**
   * Bytes in the output files on disk (minified when the build minifies); set by
   * `measureOutputs()`. With size kind `compressed`, the module's bytes in the output files.
   */
  outputSize?: number;
  /**
   * The bundler's own compressed size of the module, when it reports one (Turbopack).
   * Used by `measureOutputs()` when the output files are not on disk.
   */
  compressedSize?: number;
}

/** One JavaScript file the build wrote, and the modules in it. */
export interface GraphOutput {
  /** Path of the file; a relative path is relative to `BundleGraph.outputDir`. */
  file: string;
  /**
   * Module id → its share of the file, in the graph's own size kind. Only the
   * ratios matter: the file's real size is shared out in these proportions.
   */
  modules: Record<string, number>;
}

export interface GraphEntry {
  name: string;
  /** Module the entry starts from, when the bundler reports it. */
  moduleId: string | null;
}

export interface BundleGraph {
  format: typeof GRAPH_FORMAT;
  version: typeof GRAPH_VERSION;
  /** e.g. `webpack`, `esbuild`, `vite`, `rollup`. */
  bundler: string;
  sizeKind: SizeKind;
  modules: GraphModule[];
  entries: GraphEntry[];
  /** The JavaScript files the build wrote; lets `measureOutputs()` read their real size. */
  outputs?: GraphOutput[];
  /**
   * Folder the output paths are relative to, when the bundler reports it. A relative
   * folder is relative to the bundle data file.
   */
  outputDir?: string;
}

export interface GraphExtras {
  outputs?: GraphOutput[];
  outputDir?: string;
}

export function createGraph(
  bundler: string,
  sizeKind: SizeKind,
  modules: GraphModule[],
  entries: GraphEntry[],
  extras: GraphExtras = {},
): BundleGraph {
  const graph: BundleGraph = { format: GRAPH_FORMAT, version: GRAPH_VERSION, bundler, sizeKind, modules, entries };
  if (extras.outputs) graph.outputs = extras.outputs;
  if (extras.outputDir) graph.outputDir = extras.outputDir;
  return graph;
}

/** True for the files whose size is measured: JavaScript, not source maps or CSS. */
export function isJavaScriptFile(file: string): boolean {
  return /\.(?:m|c)?js$/i.test(file);
}

export type ModuleIndex = ReadonlyMap<string, GraphModule>;

export function indexModules(graph: BundleGraph): ModuleIndex {
  return new Map(graph.modules.map((m) => [m.id, m]));
}
