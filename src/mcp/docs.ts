import en from '../../messages/en.json';
import es from '../../messages/es.json';
import { pages } from '@/content/pages';
import type { DocPage } from '@/content/types';
import type { Locale } from '@/i18n/routing';
import { stripTags } from '@/lib/rich';
import { absoluteUrl } from '@/lib/seo';
import { codeFragment, type SharedCode } from '@/lib/share';

/** Marks visits that come from the MCP server (the canonical URL of the page does not change). */
export const REF = 'ref=mcp';

const MESSAGES: Record<Locale, unknown> = { en, es };

/** A message as plain text, or an empty string when the key does not exist or is not text. */
export function message(locale: Locale, key: string): string {
  let node: unknown = MESSAGES[locale];
  for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
  return typeof node === 'string' ? stripTags(node) : '';
}

export type DocEntry = {
  path: string;
  title: string;
  description: string;
  /** Every text of the page (description, list items, example and tip), for the search. */
  text: string;
};

const TEXT_KEYS = [
  'description',
  'metaDescription',
  'example',
  'tip',
  ...Array.from({ length: 10 }, (_, i) => `item${i + 1}`),
];

function entry(page: DocPage, locale: Locale): DocEntry {
  const read = (key: string) => message(locale, `${page.ns}.${key}`);
  return {
    path: page.path,
    title: read('title') || page.path,
    description: read('metaDescription') || read('description') || read('example'),
    text: TEXT_KEYS.map(read).join(' '),
  };
}

/** Every documented page, in the given language. */
export const docs = (locale: Locale) => pages.map((page) => entry(page, locale));

/** Absolute URL of a page of the site, tagged as an MCP visit. */
export const docUrl = (locale: Locale, path = '') => `${absoluteUrl(locale, path)}?${REF}`;

/** Absolute URL of the playground with the given HTML and CSS already loaded. */
export async function playgroundUrl(code: SharedCode, locale: Locale): Promise<string> {
  return `${docUrl(locale, 'playground')}#${await codeFragment(code)}`;
}
