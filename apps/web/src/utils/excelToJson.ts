/**
 * excelToJson.ts
 *
 * Reads multiple .xlsx files and regenerates src/utils/pageConfig.ts.
 * Orchestration only — reading + parsing + ordering lives in
 * buildBookPages.ts (shared with scripts/seed-kv.ts so the two can't derive
 * different final page numbers for the same book), and TypeScript
 * code-generation lives in pageConfigCodegen.ts.
 *
 * Usage:
 *   npx tsx src/utils/excelToJson.ts
 */

import * as fs from 'fs';
import * as path from 'path';

import { buildOrderedPages } from './buildBookPages.js';
import { generatePageConfigSource } from './pageConfigCodegen.js';
import { BOOKS } from './excelSheetHeaders.js';
import { lintPageHeaders } from './headerLint.js';
import { lintLeagueNames } from './leagueNameLint.js';
import { reportTagOverlap } from './tagReport.js';
import type { PageConfig } from './excelSyncTypes.js';

const OUT_PATH = path.join('src', 'utils', 'pageConfig.ts');

const bookResults: { id: string; pages: PageConfig[] }[] = [];
let totalWarnings = 0;
let totalLeagueWarnings = 0;

for (const book of BOOKS) {
  const built = buildOrderedPages(book);
  if (!built) continue;

  const leagueWarnings = lintLeagueNames(built.pages, book.id);
  totalLeagueWarnings += leagueWarnings;
  totalWarnings += built.warnings + lintPageHeaders(built.pages, book.id) + leagueWarnings;
  bookResults.push({ id: book.id, pages: built.pages });
  console.log(`✅  Generated ${built.pages.length} pages for [${book.id}]`);
}

// Printed after every book is built so the report isn't interleaved with
// per-page warnings.
for (const { id, pages } of bookResults) {
  reportTagOverlap(pages, id);
}

const output = generatePageConfigSource(bookResults);

const outDir = path.dirname(OUT_PATH);
if (outDir && !fs.existsSync(outDir)) {
  fs.mkdirSync(outDir, { recursive: true });
}

fs.writeFileSync(OUT_PATH, output, 'utf8');

// Called out separately so it isn't lost among the header-lint warnings.
if (totalLeagueWarnings > 0) {
  console.warn(`🚫  ${totalLeagueWarnings} field(s) name a league (marked 🚫 above) — reword them in Excel.`);
}
if (totalWarnings > 0) {
  console.warn(`⚠️   ${totalWarnings} warning(s) above — review before committing.`);
}
