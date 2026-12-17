import { describe, expect, it } from 'vitest';
import { packageNameFromPath } from '../../src/core/package-name.js';

describe('packageNameFromPath', () => {
  it.each([
    ['/proj/node_modules/lodash/debounce.js', 'lodash'],
    ['node_modules/lodash/lodash.js', 'lodash'],
    ['/proj/node_modules/@floating-ui/dom/dist/x.mjs', '@floating-ui/dom'],
    ['/proj/node_modules/.pnpm/lodash@4.17.21/node_modules/lodash/lodash.js', 'lodash'],
    ['/proj/node_modules/.pnpm/@babel+runtime@7/node_modules/@babel/runtime/helpers/x.js', '@babel/runtime'],
    ['/proj/node_modules/a/node_modules/b/index.js', 'b'],
    ['C:\\proj\\node_modules\\moment\\moment.js', 'moment'],
    ['/proj/.yarn/cache/lodash-npm-4.17.21-6382451519-eb835a2e51.zip/node_modules/lodash/lodash.js', 'lodash'],
  ])('%s → %s', (path, expected) => {
    expect(packageNameFromPath(path)).toBe(expected);
  });

  it.each(['/proj/components/Navbar.tsx', '/proj/node_modules/.pnpm/lock.yaml', '/proj/node_modules/@scope', ''])(
    '%s → null',
    (path) => {
      expect(packageNameFromPath(path)).toBeNull();
    },
  );
});
