import { PRODUCTION_URL } from '@/lib/seo';

export const MCP_VERSION = '1.0.0';

/** Always the public server: it is what users add to their AI assistant, also when shown in development. */
export const MCP_URL = `${PRODUCTION_URL}/mcp`;

/** How to add the server to each client, shown on the MCP page. Texts in messages: mcpPage.clients.<id>. */
export const MCP_CLIENTS = [
  { id: 'claudeCode', code: `claude mcp add --transport http css-layout-lab ${MCP_URL}` },
  { id: 'claude', code: MCP_URL },
  { id: 'cursor', code: JSON.stringify({ mcpServers: { 'css-layout-lab': { url: MCP_URL } } }, null, 2) },
  { id: 'vscode', code: JSON.stringify({ servers: { 'css-layout-lab': { type: 'http', url: MCP_URL } } }, null, 2) },
] as const;

/** Tools of the server, in the order the MCP page lists them. Texts in messages: mcpPage.tools.<name>. */
export const MCP_TOOLS = ['find_layout', 'analyze_css', 'get_docs', 'playground_link'] as const;
