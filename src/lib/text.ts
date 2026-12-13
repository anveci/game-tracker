/**
 * Counting and trimming prose. Shared by the editor (live counts) and the server (stored counts),
 * so both always agree.
 */

/** A word as writers count them: "don't" and "well-known" are one word each, numbers count. */
const WORD = /[\p{L}\p{N}][\p{L}\p{M}\p{N}]*(?:['’\-‐][\p{L}\p{M}\p{N}]+)*/gu;

export function countWords(text: string): number {
  let count = 0;
  for (const _match of text.matchAll(WORD)) count++;
  return count;
}

/** Minutes to read aloud-ish, at 250 words a minute. */
export function readingMinutes(words: number): number {
  return Math.max(1, Math.round(words / 250));
}

/** The start of a text on one line, for list previews. */
export function excerpt(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:!?-]+$/, "")}…`;
}

/** The first non-empty line, for things that have no title of their own. */
export function firstLine(text: string, max = 80): string {
  const line = text.split("\n").find((item) => item.trim()) ?? "";
  return excerpt(line, max);
}
