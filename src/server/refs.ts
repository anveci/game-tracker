import "server-only";

import { sql } from "drizzle-orm";

import { db } from "@/db";

import { HttpError } from "./http";

type Table = "arcs" | "characters" | "quests" | "maps";

const NAMES: Record<Table, string> = { arcs: "arc", characters: "character", quests: "quest", maps: "map" };

/**
 * Checks that the records a save points at belong to the same game. Ids from other games would
 * otherwise link across games, since foreign keys only check that the row exists.
 */
export async function checkInGame(table: Table, ids: (number | null | undefined)[], gameId: number): Promise<void> {
  const wanted = [...new Set(ids.filter((id): id is number => typeof id === "number"))];
  if (wanted.length === 0) return;
  const result = await db.execute<{ count: number }>(
    sql`select count(*)::int as count from ${sql.identifier(table)} where game_id = ${gameId} and id in ${sql`(${sql.join(
      wanted.map((id) => sql`${id}`),
      sql`, `,
    )})`}`,
  );
  if (result.rows[0]?.count !== wanted.length) {
    throw new HttpError(400, `That ${NAMES[table]} isn't in this game (someone may have just deleted it).`);
  }
}

/** The game a record belongs to, or null when it's gone. */
export async function gameOf(table: Table | "relationships" | "voice_lines" | "whiteboards", id: number): Promise<number | null> {
  const result = await db.execute<{ game_id: number }>(sql`select game_id from ${sql.identifier(table)} where id = ${id}`);
  return result.rows[0]?.game_id ?? null;
}
