import type { Locale } from '@/i18n/routing';
import { docs, docUrl, playgroundUrl } from './docs';
import { RECIPES, type Recipe } from './recipes';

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
  'the a an to of in on and or for with when that this from my it is be i want need how do can css make get one some de la el los las un una y o en con para por que cuando mi quiero necesito como hacer se lo al del es puedo tengo hay'.split(
    ' ',
  ),
);

export const words = (text: string) =>
  normalize(text)
    .split(' ')
    .filter((word) => word.length > 2 && !STOP_WORDS.has(word));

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

/** How well a recipe matches the goal: whole phrases count more than loose words. */
function score(recipe: Recipe, goal: string, goalWords: Set<string>): number {
  let total = 0;
  for (const keyword of recipe.keywords) {
    const phrase = normalize(keyword);
    if (` ${goal} `.includes(` ${phrase} `)) total += 2 * phrase.split(' ').length;
    else total += words(keyword).filter((word) => goalWords.has(word)).length * 0.5;
  }
  return total;
}

/** Pages of the site whose title or text match the goal, best first. */
export function findDocs(goal: string, locale: Locale, limit = 3): DocLink[] {
  const goalWords = new Set(words(goal));
  if (!goalWords.size) return [];
  return docs(locale)
    .map((doc) => {
      const title = new Set(words(doc.title));
      const text = new Set(words(doc.text));
      let points = 0;
      for (const word of goalWords) points += (title.has(word) ? 3 : 0) + (text.has(word) ? 1 : 0);
      return { doc, points };
    })
    .filter(({ points }) => points >= 2)
    .sort((a, b) => b.points - a.points)
    .slice(0, limit)
    .map(({ doc }) => ({ title: doc.title, url: docUrl(locale, doc.path) }));
}

const titleOf = (locale: Locale, path: string) => docs(locale).find((doc) => doc.path === path)?.title ?? path;

/** Ready-made solutions for a layout described in natural language, in English or Spanish. */
export async function findLayouts(goal: string, locale: Locale, limit = 2): Promise<Solution[]> {
  const normalized = normalize(goal);
  const goalWords = new Set(words(goal));
  const ranked = RECIPES.map((recipe) => ({ recipe, points: score(recipe, normalized, goalWords) }))
    .filter(({ points }) => points >= 1)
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
