// Bricks use :where() so any rule written in the playground wins over them.
const BASE_STYLES = `
html { color-scheme: light; -webkit-text-size-adjust: 100%; text-size-adjust: 100%; }
:root[data-theme="dark"] { color-scheme: dark; }
:root[data-theme="dark"] body { color: #e8eaef; }
body {
  background: transparent;
  color: #1b1e26;
  font: 500 15px/1.4 system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  margin: 0;
  padding: 12px;
}
/* Layouts as tall as the frame (100dvh) go edge to edge: the padding would make them scroll. */
:where(:root[data-fill]) body { padding: 0; }
::-webkit-scrollbar { height: 0.25rem; width: 0.25rem; }
::-webkit-scrollbar-thumb { background: #2b7de0; border-radius: 999px; }
@supports not selector(::-webkit-scrollbar) {
  * { scrollbar-color: #2b7de0 transparent; scrollbar-width: thin; }
}
:where(.container > :not(.content), .content > *, .brick) {
  background-color: #ffc9ae;
  border-radius: 6px;
  color: #1b1e26;
  font-weight: 600;
  text-align: center;
}
`;

import { PREVIEW_CSP } from './preview-safety';

export const USER_STYLE_ID = 'user-css';

/**
 * Initial preview document. After hydration the iframe is patched in place, never reloaded.
 * Only for code of the site itself: code from anyone else goes in through the patch, which cleans it.
 * The policy comes first, so nothing after it can load anything.
 */
export const buildPreviewDoc = (html: string, css: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${PREVIEW_CSP}"><style>${BASE_STYLES}</style><style id="${USER_STYLE_ID}">${css}</style></head><body>${html}</body></html>`;
