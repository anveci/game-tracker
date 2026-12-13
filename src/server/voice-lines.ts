import "server-only";

import { asc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { voiceLines } from "@/db/schema";
import type { LineKind, VoiceLine } from "@/lib/model";
import type { VoiceLineCreate, VoiceLineUpdate } from "@/lib/validators";

import { iso, touchGame } from "./games";
import { actorName, notFound } from "./http";
import { checkInGame, gameOf } from "./refs";

function toLine(row: typeof voiceLines.$inferSelect): VoiceLine {
  const { createdAt: _createdAt, ...rest } = row;
  return { ...rest, kind: row.kind as LineKind, updatedAt: iso(row.updatedAt) };
}

export async function listVoiceLines(gameId: number): Promise<VoiceLine[]> {
  const rows = await db
    .select()
    .from(voiceLines)
    .where(eq(voiceLines.gameId, gameId))
    .orderBy(asc(voiceLines.sortIndex), asc(voiceLines.id));
  return rows.map(toLine);
}

export async function createVoiceLine(gameId: number, input: VoiceLineCreate): Promise<VoiceLine> {
  await Promise.all([
    checkInGame("characters", [input.characterId], gameId),
    checkInGame("arcs", [input.arcId], gameId),
    checkInGame("quests", [input.questId], gameId),
  ]);
  const [row] = await db
    .insert(voiceLines)
    .values({
      ...input,
      gameId,
      updatedBy: actorName(),
      sortIndex: sql`coalesce((select max(sort_index) + 1 from voice_lines where character_id = ${input.characterId}), 0)`,
    })
    .returning();
  await touchGame(gameId);
  return toLine(row);
}

export async function updateVoiceLine(id: number, patch: VoiceLineUpdate): Promise<VoiceLine> {
  const gameId = await gameOf("voice_lines", id);
  if (gameId === null) throw notFound("That line");
  await Promise.all([checkInGame("arcs", [patch.arcId], gameId), checkInGame("quests", [patch.questId], gameId)]);
  const [row] = await db
    .update(voiceLines)
    .set({ ...patch, updatedAt: new Date(), updatedBy: actorName() })
    .where(eq(voiceLines.id, id))
    .returning();
  if (!row) throw notFound("That line");
  await touchGame(gameId);
  return toLine(row);
}

export async function deleteVoiceLine(id: number): Promise<void> {
  const [row] = await db.delete(voiceLines).where(eq(voiceLines.id, id)).returning({ gameId: voiceLines.gameId });
  if (!row) throw notFound("That line");
  await touchGame(row.gameId);
}
