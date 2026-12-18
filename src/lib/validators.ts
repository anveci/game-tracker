import { z } from "zod";

import {
  ARC_STATUS_VALUES,
  type CharacterFields,
  INVOLVEMENT_VALUES,
  LIMITS,
  LINE_KIND_VALUES,
  QUEST_KIND_VALUES,
  QUEST_STATUS_VALUES,
  type QuestFields,
  RELATIONSHIP_KIND_VALUES,
  ROLE_VALUES,
} from "./model";
import {
  DISTANCE_UNITS,
  ID_PATTERN,
  LOCATION_KINDS,
  LOCATION_LIMITS,
  MAP_LIMITS,
  MAP_SHAPES,
  MAP_SIZES,
  MAP_STYLES,
  PATH_TYPES,
  TERRAIN_TYPES,
} from "./map/model";

/** Request bodies the API accepts. Shared with the client only as types. */

export const loginSchema = z.object({
  username: z.string().trim().min(1, "Enter a username.").max(LIMITS.username),
  password: z.string().min(1, "Enter the password.").max(1_000),
});

const title = z.string().trim().min(1, "Give it a title.").max(LIMITS.name);

export const gameCreateSchema = z.object({
  title,
  description: z.string().max(LIMITS.shortText).default(""),
  genre: z.string().trim().max(LIMITS.name).default(""),
});
export type GameCreate = z.infer<typeof gameCreateSchema>;

export const gameUpdateSchema = gameCreateSchema.partial();
export type GameUpdate = z.infer<typeof gameUpdateSchema>;

// ─── Shared pieces ──────────────────────────────────────────────────────────────────────────

const id = z.number().int().positive().max(2_147_483_647);
const itemId = z.string().min(1).max(40);
const shortText = z.string().max(LIMITS.shortText);
const longText = z.string().max(LIMITS.longText);
const named = (what: string) =>
  z
    .string()
    .trim()
    .min(1, `Give the ${what} a name.`)
    .max(LIMITS.name, `Keep the ${what}'s name under ${LIMITS.name} characters.`);
const level = z.number().int().min(0).max(1_000_000).nullable();

// ─── Characters ─────────────────────────────────────────────────────────────────────────────

export const characterFieldsSchema = z.strictObject({
  name: named("character"),
  aliases: z.array(z.string().trim().min(1).max(LIMITS.name)).max(LIMITS.aliases),
  role: z.enum(ROLE_VALUES),
  status: shortText,
  description: longText,
  personality: longText,
  weapon: longText,
  abilities: longText,
  backstory: longText,
  goals: longText,
  details: z.array(z.strictObject({ id: itemId, label: z.string().max(LIMITS.name), value: shortText })).max(LIMITS.details),
  points: z.array(z.strictObject({ id: itemId, text: shortText })).max(LIMITS.points),
  lastEvent: shortText,
  lastEventArcId: id.nullable(),
  playable: z.boolean(),
  gameClass: z.string().max(LIMITS.name),
  level,
  faction: z.string().max(LIMITS.name),
  stats: z
    .array(z.strictObject({ id: itemId, label: z.string().max(LIMITS.name), value: z.string().max(LIMITS.name), max: z.string().max(LIMITS.name) }))
    .max(LIMITS.stats),
  skills: z.array(z.strictObject({ id: itemId, name: z.string().max(LIMITS.name), description: shortText })).max(LIMITS.skills),
  equipment: z
    .array(z.strictObject({ id: itemId, name: z.string().max(LIMITS.name), slot: z.string().max(LIMITS.name), description: shortText }))
    .max(LIMITS.items),
}) satisfies z.ZodType<CharacterFields, unknown>;

export const characterCreateSchema = characterFieldsSchema.partial().extend({ name: named("character") });
export type CharacterCreate = z.infer<typeof characterCreateSchema>;
export const characterUpdateSchema = characterFieldsSchema.partial();
export type CharacterUpdate = z.infer<typeof characterUpdateSchema>;

export const relationshipFieldsSchema = z.strictObject({
  kind: z.enum(RELATIONSHIP_KIND_VALUES),
  label: z.string().max(LIMITS.name),
  description: shortText,
  mutual: z.boolean(),
});
export const relationshipCreateSchema = relationshipFieldsSchema.partial().extend({ fromId: id, toId: id });
export type RelationshipCreate = z.infer<typeof relationshipCreateSchema>;
export const relationshipUpdateSchema = relationshipFieldsSchema.partial();
export type RelationshipUpdate = z.infer<typeof relationshipUpdateSchema>;

export const voiceLineFieldsSchema = z.strictObject({
  kind: z.enum(LINE_KIND_VALUES),
  text: shortText,
  context: z.string().max(LIMITS.name),
  arcId: id.nullable(),
  questId: id.nullable(),
});
export const voiceLineCreateSchema = voiceLineFieldsSchema.partial().extend({ characterId: id });
export type VoiceLineCreate = z.infer<typeof voiceLineCreateSchema>;
export const voiceLineUpdateSchema = voiceLineFieldsSchema.partial();
export type VoiceLineUpdate = z.infer<typeof voiceLineUpdateSchema>;

// ─── Story ──────────────────────────────────────────────────────────────────────────────────

export const arcFieldsSchema = z.strictObject({
  ideas: z.array(z.strictObject({ id: z.string().min(1).max(64), text: longText, final: z.boolean() }))
    .refine((ideas) => new Set(ideas.map((idea) => idea.id)).size === ideas.length, "Duplicate idea ID")
    .refine((ideas) => ideas.filter((idea) => idea.final).length <= 1, "Choose only one final idea")
    .refine((ideas) => ideas.every((idea) => !idea.final || idea.text.trim()), "A final idea needs text"),
  title: z.string().max(LIMITS.name),
  summary: longText,
  status: z.enum(ARC_STATUS_VALUES),
  numbered: z.boolean(),
});
export const arcCreateSchema = arcFieldsSchema.partial().extend({
  /** Place it right after this arc; at the end when absent. */
  after: id.nullable().optional(),
});
export type ArcCreate = z.infer<typeof arcCreateSchema>;
export const arcUpdateSchema = arcFieldsSchema.partial();
export type ArcUpdate = z.infer<typeof arcUpdateSchema>;

export const reorderSchema = z.object({ ids: z.array(id).max(10_000) });

export const arcRoleFieldsSchema = z.strictObject({
  role: z.string().max(LIMITS.name),
  involvement: z.enum(INVOLVEMENT_VALUES),
  summary: longText,
  outcome: shortText,
});
/** Upserts: the first save of a character in an arc puts them in it. */
export const arcRoleUpdateSchema = arcRoleFieldsSchema.partial();
export type ArcRoleUpdate = z.infer<typeof arcRoleUpdateSchema>;

// ─── Quests ─────────────────────────────────────────────────────────────────────────────────

export const questFieldsSchema = z.strictObject({
  kind: z.enum(QUEST_KIND_VALUES),
  arcId: id.nullable(),
  title: z.string().max(LIMITS.name),
  summary: shortText,
  description: longText,
  status: z.enum(QUEST_STATUS_VALUES),
  giverId: id.nullable(),
  objectives: z
    .array(z.strictObject({ id: itemId, text: shortText, optional: z.boolean(), done: z.boolean() }))
    .max(LIMITS.objectives),
  rewards: shortText,
  consequences: longText,
  recommendedLevel: level,
  places: z.array(z.strictObject({ mapId: id, locationId: itemId })).max(LIMITS.places),
  cast: z.array(z.strictObject({ characterId: id, role: z.string().max(LIMITS.name) })).max(500),
  prerequisites: z.array(id).max(200),
}) satisfies z.ZodType<QuestFields, unknown>;
export const questCreateSchema = questFieldsSchema.partial();
export type QuestCreate = z.infer<typeof questCreateSchema>;
export const questUpdateSchema = questFieldsSchema.partial();
export type QuestUpdate = z.infer<typeof questUpdateSchema>;

// ─── Whiteboards ────────────────────────────────────────────────────────────────────────────

export const boardSchema = z.object({ name: named("whiteboard") });

/** A rename, a new canvas colour, or both. Colours are CSS colours as Excalidraw's picker gives them. */
export const boardUpdateSchema = z
  .object({
    name: named("whiteboard").optional(),
    background: z
      .string()
      .trim()
      .regex(/^[#a-z0-9(),.%\s-]{1,64}$/i, "That isn't a colour.")
      .optional(),
  })
  .refine((value) => value.name !== undefined || value.background !== undefined, "Nothing to change.");

/** Excalidraw elements: checked for what the merge relies on, the rest passed through. */
export const boardElementsSchema = z.object({
  elements: z
    .array(
      z.looseObject({
        id: z.string().min(1).max(100),
        version: z.number().int().min(0).max(2_147_483_647),
        versionNonce: z.number().int().min(-2_147_483_648).max(2_147_483_647),
      }),
    )
    .max(5_000),
});

export const docCreateSchema = z.object({
  title: z.string().trim().min(1, "Give the doc a title.").max(200, "Keep the doc title under 200 characters."),
  elementId: z.string().min(1).max(100).nullable().optional(),
  anchor: z
    .object({ text: z.string().trim().min(1).max(200), occurrence: z.number().int().min(0).max(100_000) })
    .nullable()
    .optional(),
});

export const docUpdateSchema = z.object({
  title: z.string().trim().min(1, "Give the doc a title.").max(200, "Keep the doc title under 200 characters."),
});

/** A Yjs update, base64. Editors send their changes in small merged batches. */
export const docContentSchema = z.object({
  update: z
    .string()
    .min(1)
    .max(4_000_000, "That change is too large to save at once.")
    .regex(/^[A-Za-z0-9+/]+=*$/, "The update must be base64."),
});

export const boardFileSchema = z.object({
  id: z.string().min(1).max(100),
  dataURL: z.string().max(12_000_000),
});

// ─── Maps (World Editor's, as is) ────────────────────────────────────────────────────────────

const name = (what: string) =>
  z.string().trim().min(1, `Give the ${what} a name.`).max(200, `Keep the ${what} name under 200 characters.`);

const values = <T extends readonly { value: string }[]>(list: T) =>
  list.map((item) => item.value) as [T[number]["value"], ...T[number]["value"][]];

const fraction = z.number().min(0).max(1);
const mapItemId = z.string().regex(ID_PATTERN, "Invalid id.");
const side = z.number().int().min(MAP_LIMITS.minSide).max(MAP_LIMITS.maxSide);

export const generatorSchema = z.strictObject({
  size: z.enum(values(MAP_SIZES)),
  shape: z.enum(values(MAP_SHAPES)),
  terrain: z.enum(values(TERRAIN_TYPES)),
  land: z.number().min(0.05).max(0.95),
  mountains: fraction,
  temperature: z.number().min(-1).max(1),
  rainfall: z.number().min(-1).max(1),
  rivers: fraction,
});

export const mapSettingsSchema = z.strictObject({
  style: z.enum(values(MAP_STYLES)),
  relief: z.boolean(),
  unit: z.enum(values(DISTANCE_UNITS)),
  unitsPerCell: z.number().positive().max(1_000_000),
});

const originSchema = z.strictObject({
  mapId: id,
  id: mapItemId,
  part: z.number().int().min(0).max(1_000_000).optional(),
});

export const mapPathSchema = z.strictObject({
  id: mapItemId,
  type: z.enum(values(PATH_TYPES)),
  points: z
    .array(fraction)
    .min(2)
    .max(LOCATION_LIMITS.pathPoints * 2)
    .refine((points) => points.length % 2 === 0, "Path points come in x, y pairs."),
  widths: z.tuple([z.number().min(0.02).max(20), z.number().min(0.02).max(20)]).optional(),
  generated: z.boolean().optional(),
  origin: originSchema.optional(),
});

export const mapLocationSchema = z.strictObject({
  id: mapItemId,
  name: z.string().max(LOCATION_LIMITS.name),
  kind: z.enum(values(LOCATION_KINDS)),
  x: fraction,
  y: fraction,
  description: z.string().max(LOCATION_LIMITS.description),
  aliases: z
    .array(z.string().max(LOCATION_LIMITS.name))
    .max(LOCATION_LIMITS.aliases)
    .transform((aliases) => [...new Set(aliases.map((alias) => alias.trim()).filter(Boolean))]),
  // World Editor linked lorebook entries here; this app has none.
  entryId: z.number().int().nullable().transform(() => null),
  labelSize: z.number().int().min(1).max(3).optional(),
  rotation: z.number().min(-90).max(90).optional(),
  origin: originSchema.optional(),
});

const terrainData = z
  .string()
  .min(1)
  .max(16_000_000)
  .regex(/^[A-Za-z0-9+/]+={0,2}$/, "The terrain must be base64.");
const thumbnail = z
  .string()
  .max(3_000_000)
  .regex(/^(data:image\/(png|webp|jpeg);base64,[A-Za-z0-9+/]+={0,2})?$/, "The thumbnail must be an image data URL.");

const km = z.number().min(-1e9).max(1e9);
const areaKm = { x: km, y: km, widthKm: z.number().positive().max(1e9), heightKm: z.number().positive().max(1e9) };

export const combineInfoSchema = z.strictObject({
  sources: z.array(z.strictObject({ mapId: id, ...areaKm })).max(200),
  kept: z.array(z.strictObject({ ...areaKm, over: z.array(id).max(200).optional() })).max(1000),
  blend: z.boolean(),
  layout: z.strictObject({ x: km, y: km, widthKm: areaKm.widthKm, heightKm: areaKm.heightKm, cellKm: areaKm.widthKm, width: side, height: side, reduced: z.boolean() }),
  revisions: z.record(z.string().regex(/^\d+$/), z.number().int().min(0)),
  syncedAt: z.string().max(40),
});

export const combineBaseSchema = z.strictObject({
  terrain: terrainData,
  paths: z.array(mapPathSchema).max(LOCATION_LIMITS.paths),
  locations: z.array(mapLocationSchema).max(LOCATION_LIMITS.locations),
});

/** A combined map's record and base travel together: the base only means something with its record. */
const combinedTogether = (map: { combine?: unknown; combineBase?: unknown }) =>
  (map.combineBase === undefined || map.combineBase === null) || (map.combine !== undefined && map.combine !== null);

const tooManyCells = (map: { width?: number; height?: number }) =>
  map.width === undefined || map.height === undefined || map.width * map.height <= MAP_LIMITS.maxCells;

export const mapCreateSchema = z
  .strictObject({
    name: name("map"),
    width: side,
    height: side,
    seed: z.string().max(200),
    generator: generatorSchema,
    settings: mapSettingsSchema,
    terrain: terrainData,
    paths: z.array(mapPathSchema).max(LOCATION_LIMITS.paths).default([]),
    locations: z.array(mapLocationSchema).max(LOCATION_LIMITS.locations).default([]),
    thumbnail: thumbnail.default(""),
    combine: combineInfoSchema.nullable().default(null),
    combineBase: combineBaseSchema.nullable().default(null),
  })
  .refine(tooManyCells, "That map is too large.")
  .refine(combinedTogether, "A combined map's base needs its record.");

/**
 * Name and settings save on their own. Content (terrain, paths, locations, …) must name the `revision` it
 * was based on; the server refuses it with 409 if the map changed since.
 */
export const mapUpdateSchema = z
  .strictObject({
    revision: z.number().int().min(1).optional(),
    name: name("map").optional(),
    settings: mapSettingsSchema.optional(),
    width: side.optional(),
    height: side.optional(),
    seed: z.string().max(200).optional(),
    generator: generatorSchema.optional(),
    terrain: terrainData.optional(),
    paths: z.array(mapPathSchema).max(LOCATION_LIMITS.paths).optional(),
    locations: z.array(mapLocationSchema).max(LOCATION_LIMITS.locations).optional(),
    thumbnail: thumbnail.optional(),
    combine: combineInfoSchema.nullable().optional(),
    combineBase: combineBaseSchema.nullable().optional(),
  })
  .refine(tooManyCells, "That map is too large.")
  .refine(combinedTogether, "A combined map's base needs its record.")
  .refine(
    (patch) =>
      (patch.terrain === undefined) === (patch.width === undefined) &&
      (patch.width === undefined) === (patch.height === undefined),
    "Send the terrain together with the map's width and height.",
  );

export type MapCreate = z.infer<typeof mapCreateSchema>;
export type MapUpdate = z.infer<typeof mapUpdateSchema>;

export const designStatus = z.enum(["draft", "final"]);
export const designUpload = z.object({ name: z.string().trim().min(1).max(120), status: designStatus });
