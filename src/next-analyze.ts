import { spawn } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { InputError } from './core/errors.js';
import { findProjectRoot } from './core/package-json.js';

/*
 * Turbopack builds have no webpack stats. Since Next.js 16.1, `next analyze -o`
 * saves an analysis of the build in `.next/diagnostics/analyze/`, in a binary
 * format; since 16.4, `next analyze export` streams it as JSON Lines. bundle-blame
 * runs that command itself, with the project's own Next.js.
 */

/** Where `next analyze -o` saves the analysis, relative to the project. */
export const ANALYZE_DIR = join('.next', 'diagnostics', 'analyze');

/** Written by every `next analyze -o`; marks a folder as a saved analysis. */
const HISTORY_FILE = join('history', 'history.json');

/** The first Next.js version with `next analyze export`. */
const EXPORT_SINCE = [16, 4] as const;

/** A run that takes longer is stuck (the export reads files; it does not build). */
const EXPORT_TIMEOUT_MS = 120_000;

export const NEXT_ANALYZE = `  next build      # the output files, for gzip sizes
  next analyze -o # the analysis bundle-blame reads`;

/** True when `dir` is a folder saved by `next analyze -o`. */
export function isAnalyzeDir(dir: string): boolean {
  return existsSync(join(dir, HISTORY_FILE));
}

/** When the analysis in `analyzeDir` was last saved, in ms; 0 if unknown. */
export function analyzedAt(analyzeDir: string): number {
  try {
    return statSync(join(analyzeDir, HISTORY_FILE)).mtimeMs;
  } catch {
    return 0;
  }
}

function nextVersion(nextBin: string): string | null {
  // node_modules/next/dist/bin/next → node_modules/next/package.json
  try {
    const pkg = JSON.parse(readFileSync(join(nextBin, '..', '..', '..', 'package.json'), 'utf8')) as {
      version?: unknown;
    };
    return typeof pkg.version === 'string' ? pkg.version : null;
  } catch {
    return null;
  }
}

/** True for versions before `EXPORT_SINCE`; unknown versions are given the benefit of the doubt. */
export function predatesExport(version: string | null): boolean {
  const match = version?.match(/^(\d+)\.(\d+)\./);
  if (!match) return false;
  const [major, minor] = [Number(match[1]), Number(match[2])];
  return major < EXPORT_SINCE[0] || (major === EXPORT_SINCE[0] && minor < EXPORT_SINCE[1]);
}

export interface AnalysisExport {
  /** The JSON Lines `next analyze export` printed. */
  jsonl: string;
  /** The build folder (`.next`), which the client output files are relative to. */
  distDir: string;
}

/**
 * Runs `next analyze export` for the analysis saved in `analyzeDir`
 * (`<project>/<distDir>/diagnostics/analyze`) with the project's own Next.js.
 */
export async function exportAnalysis(analyzeDir: string): Promise<AnalysisExport> {
  const distDir = resolve(analyzeDir, '..', '..');
  const project = findProjectRoot(dirname(distDir)) ?? dirname(distDir);

  let nextBin: string;
  try {
    nextBin = createRequire(join(project, 'package.json')).resolve('next/dist/bin/next');
  } catch {
    throw new InputError(
      `Found a Next.js analysis in ${analyzeDir}, but Next.js is not installed in ${project}. Install the dependencies, then run bundle-blame again.`,
    );
  }
  const version = nextVersion(nextBin);
  if (predatesExport(version)) {
    throw new InputError(
      `Found a Next.js analysis in ${analyzeDir}, but Next.js ${version} cannot export it: that needs Next.js ${EXPORT_SINCE.join('.')} or later.\n\n` +
        'Upgrade Next.js, or build with webpack instead:\n\n  ANALYZE=true next build --webpack   (with withBundleBlame() from "bundle-blame/next")',
    );
  }

  const args = [nextBin, 'analyze', 'export', project];
  const dist = relative(project, distDir);
  if (dist !== '.next') args.push('--dist-dir', dist);

  const { code, stdout, stderr } = await run(process.execPath, args, project);
  if (code !== 0) {
    const detail = stderr.trim().split('\n').slice(-5).join('\n');
    throw new InputError(`next analyze export failed${detail ? `:\n${detail}` : ` (exit code ${code})`}`);
  }
  return { jsonl: stdout, distDir };
}

interface RunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function run(command: string, args: string[], cwd: string): Promise<RunResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: EXPORT_TIMEOUT_MS,
      windowsHide: true,
    });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => out.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => err.push(chunk));
    child.on('error', (error) => reject(new InputError(`Could not run next analyze export: ${error.message}`)));
    child.on('close', (code, signal) => {
      const stderr = Buffer.concat(err).toString('utf8');
      resolvePromise({
        code: signal ? -1 : code,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: signal ? `${stderr}\nStopped after ${EXPORT_TIMEOUT_MS / 1000} s.` : stderr,
      });
    });
  });
}

/**
 * Parses JSON Lines. Lines that do not start with `{` are skipped (a tool may print
 * a notice to stdout); returns null if a record line is not valid JSON or no line is.
 */
export function parseJsonLines(raw: string): unknown[] | null {
  const records: unknown[] = [];
  for (const line of raw.split('\n')) {
    const text = line.trim();
    if (!text.startsWith('{')) continue;
    try {
      records.push(JSON.parse(text));
    } catch {
      return null;
    }
  }
  return records.length > 0 ? records : null;
}
