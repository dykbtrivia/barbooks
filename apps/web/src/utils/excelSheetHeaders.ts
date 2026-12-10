/**
 * excelSheetHeaders.ts
 *
 * Reads each book's "Pages" sheet by header text rather than column
 * position, shared by every script that reads the raw Excel rows
 * (buildBookPages.ts → excelToJson.ts / scripts/seed-kv.ts). Columns can be
 * added, removed or reordered in the sheet without breaking the sync — a
 * positional header list previously drifted out of sync in seed-kv.ts and
 * corrupted the URLs the redirect worker stored in KV.
 */

import XLSX from 'xlsx';

export const BOOKS = [
  { id: 'nfl', file: 'NFL Barbook Trivia.xlsx' },
  { id: 'nba', file: 'NBA Barbook Trivia.xlsx' },
];

// Normalized header text → field name. Normalizing (lowercase, letters and
// digits only) absorbs case, spacing and punctuation differences, e.g.
// "# Items / Clue Style" → "itemscluestyle".
const PAGES_HEADER_FIELDS: Record<string, string> = {
  page: 'pageNum',
  type: 'type',
  title: 'title',
  description: 'description',
  category: 'category',
  tags: 'tags',
  subcategory: 'tags', // older workbooks: Sub Category held what Tags holds now
  difficulty: 'difficulty',
  itemscluestyle: 'itemsNote',
  columns: 'columns',
  answerkeyurl: 'answerKeyUrl',
  actionnote: 'actionNote',
  noteposition: 'notePosition',
  noterotation: 'noteRotation',
  noteicon: 'noteIcon',
};

const REQUIRED_FIELDS = ['pageNum', 'type', 'title'];

const normalize = (header: unknown) => String(header ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Reads the Pages sheet into row objects keyed by field name. The header row
 * is located by its "Page #" cell (anything above it is banner text); data
 * rows are everything below it. Unknown header columns are ignored.
 */
export function readPagesSheet(sheet: XLSX.WorkSheet, fileLabel: string): Record<string, unknown>[] {
  const grid: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

  const headerRowIdx = grid.findIndex(row => row.some(cell => normalize(cell) === 'page'));
  if (headerRowIdx === -1) {
    throw new Error(`Could not find the "Page #" header row in the Pages sheet of ${fileLabel}.`);
  }

  const fieldByCol = grid[headerRowIdx].map(cell => PAGES_HEADER_FIELDS[normalize(cell)]);
  const missing = REQUIRED_FIELDS.filter(f => !fieldByCol.includes(f));
  if (missing.length > 0) {
    throw new Error(`Pages sheet of ${fileLabel} is missing column(s): ${missing.join(', ')}.`);
  }

  return grid.slice(headerRowIdx + 1).map(row => {
    const obj: Record<string, unknown> = {};
    fieldByCol.forEach((field, col) => {
      if (field && !(field in obj)) obj[field] = row[col] ?? '';
    });
    return obj;
  });
}

/**
 * The allowed tag values from the DropdownOptions sheet's "Tags" column, or
 * null when the workbook has no such sheet/column (e.g. older workbooks).
 */
export function readAllowedTags(workbook: XLSX.WorkBook): Set<string> | null {
  const sheet = workbook.Sheets['DropdownOptions'];
  if (!sheet) return null;
  const grid: unknown[][] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
  const col = (grid[0] ?? []).findIndex(cell => normalize(cell) === 'tags');
  if (col === -1) return null;
  return new Set(
    grid.slice(1).map(row => String(row[col] ?? '').trim()).filter(Boolean),
  );
}
