import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    cli: 'src/cli.ts',
    index: 'src/index.ts',
    plugin: 'src/integrations/rollup.ts',
    next: 'src/integrations/next.ts',
  },
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  // Declarations come from `tsc -p tsconfig.build.json`: tsup's dts step needs the
  // TypeScript compiler API, which the native TypeScript 7 compiler does not ship.
  dts: false,
  clean: true,
  sourcemap: false,
});
