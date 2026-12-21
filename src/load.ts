import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { adapterFor, type Adapter } from './adapters/index.js';
import { InputError } from './core/errors.js';
import type { BundleGraph } from './core/graph.js';
import { explainMissingInput } from './diagnose.js';
import { ANALYZE_DIR, analyzedAt, exportAnalysis, isAnalyzeDir, parseJsonLines } from './next-analyze.js';

/**
 * Files looked for, in order, when no input path is given. A Next.js analysis
 * (`.next/diagnostics/analyze`, Turbopack) is read instead of the webpack stats
 * when it is newer.
 */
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
  Next.js Turbopack  next build, then next analyze -o (Next.js 16.4+)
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
    // A saved `next analyze export` is JSON Lines: one record per line.
    const records = raw.includes('\n') ? parseJsonLines(raw) : null;
    if (records) return records;
    throw new InputError(`${path} is not valid JSON: ${(err as Error).message}`);
  }
}

function convert(file: string, json: unknown, shownAs: string): LoadedInput {
  const adapter = adapterFor(json);
  if (!adapter) {
    throw new InputError(`${shownAs} is not in a format bundle-blame understands.\n\n${HOW_TO_GET_INPUT}`);
  }
  return { file, adapter, graph: adapter.toGraph(json) };
}

/** Reads a Next.js analysis folder by running `next analyze export` on it. */
async function loadAnalysis(analyzeDir: string): Promise<LoadedInput> {
  const { jsonl, distDir } = await exportAnalysis(analyzeDir);
  const records = parseJsonLines(jsonl);
  if (!records) throw new InputError(`next analyze export printed no records for ${analyzeDir}.`);
  const loaded = convert(analyzeDir, records, analyzeDir);
  // The client files are relative to the build folder, wherever it is.
  loaded.graph.outputDir = distDir;
  return loaded;
}

function isDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function modifiedAt(path: string): number {
  try {
    return statSync(path).mtimeMs;
  } catch {
    return 0;
  }
}

/**
 * Reads `file`, or the first recognisable candidate file in `cwd`, and
 * converts it with the adapter whose format it matches.
 */
export async function loadInput(file: string | undefined, cwd: string): Promise<LoadedInput> {
  if (file) {
    const path = resolve(cwd, file);
    if (isDirectory(path)) {
      // The analysis folder itself, or a project that has one.
      if (isAnalyzeDir(path)) return loadAnalysis(path);
      if (isAnalyzeDir(join(path, ANALYZE_DIR))) return loadAnalysis(join(path, ANALYZE_DIR));
      throw new InputError(`${file} is a folder, not a bundle data file.\n\n${HOW_TO_GET_INPUT}`);
    }
    return convert(path, await readJson(path), file);
  }

  // Turbopack analysis or webpack stats, whichever was written last.
  const analyzeDir = resolve(cwd, ANALYZE_DIR);
  if (isAnalyzeDir(analyzeDir) && analyzedAt(analyzeDir) > modifiedAt(resolve(cwd, CANDIDATE_FILES[0]))) {
    return loadAnalysis(analyzeDir);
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
