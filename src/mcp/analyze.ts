import type { Locale } from '@/i18n/routing';

type Text = Record<Locale, string>;

export type Declaration = { property: string; value: string; important: boolean; line: number };

/** A block of declarations: a style rule, or an at-rule such as @font-face. */
export type Rule = {
  selector: string;
  line: number;
  declarations: Declaration[];
  /** Enclosing at-rules, outermost first, e.g. ["@media (min-width: 40rem)"]. */
  conditions: string[];
};

export type Finding = {
  rule: string;
  /** `warning`: legacy or fragile code worth changing. `suggestion`: a more modern or robust way. */
  severity: 'warning' | 'suggestion';
  /** 1-based line of the code it refers to. */
  line: number;
  snippet: string;
  message: string;
  fix: string;
  /** Paths of the pages of the site that explain the fix. */
  docs: string[];
};

/** Replaces comments with spaces, keeping the line breaks so line numbers stay right. */
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, ' '));

/** Reads the rules of a stylesheet, nested at-rules (and CSS nesting) included. Tolerates broken code. */
export function parseCss(source: string): Rule[] {
  const css = stripComments(source);
  const rules: Rule[] = [];
  const stack: { header: string; line: number; rule?: Rule }[] = [];
  let buffer = '';
  let bufferLine = 1;
  let line = 1;

  const conditions = () =>
    stack.filter((block) => block.header.startsWith('@') && !block.rule).map((block) => block.header);
  const current = () => stack.at(-1)?.rule;
  const flushDeclaration = () => {
    const text = buffer.trim();
    const rule = current();
    const colon = text.indexOf(':');
    if (rule && colon > 0) {
      const property = text.slice(0, colon).trim().toLowerCase();
      let value = text.slice(colon + 1).trim();
      const important = /!\s*important$/i.test(value);
      if (important) value = value.replace(/!\s*important$/i, '').trim();
      if (/^(--)?[a-z-]+$/.test(property)) rule.declarations.push({ property, value, important, line: bufferLine });
    }
    buffer = '';
  };

  for (const char of css) {
    if (!buffer.trim() && char.trim()) bufferLine = line;
    if (char === '\n') line++;
    if (char === '{') {
      const header = buffer.trim().replace(/\s+/g, ' ');
      // At-rules that hold declarations (@font-face, @page) are rules themselves.
      const holdsRules = /^@(media|supports|container|layer|scope|document|starting-style)\b/i.test(header);
      const rule =
        header.startsWith('@') && holdsRules
          ? undefined
          : { selector: header, line: bufferLine, declarations: [], conditions: conditions() };
      stack.push({ header, line: bufferLine, rule });
      buffer = '';
    } else if (char === '}') {
      flushDeclaration();
      const block = stack.pop();
      if (block?.rule) rules.push(block.rule);
    } else if (char === ';') {
      if (current()) flushDeclaration();
      else buffer = '';
    } else {
      buffer += char;
    }
  }
  return rules.sort((a, b) => a.line - b.line);
}

type Check = {
  id: string;
  severity: Finding['severity'];
  message: Text;
  fix: Text;
  docs: string[];
  /** Lines of the code where the problem shows, one finding each. */
  find: (rule: Rule, all: Rule[], markup: Markup | null) => number[];
  /** Reported once for the whole stylesheet, at its first occurrence. */
  once?: boolean;
};

/** An element of the HTML, reduced to what a simple selector can match. */
type MarkupElement = { tag: string; classes: Set<string>; id: string | null };
type Markup = MarkupElement[];

const attribute = (attributes: string, name: string) =>
  new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i')
    .exec(attributes)
    ?.slice(1)
    .find((value) => value !== undefined) ?? null;

/** Reads the elements of some HTML with their tag, classes and id. No DOM needed: it runs on the server too. */
export function readMarkup(html: string): Markup {
  const source = html.replace(/<!--[\s\S]*?-->/g, '');
  return [...source.matchAll(/<([a-zA-Z][\w-]*)([^<>]*)>/g)].map(([, tag, attributes]) => ({
    tag: tag.toLowerCase(),
    classes: new Set((attribute(attributes, 'class') ?? '').split(/\s+/).filter(Boolean)),
    id: attribute(attributes, 'id'),
  }));
}

/** The compound of a selector that picks the styled element. */
type Target = { type: string | null; classes: string[]; id: string | null };

/**
 * What each selector of the rule points at: its last compound (`.gallery .photo` → `.photo`).
 * null when a selector is too complex to read (:is(), :not()...) or picks nothing specific (`*`).
 */
function targets(selectorList: string): Target[] | null {
  if (/[()]/.test(selectorList)) return null;
  const list: Target[] = [];
  for (const selector of selectorList.split(',')) {
    const compound = (
      selector
        .trim()
        .split(/\s*[\s>+~]\s*/)
        .at(-1) ?? ''
    )
      .replace(/\[[^\]]*\]/g, '')
      .replace(/::?[\w-]+/g, '');
    const type = /^[a-zA-Z][\w-]*/.exec(compound)?.[0].toLowerCase() ?? null;
    const classes = [...compound.matchAll(/\.([\w-]+)/g)].map((match) => match[1]);
    const id = /#([\w-]+)/.exec(compound)?.[1] ?? null;
    if (!type && !classes.length && !id) return null;
    list.push({ type, classes, id });
  }
  return list;
}

/** Tags of the HTML elements the targets match. null if one of them matches nothing. */
function matchedTags(list: Target[], markup: Markup): string[] | null {
  const tags: string[] = [];
  for (const { type, classes, id } of list) {
    const matched = markup.filter(
      (element) =>
        (!type || element.tag === type) &&
        classes.every((name) => element.classes.has(name)) &&
        (!id || element.id === id),
    );
    if (!matched.length) return null;
    tags.push(...matched.map((element) => element.tag));
  }
  return tags;
}

/**
 * Whether the rule only styles elements with these tags. Decided by the real elements in the HTML,
 * or, without it, by the element type each selector names (`.card img`, `table td`); never by class names.
 */
function onlyStyles(rule: Rule, markup: Markup | null, allowed: Set<string>) {
  const list = targets(rule.selector);
  if (!list) return false;
  const tags = (markup && matchedTags(list, markup)) ?? list.map(({ type }) => type);
  return tags.every((tag) => tag !== null && allowed.has(tag));
}

/** Elements a float is meant for: text wraps around them. */
const MEDIA = new Set(['img', 'picture', 'figure', 'svg', 'video', 'canvas']);
const TABLE_PARTS = new Set(['table', 'caption', 'colgroup', 'col', 'thead', 'tbody', 'tfoot', 'tr', 'td', 'th']);

const get = (rule: Rule, property: string) => rule.declarations.findLast((d) => d.property === property);
const lineOf = (rule: Rule, property: string) => get(rule, property)?.line ?? rule.line;
const has = (rule: Rule, property: string, value: RegExp) => value.test(get(rule, property)?.value ?? '');

/**
 * Drops min(), max() and clamp() calls, nested ones included: a percentage inside them is capped
 * by the other values, as in the recommended minmax(min(12rem, 100%), 1fr), so it never overflows.
 */
function withoutClamps(value: string) {
  let output = '';
  let depth = 0;
  for (let i = 0; i < value.length; i++) {
    if (depth === 0) {
      const call = /^(min|max|clamp)\(/i.exec(value.slice(i));
      if (call && !/[\w-]/.test(value[i - 1] ?? '')) {
        depth = 1;
        i += call[0].length - 1;
        continue;
      }
      output += value[i];
    } else if (value[i] === '(') depth++;
    else if (value[i] === ')') depth--;
  }
  return output;
}

/** The gap between the columns of a container rule, or null when it has none. */
function columnGap(rule: Rule): string | null {
  const declaration = rule.declarations.findLast((d) => /^(grid-)?(column-)?gap$/.test(d.property));
  if (!declaration) return null;
  const parts = declaration.value.split(/\s+/);
  // gap: <row> <column>; column-gap holds only the column one.
  const value = declaration.property.includes('column') ? parts[0] : (parts[1] ?? parts[0]);
  return /^(0+(\.0+)?[a-z%]*|normal)$/i.test(value) ? null : value;
}

/** Line and value of the percentage width an item rule sets (width, flex-basis or the flex shorthand). */
function percentWidth(rule: Rule): { line: number; percent: number } | null {
  const declaration = rule.declarations.findLast((d) =>
    /^(width|inline-size|flex-basis)$/.test(d.property) ? /^\d+(\.\d+)?%$/.test(d.value) : d.property === 'flex',
  );
  const percent = /(?:^|\s)(\d+(?:\.\d+)?)%$/.exec(declaration?.value ?? '')?.[1];
  return declaration && percent ? { line: declaration.line, percent: Number(percent) } : null;
}

/** The rule of the flex row with a column gap that a child selector (`.row > *`, `.row .item`) points into. */
function gappedFlexParent(selector: string, all: Rule[]): Rule | undefined {
  const parent = /^(.+?)\s*(?:>|\s)\s*[^\s>+~]+$/.exec(selector.trim())?.[1].trim();
  if (!parent) return undefined;
  return all.findLast(
    (rule) =>
      rule.selector.split(',').some((part) => part.trim() === parent) &&
      has(rule, 'display', /^(inline-)?flex$/i) &&
      !has(rule, 'flex-direction', /^column/i) &&
      columnGap(rule) !== null,
  );
}

const PHYSICAL = /^(margin|padding|border)-(left|right)$|^(left|right)$/;

const CHECKS: Check[] = [
  {
    id: 'float-layout',
    severity: 'warning',
    message: {
      en: 'float used to lay out blocks: floats were made for wrapping text around images, and they need clearfixes and fixed widths.',
      es: 'float usado para colocar bloques: los floats se crearon para que el texto rodee imágenes, y obligan a usar clearfix y anchos fijos.',
    },
    fix: {
      en: 'Lay out columns with display: flex or display: grid on the parent. Keep float only for text flowing around an image.',
      es: 'Coloca las columnas con display: flex o display: grid en el padre. Deja float solo para texto que rodea una imagen.',
    },
    docs: ['float', 'flex-vs-grid'],
    find: (rule, _all, markup) =>
      has(rule, 'float', /^(left|right|inline-start|inline-end)$/i) && !onlyStyles(rule, markup, MEDIA)
        ? [lineOf(rule, 'float')]
        : [],
  },
  {
    id: 'clearfix',
    severity: 'warning',
    message: {
      en: 'Clearfix hack to contain floats.',
      es: 'Truco clearfix para contener floats.',
    },
    fix: {
      en: 'display: flow-root on the container contains its floats in one line, or drop the floats and use flex or grid.',
      es: 'display: flow-root en el contenedor contiene sus floats en una línea, o elimina los floats y usa flex o grid.',
    },
    docs: ['float'],
    find: (rule) =>
      /clearfix|::?after/i.test(rule.selector) && (has(rule, 'clear', /both/i) || /clearfix/i.test(rule.selector))
        ? [get(rule, 'clear')?.line ?? rule.line]
        : [],
  },
  {
    id: 'transform-centering',
    severity: 'suggestion',
    message: {
      en: 'Centering with position: absolute, 50 % offsets and translate(-50%, -50%): it takes the element out of the flow and can blur text on half pixels.',
      es: 'Centrado con position: absolute, desplazamientos del 50 % y translate(-50%, -50%): saca el elemento del flujo y puede emborronar el texto en medios píxeles.',
    },
    fix: {
      en: 'Put display: grid and place-items: center on the parent (or margin: auto on the child of a flex or grid parent).',
      es: 'Pon display: grid y place-items: center en el padre (o margin: auto en el hijo de un padre flex o grid).',
    },
    docs: ['grid/container-alignment', 'layout-recipes'],
    find: (rule) =>
      has(rule, 'position', /^(absolute|fixed)$/i) &&
      has(rule, 'transform', /translate(x|y)?\(\s*-50%/i) &&
      (has(rule, 'top', /^50%$/) || has(rule, 'left', /^50%$/))
        ? [lineOf(rule, 'transform')]
        : [],
  },
  {
    id: 'viewport-height',
    severity: 'suggestion',
    message: {
      en: '100vh on mobile is taller than the visible area: it ignores the browser toolbars, so the bottom is cut off.',
      es: '100vh en móvil es más alto que el área visible: no descuenta las barras del navegador, así que se corta la parte de abajo.',
    },
    fix: {
      en: 'Use 100dvh (or 100svh for a height that never changes while scrolling), keeping 100vh before it as a fallback for old browsers.',
      es: 'Usa 100dvh (o 100svh para una altura que no cambie al hacer scroll), dejando 100vh antes como respaldo para navegadores antiguos.',
    },
    docs: ['introduction'],
    find: (rule) =>
      rule.declarations
        .filter((d) => /^(min-|max-)?(height|block-size)$/.test(d.property) && /\b100vh\b/.test(d.value))
        .filter(
          (d) => !rule.declarations.some((other) => other.property === d.property && /\b100[ds]vh\b/.test(other.value)),
        )
        .map((d) => d.line),
  },
  {
    id: 'percent-with-gap',
    severity: 'warning',
    message: {
      en: 'Percentage columns plus gap add up to more than 100 %, so the grid overflows its container.',
      es: 'Columnas en porcentaje más gap suman más del 100 %, así que el grid desborda su contenedor.',
    },
    fix: {
      en: 'Use fr units (e.g. 1fr 2fr): they share the space left after the gaps.',
      es: 'Usa unidades fr (por ejemplo 1fr 2fr): reparten el espacio que queda después de los huecos.',
    },
    docs: ['grid/units'],
    find: (rule) =>
      /\d%/.test(withoutClamps(get(rule, 'grid-template-columns')?.value ?? '')) &&
      rule.declarations.some((d) => /^(column-)?gap$|^grid-(column-)?gap$/.test(d.property))
        ? [lineOf(rule, 'grid-template-columns')]
        : [],
  },
  {
    id: 'percent-items-with-gap',
    severity: 'warning',
    message: {
      en: 'Flex items with percentage widths that fill a row (2 × 50 %, 3 × 33.33 %…) plus the gap of their container add up to more than 100 %: they shrink, wrap a row early or overflow.',
      es: 'Items flex con anchos en porcentaje que llenan una fila (2 × 50 %, 3 × 33,33 %…) más el gap de su contenedor suman más del 100 %: se encogen, saltan de fila antes de tiempo o desbordan.',
    },
    fix: {
      en: 'Give the items flex: 1, or use display: grid with grid-template-columns in fr on the container; if you need the percentage, subtract the gaps: calc((100% - (n - 1) × gap) / n).',
      es: 'Pon flex: 1 a los items, o usa display: grid con grid-template-columns en fr en el contenedor; si necesitas el porcentaje, descuenta los huecos: calc((100% - (n - 1) × gap) / n).',
    },
    docs: ['flex/flex-shorthand', 'grid/units'],
    find: (rule, all) => {
      const width = percentWidth(rule);
      if (!width || !rule.selector.split(',').some((selector) => gappedFlexParent(selector, all))) return [];
      // Items per row before the gaps, and whether together they take the whole row.
      const perRow = Math.floor((100 + 0.5) / width.percent);
      return perRow >= 2 && perRow * width.percent >= 99.5 ? [width.line] : [];
    },
  },
  {
    id: 'fixed-columns',
    severity: 'suggestion',
    message: {
      en: 'A fixed number of columns does not adapt: on a phone each column gets too narrow.',
      es: 'Un número fijo de columnas no se adapta: en un móvil cada columna se queda demasiado estrecha.',
    },
    fix: {
      en: 'repeat(auto-fit, minmax(min(12rem, 100%), 1fr)) fits as many columns as there is room for, without media queries.',
      es: 'repeat(auto-fit, minmax(min(12rem, 100%), 1fr)) mete tantas columnas como quepan, sin media queries.',
    },
    docs: ['grid/fluid-grid', 'grid/responsive'],
    find: (rule) =>
      !rule.conditions.length && has(rule, 'grid-template-columns', /^repeat\(\s*([3-9]|\d{2,})\s*,/i)
        ? [lineOf(rule, 'grid-template-columns')]
        : [],
  },
  {
    id: 'fixed-width',
    severity: 'warning',
    message: {
      en: 'A large fixed width overflows narrow screens.',
      es: 'Un ancho fijo grande desborda en pantallas estrechas.',
    },
    fix: {
      en: 'Use max-width (or width: min(60rem, 100%)) so the box can shrink below that size.',
      es: 'Usa max-width (o width: min(60rem, 100%)) para que la caja pueda encogerse por debajo de ese tamaño.',
    },
    docs: ['intrinsic-sizing'],
    find: (rule) =>
      rule.declarations
        .filter((d) => /^(width|inline-size|min-width|min-inline-size)$/.test(d.property))
        .filter((d) => {
          const match = /^(\d+(?:\.\d+)?)(px|rem|em)$/.exec(d.value);
          return match ? Number(match[1]) * (match[2] === 'px' ? 1 : 16) >= 600 : false;
        })
        .map((d) => d.line),
  },
  {
    id: 'table-layout',
    severity: 'warning',
    message: {
      en: 'display: table used for layout: it is a workaround from before flexbox and grid.',
      es: 'display: table usado para maquetar: es un apaño de antes de flexbox y grid.',
    },
    fix: {
      en: 'Use display: grid for rows and columns, or display: flex for a single row.',
      es: 'Usa display: grid para filas y columnas, o display: flex para una sola fila.',
    },
    docs: ['flex-vs-grid'],
    find: (rule, _all, markup) =>
      has(rule, 'display', /^table(-cell|-row)?$/i) &&
      !/::?after|::?before/.test(rule.selector) &&
      !onlyStyles(rule, markup, TABLE_PARTS)
        ? [lineOf(rule, 'display')]
        : [],
  },
  {
    id: 'legacy-prefixes',
    severity: 'warning',
    message: {
      en: 'Old flexbox or grid syntax with vendor prefixes (2009–2012 drafts).',
      es: 'Sintaxis antigua de flexbox o grid con prefijos (borradores de 2009–2012).',
    },
    fix: {
      en: 'Remove it: display: flex and display: grid work unprefixed in every current browser. If you need old browsers, let Autoprefixer add the prefixes.',
      es: 'Elimínala: display: flex y display: grid funcionan sin prefijo en todos los navegadores actuales. Si necesitas navegadores antiguos, deja que Autoprefixer añada los prefijos.',
    },
    docs: ['flex', 'grid'],
    find: (rule) =>
      rule.declarations
        .filter(
          (d) =>
            /^-(webkit|ms|moz)-box/.test(d.property) ||
            /^-(webkit|ms)-(flex|grid)/.test(d.property) ||
            /^-(webkit|ms|moz)-(inline-)?(box|flexbox|grid)$/.test(d.value),
        )
        .map((d) => d.line)
        .slice(0, 1),
  },
  {
    id: 'inline-block-columns',
    severity: 'suggestion',
    message: {
      en: 'inline-block boxes with percentage widths as columns: the spaces between tags in the HTML add gaps that break the row.',
      es: 'Cajas inline-block con ancho en porcentaje como columnas: los espacios entre etiquetas del HTML añaden huecos que rompen la fila.',
    },
    fix: {
      en: 'Put display: flex (or grid) on the parent and size the columns with flex-basis or fr.',
      es: 'Pon display: flex (o grid) en el padre y da tamaño a las columnas con flex-basis o fr.',
    },
    docs: ['block-inline', 'flex/flex-basis'],
    find: (rule) =>
      has(rule, 'display', /^inline-block$/i) && has(rule, 'width', /%$/) ? [lineOf(rule, 'display')] : [],
  },
  {
    id: 'space-between-wrap',
    severity: 'suggestion',
    message: {
      en: 'justify-content: space-between with flex-wrap: the last row spreads its items to the edges instead of lining them up under the others.',
      es: 'justify-content: space-between con flex-wrap: la última fila separa sus items a los extremos en vez de alinearlos con los de arriba.',
    },
    fix: {
      en: 'For a grid of equal items use display: grid with repeat(auto-fill, minmax(…)); in flex, space the items with gap instead.',
      es: 'Para una rejilla de items iguales usa display: grid con repeat(auto-fill, minmax(…)); en flex, sepáralos con gap.',
    },
    docs: ['flex-vs-grid', 'grid/fluid-grid'],
    find: (rule) =>
      has(rule, 'justify-content', /space-(between|around)/i) && has(rule, 'flex-wrap', /^wrap/i)
        ? [lineOf(rule, 'justify-content')]
        : [],
  },
  {
    id: 'z-index',
    severity: 'suggestion',
    message: {
      en: 'Very high z-index: values like 9999 usually hide a stacking context problem and start an arms race.',
      es: 'z-index muy alto: valores como 9999 suelen esconder un problema de contexto de apilamiento y empiezan una escalada.',
    },
    fix: {
      en: 'Keep a short scale (1, 2, 10…) and check which ancestor creates the stacking context (position with z-index, transform, opacity, isolation: isolate).',
      es: 'Usa una escala corta (1, 2, 10…) y revisa qué ancestro crea el contexto de apilamiento (position con z-index, transform, opacity, isolation: isolate).',
    },
    docs: ['position'],
    find: (rule) => (Number(get(rule, 'z-index')?.value) >= 999 ? [lineOf(rule, 'z-index')] : []),
  },
  {
    id: 'important',
    severity: 'suggestion',
    message: {
      en: '!important to win a specificity fight: it makes the next override harder.',
      es: '!important para ganar una batalla de especificidad: hace más difícil el siguiente cambio.',
    },
    fix: {
      en: 'Lower the specificity of the rule it fights (:where() gives zero specificity) or order them with @layer.',
      es: 'Baja la especificidad de la regla con la que compite (:where() tiene especificidad cero) u ordénalas con @layer.',
    },
    docs: [],
    once: true,
    find: (rule) => rule.declarations.filter((d) => d.important && !d.property.startsWith('--')).map((d) => d.line),
  },
  {
    id: 'physical-properties',
    severity: 'suggestion',
    message: {
      en: 'Physical properties (left, right, margin-left…) do not follow the writing direction.',
      es: 'Las propiedades físicas (left, right, margin-left…) no siguen la dirección de escritura.',
    },
    fix: {
      en: 'Logical properties such as margin-inline-start, padding-inline or inset-inline-end flip by themselves in right-to-left languages.',
      es: 'Las propiedades lógicas como margin-inline-start, padding-inline o inset-inline-end se invierten solas en idiomas de derecha a izquierda.',
    },
    docs: ['logical-properties'],
    once: true,
    find: (rule) => rule.declarations.filter((d) => PHYSICAL.test(d.property)).map((d) => d.line),
  },
  {
    id: 'component-media-query',
    severity: 'suggestion',
    message: {
      en: 'Media queries resize components by the screen width, so the same component cannot adapt to a narrow sidebar on a wide screen.',
      es: 'Las media queries cambian los componentes según el ancho de la pantalla, así que un mismo componente no se adapta a un lateral estrecho en una pantalla ancha.',
    },
    fix: {
      en: 'For components, put container-type: inline-size on their wrapper and use @container instead of @media.',
      es: 'En componentes, pon container-type: inline-size en su envoltorio y usa @container en vez de @media.',
    },
    docs: ['container-queries'],
    once: true,
    find: (rule, all) =>
      rule.conditions.some((condition) => /^@media\b.*\b(min|max)-width\b/i.test(condition)) &&
      !/^(html|body|:root)\b/i.test(rule.selector) &&
      !all.some((other) => other.declarations.some((d) => d.property === 'container-type'))
        ? [rule.line]
        : [],
  },
  {
    id: 'box-sizing',
    severity: 'suggestion',
    message: {
      en: 'Widths combined with padding or borders and no box-sizing: border-box: the boxes end up wider than the width you set.',
      es: 'Anchos combinados con padding o bordes y sin box-sizing: border-box: las cajas acaban más anchas que el ancho que pones.',
    },
    fix: {
      en: 'Add *, *::before, *::after { box-sizing: border-box; } so width includes padding and border.',
      es: 'Añade *, *::before, *::after { box-sizing: border-box; } para que el ancho incluya padding y borde.',
    },
    docs: ['box-sizing'],
    once: true,
    find: (rule, all) =>
      get(rule, 'width') &&
      rule.declarations.some((d) => /^(padding|border)(-(left|right|inline))?$/.test(d.property)) &&
      !/%|auto|fit-content|max-content|min-content/.test(get(rule, 'width')!.value) &&
      !all.some((other) => has(other, 'box-sizing', /border-box/))
        ? [lineOf(rule, 'width')]
        : [],
  },
];

/**
 * Reviews a stylesheet for layout problems and more modern ways to write it.
 * With the HTML it styles, it also knows which elements each rule applies to (a float on an image is fine).
 */
export function analyzeCss(css: string, locale: Locale, html?: string): Finding[] {
  const rules = parseCss(css);
  const markup = html ? readMarkup(html) : null;
  const lines = css.split('\n');
  const findings: Finding[] = [];
  for (const check of CHECKS) {
    const found = rules.flatMap((rule) => check.find(rule, rules, markup));
    for (const line of check.once ? found.slice(0, 1) : [...new Set(found)]) {
      findings.push({
        rule: check.id,
        severity: check.severity,
        line,
        snippet: (lines[line - 1] ?? '').trim(),
        message: check.message[locale],
        fix: check.fix[locale],
        docs: check.docs,
      });
    }
  }
  return findings.sort((a, b) => (a.severity === b.severity ? a.line - b.line : a.severity === 'warning' ? -1 : 1));
}
