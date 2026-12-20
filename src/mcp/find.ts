import type { Locale } from '@/i18n/routing';
import { docs, docUrl, playgroundUrl } from './docs';
import { RECIPES, type Recipe } from './recipes';
import { TERMS } from './terms';

/** Lowercase, without accents, words separated by single spaces. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, ' ')
    .trim();
}

const STOP_WORDS = new Set(
  'the a an to of in on and or for with when that this from my it is be i want need how do can css make get one some de la el los las un una y o en con para por que cuando mi quiero necesito como hacer se lo al del es puedo tengo hay css donde where what which should use using usar cual'.split(
    ' ',
  ),
);

/** Units are the only words of two letters worth searching; numbers count too (16:9). */
const SHORT_WORDS = new Set(['fr', 'vw', 'vh']);

export const words = (text: string) =>
  normalize(text)
    .split(' ')
    .filter((word) => (word.length > 2 || SHORT_WORDS.has(word) || /^\d+$/.test(word)) && !STOP_WORDS.has(word));

const ENDINGS =
  /(amientos?|imientos?|aciones|acion|ations?|ments?|ados?|adas?|idos?|idas?|ando|iendo|arse|erse|irse|ing|ed|es|s|ar|er|ir|a|o|e)$/;

/**
 * The root a word shares with its variants, in English or Spanish: centering and center, encoger and
 * encogerse. A rough cut, enough to compare words; CSS names with a hyphen stay whole.
 */
export function stem(word: string): string {
  if (word.includes('-')) return word;
  let root = word;
  for (;;) {
    const next = root.replace(ENDINGS, '').replace(/([bdgmnpt])\1$/, '$1');
    if (next === root || next.length < 4) return root;
    root = next;
  }
}

const stems = (text: string) => words(text).map(stem);

/** Where a phrase shows in the goal, by the roots of its words and skipping the words that say nothing. */
function phraseAt(goal: string[], phrase: string[]): number {
  if (!phrase.length) return -1;
  return goal.findIndex((_, start) => phrase.every((root, offset) => goal[start + offset] === root));
}

export type DocLink = { title: string; url: string };

export type Solution = {
  id: string;
  title: string;
  explanation: string;
  html: string;
  css: string;
  docs: DocLink[];
  playgroundUrl: string;
};

/**
 * How well a recipe matches the goal. Each word of the goal counts once, whatever the number of
 * keywords that hold it: more inside a phrase, less as a single keyword, little as a loose word.
 */
function score(recipe: Recipe, goal: string): number {
  if (recipe.needs?.some((need) => !need.test(normalize(goal)))) return 0;
  const goalStems = stems(goal);
  const points = goalStems.map(() => 0);
  for (const keyword of recipe.keywords) {
    const phrase = stems(keyword);
    const start = phraseAt(goalStems, phrase);
    goalStems.forEach((root, index) => {
      const inside = start >= 0 && index >= start && index < start + phrase.length;
      const value = inside ? (phrase.length > 1 ? 3 : 2) : phrase.includes(root) ? 0.5 : 0;
      points[index] = Math.max(points[index], value);
    });
  }
  return points.reduce((total, value) => total + value, 0);
}

type IndexedDoc = { path: string; title: Set<string>; text: Set<string>; terms: string[][] };

/** Every page with the words of both languages: CSS is often asked about in a mix of the two. */
const INDEX: IndexedDoc[] = docs('en').map((en, index) => {
  const es = docs('es')[index];
  const terms = (TERMS[en.path] ?? []).map(stems);
  return {
    path: en.path,
    title: new Set(stems(`${en.title} ${es.title}`)),
    text: new Set([...stems(`${en.text} ${es.text}`), ...terms.flat()]),
    terms,
  };
});

/** Rare words tell pages apart; one that is in all of them says little. */
const rarity = (root: string) =>
  Math.log(1 + INDEX.length / (1 + INDEX.filter(({ title, text }) => title.has(root) || text.has(root)).length));

/** Pages of the site that talk about the goal, best first. */
export function findDocs(goal: string, locale: Locale, limit = 3): DocLink[] {
  const goalStems = [...new Set(stems(goal))].filter((root) => !/^\d+$/.test(root));
  if (!goalStems.length) return [];
  const weights = new Map(goalStems.map((root) => [root, rarity(root)]));
  const total = [...weights.values()].reduce((sum, weight) => sum + weight, 0);

  const ranked = INDEX.map((doc) => {
    let known = 0;
    let points = 0;
    for (const [root, weight] of weights) {
      if (doc.title.has(root) || doc.text.has(root)) known += weight;
      points += weight * ((doc.title.has(root) ? 3 : 0) + (doc.text.has(root) ? 1 : 0));
    }
    // The words of a term together are the subject of the page, not a mention of it.
    const term = Math.max(0, ...doc.terms.filter((phrase) => phraseAt(stems(goal), phrase) >= 0).map((p) => p.length));
    return { path: doc.path, points: points + term * 5, relevant: term > 0 || known >= total / 2 };
  })
    .filter(({ relevant }) => relevant)
    .sort((a, b) => b.points - a.points);

  return ranked
    .filter(({ points }) => points >= ranked[0].points * 0.4)
    .slice(0, limit)
    .map(({ path }) => ({ title: titleOf(locale, path), url: docUrl(locale, path) }));
}

const titleOf = (locale: Locale, path: string) => docs(locale).find((doc) => doc.path === path)?.title ?? path;

/** Ready-made solutions for a layout described in natural language, in English or Spanish. */
export async function findLayouts(goal: string, locale: Locale, limit = 2): Promise<Solution[]> {
  const ranked = RECIPES.map((recipe) => ({ recipe, points: score(recipe, goal) }))
    .filter(({ points }) => points >= 2)
    .sort((a, b) => b.points - a.points)
    // Other recipes only when they match nearly as well: a shared loose word is not enough.
    .filter(({ points }, index, all) => index === 0 || points >= all[0].points * 0.75)
    .slice(0, limit);

  return Promise.all(
    ranked.map(async ({ recipe }) => ({
      id: recipe.id,
      title: recipe.title[locale],
      explanation: recipe.explanation[locale],
      html: recipe.html,
      css: recipe.css,
      docs: recipe.docs.map((path) => ({ title: titleOf(locale, path), url: docUrl(locale, path) })),
      playgroundUrl: await playgroundUrl({ html: recipe.html, css: recipe.css }, locale),
    })),
  );
}
