import { init, parse } from 'es-module-lexer';

export type ImportKind =
  /** `import * as X from 'pkg'` or `export * as X from 'pkg'`: loads every export. */
  | 'namespace'
  /** `import X from 'pkg'`. */
  | 'default'
  /** `import { a, b } from 'pkg'`. */
  | 'named'
  /** `import 'pkg'`: no bindings. */
  | 'side-effect'
  /** `import('pkg')`: lazy chunk. */
  | 'dynamic'
  /** `export … from 'pkg'` or `export * from './x'`: re-exports. */
  | 'reexport';

export interface ImportSite {
  /** The module specifier as written, e.g. `lodash/kebabCase` or `./helpers`. */
  specifier: string;
  kind: ImportKind;
  /** 1-based line of the statement. */
  line: number;
}

type LexerResult = ReturnType<typeof parse>;

const ready = init;

/** Line of the parse error in es-module-lexer messages, e.g. `Parse error @:4:60`. */
const ERROR_LINE = /@:(\d+):\d+/;

function classify(clause: string, dynamic: boolean): ImportKind {
  if (dynamic) return 'dynamic';
  if (clause.startsWith('export')) return 'reexport';
  if (/\*/.test(clause)) return 'namespace';
  if (clause === 'import') return 'side-effect';
  if (clause.includes('{')) return 'named';
  return 'default';
}

/** Converts the lexer's import list into sites; `source` must be the text that was parsed. */
function toSites(source: string, [imports]: LexerResult): ImportSite[] {
  const sites: ImportSite[] = [];
  for (const imp of imports) {
    if (imp.n === undefined) continue; // non-literal dynamic import
    // `s` is where the specifier starts, one past the opening quote for static imports.
    const clauseEnd = imp.d > -1 ? imp.ss + 6 : imp.s - 1;
    const clause = source.slice(imp.ss, clauseEnd).trim();
    const line = source.slice(0, imp.ss).split('\n').length;
    sites.push({ specifier: imp.n, kind: classify(clause, imp.d > -1), line });
  }
  return sites;
}

/**
 * The module header: the leading lines that hold only imports, re-exports,
 * comments, directives and blank lines. It ends at the first line of real code
 * (a declaration, a function, JSX …).
 */
function headerOf(code: string): string {
  const lines = code.split('\n');
  let end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const isHeader =
      line.trim() === '' ||
      /^\s/.test(line) || // continuation of a multi-line import list
      /^import\b/.test(line) ||
      /^export\s*(\{|\*)/.test(line) || // `export {` / `export *`: re-exports only
      /^[}\]),]/.test(line) || // closing lines of a multi-line import
      /^(\/\/|\/\*|\*)/.test(line) ||
      /^['"]use /.test(line);
    if (!isHeader) {
      end = i;
      break;
    }
  }
  return lines.slice(0, end).join('\n');
}

/**
 * Import and re-export statements of a JavaScript or TypeScript module, with
 * their line numbers.
 *
 * es-module-lexer only understands plain JavaScript. A file it can parse is read
 * in full (including dynamic `import()`). A file with JSX or type annotations is
 * read only up to its module header, the leading block of imports; imports and
 * lazy `import()` calls below the first line of code are not seen.
 */
export async function scanImports(code: string): Promise<ImportSite[]> {
  await ready;
  try {
    return toSites(code, parse(code));
  } catch {
    // Not plain JavaScript: fall back to the header below.
  }

  let source = headerOf(code);
  for (;;) {
    let result: LexerResult;
    try {
      result = parse(source);
    } catch (err) {
      const match = ERROR_LINE.exec((err as Error).message ?? '');
      const line = match ? Number(match[1]) : 0;
      // The lexer reports some errors (e.g. an unclosed brace) at 1:1, which says
      // nothing about where the problem is. Stop there rather than guess.
      // Otherwise each retry keeps strictly fewer lines, so this loop always ends.
      if (line <= 1) return [];
      source = source.split('\n').slice(0, line - 1).join('\n');
      continue;
    }
    return toSites(source, result);
  }
}
