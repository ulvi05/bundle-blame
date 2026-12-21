import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { z } from 'zod';
import { InputError } from '../core/errors.js';
import { PRESET_NAMES } from '../presets/index.js';
import { checkBudgetTool, explainPackage, getEntry, getReport } from './tools.js';

/** Every tool only reads the bundle data and source files; none builds or writes anything. */
const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

const input = z
  .string()
  .optional()
  .describe(
    'Bundle data file (webpack stats.json, esbuild metafile or bundle-blame.json), relative to the project folder. ' +
      'Omit to find it automatically.',
  );

/** Runs a tool and turns its result, or a user-facing error, into an MCP tool result. */
async function respond(run: () => Promise<unknown>): Promise<CallToolResult> {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(await run(), null, 2) }] };
  } catch (err) {
    // InputError messages say what is missing and how to get it (e.g. a Turbopack build);
    // the agent can pass that on. Anything else is a bug, reported as such.
    const text = err instanceof InputError ? err.message : `Unexpected error: ${(err as Error).stack ?? err}`;
    return { content: [{ type: 'text', text }], isError: true };
  }
}

export function createServer(cwd: string, version: string): McpServer {
  const server = new McpServer(
    { name: 'bundle-blame', version },
    {
      instructions:
        'bundle-blame explains why a JavaScript bundle is large, from the bundle data of the last build ' +
        '(webpack/Next.js stats, a Next.js Turbopack analysis, Vite/Rollup bundle-blame.json, esbuild metafile). It never runs a build: ' +
        'if the data is missing or stale, tell the user how to build it (tool errors say how). ' +
        'Sizes are gzip sizes of the output files (sizeKind "gzip") unless sizeWarning says why they are not; ' +
        'always say which size kind a number is (sizeKind/sizeNote).',
    },
  );

  server.registerTool(
    'get_report',
    {
      title: 'Bundle report',
      description:
        'The heaviest npm packages in the bundle, each with its size, share, the import chain that pulls it in ' +
        '(entry → file → package), the pages/entries that include it, and fix suggestions with file and line. ' +
        'Same data as `bundle-blame --json`. Start here for "why is my bundle big?".',
      inputSchema: {
        input,
        top: z.number().int().min(1).max(500).optional().describe('How many packages to return (default 10).'),
        all: z.boolean().optional().describe('Include framework packages the preset hides (next, react, react-dom…).'),
        preset: z.enum(PRESET_NAMES as [string, ...string[]]).optional().describe('Framework preset (default auto).'),
      },
      annotations: { title: 'Bundle report', ...READ_ONLY },
    },
    (args) => respond(() => getReport(cwd, args)),
  );

  server.registerTool(
    'explain_package',
    {
      title: 'Explain one package',
      description:
        'Why one npm package is in the bundle: its size and rank, the import chain that pulls it in, the ' +
        'pages/entries that include it, and fix suggestions. Works for any package in the bundle, not only the top ones.',
      inputSchema: {
        name: z.string().min(1).describe('npm package name, e.g. "moment" or "@mui/material".'),
        input,
      },
      annotations: { title: 'Explain one package', ...READ_ONLY },
    },
    (args) => respond(() => explainPackage(cwd, args)),
  );

  server.registerTool(
    'get_entry',
    {
      title: 'Packages in one page or entry',
      description:
        'The npm packages one page or entry pulls in, heaviest first, with chains and fix suggestions. For Next.js ' +
        'use the route as the report shows it, e.g. "/dashboard" or "/ (layout)". An unknown name returns the list of known entries.',
      inputSchema: {
        entry: z.string().min(1).describe('Page or entry name as the report shows it, e.g. "/dashboard" or "main".'),
        input,
        all: z.boolean().optional().describe('Include framework packages the preset hides.'),
      },
      annotations: { title: 'Packages in one page or entry', ...READ_ONLY },
    },
    (args) => respond(() => getEntry(cwd, args)),
  );

  server.registerTool(
    'check_budget',
    {
      title: 'Check a size budget',
      description:
        'Whether the whole bundle is within a size limit, and by how much it is over. Same check as ' +
        '`bundle-blame --max`; the limit is compared in the bundler\'s size kind (see sizeNote).',
      inputSchema: {
        max: z.string().min(1).describe('Limit such as "300kb", "1.5mb" or "250000" (bytes). 1 KB = 1024 bytes.'),
        input,
      },
      annotations: { title: 'Check a size budget', ...READ_ONLY },
    },
    (args) => respond(() => checkBudgetTool(cwd, args)),
  );

  return server;
}

/** Serves the tools over stdio until the client closes the connection. Stdout carries only MCP messages. */
export async function startServer(cwd: string, version: string): Promise<void> {
  await createServer(cwd, version).connect(new StdioServerTransport());
}
