import "server-only";

import { deflateRawSync, inflateRawSync } from "node:zlib";

import { asc, desc, eq, and, sql } from "drizzle-orm";

import { db } from "@/db";
import { games, maps } from "@/db/schema";
import { generateMap } from "@/lib/map/generate";
import {
  MAP_LIMITS,
  mapDimensions,
  type CombineBase,
  type CombineInfo,
  type GeneratorSettings,
  type MapData,
  type MapPath,
  type MapSummary,
} from "@/lib/map/model";
import { TERRAIN_FORMAT, packTerrain } from "@/lib/map/terrain";
import type { MapPlaces } from "@/lib/model";
import type { MapCreate, MapUpdate } from "@/lib/validators";

import { iso, touchGame } from "./games";
import { HttpError, actorName, notFound } from "./http";

/*
 * World Editor's maps, one per row, saved whole by the editor. Content saves (terrain, paths,
 * locations…) name the revision they build on and get 409 if someone saved since: a map is too big
 * and too tangled (terrain under paths under labels) to merge two people's edits.
 */

// ─── Terrain encoding (the browser does the same with CompressionStream) ─────────────────────

/** Whether `encoded` holds terrain for a map of this size. */
export function terrainMatches(encoded: string, width: number, height: number): boolean {
  try {
    const bytes = inflateRawSync(Buffer.from(encoded, "base64"), { maxOutputLength: 2 + MAP_LIMITS.maxCells * 2 });
    return bytes[0] === TERRAIN_FORMAT && bytes.length === 1 + width * height * 2;
  } catch {
    return false;
  }
}

/** Generates terrain from a seed, for a map whose terrain data is damaged. */
export function regenerateTerrain(
  seed: string,
  generator: GeneratorSettings,
): { width: number; height: number; terrain: string; rivers: MapPath[] } {
  const { terrain, rivers } = generateMap(seed, generator);
  const { width, height } = mapDimensions(generator.size, generator.shape);
  return { width, height, terrain: deflateRawSync(packTerrain(terrain)).toString("base64"), rivers };
}

const damagedTerrain = () => new HttpError(400, "The terrain data is damaged or doesn't match the map's size.");

// ─── Reading ─────────────────────────────────────────────────────────────────────────────────

const summaryColumns = {
  id: maps.id,
  gameId: maps.gameId,
  name: maps.name,
  width: maps.width,
  height: maps.height,
  settings: maps.settings,
  combine: maps.combine,
  revision: maps.revision,
  updatedAt: maps.updatedAt,
  updatedBy: maps.updatedBy,
  locationCount: sql<number>`jsonb_array_length(${maps.locations})::int`,
  hasThumbnail: sql<boolean>`${maps.thumbnail} <> ''`,
};

export async function listMaps(gameId: number): Promise<MapSummary[]> {
  const rows = await db
    .select(summaryColumns)
    .from(maps)
    .where(eq(maps.gameId, gameId))
    .orderBy(desc(maps.updatedAt), desc(maps.id));
  return rows.map((row) => ({ ...row, updatedAt: iso(row.updatedAt) }));
}

/** Each map's named places, for pointing quests at them. Light: no terrain. */
export async function listMapPlaces(gameId: number): Promise<MapPlaces[]> {
  return db
    .select({
      id: maps.id,
      name: maps.name,
      locations: sql<{ id: string; name: string; kind: string }[]>`coalesce((
        select jsonb_agg(jsonb_build_object('id', l->>'id', 'name', coalesce(l->>'name', ''), 'kind', l->>'kind') order by l->>'name')
        from jsonb_array_elements(${maps.locations}) l
      ), '[]'::jsonb)`,
    })
    .from(maps)
    .where(eq(maps.gameId, gameId))
    .orderBy(asc(maps.name), asc(maps.id));
}

export async function getMap(id: number): Promise<MapData | null> {
  const [row] = await db.select().from(maps).where(eq(maps.id, id));
  if (!row) return null;
  return {
    id: row.id,
    gameId: row.gameId,
    name: row.name,
    width: row.width,
    height: row.height,
    seed: row.seed,
    generator: row.generator,
    settings: row.settings,
    combine: row.combine,
    terrain: row.terrain,
    paths: row.paths,
    locations: row.locations,
    revision: row.revision,
    locationCount: row.locations.length,
    hasThumbnail: row.thumbnail !== "",
    createdAt: iso(row.createdAt),
    updatedAt: iso(row.updatedAt),
    updatedBy: row.updatedBy,
  };
}

export async function requireMap(id: number): Promise<MapData> {
  const map = await getMap(id);
  if (!map) throw notFound("That map");
  return map;
}

/** What a combined map's maps produced at its last sync; read only when syncing it. */
export async function getCombineBase(id: number): Promise<CombineBase | null> {
  const [row] = await db.select({ combineBase: maps.combineBase }).from(maps).where(eq(maps.id, id));
  if (!row) throw notFound("That map");
  return row.combineBase ?? null;
}

export async function getMapThumbnail(id: number): Promise<{ contentType: string; bytes: Buffer } | null> {
  const [row] = await db.select({ thumbnail: maps.thumbnail }).from(maps).where(eq(maps.id, id));
  if (!row) throw notFound("That map");
  const match = /^data:(image\/(?:png|webp|jpeg));base64,(.+)$/.exec(row.thumbnail);
  return match ? { contentType: match[1], bytes: Buffer.from(match[2], "base64") } : null;
}

// ─── Writing ─────────────────────────────────────────────────────────────────────────────────

/** A combined map's base must fit the grid its record describes. */
function checkCombineBase(combine: CombineInfo | null | undefined, base: CombineBase | null | undefined) {
  if (base && combine && !terrainMatches(base.terrain, combine.layout.width, combine.layout.height)) {
    throw new HttpError(400, "The combined map's sync data is damaged or doesn't match its size.");
  }
}

export async function createMap(gameId: number, input: MapCreate): Promise<MapSummary> {
  if (!terrainMatches(input.terrain, input.width, input.height)) throw damagedTerrain();
  checkCombineBase(input.combine, input.combineBase);
  const [game] = await db.select({ id: games.id }).from(games).where(eq(games.id, gameId));
  if (!game) throw notFound("That game");
  const [row] = await db
    .insert(maps)
    .values({ ...input, gameId, updatedBy: actorName() })
    .returning(summaryColumns);
  await touchGame(gameId);
  return { ...row, updatedAt: iso(row.updatedAt) };
}

/**
 * Saves a map. Name and settings save as they are; content (terrain, paths, locations, …) only applies if
 * the map is still at `revision`, and bumps it. A stale revision is refused with 409 and the current one.
 */
export async function updateMap(id: number, patch: MapUpdate): Promise<{ revision: number; updatedAt: string }> {
  const { revision, name, settings, ...rest } = patch;
  const content = Object.fromEntries(Object.entries(rest).filter(([, value]) => value !== undefined)) as Omit<
    MapUpdate,
    "revision" | "name" | "settings"
  >;
  const [current] = await db.select({ gameId: maps.gameId }).from(maps).where(eq(maps.id, id));
  if (!current) throw notFound("That map");

  if (content.terrain !== undefined && !terrainMatches(content.terrain, content.width!, content.height!)) {
    throw damagedTerrain();
  }
  checkCombineBase(content.combine, content.combineBase);
  const meta = {
    ...(name !== undefined ? { name } : {}),
    ...(settings !== undefined ? { settings } : {}),
    updatedBy: actorName(),
  };

  let row: { revision: number; updatedAt: Date } | undefined;
  if (Object.keys(content).length > 0) {
    if (revision === undefined) throw new HttpError(400, "Saving map content needs the revision it was based on.");
    [row] = await db
      .update(maps)
      .set({ ...content, ...meta, revision: sql`${maps.revision} + 1`, updatedAt: new Date() })
      .where(and(eq(maps.id, id), eq(maps.revision, revision)))
      .returning({ revision: maps.revision, updatedAt: maps.updatedAt });
    if (!row) {
      const [latest] = await db.select({ revision: maps.revision, updatedBy: maps.updatedBy }).from(maps).where(eq(maps.id, id));
      if (!latest) throw notFound("That map");
      const who = latest.updatedBy && latest.updatedBy !== actorName() ? latest.updatedBy : "Someone";
      throw new HttpError(409, `${who} saved this map since you opened it.`, { revision: latest.revision });
    }
  } else {
    [row] = await db
      .update(maps)
      .set({ ...meta, updatedAt: new Date() })
      .where(eq(maps.id, id))
      .returning({ revision: maps.revision, updatedAt: maps.updatedAt });
    if (!row) throw notFound("That map");
  }
  await touchGame(current.gameId);
  return { revision: row.revision, updatedAt: iso(row.updatedAt) };
}

export async function deleteMap(id: number): Promise<void> {
  const [row] = await db.delete(maps).where(eq(maps.id, id)).returning({ gameId: maps.gameId });
  if (!row) throw notFound("That map");
  await touchGame(row.gameId);
}

/** A copy of the map in the same game. */
export async function duplicateMap(id: number): Promise<MapSummary> {
  const [source] = await db.select().from(maps).where(eq(maps.id, id));
  if (!source) throw notFound("That map");
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, revision: _revision, ...copy } = source;
  const [row] = await db
    .insert(maps)
    .values({ ...copy, name: `${source.name} (copy)`, updatedBy: actorName() })
    .returning(summaryColumns);
  await touchGame(source.gameId);
  return { ...row, updatedAt: iso(row.updatedAt) };
}
