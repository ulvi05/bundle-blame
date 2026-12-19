import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from '../../src/mcp/server.js';

const FIXTURES = fileURLToPath(new URL('../fixtures', import.meta.url));

function text(result: Awaited<ReturnType<Client['callTool']>>): string {
  const [first] = result.content as { type: string; text: string }[];
  return first!.text;
}

describe('MCP server', () => {
  const client = new Client({ name: 'test', version: '0.0.0' });

  beforeAll(async () => {
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer(FIXTURES, '0.0.0-test').connect(serverSide);
    await client.connect(clientSide);
  });
  afterAll(() => client.close());

  it('lists four read-only tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['check_budget', 'explain_package', 'get_entry', 'get_report']);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
  });

  it('returns tool results as JSON text', async () => {
    const result = await client.callTool({
      name: 'explain_package',
      arguments: { name: 'moment', input: 'webpack-next-stats.json' },
    });
    expect(result.isError).toBeFalsy();
    expect(JSON.parse(text(result))).toMatchObject({ sizeKind: 'stat', package: { name: 'moment' } });
  });

  it('returns user-facing errors as tool errors, not protocol errors', async () => {
    const result = await client.callTool({
      name: 'get_entry',
      arguments: { entry: '/nope', input: 'webpack-next-stats.json' },
    });
    expect(result.isError).toBe(true);
    expect(text(result)).toContain('Pages with packages: /, /dashboard.');
  });

  it('rejects arguments that do not match the schema', async () => {
    const result = await client.callTool({ name: 'get_report', arguments: { top: 0 } });
    expect(result.isError).toBe(true);
  });
});
