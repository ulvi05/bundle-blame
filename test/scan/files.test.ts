import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createGraph, type GraphModule } from '../../src/core/graph.js';
import { packageNameFromSpecifier } from '../../src/core/package-name.js';
import { scanSources } from '../../src/scan/files.js';
import { mod } from '../helpers.js';

let root: string;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'bundle-blame-scan-'));
  await mkdir(join(root, 'src', 'utils'), { recursive: true });
  await writeFile(join(root, 'src', 'utils', 'index.js'), "export * from './a';\nexport * from './b';\nexport { c } from './c';\n");
  await writeFile(join(root, 'src', 'page.jsx'), "import _ from 'lodash';\nexport default () => <div>{_.x}</div>;\n");
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

function graphOf(modules: GraphModule[]) {
  return createGraph('esbuild', 'output', modules, []);
}

describe('scanSources', () => {
  it('scans first-party files, resolving relative paths against the root', async () => {
    const scans = await scanSources(
      graphOf([
        mod({ id: 'index', name: 'utils/index.js', path: 'src/utils/index.js' }),
        mod({ id: 'page', name: 'page.jsx', path: join(root, 'src', 'page.jsx') }),
      ]),
      root,
    );
    const byName = Object.fromEntries(scans.map((s) => [s.moduleName, s]));

    expect(byName['utils/index.js']).toMatchObject({
      file: join(root, 'src', 'utils', 'index.js'),
      reexports: 3,
      firstReexportLine: 1,
    });
    expect(byName['page.jsx']!.imports).toEqual([{ specifier: 'lodash', kind: 'default', line: 1 }]);
  });

  it('skips node_modules, virtual modules, non-script files and missing files', async () => {
    const scans = await scanSources(
      graphOf([
        mod({ id: 'lib', name: 'lodash', path: join(root, 'node_modules', 'lodash', 'index.js') }),
        mod({ id: 'virtual', name: '\0helper', path: '\0helper' }),
        mod({ id: 'css', name: 'a.css', path: join(root, 'src', 'a.css') }),
        mod({ id: 'missing', name: 'gone.js', path: join(root, 'src', 'gone.js') }),
        mod({ id: 'empty', name: 'empty', path: '' }),
      ]),
      root,
    );
    expect(scans).toEqual([]);
  });

  it('reads each file once even when several modules point at it', async () => {
    const page = join(root, 'src', 'page.jsx');
    const scans = await scanSources(
      graphOf([
        mod({ id: 'a', name: 'page.jsx', path: page }),
        mod({ id: 'b', name: 'page.jsx (inner)', path: page }),
      ]),
      root,
    );
    expect(scans).toHaveLength(1);
  });
});

describe('packageNameFromSpecifier', () => {
  it.each([
    ['lodash', 'lodash'],
    ['lodash/kebabCase', 'lodash'],
    ['@scope/pkg', '@scope/pkg'],
    ['@scope/pkg/sub/path', '@scope/pkg'],
    ['./helpers', null],
    ['../up', null],
    ['/abs/path', null],
    ['node:fs', null],
    ['fs', null],
    ['path/posix', null],
    ['@scope', null],
    ['', null],
  ])('%s → %s', (specifier, expected) => {
    expect(packageNameFromSpecifier(specifier)).toBe(expected);
  });
});
