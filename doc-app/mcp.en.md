# How the MCP server works

A guide to follow the code of the CSS Layout Lab MCP server without knowing the MCP protocol: what its URL answers, what happens to a request from the moment it arrives until it leaves, and how each tool works inside.

For the rest of the application (routes, layouts, playground), read [How the application works](app-flow.en.md).

Versión en español: [mcp.es.md](mcp.es.md).

## Contents

1. [The bare minimum of MCP](#the-bare-minimum-of-mcp)
2. [Map](#map)
3. [The endpoint](#the-endpoint)
4. [A request, end to end](#a-request-end-to-end)
5. [Tools](#tools)
6. [Prompts and instructions](#prompts-and-instructions)
7. [What it shares with the site](#what-it-shares-with-the-site)
8. [Errors and limits](#errors-and-limits)
9. [Trying it](#trying-it)
10. [Step by step: adding a recipe](#step-by-step-adding-a-recipe)
11. [What to touch for each change](#what-to-touch-for-each-change)
12. [Libraries](#libraries)
13. [Glossary](#glossary)

## The bare minimum of MCP

**MCP** (Model Context Protocol) is a protocol that lets AI assistants (Claude, Cursor, VS Code…) use outside services. The assistant is the **client**; this site is a **server**. The user adds the server URL to their assistant once, and from then on the assistant decides on its own when to call it.

An MCP server offers three things, and this one uses two:

- **Tools**: functions with a name, a description and parameters. The assistant reads the description to decide when to use them, calls them with the parameters and gets text back. Here they are `find_layout`, `get_docs`, `analyze_css` and `playground_link`.
- **Prompts**: message templates the user can launch from their assistant. Here, `review` and `layout`.
- **Instructions**: a text the server sends when the client connects, which the assistant reads as a usage guide.

Resources, the third kind, are not used.

Messages are **JSON-RPC**: a JSON with a `method` (for instance `tools/call`), `params` and an `id`, and an answer with a `result` or an `error`. They travel over HTTP: each message is a `POST` to the same URL.

## Map

```
src/
├─ app/mcp/route.ts       the /mcp URL: receives the HTTP requests and creates the server
├─ mcp/
│  ├─ server.ts           creates the server: instructions, tools, prompts and the answer format
│  ├─ find.ts             the search: recipes for find_layout and pages for get_docs
│  ├─ recipes.ts          the ready-made solutions (HTML, CSS, explanation and keywords)
│  ├─ terms.ts            other names for each page, only for the search
│  ├─ docs.ts             the site pages as data, and the links the server returns
│  ├─ analyze.ts          the CSS reviewer behind analyze_css (the site playground uses it too)
│  └─ clients.ts          version, public URL and how to install it in each assistant
└─ lib/share.ts           compresses the HTML and CSS into the playground link
```

## The endpoint

The server lives at `https://css-layout-lab.com/mcp`. In Next.js, a folder with a `route.ts` is an endpoint: its exported functions are named after the HTTP method they answer.

- **Transport**: Streamable HTTP, the remote MCP transport. With `enableJsonResponse: true`, every answer is plain JSON, not an event stream.
- **No session**: `sessionIdGenerator: undefined`. Each request creates its own server and closes it when done; nothing is kept between calls. That is why a tool can be called directly, with no `initialize` first.
- **Open CORS**: any origin can call it, so clients running in a browser work too.

| Request                                | Answer                                                                              | Where                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `POST` with a JSON-RPC message         | 200 with the JSON-RPC answer and the CORS headers                                   | `POST` in [`route.ts`](../src/app/mcp/route.ts)                      |
| `POST` over `MAX_KB` KB                | 413 with a JSON-RPC error                                                           | `readBody` and `tooLarge` in [`route.ts`](../src/app/mcp/route.ts)   |
| `OPTIONS` (CORS check)                 | 204 with the CORS headers                                                           | `OPTIONS` in [`route.ts`](../src/app/mcp/route.ts)                   |
| `GET` from a browser or anything else  | 302 to `/es/mcp` or `/en/mcp`, by the language cookie and then the browser language | `GET` and `preferredLocale` in [`route.ts`](../src/app/mcp/route.ts) |
| `GET` with `Accept: text/event-stream` | 405 with a JSON-RPC error: this server opens no event streams                       | `GET` in [`route.ts`](../src/app/mcp/route.ts)                       |

The size limit, `MAX_KB`, is in [`server.ts`](../src/mcp/server.ts): the route uses it for the whole body and the tools for each code field.

## A request, end to end

A user asks their assistant for "cards that adapt to the screen width". The assistant, guided by the instructions and the description of `find_layout`, sends:

```json
{
  "jsonrpc": "2.0",
  "id": 1,
  "method": "tools/call",
  "params": {
    "name": "find_layout",
    "arguments": { "goal": "cards that adapt to the screen width", "lang": "en" }
  }
}
```

| File                                  | Function                 | What it does                                                                                 |
| ------------------------------------- | ------------------------ | -------------------------------------------------------------------------------------------- |
| [`route.ts`](../src/app/mcp/route.ts) | `POST`                   | Receives the request from Next.js                                                            |
| [`route.ts`](../src/app/mcp/route.ts) | `readBody`               | Reads the whole body; over the limit, the route answers with `tooLarge` and stops            |
| [`server.ts`](../src/mcp/server.ts)   | `createMcpServer`        | Creates a new server with the instructions, the tools and the prompts                        |
| [`route.ts`](../src/app/mcp/route.ts) | `POST`                   | Connects the server to a sessionless HTTP transport and hands it the request                 |
| [`server.ts`](../src/mcp/server.ts)   | `createMcpServer`        | The SDK validates `arguments` against the zod schema of `find_layout` and calls its function |
| [`find.ts`](../src/mcp/find.ts)       | `findLayouts`            | Scores every recipe against the goal and keeps the best one (here, `card-grid`)              |
| [`docs.ts`](../src/mcp/docs.ts)       | `playgroundUrl`          | Builds the playground link with the recipe code                                              |
| [`find.ts`](../src/mcp/find.ts)       | `findDocs`               | Looks for related pages the recipe does not link already                                     |
| [`server.ts`](../src/mcp/server.ts)   | `formatSolution`, `text` | Writes the answer in Markdown, with the `SIGNATURE` mark on the first line                   |
| [`route.ts`](../src/app/mcp/route.ts) | `withCors`               | Adds the CORS headers to the transport's answer; then the server is closed                   |

The answer is a `result` with a single text block. In short:

````markdown
▦ CSS Layout Lab

1. Responsive card grid
   repeat(auto-fit, minmax(min(12rem, 100%), 1fr)) fits as many 12rem columns as there is room for…

```html
<ul class="cards">
  …
</ul>
```

```css
.cards { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(12rem, 100%), 1fr)); … }
```

Explained in: [Fluid grid](https://css-layout-lab.com/en/grid/fluid-grid?ref=mcp) · …
[Open css-layout-lab.com playground](https://css-layout-lab.com/en/playground?ref=mcp#code=…)

Related pages: [Container queries](https://css-layout-lab.com/en/container-queries?ref=mcp)

Next: adapt the solution to the user's case…
````

The `Next:` line is always in English: it is not for the user but a hint for the assistant about what to do next.

## Tools

All of them are registered in `createMcpServer` with `registerTool`, marked read-only (`readOnlyHint`), and accept `lang` (`"es"` or `"en"`, `"en"` by default), which sets the language of the texts and the links. Their descriptions start with "Use this when…": they are what the assistant reads to choose.

### `find_layout`

**When**: the user asks how to build a layout. **Parameters**: `goal`, what they want to build, in English or Spanish (3 characters at least).

| File                                  | Function         | What it does                                                                                                                           |
| ------------------------------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| [`find.ts`](../src/mcp/find.ts)       | `normalize`      | Lowercases the text and drops accents and punctuation                                                                                  |
| [`find.ts`](../src/mcp/find.ts)       | `words`          | Drops filler words ("the", "de", "quiero"…) and two-letter ones, except units such as `fr` or `vw`, and numbers                        |
| [`find.ts`](../src/mcp/find.ts)       | `stem`           | Cuts each word down to its root, in both languages: "centering" and "center", "encoger" and "encogerse" end up equal                   |
| [`recipes.ts`](../src/mcp/recipes.ts) | `RECIPES`        | Every recipe brings its `keywords` (words and phrases that describe the problem) and some bring `needs` (patterns the goal must match) |
| [`find.ts`](../src/mcp/find.ts)       | `score`          | Scores each word of the goal once: 3 inside a key phrase, 2 as a single keyword, 0.5 when it only matches loose                        |
| [`find.ts`](../src/mcp/find.ts)       | `findLayouts`    | Keeps the recipes with 2 points or more; a second one only with at least 75 % of the first. Returns code, explanation and links        |
| [`server.ts`](../src/mcp/server.ts)   | `formatSolution` | Writes each solution with its HTML, its CSS, its pages and the playground link                                                         |

When no recipe and no page fit, it answers with `noLayout` from `TEXTS` and suggests the assistant write the code itself and use `playground_link`.

### `get_docs`

**When**: the user asks about a property or a concept. **Parameters**: `query` (2 characters at least).

| File                                | Function          | What it does                                                                                                                                                       |
| ----------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [`server.ts`](../src/mcp/server.ts) | `createMcpServer` | First it looks for an exact match: a page title or the end of its path (`flex-shrink` → `flex/flex-shrink`)                                                        |
| [`find.ts`](../src/mcp/find.ts)     | `INDEX`           | Otherwise it searches an index of every page with the roots of its titles and texts in both languages, plus its other names from [`terms.ts`](../src/mcp/terms.ts) |
| [`find.ts`](../src/mcp/find.ts)     | `rarity`          | Weighs each word by how rare it is: one that shows in every page barely tells them apart                                                                           |
| [`find.ts`](../src/mcp/find.ts)     | `findDocs`        | Adds 3 per word in the title and 1 in the text, and 5 per word when a whole term matches. Returns up to 3 pages with at least 40 % of the best one                 |

Each page comes with its linked title and its description.

### `analyze_css`

**When**: there is CSS to review. **Parameters**: `css` and, optionally, `html`, the HTML it styles.

| File                                  | Function        | What it does                                                                                                                      |
| ------------------------------------- | --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| [`analyze.ts`](../src/mcp/analyze.ts) | `parseCss`      | Reads the rules, their declarations and their lines, inside `@media` or `@container` too. Tolerates broken code                   |
| [`analyze.ts`](../src/mcp/analyze.ts) | `readMarkup`    | When the HTML comes along, takes each element's tag, classes and id, with no DOM                                                  |
| [`analyze.ts`](../src/mcp/analyze.ts) | `onlyStyles`    | Decides which elements a rule applies to by the real elements in the HTML or the type the selector names, never by the class name |
| [`analyze.ts`](../src/mcp/analyze.ts) | `CHECKS`        | The review rules: floats for layout, centering with `transform`, `100vh`, percentages with `gap`, fixed widths, `!important`…     |
| [`analyze.ts`](../src/mcp/analyze.ts) | `analyzeCss`    | Runs every rule through every check and sorts the findings: warnings first, then suggestions, by line                             |
| [`server.ts`](../src/mcp/server.ts)   | `formatFinding` | Writes each finding with its severity, its line, the code, the problem, the fix and the pages that explain it                     |

Thanks to the HTML, a `float` on an image or `display: table` on a real table is not flagged.

### `playground_link`

**When**: the assistant has written or fixed HTML and CSS. **Parameters**: `html` and `css`.

| File                              | Function        | What it does                                                                    |
| --------------------------------- | --------------- | ------------------------------------------------------------------------------- |
| [`docs.ts`](../src/mcp/docs.ts)   | `playgroundUrl` | Joins the playground URL in the requested language with the code fragment       |
| [`share.ts`](../src/lib/share.ts) | `encodeCode`    | Compresses `{ html, css }` with `deflate-raw` and turns it into URL-safe base64 |
| [`share.ts`](../src/lib/share.ts) | `codeFragment`  | Returns `code=…`, which goes after the `#`                                      |

It returns a single Markdown link with the fixed text from `openLabel`. The code goes after the `#`, and browsers never send that part to the server: it is not stored anywhere.

## Prompts and instructions

The **instructions** (`INSTRUCTIONS`, in [`server.ts`](../src/mcp/server.ts)) tell the assistant to use these tools for any CSS layout question, which one fits each case, that the playground code must be the same it shows the user (converted to plain HTML and CSS), to answer in the user's language, to copy the links as they are, and to ask before touching files of the user's project.

The **prompts**, registered with `registerPrompt`:

| Prompt   | Argument | What it asks for                                                                               |
| -------- | -------- | ---------------------------------------------------------------------------------------------- |
| `review` | `code`   | Review that CSS with `analyze_css`, explain each finding, prepare the better code and its link |
| `layout` | `goal`   | Search with `find_layout`, adapt the code to the user's case and give the playground link      |

## What it shares with the site

| File                                                                   | Function           | What it shares                                                                                                                                        |
| ---------------------------------------------------------------------- | ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`docs.ts`](../src/mcp/docs.ts)                                        | `docs`             | The pages come from the same registry as the site and their texts from `messages/`: a new page shows in `get_docs` on its own                         |
| [`docs.ts`](../src/mcp/docs.ts)                                        | `docUrl`           | Links point to the site with `?ref=mcp`, to tell apart the visits that come from an assistant                                                         |
| [`SharedPlayground.tsx`](../src/components/tools/SharedPlayground.tsx) | `SharedPlayground` | The `/playground` page reads the code from the link with `codeFromFragment` and reviews it live with the same `analyzeCss`                            |
| [`mcp/page.tsx`](<../src/app/[locale]/(docs)/mcp/page.tsx>)            | `McpPage`          | The `/en/mcp` page explains how to install it, with the commands in `MCP_CLIENTS` and the `MCP_TOOLS` list from [`clients.ts`](../src/mcp/clients.ts) |

Links use the site URL from [`seo.ts`](../src/lib/seo.ts): `https://css-layout-lab.com` in production, `http://localhost:3000` in development.

## Errors and limits

| What happens                                                                      | What it answers                                                                     | Where                                                  |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------ |
| The body is over `MAX_KB` KB                                                      | HTTP 413, JSON-RPC `-32600` "Request too large"                                     | `tooLarge` in [`route.ts`](../src/app/mcp/route.ts)    |
| A client asks for an event stream with `GET`                                      | HTTP 405, JSON-RPC `-32000` "Method not allowed"                                    | `GET` in [`route.ts`](../src/app/mcp/route.ts)         |
| A parameter breaks its schema (a too-short `goal`, a code field over `MAX_KB` KB) | HTTP 200 with `isError: true` and the SDK validation message (`-32602`)             | The zod schemas in [`server.ts`](../src/mcp/server.ts) |
| The tool does not exist                                                           | HTTP 200 with `isError: true` and "Tool … not found" (`-32602`)                     | The SDK                                                |
| No recipe or page fits the request                                                | A normal text (`noLayout`, `noDocs`) with a `Next:` line that suggests another tool | `TEXTS` in [`server.ts`](../src/mcp/server.ts)         |

## Trying it

**Tests**, with `npm test`:

| File                                            | What it checks                                                                                                           |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [`server.test.ts`](../src/mcp/server.test.ts)   | The whole server with a real in-memory MCP client: instructions, tools, prompts, answers in both languages and limits    |
| [`find.test.ts`](../src/mcp/find.test.ts)       | That every recipe has texts in both languages and pages that exist, and how scoring and search work                      |
| [`sweep.test.ts`](../src/mcp/sweep.test.ts)     | Many ways of asking for each layout and each page, in Spanish and English, and what must find nothing                    |
| [`analyze.test.ts`](../src/mcp/analyze.test.ts) | Every reviewer rule, with and without HTML                                                                               |
| [`mcp.spec.ts`](../e2e/mcp.spec.ts)             | With `npm run test:e2e`, against the build: the HTTP answer, the 413, the `GET` redirects and that a link opens its code |

**In your assistant**, with the development server running (`npm run dev`):

```bash
claude mcp add --transport http css-layout-lab-dev http://localhost:3000/mcp
```

**By hand**, with no assistant: since there is no session, a `POST` with the message is enough.

```bash
curl -s http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"find_layout","arguments":{"goal":"center a div","lang":"en"}}}'
```

With `"method":"tools/list"` and `"params":{}` it returns the list of tools with their schemas.

## Step by step: adding a recipe

The most common change is that `find_layout` has no solution for something people often ask. For instance, a text with a line on each side ("— or —").

**1. Add the recipe** at the start of the `RECIPES` array in [`recipes.ts`](../src/mcp/recipes.ts) (or anywhere: the order does not count):

```ts
  {
    id: 'text-divider',
    title: { en: 'Text between two lines', es: 'Texto entre dos líneas' },
    explanation: {
      en: 'A flex row with a line before and after the text: flex: 1 makes both lines share the space left.',
      es: 'Una fila flex con una línea antes y otra después del texto: flex: 1 hace que las dos se repartan el espacio que queda.',
    },
    keywords: ['text divider', 'divider with text', 'lines on both sides', 'separador con texto', 'lineas a los lados'],
    html: `<p class="divider">or</p>`,
    css: `.divider {\n  align-items: center;\n  display: flex;\n  gap: 1rem;\n}\n\n.divider::before,\n.divider::after {\n  border-top: 1px solid;\n  content: "";\n  flex: 1;\n}`,
    docs: ['flex/flex-grow'],
  },
```

- `keywords`: phrases people would use to ask for it, in both languages, without accents. Phrases of several words score more than single ones.
- `docs`: paths of pages that exist in [`pages.ts`](../src/content/pages.ts).

**2. Add test phrases** to [`sweep.test.ts`](../src/mcp/sweep.test.ts), in `LAYOUTS`, under the recipe `id`:

```ts
  'text-divider': ['un separador con texto en medio', 'a divider with text and lines on both sides'],
```

**3. Check** with `npx vitest run src/mcp`. `find.test.ts` fails if the recipe lacks a language or links a page that does not exist, and `sweep.test.ts` fails if the new phrases do not reach this recipe or if an existing phrase now lands on it.

That is enough because `findLayouts` goes through the whole of `RECIPES` on every call: there is no index to rebuild, and the playground link and the page links are built from the recipe data.

## What to touch for each change

| I want to…                                               | File                                                                                                           |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Add or adjust a `find_layout` solution                   | [`recipes.ts`](../src/mcp/recipes.ts) and its phrases in [`sweep.test.ts`](../src/mcp/sweep.test.ts)           |
| Make `get_docs` understand another way to ask for a page | [`terms.ts`](../src/mcp/terms.ts)                                                                              |
| Change how text is scored or understood                  | [`find.ts`](../src/mcp/find.ts)                                                                                |
| Add or adjust an `analyze_css` rule                      | [`analyze.ts`](../src/mcp/analyze.ts) (it changes the site playground too)                                     |
| Add a tool or a prompt                                   | [`server.ts`](../src/mcp/server.ts), and `MCP_TOOLS` in [`clients.ts`](../src/mcp/clients.ts) for the MCP page |
| Change the instructions or the answer texts              | `INSTRUCTIONS` and `TEXTS` in [`server.ts`](../src/mcp/server.ts)                                              |
| Change the size limit                                    | `MAX_KB` in [`server.ts`](../src/mcp/server.ts)                                                                |
| Change what the URL answers (CORS, `GET`…)               | [`route.ts`](../src/app/mcp/route.ts)                                                                          |
| Change the version or how it is installed                | [`clients.ts`](../src/mcp/clients.ts)                                                                          |

## Libraries

| Library                     | What it does                                                                                                                                  | Where to see it                                                            |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `@modelcontextprotocol/sdk` | `McpServer` registers tools and prompts and answers the messages; its HTTP transport handles each request. In the tests, the in-memory client | [`server.ts`](../src/mcp/server.ts), [`route.ts`](../src/app/mcp/route.ts) |
| `zod`                       | Describes the parameters of each tool: it produces the schema the assistant sees and validates what it sends                                  | [`server.ts`](../src/mcp/server.ts)                                        |

The link compression uses no library: `CompressionStream` comes with browsers and Node. The search and the CSS reviewer are the project's own code.

## Glossary

- **MCP**: protocol AI assistants use to work with outside services.
- **Client**: the assistant (Claude, Cursor, VS Code) that calls the server.
- **Tool**: a server function with a name, a description and parameters, which the assistant decides when to call.
- **Prompt**: a message template the user launches from their assistant.
- **Instructions**: text the server sends on connection to guide the assistant.
- **JSON-RPC**: the message format: `method`, `params` and `id`, and an answer with `result` or `error`.
- **Streamable HTTP**: the MCP transport over HTTP; each message is a `POST`.
- **Stateless**: nothing is kept between requests; each one creates its own server.
- **CORS**: headers that allow pages on other domains to call the server.
- **Fragment**: the part of a URL after the `#`; the browser does not send it to the server.
- **Stem**: the common part of a word and its variants, used to compare texts.
