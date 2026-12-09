import { describe, expect, it } from 'vitest';
import { codeFragment, codeFromFragment, decodeCode, encodeCode } from './share';

const code = { html: '<div class="box">ñ ✓</div>', css: '.box {\n  display: grid;\n}' };

describe('share', () => {
  it('round-trips HTML and CSS through a URL-safe string', async () => {
    const encoded = await encodeCode(code);
    expect(encoded).toMatch(/^[\w-]+$/);
    await expect(decodeCode(encoded)).resolves.toEqual(code);
  });

  it('reads the code from a fragment, with or without #', async () => {
    const fragment = await codeFragment(code);
    expect(fragment).toMatch(/^code=/);
    await expect(codeFromFragment(`#${fragment}`)).resolves.toEqual(code);
    await expect(codeFromFragment(fragment)).resolves.toEqual(code);
  });

  it('gives null for a missing, broken or foreign fragment', async () => {
    await expect(codeFromFragment(undefined)).resolves.toBeNull();
    await expect(codeFromFragment('#other=1')).resolves.toBeNull();
    await expect(codeFromFragment('#code=not-valid')).resolves.toBeNull();
  });

  it('rejects valid data that is not HTML and CSS', async () => {
    /** Encodes any text the way encodeCode does, to build links that hold something else. */
    const encodeText = async (text: string) => {
      const stream = new CompressionStream('deflate-raw');
      const writer = stream.writable.getWriter();
      void writer.write(new TextEncoder().encode(text));
      void writer.close();
      const bytes = new Uint8Array(await new Response(stream.readable).arrayBuffer());
      return btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=+$/, '');
    };
    await expect(decodeCode(await encodeText('{"html":1,"css":""}'))).resolves.toBeNull();
    await expect(decodeCode(await encodeText('null'))).resolves.toBeNull();
    await expect(decodeCode(await encodeText('"text"'))).resolves.toBeNull();
  });
});
