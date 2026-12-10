/**
 * tagReport.ts
 *
 * Sync-time tag overlap report. For each tag it shows how many pages carry
 * it and which categories those pages sit in. A tag spread across several
 * categories points at pages that might belong together, so those are listed
 * first and marked ↔. Informational only, so it never counts as a warning.
 */

import type { PageConfig } from './excelSyncTypes.js';

interface TagRow {
  tag: string;
  pages: number;
  /** category → page count, largest first */
  categories: [string, number][];
}

function tagRows(pages: PageConfig[]): TagRow[] {
  const byTag = new Map<string, Map<string, number>>();
  for (const page of pages) {
    const tags = 'tags' in page ? page.tags ?? [] : [];
    const category = ('category' in page && page.category) || '(no category)';
    for (const tag of tags) {
      const counts = byTag.get(tag) ?? new Map<string, number>();
      counts.set(category, (counts.get(category) ?? 0) + 1);
      byTag.set(tag, counts);
    }
  }

  return [...byTag].map(([tag, counts]) => ({
    tag,
    pages: [...counts.values()].reduce((a, b) => a + b, 0),
    categories: [...counts].sort((a, b) => b[1] - a[1]),
  }));
}

/** Logs the per-tag grouping for one book. */
export function reportTagOverlap(pages: PageConfig[], bookId: string): void {
  const rows = tagRows(pages);
  if (rows.length === 0) return;

  const questionPages = pages.filter(p => 'category' in p || 'tags' in p);
  const tagged = pages.filter(p => 'tags' in p && p.tags?.length).length;

  // Cross-category tags first, then by how many pages use the tag.
  rows.sort((a, b) =>
    Number(b.categories.length > 1) - Number(a.categories.length > 1) ||
    b.pages - a.pages ||
    a.tag.localeCompare(b.tag));

  const crossing = rows.filter(r => r.categories.length > 1).length;
  console.log(
    `🏷️   Tags [${bookId}]: ${rows.length} tags on ${tagged}/${questionPages.length} question pages, ` +
    `${crossing} span more than one category (↔)`,
  );

  const tagWidth = Math.max(...rows.map(r => r.tag.length));
  const countWidth = String(Math.max(...rows.map(r => r.pages))).length;
  for (const row of rows) {
    const mark = row.categories.length > 1 ? '↔' : ' ';
    const where = row.categories.map(([cat, n]) => `${cat} ${n}`).join(' · ');
    console.log(`    ${mark} ${row.tag.padEnd(tagWidth)}  ${String(row.pages).padStart(countWidth)}  ${where}`);
  }
}
