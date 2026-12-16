import "server-only";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { designs } from "@/db/schema";
import { loadImage, storeImage, trashImage } from "./drive";
import { requireGame, touchGame } from "./games";
import { HttpError, notFound } from "./http";
import type { StoredImage } from "./images";

const inGame = (gameId: number, id: number) => and(eq(designs.gameId, gameId), eq(designs.id, id));
type Status = typeof designs.$inferSelect.status;

export function listDesigns(gameId: number) {
  return db.select({ id: designs.id, name: designs.name, status: designs.status, mimeType: designs.mimeType })
    .from(designs).where(eq(designs.gameId, gameId)).orderBy(desc(designs.id));
}

export async function addDesign(gameId: number, name: string, status: Status, image: StoredImage, requireDrive = false) {
  await requireGame(gameId);
  const stored = await storeImage(image);
  if (requireDrive && !stored.driveId) throw new HttpError(503, "Connect Google Drive before exporting artwork.");
  const [row] = await db.insert(designs).values({ gameId, name, status, mimeType: image.type, ...stored })
    .returning({ id: designs.id }).catch(async (error) => {
      await trashImage(stored.driveId);
      throw error;
    });
  await touchGame(gameId);
  return { ...row, savedToDrive: Boolean(stored.driveId) };
}

export async function designImage(gameId: number, id: number) {
  const [row] = await db.select().from(designs).where(inGame(gameId, id));
  if (!row) throw notFound("That design");
  return { data: await loadImage(row.data, row.driveId, row.mimeType), type: row.mimeType };
}

export async function setDesignStatus(gameId: number, id: number, status: Status) {
  const [row] = await db.update(designs).set({ status }).where(inGame(gameId, id)).returning({ id: designs.id });
  if (!row) throw notFound("That design");
  await touchGame(gameId);
}

export async function deleteDesign(gameId: number, id: number) {
  const [row] = await db.delete(designs).where(inGame(gameId, id)).returning({ driveId: designs.driveId });
  if (!row) throw notFound("That design");
  await trashImage(row.driveId);
  await touchGame(gameId);
}
