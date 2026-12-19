import type { Report } from './analyze.js';
import { InputError } from './core/errors.js';
import type { SizeKind } from './core/graph.js';

const UNITS: Record<string, number> = { b: 1, kb: 1024, mb: 1024 * 1024 };

/**
 * Parses a size such as `300kb`, `1.5mb`, `300 KB` or `250000` (bytes) into
 * bytes. Units are binary (1 KB = 1024 bytes), matching the report.
 */
export function parseSize(text: string): number {
  const match = /^\s*(\d+(?:\.\d+)?)\s*(b|kb|mb)?\s*$/i.exec(text);
  if (!match) {
    throw new InputError(`--max must be a size such as 300kb, 1.5mb or 250000 (bytes), got: ${text}`);
  }
  const bytes = Number(match[1]) * UNITS[(match[2] ?? 'b').toLowerCase()]!;
  if (bytes <= 0) throw new InputError(`--max must be greater than zero, got: ${text}`);
  return Math.round(bytes);
}

export interface BudgetResult {
  /** The limit, in bytes. */
  max: number;
  /** The bundle size compared with the limit: `Report.totalSize`. */
  size: number;
  /** What `size` measures; sizes from different bundlers are not comparable. */
  sizeKind: SizeKind;
  exceeded: boolean;
}

/** Compares the whole bundle, as the report's header shows it, with `max` bytes. */
export function checkBudget(report: Report, max: number): BudgetResult {
  return { max, size: report.totalSize, sizeKind: report.sizeKind, exceeded: report.totalSize > max };
}
