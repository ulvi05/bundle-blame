import { InputError } from '../core/errors.js';
import { GRAPH_FORMAT, GRAPH_VERSION, type BundleGraph, type GraphModule } from '../core/graph.js';
import { isObject, type Adapter } from './types.js';

/** Reads the BundleGraph JSON written by the Vite/Rollup plugin (`bundle-blame.json`). */
export const graphAdapter: Adapter = {
  name: 'bundle-blame graph',
  detect: (json) => isObject(json) && json.format === GRAPH_FORMAT,
  toGraph: (json) => {
    const graph = json as Partial<BundleGraph>;
    if (graph.version !== GRAPH_VERSION) {
      throw new InputError(
        `Unsupported bundle-blame graph version ${String(graph.version)} (expected ${GRAPH_VERSION}). Update bundle-blame or rebuild.`,
      );
    }
    if (!Array.isArray(graph.modules)) {
      throw new InputError('The bundle-blame graph has no "modules" array.');
    }
    const modules: GraphModule[] = graph.modules.map((m) => ({
      id: String(m.id),
      name: m.name ?? String(m.id),
      path: m.path ?? '',
      size: typeof m.size === 'number' ? m.size : 0,
      importers: m.importers ?? [],
      entries: m.entries ?? [],
    }));
    return {
      format: GRAPH_FORMAT,
      version: GRAPH_VERSION,
      bundler: graph.bundler ?? 'unknown',
      sizeKind: graph.sizeKind ?? 'rendered',
      modules,
      entries: graph.entries ?? [],
    };
  },
};
