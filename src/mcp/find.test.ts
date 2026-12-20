import { describe, expect, it } from 'vitest';
import { getPage } from '@/content/pages';
import { codeFromFragment } from '@/lib/share';
import { docs, docUrl, message, playgroundUrl, REF } from './docs';
import { findDocs, findLayouts, normalize, words } from './find';
import { RECIPES } from './recipes';

describe('recipes', () => {
  it('have unique ids, texts in both languages, code and pages that exist', () => {
    expect(new Set(RECIPES.map((recipe) => recipe.id)).size).toBe(RECIPES.length);
    for (const recipe of RECIPES) {
      expect(
        recipe.title.en && recipe.title.es && recipe.explanation.en && recipe.explanation.es,
        recipe.id,
      ).toBeTruthy();
      expect(recipe.html && recipe.css && recipe.keywords.length, recipe.id).toBeTruthy();
      for (const path of recipe.docs) expect(getPage(path), `${recipe.id}: ${path}`).toBeDefined();
    }
  });
});

describe('docs', () => {
  it('reads plain-text messages, and nothing for missing or non-text keys', () => {
    expect(message('es', 'nav.tools')).toBe('Herramientas');
    expect(message('en', 'fundamentals.boxSizing.title')).not.toMatch(/</);
    expect(message('en', 'nav')).toBe('');
    expect(message('en', 'no.such.key')).toBe('');
  });

  it('lists every page with a title and a description', () => {
    for (const doc of docs('en')) expect(doc.title && doc.description, doc.path).toBeTruthy();
  });

  it('builds absolute links tagged as MCP visits, and playground links that hold the code', async () => {
    expect(docUrl('es', 'flex')).toMatch(new RegExp(`/es/flex\\?${REF}$`));
    expect(docUrl('en')).toMatch(new RegExp(`/en\\?${REF}$`));
    const url = await playgroundUrl({ html: '<p>a</p>', css: 'p {}' }, 'en');
    expect(url).toMatch(/\/en\/playground\?ref=mcp#code=/);
    await expect(codeFromFragment(new URL(url).hash)).resolves.toEqual({ html: '<p>a</p>', css: 'p {}' });
  });
});

describe('find', () => {
  it('normalizes text and keeps the meaningful words', () => {
    expect(normalize('  Centrar   un DIV, ¿vertical?  ')).toBe('centrar un div vertical');
    expect(words('How do I make a sticky footer')).toEqual(['sticky', 'footer']);
  });

  it.each([
    ['center a div vertically', 'center'],
    ['quiero centrar un elemento', 'center'],
    ['cards that adapt to the screen width', 'card-grid'],
    ['una barra lateral y el contenido', 'sidebar'],
    ['two columns with a sidebar', 'sidebar'],
    ['menú lateral', 'sidebar'],
    ['holy grail with header, nav, aside and footer', 'holy-grail'],
    ['header, footer and three columns', 'holy-grail'],
    [
      'Layout de página con header, menú lateral, contenido que ocupa el 100% del alto disponible y footer',
      'page-sidebar',
    ],
    [
      'header, menú lateral a la izquierda del 20%, contenido y footer a pantalla completa, sin columna derecha',
      'page-sidebar',
    ],
    ['page layout with header, sidebar, full height content and footer', 'page-sidebar'],
    ['header, sidebar and footer where only the content scrolls', 'app-shell'],
    ['cabecera, menú lateral y pie con scroll solo en el contenido', 'app-shell'],
    ['header that stays on top when scrolling', 'sticky-header'],
    ['footer at the bottom of the page', 'sticky-footer'],
    ['texto encima de una imagen', 'overlay'],
    ['carrusel horizontal', 'carousel'],
    ['tooltip next to a button', 'tooltip'],
  ])('finds the recipe for "%s"', async (goal, id) => {
    const [first] = await findLayouts(goal, 'en');
    expect(first.id).toBe(id);
  });

  it('returns the solution with its code, explanation, pages and a playground link, in the language', async () => {
    const [solution] = await findLayouts('centrar un div', 'es');
    const recipe = RECIPES.find((candidate) => candidate.id === 'center')!;
    expect(solution).toMatchObject({
      title: recipe.title.es,
      explanation: recipe.explanation.es,
      html: recipe.html,
      css: recipe.css,
    });
    expect(solution.docs[0].url).toMatch(/\/es\/grid\/container-alignment\?ref=mcp$/);
    expect(solution.docs[0].title).not.toBe('grid/container-alignment');
    await expect(codeFromFragment(new URL(solution.playgroundUrl).hash)).resolves.toEqual({
      html: recipe.html,
      css: recipe.css,
    });
  });

  it('only adds a second recipe when it matches nearly as well', async () => {
    expect((await findLayouts('carrusel horizontal', 'es')).map((s) => s.id)).toEqual(['carousel']);
  });

  it('offers the full pages only when the goal names a menu and the page around it', async () => {
    for (const goal of [
      'sidebar',
      'hero a pantalla completa con texto centrado',
      'tabla con scroll',
      'header and footer',
    ]) {
      const ids = (await findLayouts(goal, 'es')).map((s) => s.id);
      expect(ids, goal).not.toContain('page-sidebar');
      expect(ids, goal).not.toContain('app-shell');
    }
  });

  it('finds nothing for unrelated text', async () => {
    await expect(findLayouts('zzz qqq', 'en')).resolves.toEqual([]);
    expect(findDocs('a de la', 'en')).toEqual([]);
  });

  it('finds the pages that talk about a subject', () => {
    const [first] = findDocs('container queries', 'en');
    expect(first.url).toMatch(/\/en\/container-queries\?ref=mcp$/);
    expect(findDocs('flex-shrink', 'en', 1)).toHaveLength(1);
  });
});
