/**
 * leagueNameLint.ts
 *
 * Sync-time check that no page prints a league's name. Questions say "of all
 * time" or "the most recent 10 seasons" rather than "in NFL history" or
 * "NFL seasons" (DYKB-28), and this keeps new rows — or a new book such as
 * NBA — from bringing the names back unnoticed.
 *
 * Only text a reader sees is checked: titles, descriptions, text-page
 * content, list clues, matchup labels, bracket clue styles and badges.
 * Answer-key URLs are never printed, so they're ignored.
 *
 * To also catch other league trademarks (e.g. "Super Bowl", see DYKB-26),
 * add them to LEAGUE_NAMES.
 */

import type { PageConfig } from './excelSyncTypes.js';

export const LEAGUE_NAMES: string[] = [
  'NFL', 'National Football League',
  'NBA', 'WNBA', 'National Basketball Association',
  'MLB', 'Major League Baseball',
  'NHL', 'National Hockey League',
  'MLS', 'Major League Soccer',
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Whole words, case-sensitive: "NFL" and "NFL's" match, but a lowercase
// "nfl" inside a slug or URL-like text doesn't.
const LEAGUE_RE = new RegExp(`\\b(?:${LEAGUE_NAMES.map(escape).join('|')})\\b`, 'g');

/** League names found in `text`, in order, de-duplicated. */
export function findLeagueNames(text: string): string[] {
  return [...new Set(text.match(LEAGUE_RE) ?? [])];
}

/** Every reader-visible string on a page, labelled by where it appears. */
function visibleText(page: PageConfig): [field: string, text: string][] {
  const out: [string, string][] = [];
  const add = (field: string, text: unknown) => {
    if (typeof text === 'string' && text) out.push([field, text]);
  };

  if ('title' in page) add('title', page.title);
  if ('description' in page) add('description', page.description);
  if ('content' in page) add('content', page.content);
  if ('clueStyle' in page) add('clue style', page.clueStyle);
  if ('actionContent' in page) add('action note', page.actionContent?.content);
  if (page.type === 'list') page.items.forEach(it => add('clue', String(it.clue)));
  if (page.type === 'matchup') {
    page.items.forEach(it => { add('matchup label', it.context); add('matchup center text', it.centerText); });
  }
  return out;
}

/** Logs a warning per field that names a league; returns the number of warnings. */
export function lintLeagueNames(pages: PageConfig[], bookId: string): number {
  let warnings = 0;
  pages.forEach((page, i) => {
    for (const [field, text] of visibleText(page)) {
      const found = findLeagueNames(text);
      if (found.length === 0) continue;
      console.warn(`  🚫  [${bookId}] Page ${i + 1} ${field} names a league (${found.join(', ')}): "${text}"`);
      warnings++;
    }
  });
  return warnings;
}
