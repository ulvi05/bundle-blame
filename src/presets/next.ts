import { hasDependency } from '../core/package-json.js';
import type { Preset } from './types.js';

/**
 * Modules that only exist to start an entry; they are noise in a chain. webpack: Next's
 * entry loaders. Turbopack: the route templates and the client bootstrap.
 */
const NEXT_ENTRY_MODULE =
  /next-(flight-client-entry|client-pages|app)-loader|\/build\/webpack\/loaders\/|next\/dist\/(?:esm\/)?build\/templates\/|next\/dist\/client\/(?:app-)?next-turbopack\.js$/;

/**
 * Next.js entry name → route.
 * `app/(shop)/dashboard/page` → `/dashboard`, `app/layout` → `/ (layout)`,
 * `pages/blog/index` → `/blog`. Turbopack names entries by route already: `/dashboard`.
 * Returns null for entries that are not user pages (main, webpack, Next's
 * built-in `app/_not-found/page`…).
 */
export function entryToRoute(entry: string): string | null {
  if (entry.startsWith('/')) {
    // `/_not-found`, `/_global-error`, `/_app`…: Next's own entries.
    return entry.split('/').some((s) => s.startsWith('_')) ? null : entry;
  }
  if (entry.startsWith('app/')) {
    const segments = entry.slice('app/'.length).split('/');
    const kind = segments.pop();
    if (kind !== 'page' && kind !== 'layout') return null;
    // `_folder` is private in the app router; Next uses it for its own entries.
    if (segments.some((s) => s.startsWith('_'))) return null;
    const kept = segments.filter((s) => !(s.startsWith('(') && s.endsWith(')')) && !s.startsWith('@'));
    const route = '/' + kept.join('/');
    return kind === 'layout' ? `${route} (layout)` : route;
  }
  if (entry.startsWith('pages/')) {
    const page = entry.slice('pages/'.length);
    if (page.startsWith('_')) return page; // _app, _error, _document
    return '/' + page.replace(/(^|\/)index$/, '');
  }
  return null;
}

export const nextPreset: Preset = {
  name: 'next',
  entriesTitle: 'Pages',
  // Next ships React from next/dist/compiled, so react-dom often shows up as part of `next`.
  frameworkPackages: new Set(['next', 'react', 'react-dom', 'scheduler', 'styled-jsx']),
  entryLabel: entryToRoute,
  isTransparent: (module) => NEXT_ENTRY_MODULE.test(module.path),
  matches: ({ graph, packageJson }) =>
    (graph.bundler === 'webpack' || graph.bundler === 'turbopack') &&
    (hasDependency(packageJson, 'next') ||
      graph.modules.some((m) => /(?:^|\/)node_modules\/next\/dist\//.test(m.path))),
};
