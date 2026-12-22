import type { PackageReport, Report } from '../analyze.js';
import type { BudgetResult } from '../budget.js';
import type { Comparison, PackageChange } from '../compare.js';
import type { SizeKind } from '../core/graph.js';
import { formatBytes, formatChange, formatDelta, MAX_CHANGES_SHOWN, SIZE_NOTES } from './terminal.js';

/*
 * The report as GitHub-flavoured Markdown, for pull request comments, job
 * summaries and any CI that shows Markdown. Same content as the terminal report.
 */

/** First line of every Markdown report; lets a CI job find its earlier comment and update it. */
export const MARKDOWN_MARKER = '<!-- bundle-blame -->';

export interface MarkdownOptions {
  budget?: BudgetResult | null;
  /** From `--compare`: the change against a base report. */
  comparison?: Comparison | null;
}

/** Column heading for sizes of this kind. */
function sizeHeading(kind: SizeKind): string {
  if (kind === 'gzip') return 'gzip';
  if (kind === 'compressed') return 'Compressed';
  return 'Size';
}

/** Text that is safe inside a table cell or a summary: no pipes, no HTML, one line. */
export function escapeMarkdown(text: string): string {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\s*\n\s*/g, ' ');
}

/** One line, with no HTML: for text outside tables, where pipes and code spans stay as they are. */
function oneLine(text: string): string {
  return text.replace(/</g, '&lt;').replace(/\s*\n\s*/g, ' ');
}

/** `/ ▸ app/layout.jsx → components/Navbar.jsx → lodash`, as code so paths are not read as Markdown. */
function chainText(p: PackageReport): string {
  if (p.chain.length === 0) return '_no import chain found_';
  const root = p.chainRoot ? `${p.chainRoot} ▸ ` : '';
  // Code spans cannot contain their own backtick; chains of file paths do not have one.
  return `\`${(root + p.chain.join(' → ')).replace(/`/g, "'").replace(/\|/g, '\\|')}\``;
}

export function formatBudgetMarkdown(budget: BudgetResult): string {
  const max = formatBytes(budget.max);
  if (!budget.exceeded) return `✅ Within the ${max} limit`;
  return `❌ Over the ${max} limit by **${formatBytes(budget.size - budget.max)}**`;
}

function headline(report: Report, options: MarkdownOptions): string {
  const parts = [`**${formatBytes(report.totalSize)}**${report.sizeKind === 'gzip' ? ' gzip' : ''}`];
  if (options.comparison) parts.push(`**${formatChange(options.comparison)}** vs base`);
  if (report.totalOutputSize !== undefined) parts.push(`${formatBytes(report.totalOutputSize)} on disk`);
  parts.push(`${report.packageCount} ${report.packageCount === 1 ? 'package' : 'packages'}`, report.bundler);
  if (options.budget) parts.push(formatBudgetMarkdown(options.budget));
  return parts.join(' · ');
}

function changeCell(c: PackageChange): string {
  if (c.before === null) return `🆕 ${formatDelta(c.delta)}`;
  if (c.after === null) return `🗑️ ${formatDelta(c.delta)}`;
  return `${c.delta > 0 ? '🔺' : '🔽'} ${formatDelta(c.delta)}`;
}

function comparisonSection(comparison: Comparison, kind: SizeKind): string[] {
  const out = ['### Changes vs base', ''];
  if (comparison.packages.length === 0) {
    out.push('No package changed.', '');
  } else {
    const heading = sizeHeading(kind);
    out.push(`| Package | Before (${heading}) | After (${heading}) | Change |`, '| --- | ---: | ---: | ---: |');
    for (const c of comparison.packages.slice(0, MAX_CHANGES_SHOWN)) {
      const before = c.before === null ? '—' : formatBytes(c.before);
      const after = c.after === null ? '—' : formatBytes(c.after);
      out.push(`| **${escapeMarkdown(c.name)}** | ${before} | ${after} | ${changeCell(c)} |`);
    }
    const rest = comparison.packages.length - MAX_CHANGES_SHOWN;
    if (rest > 0) out.push('', `_and ${rest} more_`);
    out.push('');
  }
  if (comparison.warning) out.push('> [!NOTE]', `> ${oneLine(comparison.warning)}`, '');
  return out;
}

function packageTable(report: Report): string[] {
  const lines = [
    `| # | Package | ${sizeHeading(report.sizeKind)} | Share | Import chain |`,
    '| ---: | --- | ---: | ---: | --- |',
  ];
  report.packages.forEach((p, i) => {
    const share = `${(p.share * 100).toFixed(1)}%`;
    lines.push(`| ${i + 1} | **${escapeMarkdown(p.name)}** | ${formatBytes(p.size)} | ${share} | ${chainText(p)} |`);
  });
  return lines;
}

function suggestionLines(report: Report): string[] {
  const lines: string[] = [];
  for (const p of report.packages) {
    for (const s of p.suggestions) {
      const details: string[] = [];
      if (s.file) details.push(`\`${s.line ? `${s.file}:${s.line}` : s.file}\``);
      if (s.savingBytes) details.push(`saves ~${formatBytes(s.savingBytes)} (estimate)`);
      const tail = details.length > 0 ? ` — ${details.join(', ')}` : '';
      lines.push(`- **${oneLine(p.name)}**: ${oneLine(s.message)}${tail}`);
    }
  }
  return lines;
}

export function renderMarkdown(report: Report, options: MarkdownOptions = {}): string {
  const out = [MARKDOWN_MARKER, '## 📦 bundle-blame', '', headline(report, options), ''];

  if (options.comparison) out.push(...comparisonSection(options.comparison, report.sizeKind));

  if (report.packages.length === 0) {
    out.push('No packages from node_modules found in the bundle.', '');
  } else {
    if (options.comparison) out.push('### Heaviest packages', '');
    out.push(...packageTable(report), '');
    const suggestions = suggestionLines(report);
    if (suggestions.length > 0) {
      const count = suggestions.length === 1 ? '1 fix suggestion' : `${suggestions.length} fix suggestions`;
      out.push('<details>', `<summary>💡 ${count}</summary>`, '', ...suggestions, '', '</details>', '');
    }
  }

  const notes = [SIZE_NOTES[report.sizeKind]];
  if (report.hiddenFramework.length > 0) {
    notes.push(`Hidden framework packages: ${report.hiddenFramework.join(', ')}.`);
  }
  out.push(`<sub>${oneLine(notes.join(' '))}</sub>`);
  if (report.sizeWarning) out.push('', '> [!WARNING]', `> ${oneLine(report.sizeWarning)}`);
  return out.join('\n');
}
