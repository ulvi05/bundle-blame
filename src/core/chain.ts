import type { GraphModule, ModuleIndex } from './graph.js';

/**
 * Shortest import path from a root (a module nothing imports, i.e. an entry)
 * to any of the target modules, found by walking `importers` backwards (BFS).
 * Returns module ids ordered root → target, or null if no target is known.
 * When every path loops and no root is reachable, returns the longest path explored.
 */
export function findChain(index: ModuleIndex, targetIds: Iterable<string>): string[] | null {
  // next[x] = the module x imports on the way to the target.
  const next = new Map<string, string | null>();
  const queue: string[] = [];
  for (const id of targetIds) {
    if (index.has(id) && !next.has(id)) {
      next.set(id, null);
      queue.push(id);
    }
  }
  if (queue.length === 0) return null;

  let last = queue[0]!;
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head]!;
    last = id;
    const importers = index.get(id)!.importers.filter((i) => index.has(i));
    if (importers.length === 0) return walk(next, id);
    for (const importer of importers) {
      if (!next.has(importer)) {
        next.set(importer, id);
        queue.push(importer);
      }
    }
  }
  return walk(next, last);
}

function walk(next: Map<string, string | null>, from: string): string[] {
  const path: string[] = [];
  for (let cur: string | null = from; cur !== null; cur = next.get(cur) ?? null) path.push(cur);
  return path;
}

/**
 * Turns a chain of module ids into display labels. `label` returns null for
 * modules to leave out; consecutive equal labels (hops inside one package)
 * collapse into one.
 */
export function chainLabels(
  index: ModuleIndex,
  chain: string[],
  label: (module: GraphModule) => string | null,
): string[] {
  const labels: string[] = [];
  for (const id of chain) {
    const module = index.get(id);
    const text = module ? label(module) : null;
    if (text !== null && labels[labels.length - 1] !== text) labels.push(text);
  }
  return labels;
}
