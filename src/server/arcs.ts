import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { arcRoles, arcs } from "@/db/schema";
import type { Arc, ArcRole, ArcStatus, Involvement } from "@/lib/model";
import type { ArcCreate, ArcRoleUpdate, ArcUpdate } from "@/lib/validators";

import { iso, touchGame } from "./games";
import { HttpError, actorName, notFound } from "./http";
import { checkInGame, gameOf } from "./refs";

function toArc(row: typeof arcs.$inferSelect): Arc {
  const { createdAt: _createdAt, ...rest } = row;
  return { ...rest, status: row.status as ArcStatus, updatedAt: iso(row.updatedAt) };
}

export async function listArcs(gameId: number): Promise<Arc[]> {
  const rows = await db.select().from(arcs).where(eq(arcs.gameId, gameId)).orderBy(asc(arcs.sortIndex), asc(arcs.id));
  return rows.map(toArc);
}

/** Locks a game's row, then its arcs in id order: the order every arc transaction takes them in. */
async function lockArcs(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], gameId: number) {
  const game = await tx.execute(sql`select id from games where id = ${gameId} for update`);
  if (game.rows.length === 0) throw notFound("That game");
  await tx.execute(sql`select id from arcs where game_id = ${gameId} order by id for update`);
}

export async function createArc(gameId: number, input: ArcCreate): Promise<Arc> {
  const { after, ...fields } = input;
  const row = await db.transaction(async (tx) => {
    await lockArcs(tx, gameId);
    const order = await tx
      .select({ id: arcs.id })
      .from(arcs)
      .where(eq(arcs.gameId, gameId))
      .orderBy(asc(arcs.sortIndex), asc(arcs.id));
    const index = after ? order.findIndex((arc) => arc.id === after) + 1 : order.length;
    if (after && index === 0) throw new HttpError(400, "That arc isn't in this game.");
    const [created] = await tx
      .insert(arcs)
      .values({ ...fields, gameId, sortIndex: index, updatedBy: actorName() })
      .returning();
    // Make room: everything from the new arc's place on moves down one.
    const ids = order.map((arc) => arc.id);
    ids.splice(index, 0, created.id);
    await writeOrder(tx, ids);
    return { ...created, sortIndex: index };
  });
  await touchGame(gameId);
  return toArc(row);
}

async function writeOrder(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], ids: number[]) {
  if (ids.length === 0) return;
  const values = sql.join(
    ids.map((id, index) => sql`(${id}::int, ${index}::int)`),
    sql`, `,
  );
  await tx.execute(sql`update arcs set sort_index = v.position from (values ${values}) as v(id, position) where arcs.id = v.id`);
}

export async function updateArc(id: number, patch: ArcUpdate): Promise<Arc> {
  const [row] = await db
    .update(arcs)
    .set({ ...patch, updatedAt: new Date(), updatedBy: actorName() })
    .where(eq(arcs.id, id))
    .returning();
  if (!row) throw notFound("That arc");
  await touchGame(row.gameId);
  return toArc(row);
}

export async function reorderArcs(gameId: number, ids: number[]): Promise<void> {
  await db.transaction(async (tx) => {
    await lockArcs(tx, gameId);
    const current = await tx.select({ id: arcs.id }).from(arcs).where(eq(arcs.gameId, gameId));
    const known = new Set(current.map((arc) => arc.id));
    if (ids.length !== known.size || !ids.every((id) => known.has(id)) || new Set(ids).size !== ids.length) {
      throw new HttpError(409, "The arcs changed while you were moving them. Reload and try again.");
    }
    await writeOrder(tx, ids);
  });
  await touchGame(gameId);
}

export async function deleteArc(id: number): Promise<void> {
  const [row] = await db.delete(arcs).where(eq(arcs.id, id)).returning({ gameId: arcs.gameId });
  if (!row) throw notFound("That arc");
  await touchGame(row.gameId);
}

// ─── Each character's part in an arc ──────────────────────────────────────────────────────

function toRole(row: typeof arcRoles.$inferSelect): ArcRole {
  return { ...row, involvement: row.involvement as Involvement, updatedAt: iso(row.updatedAt) };
}

export async function listArcRoles(gameId: number): Promise<ArcRole[]> {
  const rows = await db
    .select(arcRolesColumns)
    .from(arcRoles)
    .innerJoin(arcs, eq(arcs.id, arcRoles.arcId))
    .where(eq(arcs.gameId, gameId));
  return rows.map(toRole);
}

const arcRolesColumns = {
  arcId: arcRoles.arcId,
  characterId: arcRoles.characterId,
  role: arcRoles.role,
  involvement: arcRoles.involvement,
  summary: arcRoles.summary,
  outcome: arcRoles.outcome,
  updatedAt: arcRoles.updatedAt,
  updatedBy: arcRoles.updatedBy,
};

/** Saves the fields sent, putting the character in the arc if they weren't yet. */
export async function upsertArcRole(arcId: number, characterId: number, patch: ArcRoleUpdate): Promise<ArcRole> {
  const gameId = await gameOf("arcs", arcId);
  if (gameId === null) throw notFound("That arc");
  await checkInGame("characters", [characterId], gameId);
  const set = { ...patch, updatedAt: new Date(), updatedBy: actorName() };
  const [row] = await db
    .insert(arcRoles)
    .values({ arcId, characterId, ...set })
    .onConflictDoUpdate({ target: [arcRoles.arcId, arcRoles.characterId], set })
    .returning();
  await touchGame(gameId);
  return toRole(row);
}

export async function deleteArcRole(arcId: number, characterId: number): Promise<void> {
  const gameId = await gameOf("arcs", arcId);
  if (gameId === null) throw notFound("That arc");
  const deleted = await db
    .delete(arcRoles)
    .where(and(eq(arcRoles.arcId, arcId), eq(arcRoles.characterId, characterId)))
    .returning({ arcId: arcRoles.arcId });
  if (deleted.length === 0) throw notFound("That character's part in the arc");
  await touchGame(gameId);
}
