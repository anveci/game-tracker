/**
 * A doc's content as stored: a Yjs document whose "default" XML fragment is what Tiptap's Collaboration
 * extension edits (nodes named as Tiptap's: heading with a level, paragraph, …). Pure and client-safe;
 * the server uses it to make new docs and merge editors' updates.
 */

import * as Y from "yjs";

/** The XML fragment Tiptap's Collaboration extension edits (its `field` option). */
const FRAGMENT = "default";
const EXCERPT_LENGTH = 240;

/** A new doc: the title as a first-level heading, then an empty paragraph to write in. */
export function initialContent(title: string): Uint8Array {
  const doc = new Y.Doc();
  const heading = new Y.XmlElement("heading");
  heading.setAttribute("level", 1 as unknown as string);
  heading.insert(0, [new Y.XmlText(title)]);
  doc.getXmlFragment(FRAGMENT).insert(0, [heading, new Y.XmlElement("paragraph")]);
  return Y.encodeStateAsUpdate(doc);
}

/** Text of each block, in order. */
function blocks(parent: Y.XmlFragment | Y.XmlElement, out: string[]) {
  let line = "";
  for (const child of parent.toArray()) {
    if (child instanceof Y.XmlText) {
      for (const op of child.toDelta() as { insert?: unknown }[]) if (typeof op.insert === "string") line += op.insert;
    } else if (child instanceof Y.XmlElement) {
      blocks(child, out);
    }
  }
  if (line.trim()) out.push(line.trim());
}

/** The start of a doc's text, without the heading that repeats its title. */
export function excerptOf(doc: Y.Doc, title: string): string {
  const lines: string[] = [];
  blocks(doc.getXmlFragment(FRAGMENT), lines);
  if (lines[0]?.toLowerCase() === title.trim().toLowerCase()) lines.shift();
  const text = lines.join(" · ").replace(/\s+/g, " ").trim();
  return text.length > EXCERPT_LENGTH ? `${text.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…` : text;
}

/** Merges an update into a stored state; throws if the update isn't valid Yjs. */
export function mergeUpdate(state: Uint8Array, update: Uint8Array, title: string): { content: Uint8Array; excerpt: string } {
  const doc = new Y.Doc();
  Y.applyUpdate(doc, state);
  Y.applyUpdate(doc, update);
  return { content: Y.encodeStateAsUpdate(doc), excerpt: excerptOf(doc, title) };
}
