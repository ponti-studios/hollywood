/**
 * Pure text parsers for WGA writer-directory profile pages.
 *
 * A single profile page can mix multiple layouts in different sections (e.g.
 * a "Television Series Writing Credits" summary section alongside a
 * "TV Movies, Specials & Pilots" table section on the same page). Every
 * parser below runs independently against the full page text and results
 * are merged — a parser only produces rows when its own trigger pattern
 * matches, so running all of them is safe.
 *
 * To support a new WGA profile layout: write a pure `(text, writerName) =>
 * ParsedWgaCredit[]` function below and add it to CREDIT_FORMAT_PARSERS.
 * Nothing else needs to change. No I/O, no Playwright — these take the
 * already-scraped `body.innerText()` string, so they're testable directly
 * against fixture text saved from real `raw_records` rows.
 */

export interface ParsedWgaCredit {
  title: string;
  category: string | null;
  role: string;
  count?: number;
}

type CreditFormatParser = (text: string, writerName?: string) => ParsedWgaCredit[];

const CREDIT_COUNT_RE = /^(\d+)\s+Credits?$/;
const TITLE_CATEGORY_RE = /^(.+?)\s*\(([^)]+)\)\s*$/;
const TABLE_ENTRY_START_RE = /^(.+?)\s*\(([^)]+)\)\t(\d{2}\/\d{2}\/\d{4})\t?$/;
const CREDIT_LINE_RE = /^([A-Za-z ]+?)\s*:\s*(?:\(not on-screen\))?\s*(.*)$/;
/** Credit-line labels that name writers, mapped to the role they record. */
const ROLE_BY_LABEL: Record<string, string> = {
  'written by': 'written',
  writers: 'written',
  'teleplay by': 'teleplay',
  'screenplay by': 'screenplay',
  'story by': 'story',
  'screen story by': 'story',
  'created by': 'created',
  'developed by': 'developed',
  'head writer': 'head_writer',
  'special material written by': 'special_material',
  'additional material by': 'additional_material',
  'additional literary material': 'additional_material',
};
const NON_TITLE_LINE_PREFIXES = [
  'Created by:',
  'Written by:',
  'Teleplay by:',
  'Story by:',
  'Developed by:',
];

/**
 * A project lists every writer on it, so keep only the roles whose names include
 * this writer's surname. Pages also credit people under other forms of their name;
 * if no line matches at all, keep every role rather than lose the project.
 */
function rolesFor(lines: { role: string; names: string }[], writerName?: string): string[] {
  const surname = writerName
    ?.replace(/\(.*?\)/g, '')
    .replace(/[,\s]+(Jr|Sr|II|III|IV)\.?\s*$/i, '')
    .trim()
    .split(/\s+/)
    .pop();
  let matching = lines;
  if (surname) {
    const escaped = surname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const pattern = new RegExp(`(^|[^\\p{L}])${escaped}($|[^\\p{L}])`, 'iu');
    const named = lines.filter((line) => pattern.test(line.names));
    if (named.length) matching = named;
  }
  return [...new Set(matching.map((line) => line.role))];
}

/**
 * Format 1 — "count summary" layout, e.g. under "Television Series Writing Credits":
 *   Title (Category)
 *   Created by: ...
 *   Genre
 *   N Credits
 */
export function parseSummaryFormatCredits(text: string): ParsedWgaCredit[] {
  const results: ParsedWgaCredit[] = [];
  let previousTitle: string | null = null;
  let previousCategory: string | null = null;

  for (const rawLine of text.split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;

    const countMatch = CREDIT_COUNT_RE.exec(line);
    if (countMatch && previousTitle) {
      results.push({
        title: previousTitle,
        category: previousCategory,
        role: 'writer',
        count: parseInt(countMatch[1]!, 10),
      });
      previousTitle = null;
      previousCategory = null;
      continue;
    }

    if (
      !NON_TITLE_LINE_PREFIXES.some((prefix) => line.startsWith(prefix)) &&
      !line.includes('Writers Guild') &&
      !line.includes('Jump To') &&
      line.includes('(')
    ) {
      const titleMatch = TITLE_CATEGORY_RE.exec(line);
      previousTitle = titleMatch ? titleMatch[1]!.trim() : line;
      previousCategory = titleMatch ? titleMatch[2]!.trim() : null;
    }
  }
  return results;
}

/**
 * Format 2 — "table" layout, e.g. under "TV Movies, Specials & Pilots":
 *   Title (Category)<TAB>MM/DD/YYYY<TAB>
 *   Teleplay by: ...
 *   Story by: ...
 *   <TAB>Genre
 *
 * One row per role the writer holds on the title — a title can carry more than
 * one (e.g. both a "Story by" and a "Teleplay by" credit on the same project).
 */
export function parseTableFormatCredits(text: string, writerName?: string): ParsedWgaCredit[] {
  const results: ParsedWgaCredit[] = [];
  let current: { title: string; category: string; lines: { role: string; names: string }[] } | null = null;

  const flush = () => {
    if (current) {
      for (const role of rolesFor(current.lines, writerName)) {
        results.push({ title: current.title, category: current.category, role });
      }
    }
    current = null;
  };

  for (const rawLine of text.split('\n')) {
    if (rawLine.startsWith('\t')) {
      flush();
      continue;
    }
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const startMatch = TABLE_ENTRY_START_RE.exec(rawLine);
    if (startMatch) {
      flush();
      current = { title: startMatch[1]!.trim(), category: startMatch[2]!.trim(), lines: [] };
      continue;
    }

    if (current) {
      const creditMatch = CREDIT_LINE_RE.exec(trimmed);
      const role = creditMatch && ROLE_BY_LABEL[creditMatch[1]!.toLowerCase()];
      if (creditMatch && role) current.lines.push({ role, names: creditMatch[2]! });
    }
  }
  flush();
  return results;
}

/**
 * Format 3 — film layout under "Feature Writing Credits": the title, then a block
 * of labels, then one value per label in the same order:
 *   Title
 *   Final Credits:
 *   Genre:
 *   Written by:
 *   MM/DD/YYYY
 *   Comedy
 *   Names
 *
 * Older films often have no genre value, leaving one value fewer than labels. If
 * the two still can't be paired, the film gets the plain "writer" role.
 */
export function parseFeatureFormatCredits(text: string, writerName?: string): ParsedWgaCredit[] {
  const results: ParsedWgaCredit[] = [];
  const lines = text.split('\n');

  for (let i = 1; i < lines.length; i++) {
    if (lines[i]!.trim() !== 'Final Credits:') continue;
    const title = lines[i - 1]!.trim();
    if (!title) continue;

    let next = i;
    const labels: string[] = [];
    for (; next < lines.length; next++) {
      const match = CREDIT_LINE_RE.exec(lines[next]!.trim());
      if (!match || match[2]) break;
      labels.push(match[1]!.toLowerCase());
    }
    const values: string[] = [];
    for (; next < lines.length && values.length < labels.length; next++) {
      const raw = lines[next]!;
      if (!raw.trim() || raw.startsWith('\t') || raw.startsWith('TV Movies')) break;
      if (lines[next + 1]?.trim() === 'Final Credits:') break;
      values.push(raw.trim());
    }

    const paired = values.length === labels.length - 1 ? labels.filter((label) => label !== 'genre') : labels;
    const credited =
      values.length === paired.length
        ? paired.flatMap((label, n) => (ROLE_BY_LABEL[label] ? [{ role: ROLE_BY_LABEL[label], names: values[n]! }] : []))
        : [];
    const roles = credited.length ? rolesFor(credited, writerName) : ['writer'];
    for (const role of roles) results.push({ title, category: 'Feature', role });
  }
  return results;
}

const CREDIT_FORMAT_PARSERS: readonly CreditFormatParser[] = [
  parseSummaryFormatCredits,
  parseTableFormatCredits,
  parseFeatureFormatCredits,
];

/** Runs every known format parser against the page text and merges results, deduped by (title, role). */
export function parseWgaProfileCredits(text: string, writerName?: string): ParsedWgaCredit[] {
  const results: ParsedWgaCredit[] = [];
  const seen = new Set<string>();
  for (const parser of CREDIT_FORMAT_PARSERS) {
    for (const credit of parser(text, writerName)) {
      const key = `${credit.title}::${credit.role}`;
      if (seen.has(key)) continue;
      seen.add(key);
      results.push(credit);
    }
  }
  return results;
}
