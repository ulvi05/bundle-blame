import { esbuildAdapter } from './esbuild.js';
import { graphAdapter } from './graph.js';
import type { Adapter } from './types.js';
import { webpackAdapter } from './webpack.js';

/** Checked in order; the most specific formats come first. */
export const adapters: readonly Adapter[] = [graphAdapter, esbuildAdapter, webpackAdapter];

export function adapterFor(json: unknown): Adapter | undefined {
  return adapters.find((adapter) => adapter.detect(json));
}

export type { Adapter } from './types.js';
