import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CLI,
  LODASH_GZIP_RANGE,
  ROOT,
  buildDemo,
  packageNamed,
  runCli,
  runCliFailure,
  runCliText,
  suggestionsOf,
  type CliReport,
} from './helpers.js';

describe('esbuild demo', () => {
  let dir: string;
  let report: CliReport;

  beforeAll(() => {
    dir = buildDemo('esbuild-demo', { outputs: ['meta.json', 'dist'] });
    report = runCli(dir);
  });

  it('--max: exits with code 1 when the bundle is over the limit, after the full report', () => {
    const { status, stdout } = runCliFailure(dir, ['--max', '1kb']);
    expect(status).toBe(1);
    expect(stdout).toContain('lodash');
    expect(stdout).toMatch(/✖ Bundle size [\d.]+ KB is over the --max limit of 1\.0 KB by [\d.]+ KB \(gzip size of the output files/);
  });

  it('--max: exits with code 0 and reports the budget in JSON when within the limit', () => {
    const within = runCli(dir, ['--max', '10mb']) as CliReport & { budget: unknown };
    expect(within.budget).toEqual({ max: 10 * 1024 * 1024, size: report.totalSize, sizeKind: 'gzip', exceeded: false });
  });

  it('--max: rejects a size it cannot read', () => {
    const { status, stderr } = runCliFailure(dir, ['--max', 'big']);
    expect(status).toBe(1);
    expect(stderr).toContain('--max must be a size such as 300kb');
  });

  it('finds meta.json and reads it as an esbuild metafile', () => {
    expect(report).toMatchObject({ input: 'meta.json', format: 'esbuild metafile', bundler: 'esbuild', preset: 'none' });
    expect(report.sizeKind).toBe('gzip');
    expect(report.sizeWarning).toBeUndefined();
  });

  it('measures gzip sizes from the output files, comparable with the other bundlers', () => {
    const lodash = packageNamed(report, 'lodash');
    expect(lodash.size).toBeGreaterThan(LODASH_GZIP_RANGE[0]);
    expect(lodash.size).toBeLessThan(LODASH_GZIP_RANGE[1]);
    expect(lodash.outputSize).toBeGreaterThan(lodash.size);
    expect(report.totalOutputSize).toBeGreaterThan(report.totalSize);
  });

  it('--raw keeps the bundler\'s own sizes', () => {
    const raw = runCli(dir, ['--raw']);
    expect(raw.sizeKind).toBe('output');
    expect(raw.totalOutputSize).toBeUndefined();
  });

  it('--markdown --compare: a pull request comment, compared with a saved --json report', () => {
    const base = join(mkdtempSync(join(tmpdir(), 'bundle-blame-e2e-')), 'base.json');
    writeFileSync(base, JSON.stringify(report));
    const md = runCliText(dir, ['--markdown', '--compare', base, '--max', '1mb']);
    expect(md.split('\n')[0]).toBe('<!-- bundle-blame -->');
    expect(md).toMatch(/\*\*[\d.]+ KB\*\* gzip · \*\*±0 B \(±0\.0%\)\*\* vs base/);
    expect(md).toContain('✅ Within the 1.00 MB limit');
    expect(md).toContain('No package changed.');
    expect(md).toMatch(/\| 1 \| \*\*lodash\*\* \| [\d.]+ KB \|/);
    expect(runCli(dir, ['--compare', base]).comparison).toMatchObject({ delta: 0, packages: [] });
    rmSync(dirname(base), { recursive: true, force: true });
  });

  it('ranks the heavy packages', () => {
    expect(report.packages.map((p) => p.name)).toEqual(['lodash', 'moment', 'dayjs']);
  });

  it('explains each package with its import chain', () => {
    expect(packageNamed(report, 'moment')).toMatchObject({
      chainRoot: null,
      chain: ['src/main.js', 'src/components/DateCell.js', 'moment'],
    });
    expect(packageNamed(report, 'lodash').chain).toEqual([
      'src/main.js',
      'src/components/Navbar.js',
      'src/utils/helpers.js',
      'lodash',
    ]);
    expect(packageNamed(report, 'dayjs').chain).toEqual(['src/main.js', 'src/pages/admin.js', 'dayjs']);
  });

  it('suggests fixes that point at the importing source line', () => {
    expect(suggestionsOf(report, 'lodash')).toEqual([
      { kind: 'narrow-import', file: 'src/utils/helpers.js', line: 2 },
    ]);
    expect(suggestionsOf(report, 'moment')).toEqual([
      { kind: 'replace', file: 'src/components/DateCell.js', line: 1 },
    ]);
    expect(suggestionsOf(report, 'dayjs')).toEqual([]);
  });

  describe('bundle-blame mcp', () => {
    const client = new Client({ name: 'e2e', version: '0.0.0' });
    const call = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args });
      const [content] = result.content as { text: string }[];
      return { isError: result.isError === true, text: content!.text };
    };

    beforeAll(async () => {
      // Started from another folder, so --cwd is what points it at the demo.
      await client.connect(
        new StdioClientTransport({ command: process.execPath, args: [CLI, 'mcp', '--cwd', dir], cwd: ROOT, stderr: 'pipe' }),
      );
    });
    afterAll(() => client.close());

    it('serves the four tools over stdio', async () => {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual(['check_budget', 'explain_package', 'get_entry', 'get_report']);
    });

    it('get_report returns the same report as --json', async () => {
      const { isError, text } = await call('get_report', {});
      expect(isError).toBe(false);
      const json = JSON.parse(text) as CliReport;
      expect(json).toMatchObject({ input: 'meta.json', sizeKind: 'gzip', totalSize: report.totalSize });
      expect(json.packages).toEqual(report.packages);
    });

    it('explain_package gives the chain and the fix for one package', async () => {
      const json = JSON.parse((await call('explain_package', { name: 'lodash' })).text);
      expect(json.package.chain).toEqual(['src/main.js', 'src/components/Navbar.js', 'src/utils/helpers.js', 'lodash']);
      expect(json.package.suggestions[0]).toMatchObject({ kind: 'narrow-import', file: 'src/utils/helpers.js', line: 2 });
    });

    it('check_budget reports an exceeded limit', async () => {
      expect(JSON.parse((await call('check_budget', { max: '1kb' })).text)).toMatchObject({ exceeded: true });
    });
  });
});
