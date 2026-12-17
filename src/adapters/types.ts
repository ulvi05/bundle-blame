import type { BundleGraph } from '../core/graph.js';

/** Converts one bundler's output format into the shared BundleGraph. */
export interface Adapter {
  /** Format name shown to the user, e.g. `webpack stats`. */
  name: string;
  /** True if the parsed JSON looks like this adapter's input. */
  detect(json: unknown): boolean;
  /** Throws InputError when the data is recognised but unusable. */
  toGraph(json: unknown): BundleGraph;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
