/**
 * Bundler-independent module graph.
 *
 * Every adapter converts its bundler's output into this shape, and the
 * Vite/Rollup plugin writes it to disk as-is (`bundle-blame.json`). The rest of
 * bundle-blame (chains, analysis, report) only ever sees this format.
 */

export const GRAPH_FORMAT = 'bundle-blame';
export const GRAPH_VERSION = 1;

/** What `GraphModule.size` measures; it differs per bundler. */
export type SizeKind =
  /** webpack: module source after loaders, before minification. */
  | 'stat'
  /** Rollup/Vite: code left after tree-shaking, before minification. */
  | 'rendered'
  /** esbuild: bytes the module occupies in the final output files. */
  | 'output';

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
}

export function createGraph(
  bundler: string,
  sizeKind: SizeKind,
  modules: GraphModule[],
  entries: GraphEntry[],
): BundleGraph {
  return { format: GRAPH_FORMAT, version: GRAPH_VERSION, bundler, sizeKind, modules, entries };
}

export type ModuleIndex = ReadonlyMap<string, GraphModule>;

export function indexModules(graph: BundleGraph): ModuleIndex {
  return new Map(graph.modules.map((m) => [m.id, m]));
}
