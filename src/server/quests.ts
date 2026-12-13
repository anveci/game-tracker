import "server-only";

import { asc, eq, inArray, sql } from "drizzle-orm";

import { db, type Tx } from "@/db";
import { questCast, questPrerequisites, quests } from "@/db/schema";
import type { Quest, QuestBrief, QuestCast, QuestKind, QuestStatus } from "@/lib/model";
import type { QuestCreate, QuestUpdate } from "@/lib/validators";

import { iso, touchGame } from "./games";
import { HttpError, actorName, notFound } from "./http";
import { checkInGame, gameOf } from "./refs";

type QuestRow = typeof quests.$inferSelect;

function toQuest(row: QuestRow, cast: QuestCast[], prerequisites: number[]): Quest {
  return {
    ...row,
    kind: row.kind as QuestKind,
    status: row.status as QuestStatus,
    cast,
    prerequisites,
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
  };
}

async function withLinks(rows: QuestRow[]): Promise<Quest[]> {
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const [cast, prerequisites] = await Promise.all([
    db.select().from(questCast).where(inArray(questCast.questId, ids)),
    db.select().from(questPrerequisites).where(inArray(questPrerequisites.questId, ids)),
  ]);
  return rows.map((row) =>
    toQuest(
      row,
      cast.filter((item) => item.questId === row.id).map(({ characterId, role }) => ({ characterId, role })),
      prerequisites.filter((item) => item.questId === row.id).map((item) => item.requiresId),
    ),
  );
}

export async function listQuests(gameId: number): Promise<Quest[]> {
  const rows = await db.select().from(quests).where(eq(quests.gameId, gameId)).orderBy(asc(quests.sortIndex), asc(quests.id));
  return withLinks(rows);
}

export async function listQuestBriefs(gameId: number): Promise<QuestBrief[]> {
  const rows = await db
    .select({ id: quests.id, title: quests.title, kind: quests.kind, status: quests.status, arcId: quests.arcId, giverId: quests.giverId })
    .from(quests)
    .where(eq(quests.gameId, gameId))
    .orderBy(asc(quests.sortIndex), asc(quests.id));
  return rows.map((row) => ({ ...row, kind: row.kind as QuestKind, status: row.status as QuestStatus }));
}

async function getQuest(id: number): Promise<Quest> {
  const rows = await db.select().from(quests).where(eq(quests.id, id));
  if (rows.length === 0) throw notFound("That quest");
  return (await withLinks(rows))[0];
}

async function checkLinks(gameId: number, input: QuestUpdate) {
  await Promise.all([
    checkInGame("arcs", [input.arcId], gameId),
    checkInGame("characters", [input.giverId, ...(input.cast ?? []).map((item) => item.characterId)], gameId),
    checkInGame("quests", input.prerequisites ?? [], gameId),
    checkInGame("maps", (input.places ?? []).map((place) => place.mapId), gameId),
  ]);
}

/** Replaces a quest's cast and prerequisites with the lists sent. Runs inside the quest's transaction. */
async function writeLinks(tx: Tx, questId: number, input: QuestUpdate) {
  if (input.cast) {
    await tx.delete(questCast).where(eq(questCast.questId, questId));
    const unique = [...new Map(input.cast.map((item) => [item.characterId, item])).values()];
    if (unique.length > 0) await tx.insert(questCast).values(unique.map((item) => ({ ...item, questId })));
  }
  if (input.prerequisites) {
    const requires = [...new Set(input.prerequisites)];
    if (requires.includes(questId)) throw new HttpError(400, "A quest can't require itself.");
    await tx.delete(questPrerequisites).where(eq(questPrerequisites.questId, questId));
    if (requires.length > 0) {
      await tx.insert(questPrerequisites).values(requires.map((requiresId) => ({ questId, requiresId })));
      // Would this make a loop (A needs B needs … needs A)?
      const loop = await tx.execute(sql`
        with recursive needs(id) as (
          select requires_id from quest_prerequisites where quest_id = ${questId}
          union
          select p.requires_id from quest_prerequisites p join needs n on p.quest_id = n.id
        )
        select 1 from needs where id = ${questId} limit 1`);
      if (loop.rows.length > 0) {
        throw new HttpError(400, "That would make a loop: one of those quests already needs this one done first.");
      }
    }
  }
}

function questColumns(input: QuestUpdate) {
  const { cast: _cast, prerequisites: _prerequisites, ...fields } = input;
  return fields;
}

export async function createQuest(gameId: number, input: QuestCreate): Promise<Quest> {
  await checkLinks(gameId, input);
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(quests)
      .values({
        ...questColumns(input),
        gameId,
        updatedBy: actorName(),
        sortIndex: sql`coalesce((select max(sort_index) + 1 from quests where game_id = ${gameId}), 0)`,
      })
      .returning({ id: quests.id });
    await writeLinks(tx, row.id, input);
    return row.id;
  });
  await touchGame(gameId);
  return getQuest(id);
}

export async function updateQuest(id: number, patch: QuestUpdate): Promise<Quest> {
  const gameId = await gameOf("quests", id);
  if (gameId === null) throw notFound("That quest");
  await checkLinks(gameId, patch);
  await db.transaction(async (tx) => {
    // Lock the quest first, then write its rows and links, so two saves of it take turns.
    const [row] = await tx
      .update(quests)
      .set({ ...questColumns(patch), updatedAt: new Date(), updatedBy: actorName() })
      .where(eq(quests.id, id))
      .returning({ id: quests.id });
    if (!row) throw notFound("That quest");
    await writeLinks(tx, id, patch);
  });
  await touchGame(gameId);
  return getQuest(id);
}

export async function reorderQuests(gameId: number, ids: number[]): Promise<void> {
  await checkInGame("quests", ids, gameId);
  if (ids.length === 0) return;
  const values = sql.join(
    ids.map((id, index) => sql`(${id}::int, ${index}::int)`),
    sql`, `,
  );
  await db.execute(
    sql`update quests set sort_index = v.position from (values ${values}) as v(id, position) where quests.id = v.id and quests.game_id = ${gameId}`,
  );
  await touchGame(gameId);
}

export async function deleteQuest(id: number): Promise<void> {
  const [row] = await db.delete(quests).where(eq(quests.id, id)).returning({ gameId: quests.gameId });
  if (!row) throw notFound("That quest");
  await touchGame(row.gameId);
}
