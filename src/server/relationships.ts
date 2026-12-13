import "server-only";

import { asc, eq } from "drizzle-orm";

import { db } from "@/db";
import { relationships } from "@/db/schema";
import type { Relationship, RelationshipKind } from "@/lib/model";
import type { RelationshipCreate, RelationshipUpdate } from "@/lib/validators";

import { iso, touchGame } from "./games";
import { HttpError, actorName, notFound, pgErrorCode } from "./http";
import { checkInGame } from "./refs";

function toRelationship(row: typeof relationships.$inferSelect): Relationship {
  const { createdAt: _createdAt, ...rest } = row;
  return { ...rest, kind: row.kind as RelationshipKind, updatedAt: iso(row.updatedAt) };
}

export async function listRelationships(gameId: number): Promise<Relationship[]> {
  const rows = await db.select().from(relationships).where(eq(relationships.gameId, gameId)).orderBy(asc(relationships.id));
  return rows.map(toRelationship);
}

export async function createRelationship(gameId: number, input: RelationshipCreate): Promise<Relationship> {
  if (input.fromId === input.toId) throw new HttpError(400, "A character can't have a relationship with themselves.");
  await checkInGame("characters", [input.fromId, input.toId], gameId);
  try {
    const [row] = await db
      .insert(relationships)
      .values({ ...input, gameId, updatedBy: actorName() })
      .returning();
    await touchGame(gameId);
    return toRelationship(row);
  } catch (error) {
    if (pgErrorCode(error) === "23505") throw new HttpError(409, "That relationship is already there.");
    throw error;
  }
}

export async function updateRelationship(id: number, patch: RelationshipUpdate): Promise<Relationship> {
  const [row] = await db
    .update(relationships)
    .set({ ...patch, updatedAt: new Date(), updatedBy: actorName() })
    .where(eq(relationships.id, id))
    .returning();
  if (!row) throw notFound("That relationship");
  await touchGame(row.gameId);
  return toRelationship(row);
}

export async function deleteRelationship(id: number): Promise<void> {
  const [row] = await db.delete(relationships).where(eq(relationships.id, id)).returning({ gameId: relationships.gameId });
  if (!row) throw notFound("That relationship");
  await touchGame(row.gameId);
}
