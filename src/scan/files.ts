import { readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import type { BundleGraph } from '../core/graph.js';
import { packageNameFromPath } from '../core/package-name.js';
import { scanImports, type ImportSite } from './imports.js';

/** A file with at least this many re-exports is treated as a barrel. */
export const BARREL_MIN_REEXPORTS = 3;

const SOURCE_FILE = /\.[cm]?[jt]sx?$/i;

export interface SourceScan {
  /** Absolute path of the file on disk. */
  file: string;
  /** Name of the module in the graph, as import chains show it (e.g. `utils/index.js`). */
  moduleName: string;
  imports: ImportSite[];
  /** Number of re-export statements (`export * from …`, `export { x } from …`). */
  reexports: number;
  /** Line of the first re-export, or null when there are none. */
  firstReexportLine: number | null;
}

/**
 * Reads and scans the first-party source files of the graph: modules outside
 * node_modules that are real files on disk. Relative paths are resolved against
 * `root`. Files that cannot be read are skipped.
 */
export async function scanSources(graph: BundleGraph, root: string): Promise<SourceScan[]> {
  const seen = new Set<string>();
  const scans: SourceScan[] = [];

  for (const m of graph.modules) {
    // Virtual modules (`\0plugin`), query-suffixed ids and empty paths are not files.
    if (!m.path || m.path.includes('\0') || m.path.includes('?')) continue;
    if (packageNameFromPath(m.path) !== null) continue;
    if (!SOURCE_FILE.test(m.path)) continue;

    const file = isAbsolute(m.path) ? m.path : resolve(root, m.path);
    if (seen.has(file)) continue;
    seen.add(file);

    let code: string;
    try {
      code = await readFile(file, 'utf8');
    } catch {
      continue;
    }

    const imports = await scanImports(code);
    const reexportSites = imports.filter((i) => i.kind === 'reexport');
    scans.push({
      file,
      moduleName: m.name,
      imports,
      reexports: reexportSites.length,
      firstReexportLine: reexportSites[0]?.line ?? null,
    });
  }
  return scans;
}
