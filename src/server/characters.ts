import "server-only";

import { loadImage, storeImage, trashImage } from "./drive";

import { asc, eq, getTableColumns, sql } from "drizzle-orm";

import { db } from "@/db";
import { characters } from "@/db/schema";
import type { Character, CharacterBrief, CharacterRole } from "@/lib/model";
import type { CharacterCreate, CharacterUpdate } from "@/lib/validators";

import { touchGame } from "./games";
import { actorName, notFound } from "./http";
import type { StoredImage } from "./images";
import { iso } from "./games";
import { checkInGame, gameOf } from "./refs";

// Everything except the portrait's bytes, which only the image endpoint reads.
const { portrait: _portrait, portraitDriveId: _driveId, portraitType: _portraitType, ...characterColumns } = getTableColumns(characters);

type CharacterRow = Omit<typeof characters.$inferSelect, "portraitDriveId" | "portrait" | "portraitType">;

function toCharacter(row: CharacterRow): Character {
  return { ...row, role: row.role as CharacterRole, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
}

export async function listCharacters(gameId: number): Promise<Character[]> {
  const rows = await db
    .select(characterColumns)
    .from(characters)
    .where(eq(characters.gameId, gameId))
    .orderBy(asc(characters.name), asc(characters.id));
  return rows.map(toCharacter);
}

export async function listCharacterBriefs(gameId: number): Promise<CharacterBrief[]> {
  const rows = await db
    .select({
      id: characters.id,
      name: characters.name,
      role: characters.role,
      portraitVersion: characters.portraitVersion,
      playable: characters.playable,
    })
    .from(characters)
    .where(eq(characters.gameId, gameId))
    .orderBy(asc(characters.name), asc(characters.id));
  return rows.map((row) => ({ ...row, role: row.role as CharacterRole }));
}

export async function getCharacter(id: number): Promise<Character | null> {
  const [row] = await db.select(characterColumns).from(characters).where(eq(characters.id, id));
  return row ? toCharacter(row) : null;
}

export async function createCharacter(gameId: number, input: CharacterCreate): Promise<Character> {
  await checkInGame("arcs", [input.lastEventArcId], gameId);
  const [row] = await db
    .insert(characters)
    .values({ ...input, gameId, updatedBy: actorName() })
    .returning(characterColumns);
  await touchGame(gameId);
  return toCharacter(row);
}

/** A single-row update of the fields sent. Fields nobody sent keep whatever others saved. */
export async function updateCharacter(id: number, patch: CharacterUpdate): Promise<Character> {
  const gameId = await gameOf("characters", id);
  if (gameId === null) throw notFound("That character");
  await checkInGame("arcs", [patch.lastEventArcId], gameId);
  const [row] = await db
    .update(characters)
    .set({ ...patch, updatedAt: new Date(), updatedBy: actorName() })
    .where(eq(characters.id, id))
    .returning(characterColumns);
  if (!row) throw notFound("That character");
  await touchGame(gameId);
  return toCharacter(row);
}

export async function deleteCharacter(id: number): Promise<void> {
  const deleted = await db.delete(characters).where(eq(characters.id, id)).returning({ gameId: characters.gameId, driveId: characters.portraitDriveId });
  if (deleted.length === 0) throw notFound("That character");
  await trashImage(deleted[0].driveId);
  await touchGame(deleted[0].gameId);
}

export async function getPortrait(id: number): Promise<StoredImage | null> {
  const [row] = await db
    .select({ data: characters.portrait, driveId: characters.portraitDriveId, type: characters.portraitType })
    .from(characters)
    .where(eq(characters.id, id));
  if (!row) throw notFound("That character");
  return row.type ? { data: await loadImage(row.data, row.driveId, row.type), type: row.type } : null;
}

export async function setPortrait(id: number, image: StoredImage | null): Promise<Character> {
  if (await gameOf("characters", id) === null) throw notFound("That character");
  const stored = image ? await storeImage(image) : null;
  const result = await db.transaction(async (tx) => {
    const [old] = await tx.select({ driveId: characters.portraitDriveId })
      .from(characters).where(eq(characters.id, id)).for("update");
    if (!old) throw notFound("That character");
    const [row] = await tx.update(characters).set({
      portrait: stored?.data ?? null,
      portraitDriveId: stored?.driveId ?? null,
      portraitType: image?.type ?? null,
      portraitVersion: image ? sql`${characters.portraitVersion} + 1` : 0,
      updatedAt: new Date(),
      updatedBy: actorName(),
    }).where(eq(characters.id, id)).returning(characterColumns);
    return { row, old };
  });
  await trashImage(result.old.driveId);
  return toCharacter(result.row);
}
