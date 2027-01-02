/**
 * Parses the "Representation" block of a WGA writer-directory profile into its
 * entries — agency, personal manager, attorney and the like. The block sits
 * between the "Representation" heading and the next section:
 *
 *   Representation
 *   Agency
 *   <TAB>WME Entertainment
 *   Blake Fronstin
 *   <TAB>9601 Wilshire Blvd Fl 3
 *   Beverly Hills, CA, 90210-5219
 *   <TAB>
 *   (310)285-9000
 */

export interface ParsedRepresentation {
  /** As shown on the page, e.g. "Agency", "Personal Manager". */
  label: string;
  company: string | null;
  name: string | null;
  address: string | null;
  phone: string | null;
}

const REP_LABELS = new Set(['agency', 'personal manager', 'manager', 'attorney', 'business manager', 'publicist', 'lawyer', 'law firm']);
/** City, state and ZIP line, e.g. "Beverly Hills, CA, 90210-5219". */
const CITY_LINE_RE = /,\s*[A-Z]{2},?\s*\d{5}(-\d{4})?$/;
const PHONE_RE = /^\(?\d{3}\)?[-. ]?\d{3}[-. ]\d{4}$/;
/** A section heading on the profile page, e.g. "Television Series Writing Credits". */
const HEADING_RE = /^(Representation|Television Series|Feature Writing|TV Movies|The information contained)/;

export function parseWgaRepresentation(text: string): ParsedRepresentation[] {
  const lines = text.split('\n').map((l) => l.replace(/\r$/, ''));
  const start = lines.findIndex((l) => l.trim() === 'Representation');
  if (start === -1) return [];

  const results: ParsedRepresentation[] = [];
  let i = start + 1;
  while (i < lines.length) {
    const label = lines[i]!.trim();
    if (HEADING_RE.test(label)) break;
    if (!label || !REP_LABELS.has(label.toLowerCase())) {
      i++;
      continue;
    }

    const entry: ParsedRepresentation = { label, company: null, name: null, address: null, phone: null };
    const addressLines: string[] = [];
    i++;
    // Company, name, address lines and phone, stopping at the next entry or section.
    while (i < lines.length) {
      const raw = lines[i]!;
      const line = raw.trim();
      if (HEADING_RE.test(line)) break;
      if (line && REP_LABELS.has(line.toLowerCase())) break;
      if (!line) {
        i++;
        continue;
      }
      if (PHONE_RE.test(line)) {
        entry.phone = line;
        i++;
        break;
      }
      if (raw.startsWith('\t') && entry.company === null) {
        entry.company = line;
      } else if (raw.startsWith('\t') || CITY_LINE_RE.test(line)) {
        // Indented street lines and the city line; some entries (e.g. CAA on
        // Akela Cooper's page) list no individual, so a tab line here is a street.
        addressLines.push(line);
      } else if (entry.name === null) {
        entry.name = line;
      } else {
        addressLines.push(line);
      }
      i++;
    }
    if (addressLines.length) entry.address = addressLines.join(', ');
    results.push(entry);
  }
  return results;
}
