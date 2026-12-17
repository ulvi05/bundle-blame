#!/usr/bin/env node
import { createRequire } from 'node:module';
import { dirname, relative } from 'node:path';
import { cac } from 'cac';
import pc from 'picocolors';
import { advise } from './advice/advise.js';
import { analyze } from './analyze.js';
import { InputError } from './core/errors.js';
import { readNearestPackageJson } from './core/package-json.js';
import { loadInput } from './load.js';
import { scanSources } from './scan/files.js';
import { PRESET_NAMES, resolvePreset } from './presets/index.js';
import { renderTerminal } from './report/terminal.js';

const require = createRequire(import.meta.url);
const { version } = require('../package.json') as { version: string };

interface CliOptions {
  top: number | string;
  json?: boolean;
  all?: boolean;
  preset: string;
}

const cli = cac('bundle-why');

cli
  .command('[input]', 'Explain why your bundle is big (webpack stats, esbuild metafile or bundle-why.json)')
  .option('--top <n>', 'Number of packages to show', { default: 10 })
  .option('--json', 'Print the report as JSON')
  .option('--all', 'Include framework packages (next, react, react-dom…)')
  .option('--preset <name>', `Framework preset: ${PRESET_NAMES.join(', ')}`, { default: 'auto' })
  .example('bundle-why')
  .example('bundle-why .next/analyze/client-stats.json --top 20')
  .example('bundle-why meta.json --json')
  .action(async (input: string | undefined, options: CliOptions) => {
    try {
      const top = Number(options.top);
      if (!Number.isInteger(top) || top < 1) {
        throw new InputError(`--top must be a positive integer, got: ${options.top}`);
      }
      const cwd = process.cwd();
      const loaded = await loadInput(input, cwd);
      const packageJson = await readNearestPackageJson(dirname(loaded.file));
      const preset = resolvePreset(String(options.preset), { graph: loaded.graph, packageJson });
      const analyzed = analyze(loaded.graph, { top, includeFramework: options.all, preset });
      // Relative module paths and suggestion paths are relative to the folder bundle-why runs in.
      const scans = await scanSources(loaded.graph, cwd);
      const report = advise(analyzed, scans, { root: cwd });
      const file = relative(cwd, loaded.file) || loaded.file;

      if (options.json) {
        console.log(JSON.stringify({ input: file, format: loaded.adapter.name, ...report }, null, 2));
      } else {
        console.log(pc.dim(`Reading ${file} (${loaded.adapter.name})\n`));
        console.log(renderTerminal(report));
      }
    } catch (err) {
      if (err instanceof InputError) {
        console.error(pc.red('✖ ') + err.message);
      } else {
        console.error(pc.red('✖ Unexpected error:'), err);
      }
      process.exitCode = 1;
    }
  });

cli.help();
cli.version(version);
cli.parse();
