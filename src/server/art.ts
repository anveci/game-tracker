import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { artSnapshots as table } from "@/db/schema";
import { artProject, type Snapshot } from "@/lib/art";
import { actorName, notFound } from "./http";
import { requireGame, touchGame } from "./games";

export async function snapshots(gameId: number): Promise<Snapshot[]> {
  const rows = await db.select({ id: table.id, name: table.name, author: table.author, createdAt: table.createdAt })
    .from(table).where(eq(table.gameId, gameId)).orderBy(desc(table.id));
  return rows.map(row => ({ ...row, createdAt: row.createdAt.toISOString() }));
}

export async function saveSnapshot(gameId: number, data: unknown) {
  const project = artProject.parse(data);
  await requireGame(gameId);
  const [row] = await db.insert(table).values({
    gameId, name: project.name.trim() || "Untitled", project, author: actorName(),
  }).returning({ id: table.id });
  await touchGame(gameId);
  return row;
}

export async function getSnapshot(gameId: number, id: number) {
  const [row] = await db.select({ project: table.project }).from(table)
    .where(and(eq(table.gameId, gameId), eq(table.id, id)));
  if (!row) throw notFound("That drawing");
  return row.project;
}
