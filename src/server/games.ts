import "server-only";

import { desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { games } from "@/db/schema";
import type { Game, GameSummary } from "@/lib/model";
import type { GameCreate, GameUpdate } from "@/lib/validators";

import { actorName, notFound } from "./http";

export const iso = (date: Date) => date.toISOString();

/*
 * Locking rule: transactions lock top-down only (game, then its arcs, characters and quests, several
 * of a kind in ascending id order). Single-record edits are single-row statements, and `updated_at`
 * touches on the game run after commit, so autosaves from several people can't deadlock.
 */

/** Bumps a game's `updated_at` and `updated_by`. Call after committing. */
export async function touchGame(gameId: number): Promise<void> {
  await db.execute(sql`update games set updated_at = now(), updated_by = ${actorName()} where id = ${gameId}`);
}

// Outer references in correlated subqueries are written as text: Drizzle leaves interpolated columns
// unqualified in single-table selects, which would bind them to the subquery's own tables.
const arcCount = sql<number>`(select count(*) from arcs a where a.game_id = games.id)::int`;
const questCount = sql<number>`(select count(*) from quests q where q.game_id = games.id)::int`;
const characterCount = sql<number>`(select count(*) from characters c where c.game_id = games.id)::int`;
const mapCount = sql<number>`(select count(*) from maps m where m.game_id = games.id)::int`;
const boardCount = sql<number>`(select count(*) from whiteboards w where w.game_id = games.id)::int`;
const designCount = sql<number>`(select count(*) from designs d where d.game_id = games.id)::int`;

const summaryColumns = {
  id: games.id,
  title: games.title,
  description: games.description,
  genre: games.genre,
  updatedAt: games.updatedAt,
  updatedBy: games.updatedBy,
  arcCount,
  questCount,
  characterCount,
};

export async function listGames(): Promise<GameSummary[]> {
  const rows = await db.select(summaryColumns).from(games).orderBy(desc(games.updatedAt), desc(games.id));
  return rows.map((row) => ({ ...row, updatedAt: iso(row.updatedAt) }));
}

export async function getGame(id: number): Promise<Game | null> {
  const [row] = await db
    .select({ ...summaryColumns, createdAt: games.createdAt, mapCount, boardCount, designCount })
    .from(games)
    .where(eq(games.id, id));
  if (!row) return null;
  return { ...row, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt) };
}

export async function requireGame(id: number): Promise<Game> {
  const game = await getGame(id);
  if (!game) throw notFound("That game");
  return game;
}

export async function createGame(input: GameCreate): Promise<{ id: number }> {
  const [game] = await db
    .insert(games)
    .values({ ...input, updatedBy: actorName() })
    .returning({ id: games.id });
  return game;
}

export async function updateGame(id: number, patch: GameUpdate): Promise<Game> {
  const [updated] = await db
    .update(games)
    .set({ ...patch, updatedAt: new Date(), updatedBy: actorName() })
    .where(eq(games.id, id))
    .returning({ id: games.id });
  if (!updated) throw notFound("That game");
  return requireGame(id);
}

export async function deleteGame(id: number): Promise<void> {
  const deleted = await db.delete(games).where(eq(games.id, id)).returning({ id: games.id });
  if (deleted.length === 0) throw notFound("That game");
}
