/**
 * HTML and CSS <-> URL fragment encoding, shared by the playground page (browser) and the MCP server (Node).
 * The code travels compressed in the fragment (`#code=…`), which browsers never send to the server:
 * nothing is stored and the code stays private to whoever has the link.
 */
export type SharedCode = { html: string; css: string };

const PARAM = 'code';

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const base64 = text.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

async function transform(
  bytes: Uint8Array<ArrayBuffer>,
  stream: CompressionStream | DecompressionStream,
): Promise<Uint8Array<ArrayBuffer>> {
  const writer = stream.writable.getWriter();
  // Invalid data surfaces when reading; these promises would only repeat the error.
  writer.write(bytes).catch(() => undefined);
  writer.close().catch(() => undefined);
  return new Uint8Array(await new Response(stream.readable).arrayBuffer());
}

/** Compresses the HTML and CSS into a URL-safe string. */
export async function encodeCode(code: SharedCode): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify({ html: code.html, css: code.css }));
  return toBase64Url(await transform(bytes, new CompressionStream('deflate-raw')));
}

/** Reverses {@link encodeCode}; null when the text is not valid encoded code. */
export async function decodeCode(encoded: string): Promise<SharedCode | null> {
  try {
    const bytes = await transform(fromBase64Url(encoded), new DecompressionStream('deflate-raw'));
    const value: unknown = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    if (typeof value !== 'object' || value === null) return null;
    const { html, css } = value as Record<string, unknown>;
    return typeof html === 'string' && typeof css === 'string' ? { html, css } : null;
  } catch {
    return null;
  }
}

/** The fragment (`code=…`) of a playground URL. */
export async function codeFragment(code: SharedCode): Promise<string> {
  return `${PARAM}=${await encodeCode(code)}`;
}

/** Reads the code from a URL fragment, with or without the leading `#`. */
export async function codeFromFragment(fragment: string | null | undefined): Promise<SharedCode | null> {
  const value = new URLSearchParams((fragment ?? '').replace(/^#/, '')).get(PARAM);
  return value ? decodeCode(value) : null;
}
