import { builtinModules } from 'node:module';

const BUILTIN_MODULES = new Set(builtinModules);

/**
 * Package name of a file inside node_modules, or null for first-party code.
 * Uses the last `node_modules/` segment, which handles nested installs,
 * pnpm (`.pnpm/x@1/node_modules/x`) and Yarn PnP cache paths.
 */
export function packageNameFromPath(path: string): string | null {
  const norm = path.replace(/\\/g, '/');
  const marker = 'node_modules/';
  const idx = norm.lastIndexOf(marker);
  if (idx === -1) return null;

  const [first, second] = norm.slice(idx + marker.length).split('/');
  if (!first || first.startsWith('.')) return null;
  if (first.startsWith('@')) return second ? `${first}/${second}` : null;
  return first;
}

/**
 * Package name of an import specifier: `lodash/kebabCase` → `lodash`,
 * `@scope/pkg/sub` → `@scope/pkg`. Null for relative, absolute and built-in
 * specifiers (`./x`, `/x`, `node:fs`, `fs`) and anything not a package.
 */
export function packageNameFromSpecifier(specifier: string): string | null {
  if (specifier === '' || specifier.startsWith('.') || specifier.startsWith('/')) return null;
  if (specifier.startsWith('node:')) return null;
  const [first, second] = specifier.split('/');
  if (!first || BUILTIN_MODULES.has(first)) return null;
  if (first.startsWith('@')) return second ? `${first}/${second}` : null;
  return first;
}
