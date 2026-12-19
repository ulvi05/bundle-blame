import pc from 'picocolors';
import type { PackageReport, Report } from '../analyze.js';
import type { Suggestion } from '../advice/types.js';
import type { BudgetResult } from '../budget.js';
import type { SizeKind } from '../core/graph.js';

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

/** Thresholds suit unminified sizes; minified output (esbuild) reads a bit milder. */
function severity(size: number): string {
  if (size >= 100 * 1024) return '🔴';
  if (size >= 30 * 1024) return '🟠';
  return '🟡';
}

/** One sentence saying what the sizes in a report measure. */
export const SIZE_NOTES: Record<SizeKind, string> = {
  stat: 'Sizes are webpack stat sizes: before minification and gzip.',
  rendered: 'Sizes are rendered sizes: after tree-shaking, before minification and gzip.',
  output: 'Sizes are bytes in the output files, before gzip.',
};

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

function formatPackage(p: PackageReport, index: number, nameWidth: number, entriesTitle: string): string {
  const rank = pc.dim(`${String(index + 1).padStart(2)}.`);
  const name = pc.bold(p.name.padEnd(nameWidth));
  const size = formatBytes(p.size).padStart(9);
  const share = pc.dim(`(${(p.share * 100).toFixed(1)}%)`);
  const lines = [`${rank} ${severity(p.size)} ${name} ${size}  ${share}`];

  const chain = p.chain.length > 0 ? p.chain.join(pc.dim(' → ')) : pc.dim('(no import chain found)');
  const root = p.chainRoot ? `${pc.cyan(p.chainRoot)}${pc.dim(' ▸ ')}` : '';
  lines.push(`       ${root}${chain}`);

  if (p.entries.length > 0) {
    lines.push(`       ${pc.dim(`${entriesTitle}:`)} ${formatEntries(p.entries)}`);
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

export function renderTerminal(report: Report): string {
  const out: string[] = [];
  const preset = report.preset === 'none' ? '' : `, ${report.preset}`;
  out.push(
    `📦 ${pc.bold('Bundle')}: ${formatBytes(report.totalSize)}` +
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
      out.push(formatPackage(p, i, nameWidth, report.entriesTitle));
      out.push('');
    });
  }

  if (report.hiddenFramework.length > 0) {
    out.push(pc.dim(`Hidden framework packages: ${report.hiddenFramework.join(', ')} (show them with --all)`));
  }
  out.push(pc.dim(SIZE_NOTES[report.sizeKind]));
  return out.join('\n');
}
