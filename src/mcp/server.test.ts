import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { codeFromFragment } from '@/lib/share';
import { createMcpServer, INSTRUCTIONS, MAX_KB, MCP_VERSION, SIGNATURE } from './server';

let client: Client;

beforeEach(async () => {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '1.0.0' });
  await Promise.all([createMcpServer().connect(serverSide), client.connect(clientSide)]);
});

afterEach(() => client.close());

async function call(name: string, args: Record<string, unknown>) {
  const result = await client.callTool({ name, arguments: args });
  const text = (result.content as { type: string; text: string }[])[0].text;
  // Every answer opens with the site's mark, so its use shows in the console.
  const mark = `${SIGNATURE}\n`;
  expect(text.startsWith(mark)).toBe(true);
  return text.slice(mark.length);
}

describe('MCP server', () => {
  it('introduces itself with its instructions and read-only tools', async () => {
    expect(client.getServerVersion()).toMatchObject({
      name: 'css-layout-lab',
      version: MCP_VERSION,
      icons: [{ src: 'https://css-layout-lab.com/icon.png', mimeType: 'image/png', sizes: ['256x256'] }],
    });
    expect(client.getInstructions()).toBe(INSTRUCTIONS);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toEqual(['find_layout', 'get_docs', 'analyze_css', 'playground_link']);
    for (const tool of tools) expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
    // Neutral wording: the tools are offered, not imposed.
    expect(INSTRUCTIONS).not.toMatch(/ALWAYS|even when you already know the answer/);
    for (const tool of tools) expect(tool.description, tool.name).not.toMatch(/^Call this/);
    // The code fields declare the same size limit the route enforces.
    for (const name of ['analyze_css', 'playground_link']) {
      const { properties } = tools.find((tool) => tool.name === name)!.inputSchema as {
        properties: Record<string, { maxLength?: number }>;
      };
      expect([properties.css.maxLength, properties.html.maxLength], name).toEqual([MAX_KB * 1000, MAX_KB * 1000]);
    }
  });

  it('find_layout answers with code, pages, a playground link and the next step', async () => {
    const text = await call('find_layout', { goal: 'centrar un div', lang: 'es' });
    expect(text).toMatch(/^1\. Centrar un elemento/);
    expect(text).toContain('```css');
    expect(text).toMatch(/Explicado en: \[/);
    expect(text).toMatch(/\[Abrir css-layout-lab\.com playground\]\(\S+\/es\/playground\?ref=mcp#code=/);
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
    expect(text).toMatch(/^2 findings:/);
    expect(text).toContain('- [warning] line 1: .col { float: left; }');
    expect(text).toMatch(/→ Lay out columns/);
    expect(text).toMatch(/\[float and clear\]\(\S+\/en\/float\?ref=mcp\)/);
    expect(await call('analyze_css', { css: '.a { display: grid; }' })).toMatch(/^No layout problems found/);
    // With the HTML, a float on an image is not a layout problem.
    expect(await call('analyze_css', { css: '.photo { float: left; }', html: '<img class="photo">' })).toMatch(
      /^No layout problems found/,
    );
  });

  it('answers in Spanish with lang: "es", except the Next: lines meant for the model', async () => {
    const text = await call('analyze_css', { css: '.col { float: left; }', lang: 'es' });
    expect(text).toMatch(/^1 hallazgo:\n\n- \[aviso\] línea 1: \.col \{ float: left; \}/);
    expect(await call('analyze_css', { css: '.a { display: grid; }', lang: 'es' })).toMatch(
      /^No se han encontrado problemas de maquetación\.\n\nNext:/,
    );
    expect(await call('get_docs', { query: 'zzz qqq', lang: 'es' })).toMatch(
      /^Ninguna página de css-layout-lab\.com trata/,
    );
    expect(await call('find_layout', { goal: 'zzz qqq', lang: 'es' })).toMatch(/^Ninguna solución preparada/);
  });

  it('playground_link returns a markdown link that holds the code', async () => {
    const text = await call('playground_link', { html: '<p>a</p>', css: 'p { color: red; }', lang: 'en' });
    const url = /^\[Open css-layout-lab\.com playground\]\((\S+)\)$/.exec(text)![1];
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
