import { InputError } from '../core/errors.js';
import { createGraph, isJavaScriptFile, type BundleGraph, type GraphModule, type GraphOutput } from '../core/graph.js';
import { isObject, type Adapter } from './types.js';

/*
 * The subset of webpack 5 stats JSON (`stats.toJson()`) that bundle-blame reads.
 * Every field is optional: stats presets drop fields freely.
 */

export type ChunkId = string | number;

export interface StatsReason {
  /** Importing module. For concatenated modules this is the wrapper. */
  moduleIdentifier?: string | null;
  /** Importing module as originally written (inner module of a concatenation). */
  resolvedModuleIdentifier?: string | null;
  type?: string | null;
  /** webpack marks connections removed by optimizations as inactive. */
  active?: boolean;
}

export interface StatsModule {
  identifier?: string;
  name?: string;
  size?: number;
  chunks?: ChunkId[];
  reasons?: StatsReason[];
  /** Inner modules of a ConcatenatedModule (needs `nestedModules: true`). */
  modules?: StatsModule[];
  moduleType?: string;
}

export interface StatsChunk {
  id?: ChunkId | null;
  modules?: StatsModule[];
  /** Files the chunk was written to, relative to `outputPath`. */
  files?: string[];
}

export interface StatsChunkGroup {
  name?: string;
  chunks?: ChunkId[];
}

export interface WebpackStats {
  name?: string;
  modules?: StatsModule[];
  chunks?: StatsChunk[];
  entrypoints?: Record<string, StatsChunkGroup>;
  namedChunkGroups?: Record<string, StatsChunkGroup>;
  /** Absolute output folder; chunk files are relative to it. */
  outputPath?: string;
  /** Multi-compiler stats nest each compilation here. */
  children?: WebpackStats[];
}

function hasModules(stats: WebpackStats): boolean {
  return (
    (stats.modules?.length ?? 0) > 0 ||
    (stats.chunks ?? []).some((c) => (c.modules?.length ?? 0) > 0)
  );
}

/**
 * Multi-compiler stats (e.g. Next.js client + server) keep each compilation
 * under `children`. The client one is what ships to the browser.
 */
export function pickCompilation(stats: WebpackStats): WebpackStats {
  if (hasModules(stats)) return stats;
  const children = stats.children ?? [];
  const picked =
    children.find((c) => c.name === 'client' && hasModules(c)) ?? children.find(hasModules);
  if (!picked) {
    throw new InputError(
      'The webpack stats contain no modules. Generate them with { modules: true, reasons: true }.',
    );
  }
  return picked;
}

/**
 * Resource path of a webpack module identifier:
 * `javascript/auto|loader.js??ruleSet!/abs/file.tsx?query|layer` → `/abs/file.tsx`.
 * Returns '' when the identifier is a bare loader request with no resource.
 */
export function resourcePath(identifier: string): string {
  // webpack ≥5.9x prefixes identifiers with the module type: `javascript/esm|`, `ignored|`.
  // Paths never match this (POSIX starts with `/`, Windows has `:`).
  const withoutType = identifier.replace(/^[a-z][\w-]*(?:\/[\w-]+)?\|/i, '');
  let s = withoutType.slice(withoutType.lastIndexOf('!') + 1);
  const cut = s.search(/[?|]/);
  if (cut !== -1) s = s.slice(0, cut);
  return s.replace(/\\/g, '/');
}

/**
 * Readable module name: drops the layer prefix (`(app-pages-browser)/`),
 * the leading `./`, the query string and the ` + N modules` suffix.
 */
export function cleanModuleName(name: string): string {
  return name
    .replace(/^\([^)]*\)\//, '')
    .replace(/ \+ \d+ modules?$/, '')
    .replace(/\?.*$/, '')
    .replace(/^\.\//, '')
    .replace(/\\/g, '/');
}

function isRuntimeModule(m: StatsModule): boolean {
  return m.moduleType === 'runtime' || (m.name ?? m.identifier ?? '').startsWith('webpack/runtime/');
}

function collectTopLevel(stats: WebpackStats): StatsModule[] {
  if (stats.modules?.length) return stats.modules;
  // Stats generated with `modules: false` still list modules per chunk.
  return (stats.chunks ?? []).flatMap((c) =>
    (c.modules ?? []).map((m) => ({ ...m, chunks: m.chunks ?? (c.id != null ? [c.id] : []) })),
  );
}

function entryGroups(stats: WebpackStats): Record<string, StatsChunkGroup> {
  return stats.entrypoints ?? stats.namedChunkGroups ?? {};
}

function chunkToEntries(stats: WebpackStats): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const [key, group] of Object.entries(entryGroups(stats))) {
    for (const chunk of group.chunks ?? []) {
      const list = map.get(String(chunk)) ?? [];
      list.push(group.name ?? key);
      map.set(String(chunk), list);
    }
  }
  return map;
}

interface Draft {
  module: GraphModule;
  chunks: Set<string>;
  importers: Set<string>;
}

export function webpackToGraph(input: WebpackStats): BundleGraph {
  const stats = pickCompilation(input);
  const drafts = new Map<string, Draft>();
  const pending: Array<{ id: string; reasons: StatsReason[] }> = [];
  /** Inner module → its concatenation wrapper. */
  const containerOf = new Map<string, string>();
  let hasReasons = false;

  const visit = (m: StatsModule, inheritedChunks: string[], containerId?: string): void => {
    if (!m.identifier || isRuntimeModule(m)) return;

    const ownChunks = (m.chunks ?? []).map(String);
    const chunks = ownChunks.length > 0 ? ownChunks : inheritedChunks;
    const inner = m.modules ?? [];
    // A concatenation wrapper's size is the sum of its inner modules, which are counted themselves.
    const size = inner.length > 0 ? 0 : (m.size ?? 0);

    let draft = drafts.get(m.identifier);
    if (!draft) {
      const displaySource = m.name ?? m.identifier;
      draft = {
        module: {
          id: m.identifier,
          name: cleanModuleName(displaySource),
          path: resourcePath(m.identifier) || cleanModuleName(displaySource),
          size,
          importers: [],
          entries: [],
        },
        chunks: new Set(),
        importers: new Set(),
      };
      drafts.set(m.identifier, draft);
    } else {
      draft.module.size = Math.max(draft.module.size, size);
    }
    for (const c of chunks) draft.chunks.add(c);

    if (containerId && !containerOf.has(m.identifier)) containerOf.set(m.identifier, containerId);
    if (m.reasons) {
      hasReasons = true;
      pending.push({ id: m.identifier, reasons: m.reasons });
    }
    for (const child of inner) visit(child, chunks, m.identifier);
  };

  for (const m of collectTopLevel(stats)) visit(m, []);

  if (drafts.size === 0) {
    throw new InputError('The webpack stats contain no modules.');
  }
  if (!hasReasons) {
    throw new InputError(
      'The webpack stats have no "reasons" field, so import chains cannot be built. Generate them with { reasons: true }.',
    );
  }

  // Resolve importers only after every module is known: reasons may point forward.
  for (const { id, reasons } of pending) {
    const importers = drafts.get(id)!.importers;
    for (const r of reasons) {
      if (r.active === false) continue;
      if (r.resolvedModuleIdentifier === id || r.moduleIdentifier === id) continue; // self reference
      const importer = [r.resolvedModuleIdentifier, r.moduleIdentifier].find(
        (candidate): candidate is string => !!candidate && drafts.has(candidate),
      );
      if (importer) importers.add(importer);
    }
  }

  const entriesByChunk = chunkToEntries(stats);
  const filesByChunk = new Map<string, string[]>();
  for (const chunk of stats.chunks ?? []) {
    if (chunk.id == null) continue;
    const files = (chunk.files ?? []).filter(isJavaScriptFile);
    if (files.length > 0) filesByChunk.set(String(chunk.id), files);
  }
  /** File → module id → stat size: how each chunk file is shared out between its modules. */
  const outputs = new Map<string, Record<string, number>>();
  const modules: GraphModule[] = [];
  for (const [id, draft] of drafts) {
    // webpack emits inner modules of a concatenation with empty `reasons`. Whoever
    // imports the wrapper reaches them, so the wrapper stands in as their importer;
    // otherwise every inner module would look like an entry and cut the chain short.
    const container = containerOf.get(id);
    if (draft.importers.size === 0 && container && container !== id) draft.importers.add(container);

    const entries = new Set<string>();
    for (const chunk of draft.chunks) {
      for (const entry of entriesByChunk.get(chunk) ?? []) entries.add(entry);
      if (draft.module.size <= 0) continue;
      for (const file of filesByChunk.get(chunk) ?? []) {
        const weights = outputs.get(file) ?? {};
        weights[id] = draft.module.size;
        outputs.set(file, weights);
      }
    }
    modules.push({
      ...draft.module,
      // Modules in no chunk were not emitted (e.g. fully tree-shaken).
      size: draft.chunks.size > 0 ? draft.module.size : 0,
      importers: [...draft.importers],
      entries: [...entries],
    });
  }

  const entries = Object.entries(entryGroups(stats)).map(([key, group]) => ({
    name: group.name ?? key,
    moduleId: null,
  }));
  // Every JavaScript chunk file is listed, even one with no modules (the runtime): its bytes still ship.
  for (const files of filesByChunk.values()) {
    for (const file of files) if (!outputs.has(file)) outputs.set(file, {});
  }
  return createGraph('webpack', 'stat', modules, entries, {
    outputs: [...outputs].map(([file, weights]) => ({ file, modules: weights })),
    outputDir: stats.outputPath,
  });
}

export const webpackAdapter: Adapter = {
  name: 'webpack stats',
  detect: (json) =>
    isObject(json) &&
    !('inputs' in json && 'outputs' in json) &&
    (Array.isArray(json.modules) || Array.isArray(json.chunks) || Array.isArray(json.children)),
  toGraph: (json) => webpackToGraph(json as WebpackStats),
};
