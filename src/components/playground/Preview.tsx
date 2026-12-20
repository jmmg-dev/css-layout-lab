'use client';

import { useEffect, useRef, useState } from 'react';
import { USER_STYLE_ID } from '@/lib/preview-doc';
import { blockNavigation, safeCss, setSafeBody } from '@/lib/preview-safety';
import styles from './Playground.module.css';

const MAX_HEIGHT = 640;

/** The HTML each preview document last received, as typed: its body holds the cleaned copy. */
const shown = new WeakMap<Document, string>();

type Props = {
  html: string;
  css: string;
  /** Built once on the server, so the example is complete before any JavaScript runs. */
  initialDoc: string;
  /** Used until the content has been measured, so the server render already has a sensible size. */
  minHeight: number;
  /** Never fitted below this height, so layouts sized to the viewport (100dvh, 100%) have room. */
  floor?: number;
  title: string;
};

export function Preview({ html, css, initialDoc, minHeight, floor = 0, title }: Props) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(Math.max(minHeight, floor));

  useEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;

    // The frame is collapsed for a moment so the document reports its content height,
    // not the frame's. Nothing is painted in between, so it never flickers.
    const fit = () => {
      const doc = iframe.contentDocument;
      if (!doc?.body) return;
      const root = doc.documentElement;
      const overflows = () => root.scrollHeight > root.clientHeight;
      delete root.dataset.fill;
      const previous = iframe.style.height;
      iframe.style.height = '0px';
      // The frame only lays out again once the page has.
      iframe.getBoundingClientRect();
      // Rounded up: on screens with fractional pixels the content can be, say, 140.4px tall.
      const content = Math.ceil(
        Math.max(doc.documentElement.scrollHeight, doc.documentElement.getBoundingClientRect().height),
      );
      // Content wider than the frame adds a horizontal scrollbar, which takes height
      // from the frame: measured at the fitted height and added, so no vertical scroll appears.
      iframe.style.height = `${content}px`;
      iframe.getBoundingClientRect();
      const scrollbar = (iframe.contentWindow?.innerHeight ?? content) - doc.documentElement.clientHeight;
      const fitted = Math.max(Math.min(content + Math.max(scrollbar, 0), MAX_HEIGHT), floor);
      // A layout of 100dvh grows with the frame, so a taller one never fits it plus the padding
      // of the document: that padding is dropped when it is all that makes the result scroll.
      iframe.style.height = `${fitted}px`;
      if (overflows()) {
        root.dataset.fill = '';
        if (overflows()) delete root.dataset.fill;
      }
      iframe.style.height = previous;
      setHeight(fitted);
    };

    // allow-same-origin without allow-scripts: the page can patch the document,
    // but nothing typed in the playground is able to execute.
    // The content can still grow after it was measured (mobile browsers enlarging text, fonts,
    // images), so its height is fitted again whenever the body changes size.
    let lastBodyHeight = -1;
    const growth = new ResizeObserver(([entry]) => {
      const bodyHeight = Math.ceil(entry.contentRect.height);
      if (bodyHeight === lastBodyHeight) return;
      lastBodyHeight = bodyHeight;
      fit();
    });

    const patch = () => {
      const doc = iframe.contentDocument;
      const style = doc?.getElementById(USER_STYLE_ID);
      if (!doc || !style) return;
      style.textContent = safeCss(css);
      // The server render already holds the site's own example: it is only replaced once edited.
      if (shown.get(doc) !== html && doc.body.innerHTML !== html) setSafeBody(doc, html);
      shown.set(doc, html);
      blockNavigation(doc);
      fit();
      growth.disconnect();
      growth.observe(doc.body);
    };

    patch();
    iframe.addEventListener('load', patch);
    // A narrower frame wraps the content onto more lines, so its height is fitted again.
    let lastWidth = iframe.clientWidth;
    const resize = new ResizeObserver(() => {
      if (iframe.clientWidth === lastWidth) return;
      lastWidth = iframe.clientWidth;
      fit();
    });
    resize.observe(iframe);
    return () => {
      iframe.removeEventListener('load', patch);
      resize.disconnect();
      growth.disconnect();
    };
  }, [html, css, floor]);

  // The preview is its own document, so it mirrors the page theme and follows every switch.
  useEffect(() => {
    const iframe = frame.current;
    if (!iframe) return;
    const root = document.documentElement;
    // While the frame is still loading its document has no root yet; the load listener covers it.
    const sync = () => {
      const target = iframe.contentDocument?.documentElement;
      if (target) target.dataset.theme = root.dataset.theme ?? 'light';
    };

    sync();
    iframe.addEventListener('load', sync);
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    return () => {
      iframe.removeEventListener('load', sync);
      observer.disconnect();
    };
  }, []);

  return (
    <iframe
      ref={frame}
      className={styles.frame}
      title={title}
      srcDoc={initialDoc}
      sandbox="allow-same-origin"
      style={{ height }}
    />
  );
}
