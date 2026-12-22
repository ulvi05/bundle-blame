import pc from 'picocolors';
import type { PackageReport, Report } from '../analyze.js';
import type { Suggestion } from '../advice/types.js';
import type { BudgetResult } from '../budget.js';
import type { Comparison, PackageChange } from '../compare.js';
import type { SizeKind } from '../core/graph.js';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/** `+24.6 KB`, `−1.2 KB` (a real minus sign), `±0 B`. */
export function formatDelta(bytes: number): string {
  if (bytes === 0) return '±0 B';
  return `${bytes > 0 ? '+' : '−'}${formatBytes(Math.abs(bytes))}`;
}

/** `+24.6 KB (+4.0%)`; the percentage is left out when the base was empty. */
export function formatChange(comparison: Comparison): string {
  const delta = formatDelta(comparison.delta);
  if (comparison.ratio === null) return delta;
  const sign = comparison.ratio > 0 ? '+' : comparison.ratio < 0 ? '−' : '±';
  return `${delta} (${sign}${Math.abs(comparison.ratio * 100).toFixed(1)}%)`;
}

/** Changes shown in a report; the rest are counted. */
export const MAX_CHANGES_SHOWN = 10;

/**
 * Red and orange thresholds per size kind. The raw kinds are unminified (esbuild's
 * output reads a bit milder); gzip is what the browser downloads, about 3–4× smaller.
 */
const SEVERITY: Record<SizeKind, [red: number, orange: number]> = {
  stat: [100 * 1024, 30 * 1024],
  rendered: [100 * 1024, 30 * 1024],
  output: [100 * 1024, 30 * 1024],
  gzip: [30 * 1024, 10 * 1024],
  compressed: [30 * 1024, 10 * 1024],
};

function severity(size: number, kind: SizeKind): string {
  const [red, orange] = SEVERITY[kind];
  if (size >= red) return '🔴';
  if (size >= orange) return '🟠';
  return '🟡';
}

/** One sentence saying what the sizes in a report measure. */
export const SIZE_NOTES: Record<SizeKind, string> = {
  stat: 'Sizes are webpack stat sizes: before minification and gzip.',
  rendered: 'Sizes are rendered sizes: after tree-shaking, before minification and gzip.',
  output: 'Sizes are bytes in the output files, before gzip.',
  gzip:
    'Sizes are gzip sizes of the output files on disk. The total is measured; ' +
    'each package\'s share is an estimate, split by its size in the bundler\'s stats.',
  compressed:
    'Sizes are the bundler\'s compressed size of each module, a little above the gzip size of whole files; ' +
    '"minified" is the module\'s bytes in the output files.',
};

/** Words after the two sizes of a measured report: `24.5 KB gzip · 68.4 KB on disk`. */
function sizeWords(kind: SizeKind): [size: string, output: string] {
  return kind === 'compressed' ? ['compressed', 'minified'] : ['gzip', 'on disk'];
}

const MAX_ENTRIES_SHOWN = 4;

function formatEntries(entries: string[]): string {
  if (entries.length <= MAX_ENTRIES_SHOWN) return entries.join(', ');
  const rest = pc.dim(`(+${entries.length - MAX_ENTRIES_SHOWN})`);
  return `${entries.slice(0, MAX_ENTRIES_SHOWN).join(', ')} ${rest}`;
}

/** `💡 message` plus a dim second line with the source location and the estimated saving. */
export function formatSuggestion(s: Suggestion): string[] {
  const lines = [`💡 ${s.message}`];
  const details: string[] = [];
  if (s.file) details.push(s.line ? `${s.file}:${s.line}` : s.file);
  if (s.savingBytes) details.push(`saves ~${formatBytes(s.savingBytes)} (estimate)`);
  if (details.length > 0) lines.push(`   ${pc.dim(details.join(' · '))}`);
  return lines;
}

function formatPackage(p: PackageReport, index: number, nameWidth: number, report: Report): string {
  const rank = pc.dim(`${String(index + 1).padStart(2)}.`);
  const name = pc.bold(p.name.padEnd(nameWidth));
  const size = formatBytes(p.size).padStart(9);
  const [sizeWord, outputWord] = sizeWords(report.sizeKind);
  const onDisk =
    p.outputSize === undefined ? '' : pc.dim(` ${sizeWord} · ${formatBytes(p.outputSize).padStart(9)} ${outputWord}`);
  const share = pc.dim(`(${(p.share * 100).toFixed(1)}%)`);
  const lines = [`${rank} ${severity(p.size, report.sizeKind)} ${name} ${size}${onDisk}  ${share}`];

  const chain = p.chain.length > 0 ? p.chain.join(pc.dim(' → ')) : pc.dim('(no import chain found)');
  const root = p.chainRoot ? `${pc.cyan(p.chainRoot)}${pc.dim(' ▸ ')}` : '';
  lines.push(`       ${root}${chain}`);

  if (p.entries.length > 0) {
    lines.push(`       ${pc.dim(`${report.entriesTitle}:`)} ${formatEntries(p.entries)}`);
  }
  for (const s of p.suggestions) {
    for (const line of formatSuggestion(s)) lines.push(`       ${line}`);
  }
  return lines.join('\n');
}

const SIZE_KIND_SHORT: Record<SizeKind, string> = {
  stat: 'webpack stat size, before minification and gzip',
  rendered: 'rendered size, before minification and gzip',
  output: 'output file size, before gzip',
  gzip: 'gzip size of the output files',
  compressed: 'compressed size of the modules, as the bundler reports it',
};

/** One line for `--max`: within the limit, or over it and by how much. */
export function formatBudget(result: BudgetResult): string {
  const size = formatBytes(result.size);
  const max = formatBytes(result.max);
  const kind = pc.dim(`(${SIZE_KIND_SHORT[result.sizeKind]})`);
  if (!result.exceeded) {
    return `${pc.green('✔')} Bundle size ${size} is within the --max limit of ${max} ${kind}`;
  }
  const over = formatBytes(result.size - result.max);
  return `${pc.red('✖')} Bundle size ${pc.bold(size)} is over the --max limit of ${max} by ${over} ${kind}`;
}

function changeLine(c: PackageChange, nameWidth: number): string {
  const name = c.name.padEnd(nameWidth);
  if (c.before === null) return `   ${pc.red('+')} ${name} ${formatBytes(c.after!).padStart(9)}  ${pc.dim('new')}`;
  if (c.after === null) return `   ${pc.green('−')} ${name} ${formatBytes(c.before).padStart(9)}  ${pc.dim('removed')}`;
  const arrow = c.delta > 0 ? pc.red('▲') : pc.green('▼');
  return `   ${arrow} ${name} ${formatDelta(c.delta).padStart(9)}  ${pc.dim(`${formatBytes(c.before)} → ${formatBytes(c.after)}`)}`;
}

function renderComparison(comparison: Comparison): string[] {
  const change = formatChange(comparison);
  const colour = comparison.delta > 0 ? pc.red : comparison.delta < 0 ? pc.green : pc.dim;
  const lines = [`${pc.bold('Compared with the base report')}: ${colour(change)}`];
  const shown = comparison.packages.slice(0, MAX_CHANGES_SHOWN);
  const nameWidth = Math.max(0, ...shown.map((c) => c.name.length));
  for (const c of shown) lines.push(changeLine(c, nameWidth));
  const rest = comparison.packages.length - shown.length;
  if (rest > 0) lines.push(pc.dim(`   (+${rest} more)`));
  if (comparison.packages.length === 0) lines.push(pc.dim('   No package changed.'));
  if (comparison.warning) lines.push(pc.yellow(`⚠ ${comparison.warning}`));
  return lines;
}

export interface TerminalOptions {
  /** From `--compare`: the change against a base report. */
  comparison?: Comparison | null;
}

export function renderTerminal(report: Report, options: TerminalOptions = {}): string {
  const out: string[] = [];
  const preset = report.preset === 'none' ? '' : `, ${report.preset}`;
  const [sizeWord, outputWord] = sizeWords(report.sizeKind);
  out.push(
    `📦 ${pc.bold('Bundle')}: ${formatBytes(report.totalSize)}` +
      (report.totalOutputSize === undefined ? '' : ` ${sizeWord}${pc.dim(` · ${formatBytes(report.totalOutputSize)} ${outputWord}`)}`) +
      pc.dim(
        ` · node_modules: ${formatBytes(report.nodeModulesSize)} · ${report.packageCount} packages` +
          ` · ${report.bundler}${preset}`,
      ),
  );
  out.push('');

  if (report.packages.length === 0) {
    out.push(pc.green('No packages from node_modules found in the bundle.'));
    out.push('');
  } else {
    out.push(pc.bold(`Top ${report.packages.length} heaviest packages:`));
    out.push('');
    const nameWidth = Math.max(...report.packages.map((p) => p.name.length));
    report.packages.forEach((p, i) => {
      out.push(formatPackage(p, i, nameWidth, report));
      out.push('');
    });
  }

  if (options.comparison) out.push(...renderComparison(options.comparison), '');

  if (report.hiddenFramework.length > 0) {
    out.push(pc.dim(`Hidden framework packages: ${report.hiddenFramework.join(', ')} (show them with --all)`));
  }
  out.push(pc.dim(SIZE_NOTES[report.sizeKind]));
  if (report.sizeWarning) out.push(pc.yellow(`⚠ ${report.sizeWarning}`));
  return out.join('\n');
}
