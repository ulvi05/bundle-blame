import { describe, expect, it } from 'vitest';
import { scanImports } from '../../src/scan/imports.js';

describe('scanImports', () => {
  it('classifies each import form and reports its line', async () => {
    const code = [
      "import * as Icons from 'react-icons/fa';",
      "import _ from 'lodash';",
      "import { slugify } from './utils/helpers';",
      "import 'polyfill';",
      "export * from './barrel';",
      "export { a } from 'some-lib';",
      "const m = await import('moment');",
    ].join('\n');

    const sites = await scanImports(code);
    expect(sites).toEqual([
      { specifier: 'react-icons/fa', kind: 'namespace', line: 1 },
      { specifier: 'lodash', kind: 'default', line: 2 },
      { specifier: './utils/helpers', kind: 'named', line: 3 },
      { specifier: 'polyfill', kind: 'side-effect', line: 4 },
      { specifier: './barrel', kind: 'reexport', line: 5 },
      { specifier: 'some-lib', kind: 'reexport', line: 6 },
      { specifier: 'moment', kind: 'dynamic', line: 7 },
    ]);
  });

  it('reads imports above JSX, which es-module-lexer cannot parse', async () => {
    const code = [
      "import React from 'react';",
      "import { x } from './x';",
      'export default function App() { return <nav>{x}</nav>; }',
      "import late from 'late-lib';",
    ].join('\n');

    const sites = await scanImports(code);
    expect(sites.map((s) => s.specifier)).toEqual(['react', './x']);
    expect(sites[0]).toMatchObject({ kind: 'default', line: 1 });
  });

  it('reads the namespace import of a client component that contains JSX', async () => {
    const code = [
      "'use client';",
      "import * as Icons from 'react-icons/fa';",
      "import { slugify } from '../utils/helpers';",
      'export default function Navbar() {',
      '  const names = Object.keys(Icons).slice(0, 3);',
      '  return <nav>{names.map((n) => <Icons.FaHome key={n} title={slugify(n)} />)}</nav>;',
      '}',
    ].join('\n');

    expect(await scanImports(code)).toEqual([
      { specifier: 'react-icons/fa', kind: 'namespace', line: 2 },
      { specifier: '../utils/helpers', kind: 'named', line: 3 },
    ]);
  });

  it('reads imports above TypeScript annotations', async () => {
    const code = "import _ from 'lodash';\nconst total: number = 1;\n";
    expect(await scanImports(code)).toEqual([{ specifier: 'lodash', kind: 'default', line: 1 }]);
  });

  it('skips non-literal dynamic imports', async () => {
    expect(await scanImports('const m = await import(name);')).toEqual([]);
  });

  it('returns no imports for a file without any', async () => {
    expect(await scanImports('export const x = 1;')).toEqual([]);
  });
});
