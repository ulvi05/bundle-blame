import { dirname, relative } from 'node:path';
import { advise } from './advice/advise.js';
import { analyze, type Report } from './analyze.js';
import { findProjectRoot, readNearestPackageJson } from './core/package-json.js';
import { loadInput } from './load.js';
import { resolvePreset, type Preset } from './presets/index.js';
import { scanSources } from './scan/files.js';

export interface RunOptions {
  /** Bundle data file; found in `cwd` when omitted. */
  input?: string;
  /** Number of packages to report (default 10; `Infinity` for all). */
  top?: number;
  /** Report framework packages too (`--all`). */
  all?: boolean;
  /** Preset name (default `auto`). */
  preset?: string;
}

export interface RunResult {
  /** The bundle data file, relative to `cwd` when it is inside it. */
  input: string;
  /** Name of the adapter that read it. */
  format: string;
  report: Report;
  /** The preset that was used (picked by `auto` or named). */
  preset: Preset;
}

/**
 * The whole pipeline the CLI runs: find and read the bundle data, pick the
 * preset, rank the packages and add fix suggestions from the source files.
 */
export async function runReport(cwd: string, options: RunOptions = {}): Promise<RunResult> {
  const loaded = await loadInput(options.input, cwd);
  const packageJson = await readNearestPackageJson(dirname(loaded.file));
  const preset = resolvePreset(options.preset ?? 'auto', { graph: loaded.graph, packageJson });
  const analyzed = analyze(loaded.graph, { top: options.top, includeFramework: options.all, preset });
  // Relative module paths are relative to the project the bundle data belongs to, not
  // to the folder bundle-blame runs in; suggestion paths are shown relative to it too.
  const root = findProjectRoot(dirname(loaded.file)) ?? cwd;
  const scans = await scanSources(loaded.graph, root);
  const report = advise(analyzed, scans, { root });
  return { input: relative(cwd, loaded.file) || loaded.file, format: loaded.adapter.name, report, preset };
}
