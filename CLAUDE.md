# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Goal

**BarBooks** (working brand name) is a multi-sport trivia book system (NFL, NBA) designed for print-on-demand distribution. The project lets people play collaborative trivia with friends — questions like "name the last 20 NFL MVPs" or "who is each team's all-time passing leader."

### How it works end-to-end

1. **Content is authored in Excel** (e.g., `NFL Barbook Trivia.xlsx`). Each row defines one page of the book.
2. **The spreadsheet is converted to TypeScript** via `npm run sync-pages`, generating `apps/web/src/utils/pageConfig.ts`.
3. **An Astro site** provides a browsable, print-ready web view of every page, deployed to GitHub Pages.
4. **A PDF generation script** (headless browser, one PDF per page) visits each page URL and prints it, then stitches the PDFs into a single book-ready file.
5. **The final PDF** is submitted to a print-on-demand service for physical distribution.

### Answer keys

Question pages do **not** include printed answers. Each page has an `answerKeyUrl` that is rendered as a QR code in the print footer — readers scan it to check their answers.

### Answer key redirect flow

QR codes in the book point to **`https://dykbtrivia.com/answers/{book}/{linkVersion}/{pageNum}`** (e.g., `dykbtrivia.com/answers/nfl/1/57`). A Cloudflare Worker, scoped to just the `/answers/*` path on that domain (see `apps/worker/wrangler.toml`'s `routes`), looks up the KV key `{book}:{linkVersion}:{pageNum}` and redirects to the real answer key URL (e.g., a pro-football-reference page). Everything else on `dykbtrivia.com` — the marketing site, the book reader — is served by the actual site, not this worker, since the `/answers/` prefix keeps the two from ever colliding on the same URL. The older unversioned forms (`/answers/nfl/57`, `/answers/57`) still resolve, as version 1.

**The Excel `answerKeyUrl` column stores the real destination URLs for human reference only.** The sync script (`excelToJson.ts`) does **not** copy these URLs into `pageConfig.ts` — instead it generates redirect URLs so the QR codes always go through the worker. URL and KV-key building live in `apps/web/src/utils/answerLinks.ts`.

#### Link versions (printed copies can't be updated)

KDP prints on demand from the latest upload, so a fix is just a re-upload — but copies already sold keep their QR codes forever. So:

- **`linkVersion`** (per book, in `bookMetadata.ts`) is part of every QR code. **Bump it only when a new printing changes page numbers** (a page removed or added mid-book). Re-run `npm run sync-pages` after bumping — it's baked into `pageConfig.ts`.
- **Fixing where an answer link goes needs no new version** — update that `{book}:{linkVersion}:{pageNum}` entry in KV (via the worker's admin endpoint or `wrangler kv`). The same question appears under each version it was printed in, so fix every version's key.
- **When a version is published**, freeze it: `npm run freeze-links -- --book nfl` writes `apps/web/answer-links/{book}-v{n}.json` (commit it), then tag it: `git tag nfl-v1`. From then on `sync-pages` and `seed-kv` **fail** if that version's page → question mapping changes, naming the moved pages. For a title-only fix on an unchanged page, re-freeze with `--force`.
- `wrangler kv bulk put` never deletes keys, so seeding the current version leaves older versions' entries (and their printed copies) working.

To populate/update the worker's KV store with the real URLs from Excel, run:
```sh
cd apps/web && npx tsx scripts/seed-kv.ts
cd ../worker && npx wrangler kv bulk put --namespace-id <id> kv-seed.json
```

### Page types

| Type | Description | Example |
|------|-------------|---------|
| `list` | Numbered fill-in-the-blank items with optional clues (year, rank, etc.) | "Name the last 25 Super Bowl MVPs" |
| `matchup` | Head-to-head comparisons with a center label | "Score: 49ers 38 vs Chiefs 35" |
| `teams` | One-item-per-team layout | Per-team trivia grid |
| `bracket` | Playoff-bracket layout, clue style driven by `itemsNote` (# Items / Clue Style) | Fill-in-the-bracket pages |
| `toc` | Auto-built table of contents, grouped by category | Book's front-matter TOC page |
| `text` | Plain paragraph content | Intro pages, rules, etc. |
| `title` | KDP title page — front matter, always page 1 | Book title/subtitle/author |
| `copyright` | KDP copyright/legal page — always page 2 (back of title) | ©, trademark disclaimer, ISBN |
| `about` | Back matter — always the last page | About DYKB, review ask, website QR |
| `custom` | Arbitrary HTML | Special layouts |

`title`, `copyright`, `about`, and the "How to Play" `text` page are **synthesized** for every book in `buildBookPages.ts` (never authored in Excel) and pinned by `pageOrder.ts`: title (1) → copyright (2) → toc (3) → How to Play (4) → content → about (last). The pages themselves are constant across books; their variable bits come from **`apps/web/src/utils/bookMetadata.ts`** at render time — `SERIES` holds what every book shares (series title, author, imprint, copyright year/holder) and `BOOKS` holds only the per-book name (subtitle/edition) and that book's ISBN. KDP requires these to **exactly match** the KDP title setup, so that file is the single source of truth; drop in the KDP-assigned ISBN there and rebuild (no `sync-pages` needed). None of the three get a `PageHeader`/`PageFooter` (no page number, per KDP front-matter convention).

Every page type — its renderer component, the props it needs, and whether it gets a `PageHeader`/`PageFooter` — is registered in one place: `apps/web/src/utils/pageTypeRegistry.ts`.

### Sports scope

NFL is the initial focus. Other sports (NBA, MLB, etc.) are planned as future volumes.

## Development Commands

- `npm run dev` - Start local development server at localhost:4321
- `npm run build` - Build production site to `./dist/`
- `npm run preview` - Preview the built site locally
- `npm run sync-pages` - Regenerate `apps/web/src/utils/pageConfig.ts` from sport-specific Excel files
- `npm run generate-pdf` - Generate a print-ready PDF book (see [PDF Generation](#pdf-generation) below)
- `npm run samples-pdf` - Print each page-type sample to PDF for the `/samples/` gallery
- `npm run astro` - Run Astro CLI commands directly

> **No test framework is configured.** There are no unit or integration tests. Verify changes by running `npm run build` and `npm run dev`, and eyeball layout changes at **`/samples/`** (see [Page Type Samples](#page-type-samples)).

### Page Type Samples

`http://localhost:4321/samples/` shows one representative page of **every** page type side by side, so a layout or styling change can be checked against all renderers at once instead of hunting for a real page of each type.

**Tiles show actual print output**, not a screen render — each is a raster of a real 6×9 PDF produced by the same `page.pdf()` call the book pipeline uses, so margins, page numbers and the QR footer are all visible and accurate.

```sh
npm run samples-pdf -- --dev   # fast path: print against a running `npm run dev`
npm run samples-pdf            # build + preview + print (no dev server needed)
npm run samples-pdf -- --only matchup,teams   # just a couple
```

- **Fixtures**: `apps/web/src/utils/samplePages.ts` — hand-written `PageConfiguration` objects, deliberately independent of the generated `pageConfig.ts` so they stay stable as book content changes. Keep each one "worst case but realistic" (full item counts, long titles, the clue styles that actually occur).
- **Generator**: `apps/web/scripts/generate-samples-pdf.ts`. Writes `{id}.pdf` and `{id}.png` into `public/samples-pdf/` (gitignored). Uses **puppeteer**, which ships its own Chrome — no separate browser-install step. The PNG exists because Chrome's PDF viewer won't paint inside the gallery's scaled-down tiles; it's rasterized from the PDF with macOS `sips`.
- **Pages**: `/samples/{id}/` renders through the same `pageTypeRegistry` → `Layout` → `PageHeader`/`PageFooter` path a book page does, with site chrome off (`Layout`'s `showSiteChrome={false}`). No separate preview renderer to drift.
- **Gallery controls**: **Print/Live** toggle (Live iframes the page itself — screen CSS, but updates without regenerating), a **zoom** slider, and **Reload all** (cache-busts the images after a regenerate). Per-tile **Open PDF** / **Open page** links. Choices persist in `localStorage`.
- **Regenerate after changing a layout** — tiles are static artifacts and will otherwise show stale output. The gallery banners any sample missing print output.
- If a `PageType` has no sample, the gallery shows a red banner naming it — **adding a new page type means adding a sample here too**, alongside the `pageTypeRegistry.ts` entry.

## Project Architecture

This is an Astro-based book reader application designed for GitHub Pages deployment. The core concept is a configurable book with different page types that can be printed or viewed digitally.

### Directory Structure

This is a monorepo: `apps/web` is the Astro site, `apps/worker` is the Cloudflare Worker that handles the QR redirect flow (see below). Root-level `package.json` scripts delegate into each app.

```
barbooks/
├── .claude/agents/book-page-creator.md  # Claude sub-agent for page creation
├── .github/workflows/deploy.yml         # GitHub Actions CI/CD to GitHub Pages
├── apps/
│   ├── web/
│   │   ├── scripts/generate-pdf.ts      # PDF generation script (Puppeteer + pdf-lib)
│   │   ├── scripts/generate-samples-pdf.ts  # Prints each /samples page to PDF + PNG
│   │   ├── scripts/seed-kv.ts           # Seeds the Worker's KV store from Excel
│   │   ├── scripts/freeze-links.ts      # Freezes a published version's page → question mapping
│   │   ├── answer-links/                # Frozen {book}-v{n}.json per published link version
│   │   ├── public/favicon.svg
│   │   ├── NFL Barbook Trivia.xlsx      # NFL source of truth
│   │   ├── NBA Barbook Trivia.xlsx      # NBA source of truth
│   │   └── src/
│   │       ├── components/
│   │       │   ├── page-types/          # One renderer per PageType (List, Matchup, Teams, TextContent, TableOfContents, …)
│   │       │   ├── ActionContent.astro  # Decorative rotating badge
│   │       │   ├── PlayoffBracket.astro # Bracket page renderer
│   │       │   ├── SiteHeader.astro     # Top nav bar (hidden in print)
│   │       │   ├── SiteFooter.astro     # Bottom nav bar (hidden in print)
│   │       │   ├── PageHeaderScorecard.astro  # In-page title/description header (active variant)
│   │       │   ├── TocSidePanel.astro   # On-screen jump-to-category panel
│   │       │   └── PageFooter.astro     # Print-only footer with QR code
│   │       ├── layouts/Layout.astro     # Root HTML template
│   │       ├── pages/
│   │       │   ├── index.astro          # Marketing landing page (how to play, FAQ)
│   │       │   ├── [book]/[page].astro  # Dynamic route: generates pages for all books
│   │       │   ├── samples/index.astro     # Dev gallery: every page type at once
│   │       │   ├── samples/[sample].astro  # One sample page, real render path
│   │       │   └── 404.astro            # Not found page
│   │       ├── scripts/bookApp.ts       # Client-side navigation + QR codes
│   │       ├── styles/global.css        # Tailwind v4 import
│   │       └── utils/
│   │           ├── pageTypes.ts         # TypeScript interfaces for the PageConfiguration union
│   │           ├── pageTypeRegistry.ts  # Per-PageType renderer/props/header registry — see below
│   │           ├── pageConfig.ts        # Page content config (auto-generated — DO NOT EDIT)
│   │           ├── excelToJson.ts       # Sync entrypoint: orchestrates parse → order → codegen
│   │           ├── excelParser.ts       # Raw Excel rows → PageConfig objects
│   │           ├── excelSyncTypes.ts    # Shared types for the sync pipeline
│   │           ├── pageOrder.ts         # Category ordering + final answerKeyUrl assignment
│   │           ├── pageConfigCodegen.ts # PageConfig[] → pageConfig.ts source text
│   │           ├── excelSheetHeaders.ts # BOOKS list + reads the Pages sheet by header name
│   │           ├── samplePages.ts       # Fixtures for the /samples gallery (one per page type)
│   │           ├── bookMetadata.ts      # Per-book KDP metadata (title/author/ISBN/©, linkVersion) for front/back matter + QR links
│   │           ├── answerLinks.ts       # QR answer URL + KV key building, frozen-version check
│   │           ├── tocBuilder.ts        # Builds TOC entries from ordered pages
│   │           ├── tagReport.ts         # sync-pages tag overlap report (tags → categories)
│   │           ├── teamsData.ts         # Conference → division → teams per book, for Teams pages
│   │           └── pagesSummary.ts      # Builds the page list used by SiteHeader's page picker
│   └── worker/
│       ├── src/index.ts                 # QR redirect handler (KV lookup)
│       └── wrangler.toml
├── astro.config.mjs
├── tsconfig.json
└── package.json
```

### Page Configuration System

**The primary way to manage page content is via the sport-specific Excel files (e.g. `NFL Barbook Trivia.xlsx`).** Do not manually edit `pageConfig.ts` — it is auto-generated and marked with a `DO NOT EDIT BY HAND` header.

Workflow for updating pages:
1. Edit the relevant Excel file (two sheets: **Pages** and **Matchup Items**)
2. Run `npm run sync-pages` to regenerate `apps/web/src/utils/pageConfig.ts`
3. Verify with `npm run build`

The sync pipeline is split across four files, each with one job:
- **`excelToJson.ts`** — orchestration only. Reads each book's Excel file per the `BOOKS` array, then calls the three files below in order and writes the result to `pageConfig.ts`.
- **`excelParser.ts`** — turns raw Excel rows (Pages + Matchup Items) into `PageConfig` objects. No file I/O, no ordering decisions.
- **`pageOrder.ts`** — decides final physical page order (grouped by category per `CATEGORY_ORDER`, keeping Excel row order within each category) and stamps each page's final `answerKeyUrl` to match, since the URL is derived from final position. To change how a book is organized, edit `CATEGORY_ORDER` here or reorder rows in Excel.
- **`pageConfigCodegen.ts`** — pure text generation: ordered `PageConfig[]` → the `pageConfig.ts` source string.

`excelSyncTypes.ts` holds the types shared across this pipeline — it mirrors the `PageConfiguration` union in `pageTypes.ts` but only carries the fields the sync side itself produces/consumes; the two are maintained by hand in parallel.

#### Excel Sheet Schema

**Pages sheet** — columns are read **by header text, not position** (`excelSheetHeaders.ts`), so they can be reordered, and a column a book doesn't use (the NBA sheet has no Category/Tags/Difficulty) can be left out. The header row is found by its `Page #` cell; matching ignores case, spaces and punctuation. Current NFL layout (A–N):
| Header | Field | Notes |
|--------|-------|-------|
| Page # | pageNum | Row label only — final page numbers come from `pageOrder.ts`. Required. |
| Type | type | `list`, `matchup`, `teams`, `bracket`, `toc`, `text` (case-insensitive). `scramble` rows are skipped with a warning until DYKB-38. Required. |
| Title | title | Page heading. Required. |
| Description | description | Subtitle or, for `text` pages, the full content |
| Category | category | Drives book order and the TOC (see `CATEGORY_ORDER`) |
| Tags | tags | Comma-separated multiselect for finding/filtering questions on the site (page-picker tag filter). Not printed. Warns on values missing from the **DropdownOptions** sheet's Tags column. Older `Sub Category` headers are read as Tags. |
| Difficulty | difficulty | `Easy`, `Medium` or `Hard` |
| # Items / Clue Style | itemsNote | Item count/clue style (list pages); bracket clue style |
| Columns | columns | Grid column count (list pages only — matchup pages are always single-column) |
| Answer Key URL | answerKeyUrl | Real answer destination — feeds KV via `seed-kv`, not the QR (see above) |
| Action Note | actionNote | Optional badge content (HTML allowed) |
| Note Position | notePosition | `left` or `right` |
| Note Rotation | noteRotation | Degrees of badge rotation |
| Note Icon | noteIcon | Emoji icon for the badge |

`itemsNote` patterns recognised by the parser:
- `"25 items – clues are years descending from 2024"` → auto-generates year array
- `"20 items – clues are rank numbers"` → generates `#1`, `#2`, …
- Any other pattern → items with empty clues (warns at generation time)

**Header checks** (`headerLint.ts`, run by `sync-pages`) warn on each question page whose:
- **title is longer than 55 characters** (`TITLE_MAX_CHARS`). That's the most that fits two header lines at full size. `PageHeaderScorecard` prints longer titles smaller as a fallback, but shorten them in Excel.
- **description just restates the title.** A description should only add what the title doesn't say, such as `Since 1966.` or `Full PPR scoring.`, or be left blank.

**Tag overlap report** (`tagReport.ts`, printed by `sync-pages` after the warnings): one line per tag with its page count and the categories those pages sit in. Tags that span more than one category come first, marked `↔`, since they point at pages that might belong together. It's informational and never counts as a warning.

**League-name check** (`leagueNameLint.ts`, run by `sync-pages`) flags 🚫 any reader-visible text that names a league: `NFL`, `NBA`, `MLB` and the rest in `LEAGUE_NAMES`. That covers titles, descriptions, text-page content, clues, matchup labels, bracket clue styles and badges. Answer-key URLs are ignored. Questions should say "of all time" or "the most recent 10 seasons" instead (DYKB-28). The count is printed on its own line at the end of the sync so it isn't lost among the header warnings.

**Matchup Items sheet** (columns A–D):
| Column | Field | Notes |
|--------|-------|-------|
| A | pageNum | Matches Pages sheet |
| B | context | Label above matchup (e.g., year, game name) |
| C | centerText | Center divider (e.g., `"vs"`, `"40-22"`) |
| D | notes | Ignored by the script |

### TypeScript Interfaces (`src/utils/pageTypes.ts`)

Ten page configuration types are supported (see the full `PageType` union and interfaces in `pageTypes.ts`); the four most commonly authored are shown below:

```typescript
// List page — numbered quiz items with fill-in-the-blank blanks
interface ListPageConfig {
  type: 'list';
  title: string;
  description?: string;
  items: ListItem[];        // each item has an optional clue (year/rank/string)
  columns?: number;
  showInstructions?: boolean;
  instructionText?: string;
  answerKeyUrl?: string;
  actionContent?: ActionContent;
}

// Matchup page — head-to-head comparisons
interface MatchupPageConfig {
  type: 'matchup';
  title: string;
  description?: string;
  items: MatchupItem[];     // each item has centerText and optional context
  showInstructions?: boolean;  // true by default for matchups
  instructionText?: string;
  answerKeyUrl?: string;
  actionContent?: ActionContent;
}

// Text page — simple paragraph content
interface TextPageConfig {
  type: 'text';
  content: string;          // the description column IS the content for text pages
  answerKeyUrl?: string;
  actionContent?: ActionContent;
}

// Custom page — arbitrary HTML content
interface CustomPageConfig {
  type: 'custom';
  content: string;
  answerKeyUrl?: string;
  actionContent?: ActionContent;
}
```

`ListItem.clue` accepts `string | number`. The legacy `year` and `label` fields still work but are deprecated — use `clue` instead.

`ActionContent` renders a decorative badge:
```typescript
interface ActionContent {
  content: string;            // HTML string shown inside the badge
  position?: 'left' | 'right';
  rotation?: number;          // degrees
  icon?: string;              // emoji
}
```

### Dynamic Routing

- `src/pages/[book]/[page].astro` pre-renders every page of every book at build time via `getStaticPaths()`, driven by `booksConfig`
- Invalid page numbers redirect to page 1
- URL pattern: `/{book}/{pageNum}/`
- `pageConfig.getPageConfiguration(n)` returns the configured page or a fallback `text` page for unconfigured numbers
- `[book]/[page].astro` itself does no per-type branching: it looks up `pageTypeRegistry[pageType]` to get the renderer component, its props, and header props, then passes `tocEntries`/`pagesSummary`/`totalPages` (computed once here) down into `Layout.astro` so it doesn't recompute them. `Layout.astro` still derives them itself as a fallback for callers that don't pass them (e.g. `404.astro`).

### Page Type Registry (`src/utils/pageTypeRegistry.ts`)

Single source of truth for "what does this page type need to render": which component, what props it needs (from the page config and from render-time context like `bookId`), what goes in the `PageHeader`, and whether the type gets a `PageHeader`/`PageFooter` at all (`toc` pages get neither). **Adding a new page type means adding one entry here** — `[book]/[page].astro` and `Layout.astro` don't need to change.

### Component Details

| Component | Purpose |
|-----------|---------|
| `SiteHeader.astro` | Blue top nav with quick links, page number input, Print button. Hidden during print. |
| `SiteFooter.astro` | Gray bottom nav with prev/next buttons and current page display. Hidden during print. |
| `PageHeaderScorecard.astro` | Centered title + description; renders `ActionContent` badge if provided. The active header variant — `PageHeader.astro`/`PageHeaderMagazine.astro` are unused alternates left in place to swap in manually. |
| `PageFooter.astro` | Print-only footer. QR code is generated at build time via the `qrcode` Node package and inlined as SVG. Page number appears on the outer edge (left for odd pages, right for even pages). |
| `TocSidePanel.astro` | On-screen side panel for jumping between categories/pages. |
| `page-types/List.astro` | Renders quiz items as `{clue} : _____` in a configurable grid. |
| `page-types/Matchup.astro` | Renders matchup items as `_____ {centerText} _____` cards with optional context label. |
| `page-types/Teams.astro` | One answer line per team, keyed off `bookId`. Each conference fills half the page, with each division as a boxed card (2×2 for NFL, three across for NBA). Team data comes from `teamsData.ts`. |
| `page-types/TextContent.astro` | Renders `text`/`custom` page HTML content (`set:html`). |
| `page-types/TableOfContents.astro` | Renders the `toc` page from `tocBuilder.ts` entries. |
| `page-types/TitlePage.astro` / `CopyrightPage.astro` / `AboutPage.astro` | Front/back matter, rendered from `bookMetadata.ts`. |
| `PlayoffBracket.astro` | Renders `bracket` pages from `clueStyle`. |
| `ActionContent.astro` | Absolutely-positioned orange badge with icon and rotated content. |
| `Layout.astro` | Root HTML template; passes `bookAppConfig` to the `window` object for `bookApp.ts`. |

### QR Code Strategy

QR codes appear in two places, generated by different means:

| Location | Method | Package |
|----------|--------|---------|
| **Print footer** (`PageFooter.astro`) | Build time — SVG inlined into static HTML by the Astro frontmatter | `qrcode` (Node) |
| **On-screen footer** (`SiteFooter.astro`) | Runtime — injected into the DOM by `bookApp.ts` | `qrcode-generator` (browser) |

The print footer QR is build-time only because `answerKeyUrl` is known at build time and the page is static. This means no JS is required at print time — the SVG is already in the HTML.

### Client-Side Script (`src/scripts/bookApp.ts`)

`BookApp` class handles all browser-side interactivity:
- Parses current page from the URL pathname
- Wires up the page-number input, Go button, and keyboard (Enter key)
- Wires up Prev/Next buttons with boundary enforcement
- Generates the on-screen QR code using `qrcode-generator` and injects it into the site footer
- Falls back to a red error box with a plain link if QR generation fails

### Styling

- Tailwind CSS v4 configured via the `@tailwindcss/vite` Vite plugin (no `tailwind.config.js`)
- Global styles live solely in `src/styles/global.css` (`@import "tailwindcss";`)
- Print-specific styles use Tailwind's `print:` modifier (e.g., `print:hidden`, `print:text-black`)
- Print layout uses fixed page dimensions set via `print:p-10 print:px-32 print:pb-16`

### Deployment

The app deploys automatically to GitHub Pages on every push to `main`.

GitHub Actions workflow (`.github/workflows/deploy.yml`):
1. Checkout → Setup Node 20 → `npm install`
2. Configure GitHub Pages base URL
3. `npm run build` → Upload `dist/` artifact → Deploy to Pages

Site configuration (in `astro.config.mjs`):
- `site: 'https://dykbtrivia.com'`
- no `base` — pages are served from the root (`/nfl/1/`, `/samples/`)
- `output: 'static'`
- `assetsInlineLimit: 0` (required for GitHub Pages asset resolution)

## PDF Generation

The script at `scripts/generate-pdf.ts` produces a single print-ready PDF per book by:

1. Building the Astro site (skippable with `--skip-build`)
2. Starting a local `astro preview` server on port 4322
3. Using **Puppeteer** (Chromium) to navigate each page URL and call `page.pdf()` — output dimensions are 6×9 in (KDP trim size). Pages print in parallel across a fixed pool of tabs (`--concurrency`, default 6); each page waits only for `load` + `document.fonts.ready` (the print-footer QR is inlined at build time, so there's nothing else to wait on). Results are indexed by page number, so order is unaffected by which tab finishes first. The full NFL book prints in ~10s.
4. Stitching all per-page PDFs into one document with **pdf-lib**
5. Writing `{bookId}-book.pdf` (or a custom path) to the project root

### Prerequisites

None beyond `npm install` — puppeteer's install hook downloads its own Chrome into `~/.cache/puppeteer`, so the browser can never drift out of sync with the package the way a separately-run `playwright install` can.

### CLI flags

| Flag | Description |
|------|-------------|
| `--book <id>` | Generate only one book (e.g. `--book nfl`). Omit to generate all books. |
| `--skip-build` | Skip `astro build` (use when `dist/` is already up to date). |
| `--out <path>` | Custom output path for the merged PDF. Requires `--book` — with multiple books it errors instead of overwriting one file with each book. |
| `--concurrency <n>` | Number of tabs printing in parallel (default 6). |

### Examples

```sh
# Build + generate all books
npm run generate-pdf

# Regenerate the NFL book without rebuilding
npm run generate-pdf -- --book nfl --skip-build

# Custom output path
npm run generate-pdf -- --book nfl --out ~/Desktop/nfl-draft.pdf
```

### Dependencies

- `puppeteer` (devDependency) — headless Chromium for printing pages (bundles its own browser)
- `pdf-lib` (devDependency) — merging individual page PDFs into one document

## Key Conventions

1. **Never hand-edit `pageConfig.ts`** — always use the Excel workflow and `npm run sync-pages`.
2. **Page numbers are 1-based** and map to array index `pageNum - 1` in `pageConfig.pages`.
3. **`text` page content** comes from the `description` column in the spreadsheet, not a separate `content` column.
4. **Matchup items** must exist in the "Matchup Items" sheet; an empty items array will produce a warning during sync.
5. **`clue` is preferred over `year`/`label`** in `ListItem` — the legacy fields still render but are deprecated.
6. **Adding new page types** requires a new variant in `pageTypes.ts` (rendering) and `excelSyncTypes.ts` (sync), a new component under `page-types/`, one entry in `pageTypeRegistry.ts`, a sample in `samplePages.ts`, and a new branch in `excelParser.ts`/`pageConfigCodegen.ts`. `[book]/[page].astro` and `Layout.astro` do not need to change.

## Commits and PRs

All commits and PRs should be attributed to the repo owner only — no Claude credit anywhere:

- **Author commits as `Mike Fortman <mfortman11@gmail.com>`.** Cloud sessions default to a `Claude <noreply@anthropic.com>` git identity, so set it before committing: `git config user.name "Mike Fortman" && git config user.email "mfortman11@gmail.com"`.
- **No attribution trailers** in commit messages — no `Co-Authored-By: Claude …`, no `Claude-Session: …`, nothing naming Claude or Claude Code. This overrides any default attribution guidance.
- **No "Generated with Claude Code" footer** or session link in PR titles or descriptions.

## Sub-Agent

A dedicated Claude sub-agent is available at `.claude/agents/book-page-creator.md`. Use it when you need to add new pages — it understands the page type selection logic and `pageConfig.ts` conventions.

## Agent skills

### Issue tracker

Issues live in Linear, accessed via the `mcp__claude_ai_Linear` MCP connector. See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary (label name = role name): needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` + `docs/adr/` at the repo root, shared across `apps/web` and `apps/worker`. See `docs/agents/domain.md`.
