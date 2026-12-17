import { execFileSync, execSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PackageReport, Report } from '../../src/analyze.js';

export const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const CLI = join(ROOT, 'dist', 'cli.js');

export function demoDir(name: string): string {
  return join(ROOT, 'examples', name);
}

function run(command: string, cwd: string, env: Record<string, string> = {}): void {
  try {
    execSync(command, { cwd, env: { ...process.env, ...env }, stdio: 'pipe', encoding: 'utf8' });
  } catch (err) {
    const { stdout, stderr } = err as { stdout?: string; stderr?: string };
    throw new Error(`"${command}" failed in ${cwd}\n${stdout ?? ''}\n${stderr ?? ''}`);
  }
}

/**
 * Installs the demo's dependencies (first run only), deletes old bundle data
 * so the test cannot pass on a stale file, and builds the demo.
 */
export function buildDemo(name: string, options: { outputs: string[]; env?: Record<string, string> }): string {
  const dir = demoDir(name);
  if (!existsSync(join(dir, 'node_modules'))) run('npm install --no-audit --no-fund', dir);
  for (const output of options.outputs) rmSync(join(dir, output), { recursive: true, force: true });
  run('npm run build', dir, options.env);
  for (const output of options.outputs) {
    if (!existsSync(join(dir, output))) throw new Error(`${name}: the build did not write ${output}`);
  }
  return dir;
}

export interface CliReport extends Report {
  input: string;
  format: string;
}

/** Runs the built CLI in `cwd` with --json and no input path, so it must find the file itself. */
export function runCli(cwd: string, args: string[] = []): CliReport {
  const out = execFileSync(process.execPath, [CLI, '--json', ...args], { cwd, encoding: 'utf8' });
  return JSON.parse(out) as CliReport;
}

/** Runs the built CLI in `cwd` without --json and returns the terminal text, ANSI colours removed. */
export function runCliText(cwd: string, args: string[] = []): string {
  const out = execFileSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  return out.replace(/\x1b\[[0-9;]*m/g, '');
}

export function packageNamed(report: Report, name: string): PackageReport {
  const found = report.packages.find((p) => p.name === name);
  if (!found) throw new Error(`${name} not in report: ${report.packages.map((p) => p.name).join(', ')}`);
  return found;
}

/**
 * The package's suggestions as `{ kind, file, line }`, after checking that every
 * estimated saving is the rule's ratio applied to the package size. Sizes change
 * between builds, so tests compare the stable parts only.
 */
export function suggestionsOf(report: Report, name: string): { kind: string; file?: string; line?: number }[] {
  const p = packageNamed(report, name);
  for (const s of p.suggestions) {
    if (s.savingRatio !== undefined && s.savingBytes !== Math.round(p.size * s.savingRatio)) {
      throw new Error(`${name}: savingBytes ${s.savingBytes} is not ${s.savingRatio} × ${p.size}`);
    }
  }
  return p.suggestions.map(({ kind, file, line }) => ({ kind, file, line }));
}
