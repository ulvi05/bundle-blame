#!/usr/bin/env node
import { createRequire } from 'node:module';
import { cac } from 'cac';
import pc from 'picocolors';
import { InputError } from './core/errors.js';
import { PRESET_NAMES } from './presets/index.js';
import { formatBudget, renderTerminal } from './report/terminal.js';
import { checkBudget, parseSize } from './budget.js';
import { runReport } from './run.js';

const require = createRequire(import.meta.url);
const { version } = require('../package.json') as { version: string };

interface CliOptions {
  top: number | string;
  json?: boolean;
  all?: boolean;
  preset: string;
  max?: string | number;
}

const cli = cac('bundle-blame');

cli
  .command('[input]', 'Explain why your bundle is big (webpack stats, esbuild metafile or bundle-blame.json)')
  .option('--top <n>', 'Number of packages to show', { default: 10 })
  .option('--json', 'Print the report as JSON')
  .option('--all', 'Include framework packages (next, react, react-dom…)')
  .option('--preset <name>', `Framework preset: ${PRESET_NAMES.join(', ')}`, { default: 'auto' })
  .option('--max <size>', 'Exit with code 1 when the bundle is larger than this, e.g. 300kb (for CI)')
  .example('bundle-blame')
  .example('bundle-blame --max 300kb')
  .example('bundle-blame .next/analyze/client-stats.json --top 20')
  .example('bundle-blame meta.json --json')
  .action(async (input: string | undefined, options: CliOptions) => {
    try {
      const top = Number(options.top);
      if (!Number.isInteger(top) || top < 1) {
        throw new InputError(`--top must be a positive integer, got: ${options.top}`);
      }
      // Validate the limit before the slow part, so a typo fails fast.
      const max = options.max === undefined ? null : parseSize(String(options.max));
      const { input: file, format, report } = await runReport(process.cwd(), {
        input,
        top,
        all: options.all,
        preset: String(options.preset),
      });
      const budget = max === null ? null : checkBudget(report, max);

      if (options.json) {
        const json = { input: file, format, ...report, ...(budget ? { budget } : {}) };
        console.log(JSON.stringify(json, null, 2));
      } else {
        console.log(pc.dim(`Reading ${file} (${format})\n`));
        console.log(renderTerminal(report));
        if (budget) console.log(`\n${formatBudget(budget)}`);
      }
      // The report is still printed in full; only the exit code tells CI to fail.
      if (budget?.exceeded) process.exitCode = 1;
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
