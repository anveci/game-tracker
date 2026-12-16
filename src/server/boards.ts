import "server-only";

import { loadImage, storeImage, trashImage } from "./drive";

import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import { db } from "@/db";
import { whiteboardElements, whiteboardFiles, whiteboards } from "@/db/schema";
import type { BoardElement, BoardFile, BoardSummary } from "@/lib/model";

import { iso, touchGame } from "./games";
import { HttpError, actorName, notFound } from "./http";
import { checkImage } from "./images";

export async function listBoards(gameId: number): Promise<BoardSummary[]> {
  const rows = await db
    .select({
      id: whiteboards.id,
      gameId: whiteboards.gameId,
      name: whiteboards.name,
      updatedAt: whiteboards.updatedAt,
      updatedBy: whiteboards.updatedBy,
      background: whiteboards.background,
      elementCount: sql<number>`(select count(*) from whiteboard_elements e where e.board_id = whiteboards.id and coalesce((e.data->>'isDeleted')::boolean, false) = false)::int`,
      docCount: sql<number>`(select count(*) from board_docs d where d.board_id = whiteboards.id)::int`,
    })
    .from(whiteboards)
    .where(eq(whiteboards.gameId, gameId))
    .orderBy(desc(whiteboards.updatedAt), desc(whiteboards.id));
  return rows.map((row) => ({ ...row, updatedAt: iso(row.updatedAt) }));
}

type BoardRow = typeof whiteboards.$inferSelect;

const summary = (row: BoardRow): BoardSummary => ({
  id: row.id,
  gameId: row.gameId,
  name: row.name,
  updatedAt: iso(row.updatedAt),
  updatedBy: row.updatedBy,
  elementCount: 0,
  background: row.background,
  docCount: 0,
});

export async function getBoard(id: number): Promise<BoardSummary | null> {
  const [row] = await db.select().from(whiteboards).where(eq(whiteboards.id, id));
  return row ? summary(row) : null;
}

export async function createBoard(gameId: number, name: string): Promise<BoardSummary> {
  const [row] = await db.insert(whiteboards).values({ gameId, name, updatedBy: actorName() }).returning();
  await touchGame(gameId);
  return summary(row);
}

/** Renames a board and/or sets its canvas colour. */
export async function updateBoard(id: number, change: { name?: string; background?: string }): Promise<BoardSummary> {
  const [row] = await db
    .update(whiteboards)
    .set({ ...change, updatedAt: new Date(), updatedBy: actorName() })
    .where(eq(whiteboards.id, id))
    .returning();
  if (!row) throw notFound("That whiteboard");
  await touchGame(row.gameId);
  return summary(row);
}

export async function deleteBoard(id: number): Promise<void> {
  const [row] = await db.delete(whiteboards).where(eq(whiteboards.id, id)).returning({ gameId: whiteboards.gameId });
  if (!row) throw notFound("That whiteboard");
  await touchGame(row.gameId);
}

/** Every element of a board, deleted ones included (they stop late saves bringing them back). */
export async function listElements(boardId: number): Promise<BoardElement[]> {
  const rows = await db
    .select({ data: whiteboardElements.data })
    .from(whiteboardElements)
    .where(eq(whiteboardElements.boardId, boardId));
  // Fractional indices order the scene; they compare as plain strings.
  return rows
    .map((row) => row.data as BoardElement)
    .sort((a, b) => {
      const left = String(a.index ?? "");
      const right = String(b.index ?? "");
      return left < right ? -1 : left > right ? 1 : 0;
    });
}

/**
 * Merges elements into a board the way Excalidraw reconciles: each replaces what's stored only if
 * its version is higher, or equal with a lower `versionNonce`. So saves can arrive late, twice or
 * from several people at once and the board still ends up as every browser has it.
 */
export async function saveElements(boardId: number, elements: BoardElement[]): Promise<void> {
  if (elements.length === 0) return;
  const [board] = await db.select({ gameId: whiteboards.gameId }).from(whiteboards).where(eq(whiteboards.id, boardId));
  if (!board) throw notFound("That whiteboard");
  // One row per element: the last of several copies in the same save wins the tie-break below anyway.
  const unique = [...new Map(elements.map((element) => [element.id, element])).values()];
  await db
    .insert(whiteboardElements)
    .values(
      unique.map((element) => ({
        boardId,
        elementId: element.id,
        version: element.version,
        versionNonce: element.versionNonce,
        data: element,
      })),
    )
    .onConflictDoUpdate({
      target: [whiteboardElements.boardId, whiteboardElements.elementId],
      set: {
        version: sql`excluded.version`,
        versionNonce: sql`excluded.version_nonce`,
        data: sql`excluded.data`,
        updatedAt: sql`now()`,
      },
      setWhere: sql`excluded.version > ${whiteboardElements.version} or (excluded.version = ${whiteboardElements.version} and excluded.version_nonce < ${whiteboardElements.versionNonce})`,
    });
  await db.execute(sql`update whiteboards set updated_at = now(), updated_by = ${actorName()} where id = ${boardId}`);
}

const DATA_URL = /^data:([a-z]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=]+)$/;

export async function saveFile(boardId: number, file: { id: string; dataURL: string }): Promise<void> {
  const match = DATA_URL.exec(file.dataURL);
  if (!match) throw new HttpError(400, "The image must be a base64 data URL.");
  const image = checkImage(Buffer.from(match[2], "base64"));
  const [board] = await db.select({ id: whiteboards.id }).from(whiteboards).where(eq(whiteboards.id, boardId));
  if (!board) throw notFound("That whiteboard");
  // Ids are content hashes, so a file never changes once stored.
  const [existing] = await db.select({ id: whiteboardFiles.fileId }).from(whiteboardFiles)
    .where(and(eq(whiteboardFiles.boardId, boardId), eq(whiteboardFiles.fileId, file.id)));
  if (existing) return;
  const stored = await storeImage(image);
  const inserted = await db
    .insert(whiteboardFiles)
    .values({ boardId, fileId: file.id, mimeType: image.type, ...stored })
    .onConflictDoNothing().returning({ id: whiteboardFiles.fileId });
  if (!inserted.length) await trashImage(stored.driveId);
}

export async function listFiles(boardId: number, ids: string[]): Promise<BoardFile[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select()
    .from(whiteboardFiles)
    .where(and(eq(whiteboardFiles.boardId, boardId), inArray(whiteboardFiles.fileId, ids)))
    .orderBy(asc(whiteboardFiles.createdAt));
  const files: BoardFile[] = [];
  for (let i = 0; i < rows.length; i += 5) {
    files.push(...await Promise.all(rows.slice(i, i + 5).map(async (row) => {
      const bytes = await loadImage(row.data, row.driveId, row.mimeType);
      return {
        id: row.fileId,
        mimeType: row.mimeType,
        dataURL: `data:${row.mimeType};base64,${bytes.toString("base64")}`,
        created: row.createdAt.getTime(),
      };
    })));
  }
  return files;
}
