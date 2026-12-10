/**
 * The result shows code that can come from anyone (a shared link, an AI assistant), so on top of
 * the sandbox (no scripts, forms, popups or top navigation) nothing it holds may reach the network
 * or navigate: images become a placeholder with their size, links lead nowhere and anything that
 * loads or embeds another document is dropped. The editors keep the code exactly as written.
 */

/** Second line of defence: even what the clean-up misses is never fetched. */
export const PREVIEW_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";

const DEFAULT_WIDTH = 320;
const DEFAULT_HEIGHT = 200;

/** A grey frame with a picture icon and, when known, the image size. */
export function imagePlaceholder(width?: number, height?: number): string {
  const w = width ?? DEFAULT_WIDTH;
  const h = height ?? DEFAULT_HEIGHT;
  const label =
    width || height
      ? `<text x="50%" y="50%" dy="28" text-anchor="middle" font-family="system-ui, sans-serif" font-size="14" fill="#5b6070">${w} × ${h}</text>`
      : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#dfe3ec"/><g transform="translate(${w / 2 - 16} ${h / 2 - 28})" fill="none" stroke="#5b6070" stroke-width="2"><rect x="1" y="1" width="30" height="24" rx="3"/><circle cx="10" cy="9" r="3"/><path d="M1 21l9-8 7 6 5-4 9 7"/></g>${label}</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

const isInline = (url: string) => /^\s*data:/i.test(url);

/**
 * Every url() becomes the placeholder and @import is dropped: CSS reaches nothing outside.
 * A font cannot be a picture, so the sources of @font-face are dropped instead.
 */
export function safeCss(css: string): string {
  return css
    .replace(/@import[^;]*;?/gi, '')
    .replace(/@font-face\s*\{[^}]*\}/gi, (rule) => rule.replace(/\bsrc\s*:[^;}]*;?/gi, ''))
    .replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (match, _quote: string, url: string) =>
      isInline(url) ? match : `url("${imagePlaceholder()}")`,
    );
}

/** Elements that load or embed other documents, or act on the page, are removed. */
const REMOVED = 'script, noscript, iframe, frame, frameset, object, embed, applet, portal, link, meta, base';

const size = (element: Element, name: string) => {
  const value = Number.parseInt(element.getAttribute(name) ?? '', 10);
  return Number.isFinite(value) && value > 0 ? value : undefined;
};

function clean(root: DocumentFragment) {
  root.querySelectorAll(REMOVED).forEach((element) => element.remove());

  // The sandbox already stops them; removing them also keeps the console free of blocked scripts.
  root.querySelectorAll('*').forEach((element) => {
    for (const { name } of [...element.attributes]) if (/^on/i.test(name)) element.removeAttribute(name);
  });

  root.querySelectorAll('img, input[type="image" i]').forEach((element) => {
    element.removeAttribute('srcset');
    if (!isInline(element.getAttribute('src') ?? ''))
      element.setAttribute('src', imagePlaceholder(size(element, 'width'), size(element, 'height')));
  });
  // Inside <picture> the <img> then shows the placeholder.
  root.querySelectorAll('source').forEach((element) => {
    element.removeAttribute('srcset');
    element.removeAttribute('src');
  });
  root.querySelectorAll('video, audio, track').forEach((element) => element.removeAttribute('src'));
  root.querySelectorAll('video').forEach((element) => {
    element.setAttribute('poster', imagePlaceholder(size(element, 'width'), size(element, 'height')));
  });
  root.querySelectorAll('image, use, feImage').forEach((element) => {
    for (const name of ['href', 'xlink:href']) {
      const value = element.getAttribute(name);
      if (value === null || value.startsWith('#') || isInline(value)) continue;
      if (element.localName === 'use') element.removeAttribute(name);
      else element.setAttribute(name, imagePlaceholder());
    }
  });

  // Links keep their look (a:link styles still apply); blockNavigation stops their clicks.
  root.querySelectorAll('[href]').forEach((element) => {
    if (element.localName === 'a' || element.localName === 'area') element.setAttribute('href', '#');
  });
  root.querySelectorAll('[ping], [action], [formaction]').forEach((element) => {
    element.removeAttribute('ping');
    element.removeAttribute('action');
    element.removeAttribute('formaction');
  });

  root.querySelectorAll('style').forEach((element) => {
    element.textContent = safeCss(element.textContent ?? '');
  });
  root.querySelectorAll('[style]').forEach((element) => {
    element.setAttribute('style', safeCss(element.getAttribute('style') ?? ''));
  });
}

/**
 * Puts the HTML in the body once it is clean. It is parsed in a <template> first, where nothing
 * loads or runs, so a removed element never gets the chance to act.
 */
const guarded = new WeakSet<Document>();

/**
 * Cancels every click on a link. The preview document takes the page's address as its base,
 * so even href="#" would load the page itself inside the result.
 */
export function blockNavigation(doc: Document) {
  if (guarded.has(doc)) return;
  guarded.add(doc);
  doc.addEventListener(
    'click',
    (event) => {
      // The target belongs to the frame's realm, where instanceof Element would fail.
      if ((event.target as Element | null)?.closest?.('a, area')) event.preventDefault();
    },
    true,
  );
}

export function setSafeBody(doc: Document, html: string) {
  // Parsed in a document of the page, without a window: in the sandboxed frame Chrome already
  // reports the event handlers it blocks while parsing, before clean() can remove them.
  const template = document.implementation.createHTMLDocument('').createElement('template');
  template.innerHTML = html;
  clean(template.content);
  doc.body.replaceChildren(doc.importNode(template.content, true));
}
