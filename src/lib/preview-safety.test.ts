import { describe, expect, it } from 'vitest';
import { blockNavigation, imagePlaceholder, PREVIEW_CSP, safeCss, setSafeBody } from './preview-safety';

const svg = (url: string) => decodeURIComponent(url.replace('data:image/svg+xml,', ''));

function body(html: string) {
  const doc = document.implementation.createHTMLDocument('preview');
  setSafeBody(doc, html);
  return doc.body;
}

describe('preview safety', () => {
  it('allows nothing but inline styles and inline images', () => {
    expect(PREVIEW_CSP).toBe("default-src 'none'; style-src 'unsafe-inline'; img-src data:");
  });

  it('draws the placeholder at the given size, with its size written on it', () => {
    expect(svg(imagePlaceholder(400, 300))).toMatch(/width="400" height="300"[\s\S]*400 × 300<\/text>/);
    expect(svg(imagePlaceholder())).toMatch(/width="320" height="200"/);
    expect(svg(imagePlaceholder())).not.toContain('<text');
  });

  it('turns every outside url() into the placeholder and drops @import', () => {
    const css = safeCss(
      '@import url("https://a.test/x.css");\n.a { background: url(https://a.test/b.png); }\n.b { background: url("data:image/png;base64,AA"); }',
    );
    expect(css).not.toContain('a.test');
    expect(css).not.toContain('@import');
    expect(css).toContain('url("data:image/svg+xml,');
    expect(css).toContain('url("data:image/png;base64,AA")');
  });

  it('drops the sources of @font-face and keeps the rest of the rule', () => {
    const css = safeCss(
      '@font-face { font-family: X; src: url(https://a.test/f.woff2) format("woff2"); }\n.a { font-family: X; }',
    );
    expect(css).not.toContain('a.test');
    expect(css).not.toContain('src');
    expect(css).toContain('font-family: X;');
    expect(css).toContain('.a { font-family: X; }');
  });

  it('removes event handler attributes', () => {
    const result = body('<img src="x" onerror="alert(1)"><p onclick="x()" ONMOUSEOVER="x()" title="kept">p</p>');
    expect(result.querySelector('[onerror], [onclick], [onmouseover]')).toBeNull();
    expect(result.querySelector('p')!.getAttribute('title')).toBe('kept');
  });

  it('shows the placeholder for images, sized from their attributes', () => {
    const result = body(
      '<img src="https://a.test/p.jpg" srcset="https://a.test/p2.jpg 2x" width="400" height="abc"><img src="data:image/png;base64,AA"><picture><source srcset="https://a.test/p.webp"><img src="https://a.test/p.jpg"></picture><input type="image" src="https://a.test/i.png">',
    );
    const [first, inline, inPicture] = [...result.querySelectorAll('img')];
    expect(svg(first.getAttribute('src')!)).toMatch(/width="400" height="200"/);
    expect(first.hasAttribute('srcset')).toBe(false);
    expect(inline.getAttribute('src')).toBe('data:image/png;base64,AA');
    expect(inPicture.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/);
    expect(result.querySelector('source')!.hasAttribute('srcset')).toBe(false);
    expect(result.querySelector('input')!.getAttribute('src')).toMatch(/^data:image\/svg\+xml,/);
  });

  it('keeps video and SVG from loading anything outside', () => {
    const result = body(
      '<video src="https://a.test/v.mp4" width="640" height="360"><track src="https://a.test/t.vtt"></video><svg><image href="https://a.test/i.png"></image><image href="#local"></image><use href="https://a.test/s.svg#i"></use><use href="#icon"></use></svg>',
    );
    const video = result.querySelector('video')!;
    expect(video.hasAttribute('src')).toBe(false);
    expect(result.querySelector('track')!.hasAttribute('src')).toBe(false);
    expect(svg(video.getAttribute('poster')!)).toMatch(/width="640" height="360"/);
    const [outside, local] = [...result.querySelectorAll('image')];
    expect(outside.getAttribute('href')).toMatch(/^data:image\/svg\+xml,/);
    expect(local.getAttribute('href')).toBe('#local');
    const [outsideUse, localUse] = [...result.querySelectorAll('use')];
    expect(outsideUse.hasAttribute('href')).toBe(false);
    expect(localUse.getAttribute('href')).toBe('#icon');
  });

  it('removes what loads or acts on its own and makes links lead nowhere', () => {
    const result = body(
      '<meta http-equiv="refresh" content="0;url=https://a.test"><base href="https://a.test/"><iframe src="https://a.test"></iframe><object data="https://a.test"></object><script>1</script><link rel="stylesheet" href="https://a.test/x.css"><a href="https://a.test" ping="https://a.test/p">a</a><form action="https://a.test"><button formaction="https://a.test">b</button></form><p>kept</p>',
    );
    expect(result.querySelector('meta, base, iframe, object, script, link')).toBeNull();
    expect(result.querySelector('a')!.getAttribute('href')).toBe('#');
    expect(result.querySelector('[ping], [action], [formaction]')).toBeNull();
    expect(result.querySelector('p')!.textContent).toBe('kept');
  });

  it('cleans the CSS of style elements and attributes in the HTML', () => {
    const result = body(
      '<style>@import "https://a.test/x.css"; .a { background: url(https://a.test/b.png); }</style><div style="background: url(https://a.test/c.png)"></div>',
    );
    expect(result.innerHTML).not.toContain('a.test');
  });

  it('cancels clicks on links, so the result never navigates', () => {
    const doc = document.implementation.createHTMLDocument('preview');
    setSafeBody(doc, '<a href="https://a.test"><span>link</span></a><p>text</p>');
    blockNavigation(doc);
    blockNavigation(doc);
    const click = (target: Element) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    };
    expect(click(doc.querySelector('span')!)).toBe(true);
    expect(click(doc.querySelector('p')!)).toBe(false);
  });
});
