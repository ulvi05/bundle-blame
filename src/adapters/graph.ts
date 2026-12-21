import { InputError } from '../core/errors.js';
import { GRAPH_FORMAT, GRAPH_VERSION, type BundleGraph, type GraphModule, type GraphOutput } from '../core/graph.js';
import { isObject, type Adapter } from './types.js';

/** Reads the BundleGraph JSON written by the Vite/Rollup plugin (`bundle-blame.json`). */
export const graphAdapter: Adapter = {
  name: 'bundle-blame graph',
  detect: (json) => isObject(json) && json.format === GRAPH_FORMAT,
  toGraph: (json) => {
    const graph = json as Partial<BundleGraph>;
    // Version 1 had no output files: it is read as is, and measured sizes are not available.
    if (graph.version !== GRAPH_VERSION && graph.version !== 1) {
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
    const outputs: GraphOutput[] | undefined = Array.isArray(graph.outputs)
      ? graph.outputs
          .filter((o) => typeof o?.file === 'string')
          .map((o) => ({ file: o.file, modules: o.modules ?? {} }))
      : undefined;
    const result: BundleGraph = {
      format: GRAPH_FORMAT,
      version: GRAPH_VERSION,
      bundler: graph.bundler ?? 'unknown',
      sizeKind: graph.sizeKind ?? 'rendered',
      modules,
      entries: graph.entries ?? [],
    };
    if (outputs) result.outputs = outputs;
    if (typeof graph.outputDir === 'string') result.outputDir = graph.outputDir;
    return result;
  },
};
