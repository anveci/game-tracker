/**
 * Linked words on whiteboard text: the highlighted words a doc was made from, and finding them again in
 * the element's text as the board lays it out (wrapped onto lines, where a space may have become a line
 * break). Pure and client-safe.
 */

/** Highlighted words in a text element, and which of their repeats they are. */
export type Highlight = { text: string; occurrence: number };

/** Doc titles (and so linked words) are cut to this length. */
const TITLE_LENGTH = 200;

export function cleanTitle(text: string): string {
  const title = text.replace(/\s+/g, " ").trim();
  return title.length > TITLE_LENGTH
    ? title.slice(0, TITLE_LENGTH).trimEnd()
    : title;
}

/** Matches `text` with any run of whitespace standing for any other (wrapping turns spaces into breaks). */
function wordsPattern(text: string): RegExp {
  const escaped = cleanTitle(text).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(escaped.replace(/ /g, "\\s+"), "g");
}

/**
 * The highlight in a text field's value between `start` and `end`: the words (trimmed, spaces collapsed)
 * and which repeat of them it is, counted the way `wordRanges` finds them again. Null for no words.
 */
export function highlightIn(
  value: string,
  start: number,
  end: number,
): Highlight | null {
  const raw = end > start ? value.slice(start, end) : "";
  const text = cleanTitle(raw);
  if (!text) return null;
  const from = start + (raw.length - raw.trimStart().length);
  const matches = [...value.matchAll(wordsPattern(text))];
  return {
    text,
    occurrence: Math.max(
      0,
      matches.findIndex((match) => match.index === from),
    ),
  };
}

/** Where linked words sit in a text element's (wrapped) text: per line, [start, end) within the line. */
export function wordRanges(
  text: string,
  anchor: string,
  occurrence: number,
): { line: number; start: number; end: number }[] {
  const full = text.replace(/\r\n?/g, "\n");
  if (!cleanTitle(anchor)) return [];
  const matches = [...full.matchAll(wordsPattern(anchor))];
  const match = matches[occurrence] ?? matches[0];
  if (!match || match.index === undefined) return [];
  const from = match.index;
  const to = from + match[0].length;
  const ranges: { line: number; start: number; end: number }[] = [];
  let offset = 0;
  full.split("\n").forEach((line, index) => {
    const start = Math.max(from, offset);
    const end = Math.min(to, offset + line.length);
    if (start < end)
      ranges.push({ line: index, start: start - offset, end: end - offset });
    offset += line.length + 1;
  });
  return ranges;
}
