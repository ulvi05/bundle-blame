import { InputError } from '../core/errors.js';
import {
  createGraph,
  isJavaScriptFile,
  type BundleGraph,
  type GraphEntry,
  type GraphModule,
  type GraphOutput,
} from '../core/graph.js';
import type { Adapter } from './types.js';

/*
 * The analyzer graph of Next.js Turbopack builds, as `next analyze export` streams
 * it (Next.js 16.4+): one JSON record per line. bundle-blame reads these records:
 *
 *   meta    { schema_version }
 *   module  { ident, path, dependencies: { sync, async, traced } }
 *   route   { route, entries: [{ module_ident }] }
 *   part    { route, filename, source_path, size, compressed_size }
 *
 * A module `ident` is its path plus a layer, e.g.
 * `[project]/components/Navbar.jsx [app-client] (ecmascript)`. The same file has
 * one ident per layer (server, SSR, client), linked through "client reference
 * proxy" modules. Only client output files (`[client-fs]/…`) reach the browser,
 * so only they give modules a size.
 */

export const TURBOPACK_SCHEMA_VERSION = 1;

export interface TurbopackMeta {
  type: 'meta';
  schema_version: number;
}

export interface TurbopackModule {
  type: 'module';
  ident: string;
  path: string;
  dependencies?: { sync?: string[]; async?: string[]; traced?: string[] };
}

export interface TurbopackRoute {
  type: 'route';
  route: string;
  entries?: { module_ident: string }[];
}

export interface TurbopackPart {
  type: 'part';
  route: string;
  filename: string;
  source_path: string;
  size: number;
  compressed_size: number;
}

export type TurbopackRecord = TurbopackMeta | TurbopackModule | TurbopackRoute | TurbopackPart | { type: string };

/** Prefix of files written to the browser's static folder, i.e. `<distDir>/static/…`. */
const CLIENT_FILE = '[client-fs]/_next/';

/** Client layers: `[app-client]` (App Router) and `[client]` (Pages Router). */
const CLIENT_LAYER = /\[(?:app-)?client\]/;

/** `[project]/components/Navbar.jsx` → `components/Navbar.jsx`; other roots keep their marker. */
function projectPath(path: string): string {
  return path.replace(/^\[project\]\//, '');
}

function isRecord(value: unknown): value is { type: string } {
  return typeof value === 'object' && value !== null && typeof (value as { type?: unknown }).type === 'string';
}

export function turbopackToGraph(records: readonly TurbopackRecord[]): BundleGraph {
  const meta = records.find((r): r is TurbopackMeta => r.type === 'meta');
  if (!meta || meta.schema_version !== TURBOPACK_SCHEMA_VERSION) {
    throw new InputError(
      `Unsupported Next.js analyzer data (schema version ${String(meta?.schema_version)}, expected ${TURBOPACK_SCHEMA_VERSION}). ` +
        'Update bundle-blame, or report it at https://github.com/ulvi05/bundle-blame/issues.',
    );
  }

  const modules = new Map<string, GraphModule>();
  const moduleFor = (ident: string, path: string): GraphModule => {
    let m = modules.get(ident);
    if (!m) {
      const file = projectPath(path);
      // Every layer of a file gets the same name, so a chain shows the file once.
      m = { id: ident, name: file, path: file, size: 0, importers: [], entries: [] };
      modules.set(ident, m);
    }
    return m;
  };

  const moduleRecords = records.filter((r): r is TurbopackModule => r.type === 'module');
  for (const r of moduleRecords) moduleFor(r.ident, r.path);
  for (const r of moduleRecords) {
    // `traced` dependencies are files the server reads at runtime, not imports.
    for (const dep of [...(r.dependencies?.sync ?? []), ...(r.dependencies?.async ?? [])]) {
      const target = modules.get(dep);
      if (target && dep !== r.ident && !target.importers.includes(r.ident)) target.importers.push(r.ident);
    }
  }

  // A route starts from its entry modules; they carry the route name, so chains start there.
  const entries: GraphEntry[] = [];
  for (const route of records.filter((r): r is TurbopackRoute => r.type === 'route')) {
    entries.push({ name: route.route, moduleId: null });
    for (const entry of route.entries ?? []) {
      const m = modules.get(entry.module_ident);
      if (m && !m.entries.includes(route.route)) m.entries.push(route.route);
    }
  }

  /** The module a part of a client file belongs to: the client-layer ident of its path. */
  const clientModuleOf = new Map<string, GraphModule>();
  for (const r of moduleRecords) {
    if (CLIENT_LAYER.test(r.ident) && !clientModuleOf.has(r.path)) clientModuleOf.set(r.path, modules.get(r.ident)!);
  }

  // A part is listed once per route that loads its file: count it once, remember every route.
  const outputs = new Map<string, Record<string, number>>();
  const counted = new Set<string>();
  const compressed = new Map<string, number>();
  for (const part of records.filter((r): r is TurbopackPart => r.type === 'part')) {
    if (!part.filename.startsWith(CLIENT_FILE)) continue;
    const file = part.filename.slice(CLIENT_FILE.length);
    if (!isJavaScriptFile(file)) continue;
    const m = clientModuleOf.get(part.source_path) ?? moduleFor(`client:${part.source_path}`, part.source_path);
    if (!m.entries.includes(part.route)) m.entries.push(part.route);

    const key = `${file}\0${m.id}\0${part.source_path}`;
    if (counted.has(key)) continue;
    counted.add(key);
    m.size += part.size;
    compressed.set(m.id, (compressed.get(m.id) ?? 0) + part.compressed_size);
    const weights = outputs.get(file) ?? {};
    weights[m.id] = (weights[m.id] ?? 0) + part.size;
    outputs.set(file, weights);
  }
  for (const [id, bytes] of compressed) modules.get(id)!.compressedSize = bytes;

  const files: GraphOutput[] = [...outputs].map(([file, weights]) => ({ file, modules: weights }));
  return createGraph('turbopack', 'output', [...modules.values()], entries, {
    outputs: files,
    // Client files live in `<distDir>/static/…`. The loader sets the real distDir when it
    // runs the export itself; for an export saved next to the project, `.next` is the default.
    outputDir: '.next',
  });
}

export const turbopackAdapter: Adapter = {
  name: 'Next.js analyzer (Turbopack)',
  detect: (json) => Array.isArray(json) && isRecord(json[0]) && json[0].type === 'meta' && 'schema_version' in json[0],
  toGraph: (json) => turbopackToGraph(json as TurbopackRecord[]),
};
