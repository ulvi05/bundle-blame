import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { adapterFor, type Adapter } from './adapters/index.js';
import { InputError } from './core/errors.js';
import type { BundleGraph } from './core/graph.js';
import { explainMissingInput } from './diagnose.js';

/** Files looked for, in order, when no input path is given. */
export const CANDIDATE_FILES = [
  '.next/analyze/client-stats.json',
  'bundle-blame.json',
  'stats.json',
  'dist/stats.json',
  'build/stats.json',
  'meta.json',
  'metafile.json',
  'dist/meta.json',
  'dist/metafile.json',
] as const;

export const HOW_TO_GET_INPUT = `bundle-blame reads one of these:
  webpack / Next.js  stats.json with reasons
                     Next: wrap next.config with withBundleBlame() from "bundle-blame/next",
                     then run ANALYZE=true next build --webpack
  Vite / Rollup      bundle-blame.json, written by bundleBlame() from "bundle-blame/plugin"
  esbuild            a metafile: esbuild --metafile=meta.json
Pass the file path, or run bundle-blame in a folder that has one of:
  ${CANDIDATE_FILES.join(', ')}`;

export interface LoadedInput {
  /** Absolute path of the file that was read. */
  file: string;
  adapter: Adapter;
  graph: BundleGraph;
}

async function readJson(path: string): Promise<unknown> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new InputError(`File not found: ${path}\n\n${HOW_TO_GET_INPUT}`);
    }
    throw new InputError(`Could not read ${path}: ${(err as Error).message}`);
  }
  if (raw.charCodeAt(0) === 0xfeff) raw = raw.slice(1);
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new InputError(`${path} is not valid JSON: ${(err as Error).message}`);
  }
}

/**
 * Reads `file`, or the first recognisable candidate file in `cwd`, and
 * converts it with the adapter whose format it matches.
 */
export async function loadInput(file: string | undefined, cwd: string): Promise<LoadedInput> {
  if (file) {
    const path = resolve(cwd, file);
    const json = await readJson(path);
    const adapter = adapterFor(json);
    if (!adapter) {
      throw new InputError(`${file} is not in a format bundle-blame understands.\n\n${HOW_TO_GET_INPUT}`);
    }
    return { file: path, adapter, graph: adapter.toGraph(json) };
  }

  for (const candidate of CANDIDATE_FILES) {
    const path = resolve(cwd, candidate);
    if (!existsSync(path)) continue;
    const json = await readJson(path);
    const adapter = adapterFor(json);
    // A file with a common name (stats.json) may belong to another tool: skip it.
    if (adapter) return { file: path, adapter, graph: adapter.toGraph(json) };
  }
  const advice = await explainMissingInput(cwd);
  throw new InputError(`No bundle data found in ${cwd}.\n\n${advice ?? HOW_TO_GET_INPUT}`);
}
