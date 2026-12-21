import type { PackageReport, Report } from '../analyze.js';
import { checkBudget, parseSize, type BudgetResult } from '../budget.js';
import { InputError } from '../core/errors.js';
import { SIZE_NOTES } from '../report/terminal.js';
import { runReport, type RunOptions, type RunResult } from '../run.js';

/*
 * What the MCP tools do, without the MCP layer: each function reads the bundle
 * data again (so a fresh build is picked up), returns plain JSON-ready data, and
 * throws InputError with a message meant for the user when it cannot answer.
 */

/** Fields every tool result starts with, so the agent knows what the sizes mean. */
interface Context {
  input: string;
  format: string;
  bundler: string;
  sizeKind: Report['sizeKind'];
  /** One sentence saying what the sizes measure. */
  sizeNote: string;
  /** Why the sizes are the bundler's own and not gzip; absent when they are gzip. */
  sizeWarning?: string;
}

function context({ input, format, report }: RunResult): Context {
  const base: Context = { input, format, bundler: report.bundler, sizeKind: report.sizeKind, sizeNote: SIZE_NOTES[report.sizeKind] };
  if (report.sizeWarning) base.sizeWarning = report.sizeWarning;
  return base;
}

export interface ReportArgs {
  input?: string;
  top?: number;
  all?: boolean;
  preset?: string;
}

export type ReportResult = Context & Report;

/** The same report as `bundle-blame --json`. */
export async function getReport(cwd: string, args: ReportArgs = {}): Promise<ReportResult> {
  const result = await runReport(cwd, args);
  return { ...context(result), ...result.report };
}

/** Every package, framework ones included: the tools below look one up by name. */
function everything(cwd: string, args: Pick<RunOptions, 'input' | 'preset'>): Promise<RunResult> {
  return runReport(cwd, { ...args, top: Infinity, all: true });
}

const MAX_LISTED = 20;

/** Names in `names` that look like `query`: same name with another scope, or one contains the other. */
export function similarNames(query: string, names: readonly string[]): string[] {
  const q = query.toLowerCase();
  const bare = (name: string): string => name.toLowerCase().replace(/^@[^/]+\//, '');
  return names
    .filter((name) => {
      const n = name.toLowerCase();
      return n.includes(q) || q.includes(n) || bare(name) === bare(query);
    })
    .slice(0, 5);
}

export interface PackageArgs {
  name: string;
  input?: string;
}

export type PackageResult = Context & {
  totalSize: number;
  /** 1 for the heaviest package in the bundle. */
  rank: number;
  packageCount: number;
  /** True when the preset hides it from the default report (a framework package). */
  framework: boolean;
  package: PackageReport;
};

/** Size, import chain, entries and fix suggestions of one package, wherever it ranks. */
export async function explainPackage(cwd: string, args: PackageArgs): Promise<PackageResult> {
  const result = await everything(cwd, { input: args.input });
  const { report } = result;
  const index = report.packages.findIndex((p) => p.name === args.name);
  if (index === -1) {
    const names = report.packages.map((p) => p.name);
    const similar = similarNames(args.name, names);
    const hint =
      similar.length > 0
        ? `Similar names in the bundle: ${similar.join(', ')}.`
        : `The heaviest packages are: ${names.slice(0, MAX_LISTED).join(', ') || '(none)'}.`;
    throw new InputError(`Package "${args.name}" is not in the bundle (${result.input}). ${hint}`);
  }
  return {
    ...context(result),
    totalSize: report.totalSize,
    rank: index + 1,
    packageCount: report.packageCount,
    framework: result.preset.frameworkPackages.has(args.name),
    package: report.packages[index]!,
  };
}

export interface EntryArgs {
  entry: string;
  input?: string;
  all?: boolean;
}

export type EntryResult = Context & {
  entry: string;
  /** What entries are called in this project, e.g. "Pages" for Next.js. */
  entriesTitle: string;
  /**
   * Packages in this entry's output, heaviest first. Sizes are for the whole
   * bundle: a package shared with other entries is counted once, not per entry.
   */
  packages: PackageReport[];
  hiddenFramework: string[];
};

/** The packages a page or entry pulls in, heaviest first. */
export async function getEntry(cwd: string, args: EntryArgs): Promise<EntryResult> {
  const result = await runReport(cwd, { input: args.input, top: Infinity, all: args.all });
  const { report } = result;
  const known = new Set(report.packages.flatMap((p) => p.entries));
  if (!known.has(args.entry)) {
    const list = [...known].sort();
    const shown = list.slice(0, MAX_LISTED).join(', ') || '(none)';
    const more = list.length > MAX_LISTED ? ` and ${list.length - MAX_LISTED} more` : '';
    throw new InputError(
      `No package in the bundle (${result.input}) belongs to "${args.entry}". ` +
        `${report.entriesTitle} with packages: ${shown}${more}.`,
    );
  }
  return {
    ...context(result),
    entry: args.entry,
    entriesTitle: report.entriesTitle,
    packages: report.packages.filter((p) => p.entries.includes(args.entry)),
    hiddenFramework: report.hiddenFramework,
  };
}

export interface BudgetArgs {
  max: string;
  input?: string;
}

export type BudgetToolResult = Context & BudgetResult & { overBy: number };

/** The same check as `bundle-blame --max`. */
export async function checkBudgetTool(cwd: string, args: BudgetArgs): Promise<BudgetToolResult> {
  const max = parseSize(args.max);
  const result = await runReport(cwd, { input: args.input, top: 0 });
  const budget = checkBudget(result.report, max);
  return { ...context(result), ...budget, overBy: Math.max(0, budget.size - budget.max) };
}
