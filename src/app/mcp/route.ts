import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { routing, type Locale } from '@/i18n/routing';
import { localePath } from '@/lib/seo';
import { createMcpServer, MAX_KB } from '@/mcp/server';

/**
 * Remote MCP server (Streamable HTTP, stateless): one server and transport per request.
 * CORS is open so browser-based MCP clients can connect; nothing is stored.
 */
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers':
    'Content-Type, Accept, Authorization, Mcp-Session-Id, Mcp-Protocol-Version, Last-Event-ID',
  'Access-Control-Expose-Headers': 'Mcp-Session-Id, Mcp-Protocol-Version',
  'Cache-Control': 'no-store',
};

function withCors(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [name, value] of Object.entries(CORS)) headers.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

const MAX_BYTES = MAX_KB * 1024;

/** A JSON-RPC error for a body over the limit, so MCP clients can show why. */
const tooLarge = () =>
  Response.json(
    { jsonrpc: '2.0', id: null, error: { code: -32600, message: `Request too large (max ${MAX_KB} KB)` } },
    { status: 413, headers: CORS },
  );

/** The body, or null when it is over the limit. Reads it whole: Content-Length can be missing or wrong. */
async function readBody(request: Request): Promise<string | null> {
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return null;
  const bytes = await request.arrayBuffer();
  return bytes.byteLength > MAX_BYTES ? null : new TextDecoder().decode(bytes);
}

export async function POST(request: Request) {
  const body = await readBody(request);
  if (body === null) return tooLarge();
  const server = createMcpServer();
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });
  await server.connect(transport);
  try {
    return withCors(
      await transport.handleRequest(new Request(request.url, { method: 'POST', headers: request.headers, body })),
    );
  } finally {
    await server.close();
  }
}

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Language for a visitor: the one they chose on the site, then their browser's. */
function preferredLocale(request: Request): Locale {
  const cookie = /(?:^|;\s*)NEXT_LOCALE=(\w+)/.exec(request.headers.get('cookie') ?? '')?.[1];
  if (routing.locales.includes(cookie as Locale)) return cookie as Locale;
  const accepted = (request.headers.get('accept-language') ?? '').toLowerCase();
  const first = routing.locales
    .map((locale) => ({ locale, index: accepted.search(new RegExp(`(^|[,\\s])${locale}\\b`)) }))
    .filter(({ index }) => index >= 0)
    .sort((a, b) => a.index - b.index)[0];
  return first?.locale ?? routing.defaultLocale;
}

/**
 * Anyone opening /mcp lands on the page that explains how to install the server. Only MCP clients
 * asking for an event stream get a 405, which tells them that this server has none.
 */
export function GET(request: Request) {
  const accept = request.headers.get('accept') ?? '';
  if (accept.includes('text/html') || !accept.includes('text/event-stream')) {
    return new Response(null, {
      status: 302,
      headers: { Location: localePath(preferredLocale(request), 'mcp'), Vary: 'Accept, Accept-Language, Cookie' },
    });
  }
  return Response.json(
    {
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Method not allowed: this MCP server only accepts POST.' },
      id: null,
    },
    { status: 405, headers: { ...CORS, Allow: 'POST, OPTIONS' } },
  );
}
