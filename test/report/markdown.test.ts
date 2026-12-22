import { describe, expect, it } from 'vitest';
import { analyze, type Report } from '../../src/analyze.js';
import { checkBudget } from '../../src/budget.js';
import { createGraph } from '../../src/core/graph.js';
import { escapeMarkdown, MARKDOWN_MARKER, renderMarkdown } from '../../src/report/markdown.js';
import { mod } from '../helpers.js';

const graph = createGraph(
  'esbuild',
  'gzip',
  [
    mod({ id: 'main', name: 'src/main.js', path: 'src/main.js', size: 2048, entries: ['main'] }),
    mod({
      id: 'moment',
      name: 'moment',
      path: 'node_modules/moment/moment.js',
      size: 20 * 1024,
      outputSize: 60 * 1024,
      importers: ['main'],
      entries: ['main'],
    }),
  ],
  [{ name: 'main', moduleId: 'main' }],
);

function report(extra: Partial<Report> = {}): Report {
  const base = analyze(graph);
  return {
    ...base,
    packages: base.packages.map((p) => ({
      ...p,
      suggestions: [
        { kind: 'replace' as const, message: 'Replace moment with dayjs.', file: 'src/main.js', line: 3, savingBytes: 16 * 1024 },
      ],
    })),
    ...extra,
  };
}

describe('renderMarkdown', () => {
  const md = renderMarkdown(report());

  it('starts with a marker a CI job can find its comment by', () => {
    expect(md.split('\n')[0]).toBe(MARKDOWN_MARKER);
    expect(md).toContain('## 📦 bundle-blame');
  });

  it('gives the total, the packages with their chain, and the size kind', () => {
    expect(md).toContain('**22.0 KB** gzip · 60.0 KB on disk · 1 package · esbuild');
    expect(md).toContain('| # | Package | gzip | Share | Import chain |');
    expect(md).toContain('| 1 | **moment** | 20.0 KB | 90.9% | `main ▸ src/main.js → moment` |');
    expect(md).toContain('<sub>Sizes are gzip sizes of the output files on disk.');
  });

  it('folds the fix suggestions with their file, line and saving', () => {
    expect(md).toContain('<summary>💡 1 fix suggestion</summary>');
    expect(md).toContain('- **moment**: Replace moment with dayjs. — `src/main.js:3`, saves ~16.0 KB (estimate)');
  });

  it('shows the --max result in the headline', () => {
    expect(renderMarkdown(report(), { budget: checkBudget(report(), 30 * 1024) })).toContain('✅ Within the 30.0 KB limit');
    expect(renderMarkdown(report(), { budget: checkBudget(report(), 10 * 1024) })).toContain(
      '❌ Over the 10.0 KB limit by **12.0 KB**',
    );
  });

  it('says when sizes are not gzip, and why', () => {
    const raw = renderMarkdown(report({ sizeKind: 'stat', totalOutputSize: undefined, sizeWarning: 'The output files are not on disk.' }));
    expect(raw).toContain('| # | Package | Size | Share | Import chain |');
    expect(raw).not.toContain(' gzip ·');
    expect(raw).toContain('> [!WARNING]\n> The output files are not on disk.');
  });

  it('handles a bundle without packages', () => {
    expect(renderMarkdown(report({ packages: [] }))).toContain('No packages from node_modules found in the bundle.');
  });
});

describe('escapeMarkdown', () => {
  it('keeps table cells and HTML intact', () => {
    expect(escapeMarkdown('a|b <script>\nnext')).toBe('a\\|b &lt;script&gt; next');
  });
});
