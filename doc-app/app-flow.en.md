# How the application works

A guide to follow the code of CSS Layout Lab without knowing Next.js. It explains what the framework does on its own, which files each page uses and how they pass data to each other.

To install and run the project, the tests and the deployment, read the [README](../README.md).

Versión en español: [app-flow.es.md](app-flow.es.md).

## Contents

1. [The least you need to know about Next.js](#the-least-you-need-to-know-about-nextjs)
2. [Map of the project](#map-of-the-project)
3. [How layouts and pages fit together](#how-layouts-and-pages-fit-together)
4. [How they communicate](#how-they-communicate)
5. [Full path: `/en/float`](#full-path-enfloat)
6. [The other routes](#the-other-routes)
7. [Step by step: add a page](#step-by-step-add-a-page)
8. [What to touch for each change](#what-to-touch-for-each-change)
9. [Common mistakes](#common-mistakes)
10. [Libraries](#libraries)
11. [Glossary](#glossary)

## The least you need to know about Next.js

Next.js is a framework on top of React. React renders components; Next.js decides **which component answers each URL**, turns it into HTML and serves it. This project uses the App Router: everything in `src/app` defines routes.

### Folders are the URL

There is no file with the list of routes. Each folder inside `src/app` is a piece of the URL, with three special forms:

| Folder      | Name              | What it means                                                                      |
| ----------- | ----------------- | ---------------------------------------------------------------------------------- |
| `mcp`       | Fixed segment     | The URL contains exactly `mcp`                                                     |
| `[locale]`  | Dynamic segment   | Accepts any value and hands it over as a parameter: in `/es`, `locale` is `'es'`   |
| `[...slug]` | Catch-all segment | Accepts one or more pieces: in `flex/flex-wrap`, `slug` is `['flex', 'flex-wrap']` |
| `(docs)`    | Route group       | Does not show in the URL; it only groups pages that share a layout                 |

### File names have a role

Inside those folders, Next.js looks for files with specific names and uses them without anyone importing them:

| File            | What it is                                                                   |
| --------------- | ---------------------------------------------------------------------------- |
| `page.tsx`      | The content of a URL. Without it, the folder is not a page                   |
| `layout.tsx`    | The frame around every page in its folder and in the folders inside it       |
| `not-found.tsx` | What is shown when a page calls `notFound()`                                 |
| `route.ts`      | A URL that returns a response instead of a page: JSON, an image…             |
| `sitemap.ts`    | Generates `/sitemap.xml`                                                     |
| `robots.ts`     | Generates `/robots.txt`                                                      |
| `proxy.ts`      | Code that runs before the route is resolved. It goes in `src`, next to `app` |

The other folders in `src` (`components`, `content`, `lib`…) are ordinary code: they are only used if something imports them.

### Server and client components

- **Server** (the default): they run when the site is built or on the server. They can be `async` and read files. The browser receives their result, not their code.
- **Client**: they start with `'use client'`. They are also rendered on the server the first time, but their code travels to the browser too. Only these can use state (`useState`), events (`onClick`) or `window`.

When the browser receives the HTML, React attaches the events of the client components to it. That step is called **hydration**.

In this project almost everything is a server component. The playground, the search, the side menu, the language and theme buttons and little else run on the client.

## Map of the project

```
src/
├─ proxy.ts                        redirects URLs without a language
├─ app/                            routes (Next.js)
│  ├─ globals.css                  global styles, colours and theme
│  ├─ sitemap.ts, robots.ts        files for search engines
│  ├─ mcp/route.ts                 /mcp: the MCP server
│  └─ [locale]/
│     ├─ layout.tsx                <html>, header and footer
│     ├─ page.tsx                  /en: the home page
│     ├─ not-found.tsx             the 404
│     ├─ og-image.png/route.tsx    image for social networks
│     └─ (docs)/
│        ├─ layout.tsx             side menu + content
│        ├─ [...slug]/page.tsx     every documentation page
│        ├─ playground/page.tsx    /en/playground
│        └─ mcp/page.tsx           /en/mcp: how to install the MCP server
├─ components/                     React components
│  ├─ layout/                      header, footer, menu, search
│  ├─ docs/                        content of the documentation pages
│  ├─ playground/                  editors and result
│  ├─ tools/                       shared playground and copy button
│  └─ home/                        sections of the home page
├─ content/                        which pages and examples exist (data)
├─ i18n/                           languages
├─ lib/                            functions with no interface
└─ mcp/                            tools of the MCP server
messages/                          texts, in es.json and en.json
```

## How layouts and pages fit together

A layout receives the page in its `children` prop and decides where to place it. Layouts nest following the folders. For `/en/float`, Next.js builds this:

```
app/[locale]/layout.tsx            <html>, <body>, header, footer
└─ app/[locale]/(docs)/layout.tsx  side menu and <main>
   └─ app/[locale]/(docs)/[...slug]/page.tsx
```

Nobody writes that nesting: it comes from where the files are. The home page (`/en`) is outside `(docs)`, so it only gets the first layout and has no side column.

`[locale]/layout.tsx` is the **root layout**, the only one that writes `<html>` and `<body>`. It lives inside `[locale]` because it needs the language for the `lang` attribute.

When you navigate between pages that share a layout, that layout **does not run again**: only `children` changes. That is why the side menu keeps its scroll position.

## How they communicate

A layout cannot pass props to its page, and a page cannot pass props to its layout. They communicate like this:

| From → to                       | Mechanism                          | Example in the project                                                                                                                                      |
| ------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| URL → layout and page           | `params`                           | Both read `locale`. It is a promise, hence `await params`                                                                                                   |
| Page → layout                   | `children`                         | The layout places it without knowing what it contains                                                                                                       |
| Shared data                     | Importing the same module          | The menu, the header, the sitemap and the pages read the `pages` list in `src/content/pages.ts`                                                             |
| Server → client                 | Props                              | `ExampleBlock` passes the translated texts to `Playground`. Data and rendered elements can be passed, functions cannot                                      |
| URL → client component          | `usePathname()`                    | `SideNav` marks the active link without the layout running again                                                                                            |
| Client → component that uses it | A function in a prop               | `Playground` reports every change through `onCodeChange`                                                                                                    |
| Theme → playground result       | `data-theme` attribute in `<html>` | `ThemeToggle` changes it; `Preview` watches it and copies it to the iframe                                                                                  |
| Preferences → next visit        | Cookie and `localStorage`          | The language goes in the `NEXT_LOCALE` cookie, read by the proxy. The theme goes in `localStorage`, and `themeScript` applies it before the page is painted |
| Shared link → playground        | URL fragment (`#code=…`)           | `SharedPlayground` reads it in the browser; it never reaches the server                                                                                     |

## Full path: `/en/float`

Almost every page follows this path. The steps are in the order in which the code is best read.

### 1. When the site is built

During `next build`, Next.js asks which values the dynamic segments can take and generates the HTML of every combination of language and page. When someone visits the site, that HTML is already there.

| File                                                                    | Function               | What it does                                                                   |
| ----------------------------------------------------------------------- | ---------------------- | ------------------------------------------------------------------------------ |
| [`[locale]/layout.tsx`](../src/app/[locale]/layout.tsx)                 | `generateStaticParams` | Returns the languages: `es` and `en`                                           |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `generateStaticParams` | Returns one entry per page in `pages.ts`                                       |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `generateMetadata`     | Works out the `<title>`, the description and the tags for social networks      |
| [`request.ts`](../src/i18n/request.ts)                                  | `getRequestConfig`     | Picks the texts file of the language: `messages/es.json` or `messages/en.json` |
| [`seo.ts`](../src/lib/seo.ts)                                           | `buildMetadata`        | Shapes that metadata: canonical, hreflang, Open Graph                          |

### 2. The request arrives

| File                                   | Function           | What it does                                                                                                   |
| -------------------------------------- | ------------------ | -------------------------------------------------------------------------------------------------------------- |
| [`proxy.ts`](../src/proxy.ts)          | `createMiddleware` | If the URL has no language (`/`), it redirects to `/es` or `/en`. `/en/float` already has one and goes through |
| [`routing.ts`](../src/i18n/routing.ts) | `routing`          | The languages that exist and the default one                                                                   |

### 3. The layouts render the frame

| File                                                           | Function       | What it does                                                                       | Where  |
| -------------------------------------------------------------- | -------------- | ---------------------------------------------------------------------------------- | ------ |
| [`[locale]/layout.tsx`](../src/app/[locale]/layout.tsx)        | `LocaleLayout` | Checks the language and renders `<html>`, fonts, header, `children` and footer     | Server |
| [`SiteHeader.tsx`](../src/components/layout/SiteHeader.tsx)    | `SiteHeader`   | Logo, sections, search, language and theme                                         | Server |
| [`(docs)/layout.tsx`](<../src/app/[locale]/(docs)/layout.tsx>) | `DocsLayout`   | Puts the menu on one side and `children` inside `<main>`                           | Server |
| [`SiteMenu.tsx`](../src/components/layout/SiteMenu.tsx)        | `SiteMenu`     | Prepares the groups and links of the menu, already translated                      | Server |
| [`SideNav.tsx`](../src/components/layout/SideNav.tsx)          | `SideNav`      | Receives those links, marks the active one and opens or closes the menu on a phone | Client |
| [`SiteFooter.tsx`](../src/components/layout/SiteFooter.tsx)    | `SiteFooter`   | Footer                                                                             | Server |

### 4. The page finds out what to render

| File                                                                    | Function     | What it does                                                                                      |
| ----------------------------------------------------------------------- | ------------ | ------------------------------------------------------------------------------------------------- |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `Page`       | Joins the `slug` (`['float']` → `'float'`) and looks for the page. If missing, calls `notFound()` |
| [`pages.ts`](../src/content/pages.ts)                                   | `getPage`    | Returns the entry of the page from the `pages` list                                               |
| [`[...slug]/page.tsx`](<../src/app/[locale]/(docs)/[...slug]/page.tsx>) | `renderView` | Picks the component from the `view` field of the entry                                            |

This is the entry of `float`:

```ts
{
  path: 'float',             // the URL, after the language
  group: 'fundamentals',     // the section of the menu
  ns: 'fundamentals.float',  // where its texts are in messages/
  view: 'topic',             // which component renders it
  items: 4,                  // how many points its list has
  example: 'float',          // which example of examples.ts it uses
}
```

Each value of `view` has its component:

| `view`         | File                                                                  | Function           | For which pages                                         |
| -------------- | --------------------------------------------------------------------- | ------------------ | ------------------------------------------------------- |
| `topic`        | [`TopicView.tsx`](../src/components/docs/TopicView.tsx)               | `TopicView`        | Almost all: description, list, example and tip          |
| `overview`     | [`OverviewView.tsx`](../src/components/docs/OverviewView.tsx)         | `OverviewView`     | Front pages of flex and grid, with their list of topics |
| `introduction` | [`IntroductionView.tsx`](../src/components/docs/IntroductionView.tsx) | `IntroductionView` | The introduction, with diagrams                         |
| `blockInline`  | [`BlockInlineView.tsx`](../src/components/docs/BlockInlineView.tsx)   | `BlockInlineView`  | block, inline and inline-block, with three examples     |
| `flexVsGrid`   | [`FlexVsGridView.tsx`](../src/components/docs/FlexVsGridView.tsx)     | `FlexVsGridView`   | The table that compares flex and grid                   |

### 5. The content

| File                                                    | Function       | What it does                                                                                             |
| ------------------------------------------------------- | -------------- | -------------------------------------------------------------------------------------------------------- |
| [`DocFrame.tsx`](../src/components/docs/DocFrame.tsx)   | `DocFrame`     | What every page has: breadcrumb, number, `<h1>` and previous and next links                              |
| [`TopicView.tsx`](../src/components/docs/TopicView.tsx) | `TopicView`    | Orders the blocks. If the entry has `sections` it renders several columns; `float` has none and gets one |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `Prose`        | The description                                                                                          |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `ItemList`     | The points of the list, from `item1` to `item4`                                                          |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `ExampleBlock` | Finds the example and prepares the playground                                                            |
| [`blocks.tsx`](../src/components/docs/blocks.tsx)       | `Tip`          | The final tip. If the page has no `tip` text, it renders nothing                                         |
| [`rich.tsx`](../src/lib/rich.tsx)                       | `richTags`     | Turns the tags of the texts (`<b>`, `<code>`…) into styled HTML                                          |

No component has its texts written in it. They ask for them by key: `t.rich('fundamentals.float.description', richTags)` reads that key of the active language from [`es.json`](../messages/es.json) or [`en.json`](../messages/en.json).

### 6. The playground

This is where the server ends and the browser begins.

| File                                                            | Function           | What it does                                                                                  | Where  |
| --------------------------------------------------------------- | ------------------ | --------------------------------------------------------------------------------------------- | ------ |
| [`examples.ts`](../src/content/examples.ts)                     | `examples`         | The HTML, the CSS and the selectors of each example                                           | Data   |
| [`preview-doc.ts`](../src/lib/preview-doc.ts)                   | `buildPreviewDoc`  | Builds the first document of the result, so it shows before the JavaScript loads              | Server |
| [`Playground.tsx`](../src/components/playground/Playground.tsx) | `Playground`       | Keeps the HTML and the CSS in its state and renders the selectors, the result and the editors | Client |
| [`css-edit.ts`](../src/lib/css-edit.ts)                         | `writeDeclaration` | When an option is picked, changes only that property inside the CSS                           | Client |
| [`CodeEditor.tsx`](../src/components/playground/CodeEditor.tsx) | `CodeEditor`       | Each editor: a transparent `textarea` over the coloured code                                  | Client |
| [`highlight.ts`](../src/lib/highlight.ts)                       | `highlight`        | Colours the code                                                                              | Client |
| [`Preview.tsx`](../src/components/playground/Preview.tsx)       | `Preview`          | The result: an `<iframe>` that updates without reloading and adjusts its height               | Client |
| [`preview-safety.ts`](../src/lib/preview-safety.ts)             | `setSafeBody`      | Cleans the HTML before showing it: no scripts, no events and nothing loaded from outside      | Client |

What happens when `float: left` is picked:

1. `Playground` calls `writeDeclaration` and keeps the new CSS in its state.
2. React renders `CodeEditor` and `Preview` again with that CSS.
3. `Preview` writes the CSS in the `<style>` of the iframe and measures the height again.

Typing in an editor does the same from step 2.

## The other routes

### The home page: `/en`

[`[locale]/page.tsx`](../src/app/[locale]/page.tsx) renders `SiteMenu` in its collapsible version and [`HomePage`](../src/components/home/HomePage.tsx), which uses the same `ExampleBlock` as the documentation.

### The shared playground: `/en/playground`

| File                                                                      | Function           | What it does                                                                              |
| ------------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------- |
| [`playground/page.tsx`](<../src/app/[locale]/(docs)/playground/page.tsx>) | `PlaygroundPage`   | Prepares the texts and the default code                                                   |
| [`SharedPlayground.tsx`](../src/components/tools/SharedPlayground.tsx)    | `SharedPlayground` | Reads the code of the link, passes it to `Playground` and reviews the CSS on every change |
| [`share.ts`](../src/lib/share.ts)                                         | `codeFromFragment` | Decompresses the code that travels in `#code=…`                                           |
| [`analyze.ts`](../src/mcp/analyze.ts)                                     | `analyzeCss`       | Looks for layout problems. Uses the HTML to know which elements each rule applies to      |

### The MCP server: `/mcp`

This is the URL AI assistants use. It is not a page but a `route.ts`: its functions are named after the HTTP method they answer.

| File                                      | Function          | What it does                                                                                                            |
| ----------------------------------------- | ----------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [`mcp/route.ts`](../src/app/mcp/route.ts) | `POST`            | Rejects requests over 100 KB with a 413; otherwise creates a server per request and returns its answer as JSON          |
| [`mcp/route.ts`](../src/app/mcp/route.ts) | `GET`             | Leads to `/es/mcp` or `/en/mcp`. Only MCP clients asking for an event stream get a 405                                  |
| [`server.ts`](../src/mcp/server.ts)       | `createMcpServer` | Registers the tools: `find_layout`, `get_docs`, `analyze_css` and `playground_link`                                     |
| [`find.ts`](../src/mcp/find.ts)           | `findLayouts`     | Finds the recipe that best matches what is asked                                                                        |
| [`find.ts`](../src/mcp/find.ts)           | `findDocs`        | Finds the pages about a subject, by their texts in both languages and the synonyms in [`terms.ts`](../src/mcp/terms.ts) |

`analyze_css` calls the same `analyzeCss` function as the shared playground: a change in the rules affects both.

The page that explains how to install it is [`(docs)/mcp/page.tsx`](<../src/app/[locale]/(docs)/mcp/page.tsx>), a different URL: `/en/mcp`.

How it works inside, tool by tool, is in [How the MCP server works](mcp.en.md).

### The 404

When `Page` calls `notFound()`, Next.js goes up the folders to the first `not-found.tsx`, which is [`[locale]/not-found.tsx`](../src/app/[locale]/not-found.tsx). It is rendered inside the root layout, with header and footer but no side menu.

## Step by step: add a page

A real change that goes through everything above: a new page at `/es/aspect-ratio` and `/en/aspect-ratio`.

**1. The texts.** Inside `fundamentals`, in both languages and with the same keys.

In [`messages/es.json`](../messages/es.json):

```json
"aspectRatio": {
  "title": "aspect-ratio",
  "description": "<b>aspect-ratio</b> mantiene la proporción de una caja aunque cambie su ancho.",
  "item1": "<b>16 / 9</b>: la proporción habitual de un vídeo.",
  "item2": "<b>1</b>: un cuadrado.",
  "example": "<p>Cambia <b>aspect-ratio</b> y observa cómo el alto se ajusta al ancho.</p>",
  "select": "Selecciona <b>aspect-ratio</b>:"
}
```

In [`messages/en.json`](../messages/en.json):

```json
"aspectRatio": {
  "title": "aspect-ratio",
  "description": "<b>aspect-ratio</b> keeps the proportion of a box even when its width changes.",
  "item1": "<b>16 / 9</b>: the usual proportion of a video.",
  "item2": "<b>1</b>: a square.",
  "example": "<p>Change <b>aspect-ratio</b> and see how the height follows the width.</p>",
  "select": "Select <b>aspect-ratio</b>:"
}
```

**2. The example.** In [`examples.ts`](../src/content/examples.ts), inside `examples`. `container` is a function of that file that wraps the HTML in `<div class="container">`. Each entry in `controls` is a selector, and its `labelKey` points to the `select` text of step 1.

```ts
'aspect-ratio': {
  height: 180,
  html: container(`  <div class="item">item</div>`),
  css: `.container {
  padding: 0.5rem;
}

.item {
  aspect-ratio: 16 / 9;
  width: 12rem;
}`,
  controls: [
    {
      kind: 'property',
      labelKey: 'fundamentals.aspectRatio.select',
      selector: '.item',
      property: 'aspect-ratio',
      options: ['16 / 9', '4 / 3', '1'],
    },
  ],
},
```

**3. The entry.** In [`pages.ts`](../src/content/pages.ts), inside `pages`. Its position in the list decides the order in the menu and the previous and next links. `items` is how many `itemN` texts you have written.

```ts
{
  path: 'aspect-ratio',
  group: 'fundamentals',
  ns: 'fundamentals.aspectRatio',
  view: 'topic',
  items: 2,
  example: 'aspect-ratio',
},
```

**4. Check it.** With `npm run dev`, open `http://localhost:3000/en/aspect-ratio`. Then run `npm test`: it fails if the example is missing, if an option cannot be applied to its CSS or if the two languages do not have the same keys.

You have not created a route or touched the menu. The URL is answered by `[...slug]/page.tsx`, which finds the entry with `getPage`, and the menu, the search, the sitemap and the end-to-end tests read the same `pages` list.

If the page needs a different design, it also needs a new view: its component in [`src/components/docs`](../src/components/docs), its name in `PageView` ([`types.ts`](../src/content/types.ts)) and its case in `renderView`.

## What to touch for each change

| I want to…                       | File                                                                                                                                    |
| -------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Change a text                    | [`messages/es.json`](../messages/es.json) and [`messages/en.json`](../messages/en.json)                                                 |
| Change the code of an example    | [`examples.ts`](../src/content/examples.ts)                                                                                             |
| Add a documentation page         | Texts in `messages/`, example in `examples.ts` and entry in [`pages.ts`](../src/content/pages.ts). `src/app` stays as it is             |
| Change the header or the menu    | [`src/components/layout`](../src/components/layout)                                                                                     |
| Change how a page looks          | [`src/components/docs`](../src/components/docs)                                                                                         |
| Change the editors or the result | [`src/components/playground`](../src/components/playground)                                                                             |
| Add or adjust a CSS rule         | [`analyze.ts`](../src/mcp/analyze.ts)                                                                                                   |
| Add a language                   | [`routing.ts`](../src/i18n/routing.ts), its file in `messages/`, [`seo.ts`](../src/lib/seo.ts) and the texts in [`src/mcp`](../src/mcp) |
| Change colours or the theme      | [`globals.css`](../src/app/globals.css)                                                                                                 |

The styles of each component are next to it, in a `.module.css` file. Their classes only apply to the component that imports them.

## Common mistakes

| What you see                                                       | Why                                                                                                                          | How to fix it                                                                                                               |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `This API is only available in Client Components`                  | A server component uses `useState`, `useEffect` or another browser hook                                                      | Put `'use client'` on the first line of the file. Better in a small component than in the whole page                        |
| `Event handlers cannot be passed to Client Component props`        | A server component has `onClick` or another event                                                                            | Move that button to a client component, such as [`CopyButton.tsx`](../src/components/tools/CopyButton.tsx)                  |
| `Functions cannot be passed directly to Client Components`         | A server component passes a function in a prop to a client one                                                               | Pass the result, not the function. `ExampleBlock` passes the translated texts, not `t`                                      |
| `window is not defined`                                            | The code runs on the server, where there is no browser. It also happens in client components, which are rendered there first | Use `window` inside `useEffect` or an event, as [`SharedPlayground.tsx`](../src/components/tools/SharedPlayground.tsx) does |
| `Hydration failed`                                                 | The server and the browser rendered different things: a date, a random value, something from `localStorage`                  | Render the same on both and change the value afterwards, in `useEffect`                                                     |
| `locale` or `slug` are `undefined`                                 | `params` is a promise                                                                                                        | `const { locale } = await params`                                                                                           |
| A key such as `fundamentals.float.title` shows instead of the text | The key does not exist in that language                                                                                      | Add it to `es.json` and `en.json`. `npm test` warns when one of them lacks it                                               |
| The new page gives a 404                                           | Its entry is missing in `pages.ts` or `path` does not match the URL                                                          | Check `path`: no language and no leading slash                                                                              |

## Libraries

Versions are in [`package.json`](../package.json).

### From the framework

They come inside Next.js or `create-next-app` installs them when the project is created. Nothing has to be added.

| Library                                           | What it does                                                                                                             | Where to see it                                                        |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| `next`                                            | The framework: routes, development server, build and production server. Types such as `Metadata` are imported from it    | [`next.config.ts`](../next.config.ts)                                  |
| `next/link`                                       | `Link`: links that change page without reloading the site                                                                | [`SideNav.tsx`](../src/components/layout/SideNav.tsx)                  |
| `next/navigation`                                 | `notFound` shows the 404, `usePathname` tells which URL you are on and `useRouter` navigates from code                   | [`SearchCommand.tsx`](../src/components/layout/SearchCommand.tsx)      |
| `next/font/google`                                | Downloads the fonts when the site is built and serves them from its own domain                                           | [`[locale]/layout.tsx`](../src/app/[locale]/layout.tsx)                |
| `next/image`                                      | `Image`: serves each image in the size and format the browser needs                                                      | [`AboutMe.tsx`](../src/components/home/AboutMe.tsx)                    |
| `next/og`                                         | `ImageResponse`: turns JSX into an image, the one shown when the site is shared                                          | [`og-image.png/route.tsx`](../src/app/[locale]/og-image.png/route.tsx) |
| `react`                                           | Components and their hooks: `useState` keeps state, `useEffect` runs code after rendering, `useRef` points to an element | [`Playground.tsx`](../src/components/playground/Playground.tsx)        |
| `react-dom`                                       | Takes React components to the browser. Next.js uses it; nothing here imports it                                          | —                                                                      |
| `@types/node`, `@types/react`, `@types/react-dom` | The types of Node and React for TypeScript                                                                               | [`tsconfig.json`](../tsconfig.json)                                    |
| `eslint`                                          | Looks for errors and bad practices in the code                                                                           | [`eslint.config.mjs`](../eslint.config.mjs)                            |
| `eslint-config-next`                              | The ESLint rules for Next.js, React and TypeScript                                                                       | [`eslint.config.mjs`](../eslint.config.mjs)                            |

### External, in the site

Installed separately and part of what is published.

| Library                     | What it does                                                                                                            | Where to see it                                             |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `next-intl`                 | Languages: redirects URLs without a language, loads the texts of `messages/` and hands them over with `getTranslations` | [`src/i18n`](../src/i18n) and [`proxy.ts`](../src/proxy.ts) |
| `@modelcontextprotocol/sdk` | The MCP protocol: defines the tools and answers AI assistants                                                           | [`server.ts`](../src/mcp/server.ts)                         |
| `zod`                       | Describes and validates the data each MCP tool receives                                                                 | [`server.ts`](../src/mcp/server.ts)                         |

### External, only for development

Also installed separately, but they never reach the published site.

| Library                                          | What it does                                                                            | Where to see it                                                           |
| ------------------------------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `eslint-config-prettier`                         | Turns off the ESLint rules that clash with Prettier                                     | [`eslint.config.mjs`](../eslint.config.mjs)                               |
| `prettier`                                       | Formats the code                                                                        | [`.prettierrc.json`](../.prettierrc.json)                                 |
| `vitest`                                         | Runs the unit tests                                                                     | [`vitest.config.mts`](../vitest.config.mts)                               |
| `@vitest/coverage-v8`                            | Measures how much of the code the tests cover                                           | [`vitest.config.mts`](../vitest.config.mts)                               |
| `@vitejs/plugin-react`                           | Lets Vitest understand React components                                                 | [`vitest.config.mts`](../vitest.config.mts)                               |
| `jsdom`                                          | Simulates a browser inside Node for the unit tests                                      | [`vitest.config.mts`](../vitest.config.mts)                               |
| `@testing-library/react`, `@testing-library/dom` | Render a component in a test and find elements as a person would: by their text or role | [`Playground.test.tsx`](../src/components/playground/Playground.test.tsx) |
| `@testing-library/user-event`                    | Simulates clicks and typing                                                             | [`Playground.test.tsx`](../src/components/playground/Playground.test.tsx) |
| `@testing-library/jest-dom`                      | Adds checks on the HTML, such as `toBeVisible`                                          | [`vitest.setup.ts`](../vitest.setup.ts)                                   |
| `@playwright/test`                               | Runs the end-to-end tests in a real browser                                             | [`playwright.config.ts`](../playwright.config.ts)                         |
| `@axe-core/playwright`                           | Looks for accessibility problems during those tests                                     | [`routes.spec.ts`](../e2e/routes.spec.ts)                                 |

The coloured editor, the CSS review and the HTML clean-up use no library: they are the project's own code. Link compression uses `CompressionStream`, which browsers already include.

## Glossary

- **App Router**: the Next.js routing system based on the `app` folder.
- **Segment**: each piece of a URL between slashes.
- **`params`**: the values of the dynamic segments of the URL.
- **`children`**: the prop through which a component receives what goes inside it.
- **Hydration**: attaching React's events to the HTML already on screen.
- **Metadata**: title, description and tags read by search engines and social networks.
- **MCP**: protocol AI assistants use to call external tools.
