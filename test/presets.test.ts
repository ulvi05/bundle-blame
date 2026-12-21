import { describe, expect, it } from 'vitest';
import { InputError } from '../src/core/errors.js';
import { createGraph } from '../src/core/graph.js';
import { resolvePreset } from '../src/presets/index.js';
import { entryToRoute } from '../src/presets/next.js';
import { mod } from './helpers.js';

describe('entryToRoute', () => {
  it.each([
    ['app/page', '/'],
    ['app/(admin)/dashboard/page', '/dashboard'],
    ['app/blog/[slug]/page', '/blog/[slug]'],
    ['app/@modal/photo/page', '/photo'],
    ['app/layout', '/ (layout)'],
    ['app/(admin)/dashboard/layout', '/dashboard (layout)'],
    ['app/_not-found/page', null],
    ['app/_global-error/page', null],
    ['app/dashboard/loading', null],
    ['pages/index', '/'],
    ['pages/blog/index', '/blog'],
    ['pages/about', '/about'],
    ['pages/_app', '_app'],
    ['main-app', null],
    // Turbopack names entries by route.
    ['/', '/'],
    ['/blog/[slug]', '/blog/[slug]'],
    ['/_not-found', null],
    ['/_global-error', null],
  ])('%s → %s', (entry, route) => {
    expect(entryToRoute(entry)).toBe(route);
  });
});

describe('resolvePreset', () => {
  const webpackGraph = createGraph('webpack', 'stat', [mod({ id: 'a', path: '/p/src/a.js' })], []);
  const nextPackage = { dependencies: { next: '16.0.0' } };

  it('auto-selects next when the project depends on next', () => {
    expect(resolvePreset('auto', { graph: webpackGraph, packageJson: nextPackage }).name).toBe('next');
  });

  it('auto-selects next from the graph when no package.json is found', () => {
    const graph = createGraph('webpack', 'stat', [mod({ id: 'n', path: '/p/node_modules/next/dist/client/index.js' })], []);
    expect(resolvePreset('auto', { graph, packageJson: null }).name).toBe('next');
  });

  it('auto-selects next for Turbopack, whose paths are relative to the project', () => {
    const graph = createGraph('turbopack', 'output', [mod({ id: 'n', path: 'node_modules/next/dist/client/index.js' })], []);
    expect(resolvePreset('auto', { graph, packageJson: { type: 'commonjs' } as never }).name).toBe('next');
  });

  it('leaves the Turbopack route templates and client bootstrap out of chains', () => {
    const next = resolvePreset('next', { graph: webpackGraph, packageJson: null });
    expect(next.isTransparent(mod({ id: 't', path: 'node_modules/next/dist/esm/build/templates/app-page.js' }))).toBe(true);
    expect(next.isTransparent(mod({ id: 'b', path: 'node_modules/next/dist/client/app-next-turbopack.js' }))).toBe(true);
    expect(next.isTransparent(mod({ id: 'l', path: 'node_modules/next/dist/client/link.js' }))).toBe(false);
  });

  it('falls back to none for other projects and bundlers', () => {
    expect(resolvePreset('auto', { graph: webpackGraph, packageJson: { dependencies: {} } }).name).toBe('none');
    const viteGraph = createGraph('vite', 'rendered', [], []);
    expect(resolvePreset('auto', { graph: viteGraph, packageJson: nextPackage }).name).toBe('none');
  });

  it('honours explicit names and rejects unknown ones', () => {
    expect(resolvePreset('none', { graph: webpackGraph, packageJson: nextPackage }).name).toBe('none');
    expect(resolvePreset('next', { graph: webpackGraph, packageJson: null }).name).toBe('next');
    expect(() => resolvePreset('nuxt', { graph: webpackGraph, packageJson: null })).toThrow(InputError);
  });
});
