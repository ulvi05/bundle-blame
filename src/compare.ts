import { readFile } from 'node:fs/promises';
import type { Report } from './analyze.js';
import { InputError } from './core/errors.js';
import type { SizeKind } from './core/graph.js';

/*
 * Compares a report with an earlier one (`bundle-blame --json` of the base
 * branch, usually), for pull request comments: how much the bundle grew, which
 * packages came, went, grew or shrank.
 */

/** Smaller changes are noise: a package's share of a file moves a little when other code changes. */
export const MIN_PACKAGE_CHANGE = 100;

/** The fields of a `--json` report that a comparison needs. */
export interface BaseReport {
  sizeKind: SizeKind;
  totalSize: number;
  packageCount: number;
  packages: { name: string; size: number }[];
  /** Missing in reports from bundle-blame 0.2 and earlier. */
  packageSizes?: Record<string, number>;
}

export interface PackageChange {
  name: string;
  /** Size in the base report; null when the package is new. */
  before: number | null;
  /** Size now; null when the package is gone. */
  after: number | null;
  delta: number;
}

export interface Comparison {
  sizeKind: SizeKind;
  before: number;
  after: number;
  delta: number;
  /** `delta / before`; null when the base bundle was empty. */
  ratio: number | null;
  /**
   * Packages that came, went, or changed by at least `MIN_PACKAGE_CHANGE` bytes,
   * largest change first.
   */
  packages: PackageChange[];
  /** Why the comparison may mislead; absent when it does not. */
  warning?: string;
}

function isBaseReport(value: unknown): value is BaseReport {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.sizeKind === 'string' &&
    typeof r.totalSize === 'number' &&
    typeof r.packageCount === 'number' &&
    Array.isArray(r.packages) &&
    r.packages.every(
      (p) => typeof p === 'object' && p !== null && typeof p.name === 'string' && typeof p.size === 'number',
    )
  );
}

/** Reads a report written by `bundle-blame --json`. */
export async function readBaseReport(path: string): Promise<BaseReport> {
  let raw: string;
  try {
    raw = await readFile(path, 'utf8');
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') throw new InputError(`--compare: file not found: ${path}`);
    throw new InputError(`--compare: could not read ${path}: ${(err as Error).message}`);
  }
  let json: unknown;
  try {
    json = JSON.parse(raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw);
  } catch {
    throw new InputError(`--compare: ${path} is not JSON. Pass a report saved with bundle-blame --json.`);
  }
  if (!isBaseReport(json)) {
    throw new InputError(`--compare: ${path} is not a bundle-blame report. Pass a report saved with bundle-blame --json.`);
  }
  return json;
}

export function compareReports(base: BaseReport, head: Report): Comparison {
  const warnings: string[] = [];
  if (base.sizeKind !== head.sizeKind) {
    warnings.push(
      `The base report has ${base.sizeKind} sizes and this one ${head.sizeKind} sizes, so the change mixes two kinds of size.`,
    );
  }

  // A report from bundle-blame 0.2 lists only its top packages: a package missing
  // from it may just have ranked lower, so only the listed ones can be compared.
  const complete = base.packageSizes !== undefined || base.packages.length >= base.packageCount;
  const before = new Map(Object.entries(base.packageSizes ?? Object.fromEntries(base.packages.map((p) => [p.name, p.size]))));
  if (!complete) {
    warnings.push('The base report lists only its top packages (it is from bundle-blame 0.2 or earlier), so only those are compared.');
  }
  const after = new Map(Object.entries(head.packageSizes));

  const packages: PackageChange[] = [];
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const was = before.get(name) ?? null;
    const now = after.get(name) ?? null;
    if (was === null && !complete) continue;
    const delta = (now ?? 0) - (was ?? 0);
    if (was !== null && now !== null && Math.abs(delta) < MIN_PACKAGE_CHANGE) continue;
    packages.push({ name, before: was, after: now, delta });
  }
  packages.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name));

  const delta = head.totalSize - base.totalSize;
  const comparison: Comparison = {
    sizeKind: head.sizeKind,
    before: base.totalSize,
    after: head.totalSize,
    delta,
    ratio: base.totalSize > 0 ? delta / base.totalSize : null,
    packages,
  };
  if (warnings.length > 0) comparison.warning = warnings.join(' ');
  return comparison;
}
