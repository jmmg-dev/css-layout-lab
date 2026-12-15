import { describe, expect, it } from 'vitest';
import { getPage } from '@/content/pages';
import { analyzeCss, parseCss } from './analyze';

const rules = (css: string) => analyzeCss(css, 'en').map((finding) => finding.rule);

describe('parseCss', () => {
  it('reads rules, declarations, !important and their lines, skipping comments', () => {
    const [rule] = parseCss('/* a\n comment */\n.box {\n  color: red !important;\n  gap: 1rem\n}');
    expect(rule.selector).toBe('.box');
    expect(rule.line).toBe(3);
    expect(rule.declarations).toEqual([
      { property: 'color', value: 'red', important: true, line: 4 },
      { property: 'gap', value: '1rem', important: false, line: 5 },
    ]);
  });

  it('keeps the at-rules a rule is nested in, and treats @font-face as a rule', () => {
    const parsed = parseCss(
      '@media (min-width: 40rem) {\n  @supports (display: grid) {\n    .a { display: grid; }\n  }\n}\n@font-face { font-family: X; }\n@import url(x.css);',
    );
    expect(parsed.map((rule) => [rule.selector, rule.conditions])).toEqual([
      ['.a', ['@media (min-width: 40rem)', '@supports (display: grid)']],
      ['@font-face', []],
    ]);
  });

  it('tolerates broken code', () => {
    expect(() => parseCss('.a { color: ; : x; }} .b {')).not.toThrow();
    expect(parseCss('.a { color: ; : x; }')[0].declarations).toEqual([
      { property: 'color', value: '', important: false, line: 1 },
    ]);
  });
});

describe('analyzeCss', () => {
  it('finds no problems in modern layout code', () => {
    expect(
      rules(
        '*, *::before, *::after { box-sizing: border-box; }\n.grid { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); }\n.page { min-height: 100vh; min-height: 100dvh; }\nimg { float: inline-start; }',
      ),
    ).toEqual([]);
  });

  it('flags float layouts and clearfixes, but not floated images', () => {
    expect(rules('.col { float: left; }\n.clearfix::after { content: ""; display: table; clear: both; }')).toEqual([
      'float-layout',
      'clearfix',
    ]);
    expect(rules('.media img { float: left; }')).toEqual([]);
  });

  it('flags centering with transforms', () => {
    expect(rules('.modal { position: absolute; top: 50%; left: 50%; transform: translate(-50%, -50%); }')).toContain(
      'transform-centering',
    );
    expect(rules('.tip { position: absolute; transform: translateX(-50%); bottom: 0; }')).not.toContain(
      'transform-centering',
    );
  });

  it('flags 100vh without a dynamic viewport unit', () => {
    expect(rules('.hero { height: 100vh; }')).toEqual(['viewport-height']);
    expect(rules('.hero { min-block-size: 100vh; min-block-size: 100svh; }')).toEqual([]);
  });

  it('flags percentage columns with gap, and fixed column counts outside queries', () => {
    expect(rules('.g { grid-template-columns: 25% 75%; column-gap: 1rem; }')).toEqual(['percent-with-gap']);
    expect(rules('.g { grid-template-columns: 25% 75%; }')).toEqual([]);
    // A percentage capped by min(), max() or clamp() cannot overflow; a bare one in minmax() can.
    expect(rules('.g { gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr)); }')).toEqual(
      [],
    );
    expect(rules('.g { gap: 1rem; grid-template-columns: clamp(8rem, 30%, 20rem) max(50%, 10rem) 1fr; }')).toEqual([]);
    expect(rules('.g { gap: 1rem; grid-template-columns: minmax(20%, 1fr) 1fr; }')).toEqual(['percent-with-gap']);
    expect(rules('.g { grid-template-columns: repeat(4, 1fr); }')).toEqual(['fixed-columns']);
    expect(rules('@media (min-width: 60rem) { .g { grid-template-columns: repeat(4, 1fr); } }')).not.toContain(
      'fixed-columns',
    );
  });

  it('flags large fixed widths in px and rem', () => {
    expect(rules('.a { width: 960px; }\n.b { min-width: 40rem; }\n.c { width: 300px; }\n.d { width: 50%; }')).toEqual([
      'fixed-width',
      'fixed-width',
    ]);
  });

  it('flags table layouts, but not real tables or clearfixes', () => {
    expect(rules('.row { display: table; }\n.cell { display: table-cell; }')).toEqual(['table-layout', 'table-layout']);
    expect(rules('table.data { display: table; }')).toEqual([]);
    expect(rules('.prices td, .prices th { display: table-cell; }')).toEqual([]);
  });

  it('judges by the element, never by the class name', () => {
    // Class names that contain table, td, tr or img do not make an element a table or an image.
    expect(
      rules('.fake-table { display: table; }\n.table-row { display: table-row; }\n.td-item { display: table-cell; }'),
    ).toEqual(['table-layout', 'table-layout', 'table-layout']);
    expect(rules('.img-box { float: left; }')).toEqual(['float-layout']);
    // A table or image as ancestor does not make the styled element one.
    expect(rules('table .badge { display: table-cell; }\n.card img .caption { float: left; }')).toEqual([
      'table-layout',
      'float-layout',
    ]);
    // With the HTML, a div with a table-like class is still a div.
    expect(
      analyzeCss('.fake-table { display: table; }', 'en', '<div class="fake-table"></div>').map(({ rule }) => rule),
    ).toEqual(['table-layout']);
  });

  it('uses the HTML to tell which elements a rule styles', () => {
    const withHtml = (css: string, html: string) => analyzeCss(css, 'en', html).map((finding) => finding.rule);
    const html =
      '<!-- <div class="photo"></div> -->\n<img class="photo" src="a.png"><figure id="fig"></figure>\n<table class=\'data\'><tr><td class=cell>1</td></tr></table>\n<div class="col">a</div><div class="col wide">b</div><img class="col">';
    // Images and real tables are fine, whatever their class or id.
    expect(withHtml('.photo { float: inline-start; }\n#fig, .gallery .photo:hover { float: right; }', html)).toEqual(
      [],
    );
    expect(withHtml('.data { display: table; }\n.cell { display: table-cell; }', html)).toEqual([]);
    // Blocks are still flagged, also when the class is shared with an image.
    expect(withHtml('.col { float: left; }\n.wide { display: table; }', html)).toEqual([
      'float-layout',
      'table-layout',
    ]);
    // Without knowing the elements (no HTML, unknown class, complex selector) it keeps flagging.
    expect(rules('.photo { float: left; }')).toEqual(['float-layout']);
    expect(withHtml('.missing { float: left; }\n* { float: left; }', html)).toEqual(['float-layout', 'float-layout']);
    expect(withHtml(':is(.photo) { float: left; }', html)).toEqual(['float-layout']);
  });

  it('flags old prefixed flexbox once per rule', () => {
    expect(rules('.a { display: -webkit-box; display: -ms-flexbox; -webkit-box-orient: vertical; }')).toEqual([
      'legacy-prefixes',
    ]);
  });

  it('flags inline-block columns and space-between on wrapped rows', () => {
    expect(rules('.col { display: inline-block; width: 33%; }')).toEqual(['inline-block-columns']);
    expect(rules('.row { display: flex; flex-wrap: wrap; justify-content: space-between; }')).toEqual([
      'space-between-wrap',
    ]);
  });

  it('flags huge z-index values', () => {
    expect(rules('.a { z-index: 9999; }\n.b { z-index: 2; }')).toEqual(['z-index']);
  });

  it('reports !important and physical properties once for the whole stylesheet', () => {
    const found = analyzeCss(
      '.a { color: red !important; margin-left: 1rem; }\n.b { color: blue !important; right: 0; --x: 1 !important; }',
      'en',
    );
    expect(found.map((finding) => [finding.rule, finding.line])).toEqual([
      ['important', 1],
      ['physical-properties', 1],
    ]);
  });

  it('suggests container queries for component media queries, unless the code already uses them', () => {
    expect(rules('@media (max-width: 600px) { .card { flex-direction: column; } }')).toEqual(['component-media-query']);
    expect(rules('@media (max-width: 600px) { body { font-size: 1rem; } }')).toEqual([]);
    expect(rules('.w { container-type: inline-size; }\n@media (max-width: 600px) { .card { order: 1; } }')).toEqual([]);
  });

  it('suggests box-sizing when widths are combined with padding or borders', () => {
    expect(rules('.box { width: 20rem; padding: 1rem; }')).toEqual(['box-sizing']);
    expect(rules('.box { width: 100%; padding: 1rem; }')).toEqual([]);
    expect(rules('.box { width: 20rem; padding: 1rem; box-sizing: border-box; }')).toEqual([]);
  });

  it('flags flex items whose percentages fill a row when their container has a gap, across rules', () => {
    expect(rules('.cols { display: flex; gap: 20px; } .cols > div { width: 50%; }')).toEqual([
      'percent-items-with-gap',
    ]);
    expect(rules('.cols { display: flex; gap: 1rem; } .cols > .item { flex: 0 0 33.33%; }')).toEqual([
      'percent-items-with-gap',
    ]);
    expect(rules('.cols { display: flex; column-gap: 1rem; }\n.cols .item { flex-basis: 25%; }')).toEqual([
      'percent-items-with-gap',
    ]);
    // No gap, items that share the row, room left over, a column or a row gap only: nothing overflows.
    expect(rules('.cols { display: flex; } .cols > div { width: 50%; }')).toEqual([]);
    expect(rules('.cols { display: flex; gap: 20px; } .cols > div { flex: 1; }')).toEqual([]);
    expect(rules('.cols { display: flex; gap: 1rem; } .cols > * { width: 30%; }')).toEqual([]);
    expect(rules('.cols { display: flex; flex-direction: column; gap: 1rem; } .cols > * { width: 50%; }')).toEqual([]);
    expect(rules('.cols { display: flex; gap: 1rem 0; } .cols > * { width: 50%; }')).toEqual([]);
    // The same in grid columns is the percent-with-gap check.
    expect(rules('.grid { display: grid; gap: 1rem; grid-template-columns: repeat(2, 50%); }')).toEqual([
      'percent-with-gap',
    ]);
  });

  it('gives each finding its line, snippet, texts in the language and existing pages, warnings first', () => {
    const [first, second] = analyzeCss('.hero { height: 100vh; }\n.col { float: right; }', 'es');
    expect(first).toMatchObject({
      rule: 'float-layout',
      severity: 'warning',
      line: 2,
      snippet: '.col { float: right; }',
    });
    expect(first.message).toMatch(/float usado/);
    expect(second).toMatchObject({ rule: 'viewport-height', severity: 'suggestion', line: 1 });
  });

  it('only links to pages that exist', () => {
    const css = [
      '.a { float: left; }',
      '.b::after { clear: both; }',
      '.c { position: fixed; top: 50%; transform: translateY(-50%); }',
      '.d { height: 100vh; }',
      '.e { grid-template-columns: 50% 50%; gap: 1rem; }',
      '.f { grid-template-columns: repeat(3, 1fr); }',
      '.g { width: 1000px; padding: 1px; }',
      '.h { display: table; }',
      '.i { display: -ms-grid; }',
      '.j { display: inline-block; width: 50%; }',
      '.k { flex-wrap: wrap; justify-content: space-around; }',
      '.l { z-index: 1000; }',
      '.m { left: 0 !important; }',
      '@media (min-width: 1px) { .n { order: 1; } }',
      '.o { display: flex; gap: 1rem; } .o > * { width: 50%; }',
    ].join('\n');
    const found = analyzeCss(css, 'en');
    expect(new Set(found.map((finding) => finding.rule)).size).toBe(17);
    for (const path of found.flatMap((finding) => finding.docs)) expect(getPage(path), path).toBeDefined();
  });
});
