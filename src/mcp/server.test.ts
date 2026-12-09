import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codeFromFragment } from '@/lib/share';
import { createMcpServer, INSTRUCTIONS, MCP_VERSION } from './server';

let client: Client;

beforeEach(async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([createMcpServer().connect(serverSide), client.connect(clientSide)]);
});

afterEach(() => client.close());

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  return (result.content as { type: string; text: string }[])[0].text;
}

describe('MCP server', () => {
  it('introduces itself with its instructions and read-only tools', async () => {
    expect(client.getServerVersion()).toMatchObject({ name: 'css-layout-lab', version: MCP_VERSION });
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(['find_layout', 'get_docs', 'analyze_css', 'playground_link']);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
  });

  it('find_layout answers with code, pages, a playground link and the next step', async () => {
    const text = await call('find_layout', { goal: 'centrar un div', lang: 'es' });
    expect(text).toMatch(/^1\. Centrar un elemento/);
    expect(text).toContain('```css');
    expect(text).toMatch(/Explicado en: \[/);
    expect(text).toMatch(/\[Abrir en el playground\]\(\S+\/es\/playground\?ref=mcp#code=/);
    expect(text).toMatch(/create it directly in their project/);
  });

  it('find_layout lists related pages, and says when nothing matches', async () => {
    expect(await call('find_layout', { goal: 'logical properties for right to left' })).toMatch(/Related pages: \[/);
    expect(await call('find_layout', { goal: 'zzz qqq' })).toMatch(/^No ready-made layout/);
  });

  it('get_docs finds a page by name or by subject, or says it is not covered', async () => {
    expect(await call('get_docs', { query: 'flex-shrink', lang: 'es' })).toMatch(
      /^\[flex-shrink\]\(\S+\/es\/flex\/flex-shrink\?ref=mcp\)\n\S/,
    );
    expect(await call('get_docs', { query: 'container queries components' })).toMatch(/container-queries\?ref=mcp/);
    expect(await call('get_docs', { query: 'zzz qqq' })).toMatch(/^No page of css-layout-lab\.com covers/);
  });

  it('analyze_css lists each finding with its fix and pages, or says the code is fine', async () => {
    const text = await call('analyze_css', { css: '.col { float: left; }\n.btn { color: red !important; }' });
    expect(text).toMatch(/^2 finding\(s\):/);
    expect(text).toContain('- [warning] line 1: .col { float: left; }');
    expect(text).toMatch(/→ Lay out columns/);
    expect(text).toMatch(/\[float and clear\]\(\S+\/en\/float\?ref=mcp\)/);
    expect(await call('analyze_css', { css: '.a { display: grid; }' })).toMatch(/^No layout problems found/);
  });

  it('playground_link returns a markdown link that holds the code', async () => {
    const text = await call('playground_link', { html: '<p>a</p>', css: 'p { color: red; }', lang: 'en' });
    const url = /^\[Open in the playground\]\((\S+)\)$/.exec(text)![1];
    await expect(codeFromFragment(new URL(url).hash)).resolves.toEqual({ html: '<p>a</p>', css: 'p { color: red; }' });
  });

  it('offers review and layout prompts that use the tools', async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((prompt) => prompt.name)).toEqual(['review', 'layout']);
    const review = await client.getPrompt({ name: 'review', arguments: { code: '.a {}' } });
    expect((review.messages[0].content as { text: string }).text).toMatch(/analyze_css[\s\S]*\.a \{\}$/);
    const layout = await client.getPrompt({ name: 'layout', arguments: { goal: 'a sidebar' } });
    expect((layout.messages[0].content as { text: string }).text).toMatch(
      /find_layout tool to find how to build: a sidebar/,
    );
  });
});
