import "server-only";

import { desc, eq } from "drizzle-orm";

import { db } from "@/db";
import { boardDocs, whiteboards } from "@/db/schema";
import { initialContent, mergeUpdate } from "@/lib/doc-content";
import type { DocData, DocSummary } from "@/lib/model";

import { iso, touchGame } from "./games";
import { HttpError, actorName, notFound } from "./http";

/*
 * Docs made from whiteboards. The content is a Yjs document: editors in the browser change their own
 * copy and send the updates both to each other (Realtime channel doc:<id>) and here, where they're merged
 * into the stored state. Merging is order-free, so saves may arrive late, twice or interleaved.
 */

type DocRow = typeof boardDocs.$inferSelect;

const summary = (row: Omit<DocRow, "content" | "createdAt">): DocSummary => ({
  id: row.id,
  gameId: row.gameId,
  boardId: row.boardId,
  elementId: row.elementId,
  anchorText: row.anchorText,
  anchorOccurrence: row.anchorOccurrence,
  title: row.title,
  excerpt: row.excerpt,
  createdBy: row.createdBy,
  updatedAt: iso(row.updatedAt),
  updatedBy: row.updatedBy,
});

const summaryColumns = {
  id: boardDocs.id,
  gameId: boardDocs.gameId,
  boardId: boardDocs.boardId,
  elementId: boardDocs.elementId,
  anchorText: boardDocs.anchorText,
  anchorOccurrence: boardDocs.anchorOccurrence,
  title: boardDocs.title,
  excerpt: boardDocs.excerpt,
  createdBy: boardDocs.createdBy,
  updatedAt: boardDocs.updatedAt,
  updatedBy: boardDocs.updatedBy,
};

/** A board's docs, most recently edited first. */
export async function listBoardDocs(boardId: number): Promise<DocSummary[]> {
  const rows = await db.select(summaryColumns).from(boardDocs).where(eq(boardDocs.boardId, boardId)).orderBy(desc(boardDocs.updatedAt));
  return rows.map(summary);
}

export async function getDoc(id: number): Promise<DocData | null> {
  const [row] = await db
    .select({ ...summaryColumns, content: boardDocs.content, boardName: whiteboards.name })
    .from(boardDocs)
    .innerJoin(whiteboards, eq(whiteboards.id, boardDocs.boardId))
    .where(eq(boardDocs.id, id));
  if (!row) return null;
  return { ...summary(row), boardName: row.boardName, state: row.content.toString("base64") };
}

/** The stored Yjs state, base64, for an editor catching up. */
export async function getDocState(id: number): Promise<string> {
  const [row] = await db.select({ content: boardDocs.content }).from(boardDocs).where(eq(boardDocs.id, id));
  if (!row) throw notFound("That doc");
  return row.content.toString("base64");
}

export async function createDoc(
  boardId: number,
  input: { title: string; elementId?: string | null; anchor?: { text: string; occurrence: number } | null },
): Promise<DocSummary> {
  const [board] = await db.select({ gameId: whiteboards.gameId }).from(whiteboards).where(eq(whiteboards.id, boardId));
  if (!board) throw notFound("That whiteboard");
  const actor = actorName();
  const [row] = await db
    .insert(boardDocs)
    .values({
      gameId: board.gameId,
      boardId,
      elementId: input.elementId ?? null,
      anchorText: input.elementId && input.anchor ? input.anchor.text : null,
      anchorOccurrence: input.elementId && input.anchor ? input.anchor.occurrence : 0,
      title: input.title,
      content: Buffer.from(initialContent(input.title)),
      createdBy: actor,
      updatedBy: actor,
    })
    .returning(summaryColumns);
  await touchGame(board.gameId);
  return summary(row);
}

export async function renameDoc(id: number, title: string): Promise<DocSummary> {
  const [row] = await db
    .update(boardDocs)
    .set({ title, updatedAt: new Date(), updatedBy: actorName() })
    .where(eq(boardDocs.id, id))
    .returning(summaryColumns);
  if (!row) throw notFound("That doc");
  await touchGame(row.gameId);
  return summary(row);
}

export async function deleteDoc(id: number): Promise<{ gameId: number; boardId: number }> {
  const [row] = await db
    .delete(boardDocs)
    .where(eq(boardDocs.id, id))
    .returning({ gameId: boardDocs.gameId, boardId: boardDocs.boardId });
  if (!row) throw notFound("That doc");
  await touchGame(row.gameId);
  return row;
}

/**
 * Merges an editor's changes (a Yjs update) into the stored doc. The row is locked meanwhile, so two
 * people's saves can't overwrite each other's merge.
 */
export async function saveDocUpdate(id: number, update: Uint8Array): Promise<void> {
  await db.transaction(async (tx) => {
    const [row] = await tx
      .select({ content: boardDocs.content, title: boardDocs.title })
      .from(boardDocs)
      .where(eq(boardDocs.id, id))
      .for("update");
    if (!row) throw notFound("That doc");
    let merged: { content: Uint8Array; excerpt: string };
    try {
      merged = mergeUpdate(row.content, update, row.title);
    } catch {
      throw new HttpError(400, "That isn't a valid doc update.");
    }
    const content = Buffer.from(merged.content);
    // Editors also resend what's already saved (catching up after a reconnect); nothing to write then.
    if (content.equals(row.content)) return;
    await tx
      .update(boardDocs)
      .set({ content, excerpt: merged.excerpt, updatedAt: new Date(), updatedBy: actorName() })
      .where(eq(boardDocs.id, id));
  });
}
