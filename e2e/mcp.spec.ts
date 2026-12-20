import { expect, messages, test } from './fixtures';

const rpc = (method: string, params?: object) => ({
  headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
  data: { jsonrpc: '2.0', id: 1, method, params },
});

test.describe('MCP server', () => {
  test('answers MCP clients with its tools', async ({ request }) => {
    const response = await request.post('/mcp', rpc('tools/list'));
    expect(response.status()).toBe(200);
    expect(response.headers()['access-control-allow-origin']).toBe('*');
    const { result } = await response.json();
    expect(result.tools.map((tool: { name: string }) => tool.name)).toEqual([
      'find_layout',
      'get_docs',
      'analyze_css',
      'playground_link',
    ]);
  });

  test('answers a request over the size limit with a JSON-RPC error', async ({ request }) => {
    const response = await request.post(
      '/mcp',
      rpc('tools/call', { name: 'analyze_css', arguments: { css: 'a{}'.repeat(40_000) } }),
    );
    expect(response.status()).toBe(413);
    expect(response.headers()['content-type']).toContain('application/json');
    expect(await response.json()).toEqual({
      jsonrpc: '2.0',
      id: null,
      error: { code: -32600, message: 'Request too large (max 100 KB)' },
    });
  });

  test('shows the server URL on one line on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto('/es/mcp');
    const url = page.getByText('https://css-layout-lab.com/mcp', { exact: true }).first();
    const { height } = (await url.boundingBox())!;
    const lineHeight = await url.evaluate((element) => Number.parseFloat(getComputedStyle(element).lineHeight) || 24);
    expect(height).toBeLessThan(lineHeight * 1.5);
  });

  test('sends a browser to the page that explains it, in its language', async ({ request }) => {
    const response = await request.get('/mcp', {
      headers: { Accept: 'text/html', 'Accept-Language': 'es-ES,es;q=0.9' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(302);
    expect(response.headers().location).toBe('/es/mcp');
  });

  test('sends any other GET to that page too, except MCP clients asking for an event stream', async ({ request }) => {
    const get = (accept: string) => request.get('/mcp', { headers: { Accept: accept }, maxRedirects: 0 });
    const plain = await get('*/*');
    expect(plain.status()).toBe(302);
    expect(plain.headers().location).toMatch(/^\/(en|es)\/mcp$/);
    expect((await get('text/event-stream')).status()).toBe(405);
  });

  test('a playground link opens its code on the site, with the review of its CSS', async ({
    page,
    request,
    expectCleanConsole,
  }) => {
    const response = await request.post(
      '/mcp',
      rpc('tools/call', {
        name: 'playground_link',
        arguments: { html: '<div class="col">1</div>', css: '.col { float: left; }', lang: 'en' },
      }),
    );
    const { result } = await response.json();
    const url = new URL(/\((\S+)\)/.exec(result.content[0].text)![1]);

    await page.goto(`/en/playground${url.hash}`);
    const t = messages.en.playgroundPage;
    await expect(page.getByText(t.fromLink)).toBeVisible();
    await expect(page.getByRole('textbox', { name: /^CSS/ })).toHaveValue('.col { float: left; }');
    await expect(page.getByText(t.warning, { exact: true })).toBeVisible();
    expectCleanConsole();
  });
});

test.describe('tools in the site', () => {
  test('the home panel leads to the MCP page', async ({ page }) => {
    await page.goto('/es');
    await page.getByRole('link', { name: messages.es.home.mcp.cta }).click();
    await expect(page).toHaveURL(/\/es\/mcp$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(messages.es.mcpPage.title);
  });

  test('the menu has a tools group with the playground and the MCP server', async ({ page, isMobile }) => {
    await page.goto('/en/flex');
    if (isMobile) await page.getByRole('button', { name: messages.en.ui.openMenu }).click();
    const menu = page.getByRole('navigation', { name: messages.en.ui.mainNav }).last();
    await menu.getByRole('link', { name: messages.en.tools.mcp }).click();
    await expect(page).toHaveURL(/\/en\/mcp$/);
    if (isMobile) await page.getByRole('button', { name: messages.en.ui.openMenu }).click();
    await page
      .getByRole('navigation', { name: messages.en.ui.mainNav })
      .last()
      .getByRole('link', { name: messages.en.tools.playground })
      .click();
    await expect(page).toHaveURL(/\/en\/playground$/);
  });
});
