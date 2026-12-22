<p align="center">
  <img src="src/app/icon.png" alt="CSS Layout Lab logo" width="96" height="96">
</p>

<h1 align="center">CSS Layout Lab</h1>

<p align="center">
  <a href="https://github.com/jmmg-dev/css-layout-lab/actions/workflows/ci-cd.yml"><img src="https://github.com/jmmg-dev/css-layout-lab/actions/workflows/ci-cd.yml/badge.svg" alt="CI/CD"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

Interactive documentation to learn CSS layouts: block, inline, flexbox, grid and more. Every example is a live playground available in Spanish and English.

**Live site: [css-layout-lab.com](https://css-layout-lab.com)**

## What you'll find

- **Fundamentals**: the box model, `box-sizing`, block and inline, `position`, intrinsic sizing, margin collapsing, floats, `display: contents` and alignment in normal flow.
- **Flexbox**: every property, from `flex-direction` and `flex-wrap` to `flex-grow`, `flex-shrink`, `flex-basis` and `order`.
- **Grid**: units, explicit and implicit grids, `grid-auto-flow`, item placement, named lines, `grid-template-areas`, overlapping items and functions such as `repeat()` and `minmax()`.
- **Beyond**: container queries, logical properties, multi-column, anchor positioning and ready-made layout recipes.
- **A live playground on every page**: pick values with the selectors or edit the HTML and CSS, and the result updates instantly at any container width.
- **Spanish and English**, light and dark themes, and search across the whole site.
- **An MCP server** so AI assistants can answer CSS layout questions with tested code and links to the site (see [MCP server](#mcp-server)).

## Tech stack

- Next.js 16 (App Router, Server Components, static generation)
- next-intl (server-side translations)
- TypeScript and CSS Modules
- Vitest, Testing Library and jsdom (unit tests)
- Playwright and axe (end-to-end and accessibility tests)
- Model Context Protocol SDK and zod (the MCP server)
- ESLint and Prettier (lint and formatting)
- GitHub Actions (lint, format, unit and end-to-end tests on `main` and `master`), required by Vercel before production

![A CSS Layout Lab page: the justify-content and align-items selectors, the live result and its HTML and CSS code](.github/screenshot.png)

## Getting started

Requires Node 24 (`.nvmrc`, so `nvm use` picks it).

```bash
npm install
npm run dev
```

Open `http://localhost:3000`. The proxy redirects `/` to `/es` or `/en` based on the browser language.

## Scripts

| Script                    | What it does                                                |
| ------------------------- | ----------------------------------------------------------- |
| `npm run dev`             | Development server                                          |
| `npm run build`           | Production build                                            |
| `npm start`               | Serves the production build                                 |
| `npm test`                | Runs the unit tests once                                    |
| `npm run test:watch`      | Runs the tests again on every change                        |
| `npm run test:coverage`   | Tests and coverage report; fails below 90 %                 |
| `npm run test:e2e`        | Builds the site and runs the end-to-end tests               |
| `npm run test:e2e:ui`     | Playwright's interface, to run and debug them one by one    |
| `npm run test:e2e:report` | Opens the last end-to-end report                            |
| `npm run lint`            | ESLint (`lint:fix` fixes what it can)                       |
| `npm run format`          | Formats the code with Prettier (`format:check` only checks) |

## Unit tests

The tests use [Vitest](https://vitest.dev) with jsdom and [Testing Library](https://testing-library.com), following the Next.js guide for Vitest. Each test sits next to the file it covers (`css-edit.ts` → `css-edit.test.ts`).

- **Logic**: CSS editing from the selectors, syntax highlighting, rich text and SEO (URLs, hreflang, Open Graph).
- **Content**: every page points to an existing example, every selector option can be applied to its CSS, and both languages have the same message keys.
- **Client components**: playground (selectors, width, reset, full screen), preview, code editor, search, side menu, theme and language switchers and the support panel.

Coverage must stay at **90 % or more** in lines, statements, functions and branches; the thresholds live in `vitest.config.mts`, so `npm run test:coverage` fails below them. The HTML report is written to `coverage/`.

Route files (`page`, `layout`, `route`, sitemap, proxy) and async Server Components are left out of coverage: they cannot be rendered in unit tests and are better covered end to end. `vitest.setup.ts` provides the browser APIs jsdom lacks (`matchMedia`, `ResizeObserver`, `IntersectionObserver`, `scrollIntoView` and modal dialogs).

## End-to-end tests

The tests live in `e2e/` and run against the **production build** (`next build` and `next start`), not the development server.

- **[Playwright](https://playwright.dev)** (`@playwright/test`): test runner and browser automation, configured in `playwright.config.ts`.
- **Chromium**, in two projects: `desktop` (Desktop Chrome) and `mobile` (Pixel 7 emulation, with touch and a narrow viewport).
- **[axe-core](https://github.com/dequelabs/axe-core)** through `@axe-core/playwright`: automated accessibility checks (WCAG) on every page.
- **Playwright fixtures** (`e2e/fixtures.ts`): every test fails on console errors, uncaught exceptions or failed requests to the site.

Playwright builds and starts the site itself on port 4100 (`E2E_PORT` changes it); it never reuses a server already running on that port. The first run needs the browser: `npx playwright install chromium`.

- **Every route** (`routes.spec.ts`): the list comes from the same page registry as the sitemap, in both languages, so a new page is covered on its own; another test checks the served `sitemap.xml` lists exactly those routes. Each page must answer 200 with one visible `h1`, a title, no console errors or failed requests, and no serious or critical [axe](https://github.com/dequelabs/axe-core) accessibility issues (desktop run). Missing pages must be real 404s with the site design, and unknown languages and the root must redirect to a real language.
- **Flows**: the playground (options, editing, width, reset, full screen on desktop), search (accents, Enter, Ctrl+K), header, footer and mobile menu navigation, the support card and Ko-fi link, and the language and theme switches being remembered.

Tests use accessible locators (`getByRole`, `getByLabel`) and texts read from `messages/`, so a copy change does not break them. On failure the HTML report, screenshots and traces are in `playwright-report/` and `test-results/`.

## CI/CD

`.github/workflows/ci-cd.yml` runs on every push and pull request to `main` and `master`. Its single job, **`checks`**, runs in order and stops at the first failure:

1. `npm ci`, `npm run lint` and `npm run format:check`: any lint or formatting error.
2. `npm run test:coverage`: a failing unit test or coverage below 90 %. Keeps the coverage report as an artifact.
3. Installs Chromium and runs `npm run test:e2e`: a failing end-to-end test. Keeps the Playwright report as an artifact.

Vercel waits for `checks` (Deployment Checks) before promoting a deployment to production, so code that fails any step never goes live.

## MCP server

The site is also a remote MCP server at `https://css-layout-lab.com/mcp` (Streamable HTTP, stateless, JSON responses, open CORS), so AI assistants such as Claude, Cursor or VS Code can use it. The `/en/mcp` and `/es/mcp` pages explain how to install it in each client.

| Tool              | What it does                                                                                                                                  |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `find_layout`     | Ready-made HTML and CSS for a layout described in English or Spanish, with its pages and a playground link                                    |
| `analyze_css`     | Reviews CSS for layout problems (floats, transform centering, 100vh, fixed widths…) with fixes and pages, using the HTML it styles when given |
| `get_docs`        | The pages of the site about a property or concept                                                                                             |
| `playground_link` | A link that opens HTML and CSS in the playground                                                                                              |

It also has two prompts, `review` and `layout`. Its instructions ask the assistant to send the HTML along with the CSS to review, and to offer the playground link before creating or changing files in the user's project.

- The analyzer judges by elements, never by class names. With the HTML, it checks which elements each rule styles, so a float on an image or `display: table` on a real table is not flagged. Without it, it only trusts the element type a selector names (`.card img`, `table td`). When it cannot tell (a class missing from the HTML, `*`, `:is()`), it keeps the finding.

- Playground links carry the code compressed after the `#` (`/{lang}/playground#code=…`), which browsers never send to the server. The playground page is not indexed and reviews the CSS live with the same analyzer, using the HTML in its editor.
- Every link from the server has `?ref=mcp`. A browser opening `/mcp` is redirected to the MCP page in its language.
- Code: `src/mcp/` (server, analyzer, recipes and search), `src/app/mcp/route.ts` (endpoint) and `src/lib/share.ts` (link encoding).
- [How the MCP server works](doc-app/mcp.en.md) ([en español](doc-app/mcp.es.md)) follows a request through the code, tool by tool.

Try it locally:

```bash
claude mcp add --transport http css-layout-lab-dev http://localhost:3000/mcp
```

## Configuration

In production, canonical URLs, hreflang tags, the sitemap and the social cards use `https://css-layout-lab.com`; in development, `http://localhost:3000`. `NEXT_PUBLIC_SITE_URL` overrides both.

```bash
NEXT_PUBLIC_SITE_URL=https://example.com
```

## Project structure

New to the project or to Next.js? [How the application works](doc-app/app-flow.en.md) ([en español](doc-app/app-flow.es.md)) follows a page through the code, from the URL to the playground.

- `messages/`: Spanish and English texts. Only tags from `src/lib/rich.tsx` are allowed.
- `src/content/pages.ts`: page registry. It drives routes, navigation, the sitemap and pagination.
- `src/content/examples.ts`: playground code and selectors.
- `src/components/playground/`: the only interactive part of the docs, together with the navigation.

## Adding a page

1. Add its texts to both files in `messages/`.
2. Add the example to `src/content/examples.ts`.
3. Register the page in `src/content/pages.ts`.
4. Run `npm test`: the content tests check that the page, its example, its selectors and its texts in both languages fit together.

## Author

Juan Manuel Muñoz González · [jmmg.dev](https://jmmg.dev) · [GitHub](https://github.com/jmmg-dev)

## License

CSS Layout Lab is open source under the [MIT License](LICENSE). © 2027 Juan Manuel Muñoz González.

You can use, copy, modify and share the code, including in commercial projects, as long as you keep the copyright notice and the license text in your copies. The software comes with no warranty.
