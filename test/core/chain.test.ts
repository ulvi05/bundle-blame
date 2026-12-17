import { describe, expect, it } from 'vitest';
import { chainLabels, findChain } from '../../src/core/chain.js';
import type { GraphModule, ModuleIndex } from '../../src/core/graph.js';
import { mod } from '../helpers.js';

function indexOf(modules: GraphModule[]): ModuleIndex {
  return new Map(modules.map((m) => [m.id, m]));
}

describe('findChain', () => {
  it('returns the shortest path from a root to the target', () => {
    const index = indexOf([
      mod({ id: 'page' }),
      mod({ id: 'long1', importers: ['page'] }),
      mod({ id: 'long2', importers: ['long1'] }),
      mod({ id: 'short', importers: ['page'] }),
      mod({ id: 'pkg', importers: ['long2', 'short'] }),
    ]);
    expect(findChain(index, ['pkg'])).toEqual(['page', 'short', 'pkg']);
  });

  it('starts from whichever module of the package is closest to a root', () => {
    const index = indexOf([
      mod({ id: 'page' }),
      mod({ id: 'pkg/inner', importers: ['pkg/main'] }),
      mod({ id: 'pkg/main', importers: ['page'] }),
    ]);
    expect(findChain(index, ['pkg/inner', 'pkg/main'])).toEqual(['page', 'pkg/main']);
  });

  it('ignores importers that are not in the graph', () => {
    const index = indexOf([mod({ id: 'a', importers: ['missing'] })]);
    expect(findChain(index, ['a'])).toEqual(['a']);
  });

  it('terminates on cycles without a root', () => {
    const index = indexOf([mod({ id: 'a', importers: ['b'] }), mod({ id: 'b', importers: ['a'] })]);
    expect(findChain(index, ['a'])).toEqual(['b', 'a']);
  });

  it('returns null for unknown targets', () => {
    expect(findChain(indexOf([]), ['missing'])).toBeNull();
  });
});

describe('chainLabels', () => {
  it('skips null labels and collapses consecutive duplicates', () => {
    const index = indexOf([mod({ id: 'loader' }), mod({ id: 'cmp' }), mod({ id: 'lib/a' }), mod({ id: 'lib/b' })]);
    const label = (m: GraphModule) => (m.id === 'loader' ? null : m.id.startsWith('lib/') ? 'lib' : m.id);
    expect(chainLabels(index, ['loader', 'cmp', 'lib/a', 'lib/b'], label)).toEqual(['cmp', 'lib']);
  });
});
