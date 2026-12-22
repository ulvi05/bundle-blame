#!/usr/bin/env node
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { cac } from 'cac';
import pc from 'picocolors';
import { InputError } from './core/errors.js';
import { PRESET_NAMES } from './presets/index.js';
import { renderMarkdown } from './report/markdown.js';
import { formatBudget, renderTerminal } from './report/terminal.js';
import { checkBudget, parseSize } from './budget.js';
import { compareReports, readBaseReport } from './compare.js';
import { runReport } from './run.js';

const require = createRequire(import.meta.url);
const { version } = require('../package.json') as { version: string };

interface CliOptions {
  top: number | string;
  json?: boolean;
  markdown?: boolean;
  all?: boolean;
  preset: string;
  max?: string | number;
  raw?: boolean;
  compare?: string;
}

const cli = cac('bundle-blame');

cli
  .command('[input]', 'Explain why your bundle is big (webpack stats, esbuild metafile or bundle-blame.json)')
  .option('--top <n>', 'Number of packages to show', { default: 10 })
  .option('--json', 'Print the report as JSON')
  .option('--markdown', 'Print the report as Markdown, e.g. for a pull request comment')
  .option('--all', 'Include framework packages (next, react, react-dom…)')
  .option('--preset <name>', `Framework preset: ${PRESET_NAMES.join(', ')}`, { default: 'auto' })
  .option('--max <size>', 'Exit with code 1 when the bundle is larger than this, e.g. 300kb (for CI)')
  .option('--raw', "Show the bundler's own sizes instead of measuring gzip size of the output files")
  .option('--compare <report>', 'Show the change against an earlier report saved with --json (e.g. of the base branch)')
  .example('bundle-blame')
  .example('bundle-blame --max 300kb')
  .example('bundle-blame .next/analyze/client-stats.json --top 20')
  .example('bundle-blame meta.json --json')
  .example('bundle-blame --markdown --compare base.json > comment.md')
  .action(async (input: string | undefined, options: CliOptions) => {
    try {
      const top = Number(options.top);
      if (!Number.isInteger(top) || top < 1) {
        throw new InputError(`--top must be a positive integer, got: ${options.top}`);
      }
      if (options.json && options.markdown) throw new InputError('Use either --json or --markdown, not both.');
      // Validate the limit before the slow part, so a typo fails fast.
      const max = options.max === undefined ? null : parseSize(String(options.max));
      const base = options.compare === undefined ? null : await readBaseReport(resolve(String(options.compare)));
      const { input: file, format, report } = await runReport(process.cwd(), {
        input,
        top,
        all: options.all,
        preset: String(options.preset),
        raw: options.raw,
      });
      const budget = max === null ? null : checkBudget(report, max);
      const comparison = base === null ? null : compareReports(base, report);

      if (options.json) {
        const json = { input: file, format, ...report, ...(budget ? { budget } : {}), ...(comparison ? { comparison } : {}) };
        console.log(JSON.stringify(json, null, 2));
      } else if (options.markdown) {
        console.log(renderMarkdown(report, { budget, comparison }));
      } else {
        console.log(pc.dim(`Reading ${file} (${format})\n`));
        console.log(renderTerminal(report, { comparison }));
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

cli
  .command('mcp', 'Start a read-only MCP server over stdio, for AI agents (Claude Code, Cursor, VS Code…)')
  .option('--cwd <dir>', 'Project folder to read bundle data from (default: the current folder)')
  .example('claude mcp add bundle-blame -- npx -y bundle-blame mcp')
  .action(async (options: { cwd?: string }) => {
    // Loaded only here, so the plain report does not pay for the MCP SDK.
    const { startServer } = await import('./mcp/server.js');
    const cwd = options.cwd ? resolve(String(options.cwd)) : process.cwd();
    if (!existsSync(cwd)) {
      // Stdout belongs to the protocol: errors go to stderr only.
      console.error(pc.red('✖ ') + `--cwd folder not found: ${cwd}`);
      process.exitCode = 1;
      return;
    }
    await startServer(cwd, version);
  });

cli.help();
cli.version(version);
cli.parse();
