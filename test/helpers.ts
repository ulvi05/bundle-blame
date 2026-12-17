import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { GraphModule } from '../src/core/graph.js';

export function readFixture<T = unknown>(name: string): T {
  return JSON.parse(readFileSync(fileURLToPath(new URL(`./fixtures/${name}`, import.meta.url)), 'utf8')) as T;
}

/** A GraphModule with defaults, for hand-built graphs. */
export function mod(partial: Partial<GraphModule> & { id: string }): GraphModule {
  return { name: partial.id, path: '', size: 1, importers: [], entries: [], ...partial };
}
