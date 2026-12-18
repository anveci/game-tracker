import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import type { CombineBase, CombineInfo, GeneratorSettings, MapLocation, MapPath, MapSettings } from "../lib/map/model";
import type {
  ArcIdea,
  CharacterDetail,
  CharacterItem,
  CharacterPoint,
  CharacterSkill,
  CharacterStat,
  QuestObjective,
  QuestPlace,
} from "../lib/model";

/*
 * Every table has row level security on and no policies. The app reads and writes through its own
 * server (Drizzle, connected as the table owner, which RLS doesn't apply to); RLS only shuts out
 * Supabase's public Data API, which would otherwise serve these tables to anyone with the
 * publishable key. Realtime's policies live in a custom migration (see drizzle/).
 */

const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updatedAt = () =>
  timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** Username of whoever saved last, for "edited by" lines. Empty for rows nobody has edited. */
const updatedBy = () => text("updated_by").notNull().default("");
const longText = (name: string) => text(name).notNull().default("");
const textList = (name: string) => text(name).array().notNull().default(sql`'{}'::text[]`);

/** Image bytes. node-postgres reads and writes them as Buffers. */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({ dataType: () => "bytea" });

/**
 * The people who sign in. `id` is their Supabase Auth user id; the account behind it is made by
 * `/api/auth/login` the first time a username signs in with the shared password.
 */
export const players = pgTable(
  "players",
  {
    id: uuid("id").primaryKey(),
    /** As they typed it the first time. Sign-in ignores case (see `usernameKey`). */
    username: text("username").notNull(),
    usernameKey: text("username_key").notNull(),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [uniqueIndex("players_username_key_idx").on(t.usernameKey)],
).enableRLS();

export const games = pgTable("games", {
  id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
  title: text("title").notNull(),
  description: longText("description"),
  genre: longText("genre"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  updatedBy: updatedBy(),
}).enableRLS();

/** The main progression in story order: acts, chapters or arcs, whatever the game calls them. */
export const arcs = pgTable(
  "arcs",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    title: longText("title"),
    ideas: jsonb("ideas").$type<ArcIdea[]>().notNull().default([]),
    summary: longText("summary"),
    status: text("status").notNull().default("idea"),
    /** Off for a prologue, interlude or epilogue: it keeps its title and takes no number. */
    numbered: boolean("numbered").notNull().default(true),
    sortIndex: integer("sort_index").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [
    index("arcs_game_idx").on(t.gameId, t.sortIndex),
    check("arcs_status_check", sql`${t.status} in ('idea', 'outlined', 'written', 'done')`),
  ],
).enableRLS();

/** Novel Writer's character sheet, plus what a game needs: class, level, stats, skills, equipment. */
export const characters = pgTable(
  "characters",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    aliases: textList("aliases"),
    role: text("role").notNull().default("supporting"),
    status: longText("status"),
    description: longText("description"),
    personality: longText("personality"),
    weapon: longText("weapon"),
    abilities: longText("abilities"),
    backstory: longText("backstory"),
    goals: longText("goals"),
    /** Custom "label: value" rows. */
    details: jsonb("details").$type<CharacterDetail[]>().notNull().default([]),
    /** Custom bullet points. */
    points: jsonb("points").$type<CharacterPoint[]>().notNull().default([]),
    /** The latest thing that happened to them, and optionally the arc it happened in. */
    lastEvent: longText("last_event"),
    lastEventArcId: integer("last_event_arc_id").references((): AnyPgColumn => arcs.id, { onDelete: "set null" }),
    // ── Game ──
    /** Whether the player controls them (a party member) rather than meeting them. */
    playable: boolean("playable").notNull().default(false),
    /** Class, job or archetype. */
    gameClass: longText("game_class"),
    level: integer("level"),
    faction: longText("faction"),
    stats: jsonb("stats").$type<CharacterStat[]>().notNull().default([]),
    skills: jsonb("skills").$type<CharacterSkill[]>().notNull().default([]),
    equipment: jsonb("equipment").$type<CharacterItem[]>().notNull().default([]),
    portrait: bytea("portrait"),
    portraitDriveId: text("portrait_drive_id"),
    portraitType: text("portrait_type"),
    /** 0 without a portrait; bumped on every change so the image URL changes with it. */
    portraitVersion: integer("portrait_version").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [
    index("characters_game_idx").on(t.gameId),
    index("characters_last_event_arc_idx").on(t.lastEventArcId),
    check("characters_role_check", sql`${t.role} in ('protagonist', 'antagonist', 'supporting', 'minor')`),
    check("characters_level_check", sql`${t.level} is null or ${t.level} >= 0`),
  ],
).enableRLS();

/** A character's part in one arc. No row: they aren't in it. */
export const arcRoles = pgTable(
  "arc_roles",
  {
    arcId: integer("arc_id")
      .notNull()
      .references(() => arcs.id, { onDelete: "cascade" }),
    characterId: integer("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    role: longText("role"),
    involvement: text("involvement").notNull().default("supporting"),
    summary: longText("summary"),
    outcome: longText("outcome"),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [
    primaryKey({ columns: [t.arcId, t.characterId] }),
    index("arc_roles_character_idx").on(t.characterId),
    check("arc_roles_involvement_check", sql`${t.involvement} in ('major', 'supporting', 'cameo', 'mentioned')`),
  ],
).enableRLS();

/** How one character stands with another. Directed; `mutual` when it holds both ways. */
export const relationships = pgTable(
  "relationships",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    fromId: integer("from_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    toId: integer("to_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("other"),
    label: longText("label"),
    description: longText("description"),
    mutual: boolean("mutual").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [
    index("relationships_game_idx").on(t.gameId),
    uniqueIndex("relationships_pair_idx").on(t.fromId, t.toId),
    index("relationships_to_idx").on(t.toId),
    check("relationships_self_check", sql`${t.fromId} <> ${t.toId}`),
    check(
      "relationships_kind_check",
      sql`${t.kind} in ('ally', 'friend', 'family', 'romance', 'mentor', 'rival', 'enemy', 'other')`,
    ),
  ],
).enableRLS();

export const quests = pgTable(
  "quests",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("side"),
    /** The arc it belongs to, or null when it isn't tied to one. */
    arcId: integer("arc_id").references(() => arcs.id, { onDelete: "set null" }),
    title: longText("title"),
    summary: longText("summary"),
    description: longText("description"),
    status: text("status").notNull().default("idea"),
    giverId: integer("giver_id").references(() => characters.id, { onDelete: "set null" }),
    objectives: jsonb("objectives").$type<QuestObjective[]>().notNull().default([]),
    rewards: longText("rewards"),
    consequences: longText("consequences"),
    recommendedLevel: integer("recommended_level"),
    /** Locations on the game's maps. Ones whose map or location is gone are dropped on read. */
    places: jsonb("places").$type<QuestPlace[]>().notNull().default([]),
    /** Order among the quests of its arc and kind. */
    sortIndex: integer("sort_index").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [
    index("quests_game_idx").on(t.gameId, t.kind, t.sortIndex),
    index("quests_arc_idx").on(t.arcId),
    index("quests_giver_idx").on(t.giverId),
    check("quests_kind_check", sql`${t.kind} in ('main', 'side')`),
    check("quests_status_check", sql`${t.status} in ('idea', 'designed', 'written', 'implemented', 'cut')`),
    check("quests_level_check", sql`${t.recommendedLevel} is null or ${t.recommendedLevel} >= 0`),
  ],
).enableRLS();

/** Characters taking part in a quest, besides its giver. */
export const questCast = pgTable(
  "quest_cast",
  {
    questId: integer("quest_id")
      .notNull()
      .references(() => quests.id, { onDelete: "cascade" }),
    characterId: integer("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    /** "Target", "Escort", "Companion"… */
    role: longText("role"),
  },
  (t) => [primaryKey({ columns: [t.questId, t.characterId] }), index("quest_cast_character_idx").on(t.characterId)],
).enableRLS();

/** `questId` can't start until `requiresId` is done. */
export const questPrerequisites = pgTable(
  "quest_prerequisites",
  {
    questId: integer("quest_id")
      .notNull()
      .references(() => quests.id, { onDelete: "cascade" }),
    requiresId: integer("requires_id")
      .notNull()
      .references(() => quests.id, { onDelete: "cascade" }),
  },
  (t) => [
    primaryKey({ columns: [t.questId, t.requiresId] }),
    index("quest_prerequisites_requires_idx").on(t.requiresId),
    check("quest_prerequisites_self_check", sql`${t.questId} <> ${t.requiresId}`),
  ],
).enableRLS();

/** Something a character says, optionally tied to an arc or quest. */
export const voiceLines = pgTable(
  "voice_lines",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    characterId: integer("character_id")
      .notNull()
      .references(() => characters.id, { onDelete: "cascade" }),
    kind: text("kind").notNull().default("key"),
    text: longText("text"),
    context: longText("context"),
    arcId: integer("arc_id").references(() => arcs.id, { onDelete: "set null" }),
    questId: integer("quest_id").references(() => quests.id, { onDelete: "set null" }),
    sortIndex: integer("sort_index").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [
    index("voice_lines_character_idx").on(t.characterId, t.sortIndex),
    index("voice_lines_game_idx").on(t.gameId),
    index("voice_lines_arc_idx").on(t.arcId),
    index("voice_lines_quest_idx").on(t.questId),
    check("voice_lines_kind_check", sql`${t.kind} in ('key', 'catchphrase', 'bark', 'greeting')`),
  ],
).enableRLS();

/**
 * A map of the game world, as World Editor keeps it: a terrain grid (generated from `seed` and
 * `generator`, then painted), paths and named locations. The map editor saves it as one document;
 * content saves name the `revision` they build on, so two people can't silently overwrite each other.
 */
export const maps = pgTable(
  "maps",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Grid size in cells. */
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    seed: text("seed").notNull().default(""),
    generator: jsonb("generator").$type<GeneratorSettings>().notNull(),
    settings: jsonb("settings").$type<MapSettings>().notNull(),
    /** base64 of the deflate-raw compressed bytes from `packTerrain` (src/lib/map/terrain.ts). */
    terrain: text("terrain").notNull(),
    paths: jsonb("paths").$type<MapPath[]>().notNull().default([]),
    locations: jsonb("locations").$type<MapLocation[]>().notNull().default([]),
    /** A small preview as a data URL, made by the editor (the server can't draw). */
    thumbnail: text("thumbnail").notNull().default(""),
    combine: jsonb("combine").$type<CombineInfo>(),
    combineBase: jsonb("combine_base").$type<CombineBase>(),
    revision: integer("revision").notNull().default(1),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [
    index("maps_game_idx").on(t.gameId, t.id),
    check("maps_size_check", sql`${t.width} between 32 and 1024 and ${t.height} between 32 and 1024`),
  ],
).enableRLS();

/** A shared whiteboard. Its content is `whiteboard_elements`; people on it sync live over Realtime. */
export const whiteboards = pgTable(
  "whiteboards",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Excalidraw's `viewBackgroundColor`, shared by everyone on the board; null for the default. */
    background: text("background"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [index("whiteboards_game_idx").on(t.gameId)],
).enableRLS();

/**
 * One Excalidraw element per row, merged the way Excalidraw merges: a save only replaces a row with
 * a higher `version` (ties go to the lower `version_nonce`). Deleted elements stay as rows with
 * `isDeleted` in `data`, so a late save can't bring them back.
 */
export const whiteboardElements = pgTable(
  "whiteboard_elements",
  {
    boardId: integer("board_id")
      .notNull()
      .references(() => whiteboards.id, { onDelete: "cascade" }),
    elementId: text("element_id").notNull(),
    version: integer("version").notNull(),
    versionNonce: integer("version_nonce").notNull(),
    data: jsonb("data").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.boardId, t.elementId] })],
).enableRLS();

/** Images pasted onto a whiteboard. Excalidraw names them by content hash, so they never change. */
export const whiteboardFiles = pgTable(
  "whiteboard_files",
  {
    boardId: integer("board_id")
      .notNull()
      .references(() => whiteboards.id, { onDelete: "cascade" }),
    fileId: text("file_id").notNull(),
    mimeType: text("mime_type").notNull(),
    data: bytea("data"),
    driveId: text("drive_id"),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.boardId, t.fileId] })],
).enableRLS();

/**
 * A rich-text doc made from a whiteboard (from a word or text on it). `content` is the Yjs document
 * state (Tiptap's "default" XML fragment) that the editors merge their updates into; `excerpt` is plain
 * text from it for lists. `element_id` is the whiteboard element it was made from, whose `link` points
 * here.
 */
export const boardDocs = pgTable(
  "board_docs",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id")
      .notNull()
      .references(() => games.id, { onDelete: "cascade" }),
    boardId: integer("board_id")
      .notNull()
      .references(() => whiteboards.id, { onDelete: "cascade" }),
    elementId: text("element_id"),
    /**
     * The words on the element the doc was made from, when only part of its text was highlighted (null:
     * the whole element). The board shows them as a link. `anchor_occurrence` picks which, if they repeat.
     */
    anchorText: text("anchor_text"),
    anchorOccurrence: integer("anchor_occurrence").notNull().default(0),
    title: text("title").notNull(),
    content: bytea("content").notNull(),
    excerpt: text("excerpt").notNull().default(""),
    createdBy: text("created_by").notNull().default(""),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
    updatedBy: updatedBy(),
  },
  (t) => [index("board_docs_board_idx").on(t.boardId, t.updatedAt)],
).enableRLS();

export const designs = pgTable(
  "designs",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    status: text("status", { enum: ["draft", "final"] }).notNull(),
    mimeType: text("mime_type").notNull(),
    driveId: text("drive_id"),
    data: bytea("data"),
    createdAt: createdAt(),
  },
  (t) => [
    index("designs_game_idx").on(t.gameId),
    check("design_status", sql`${t.status} in ('draft', 'final')`),
    check("design_source", sql`num_nonnulls(${t.driveId}, ${t.data}) = 1`),
  ],
).enableRLS();

export const artSnapshots = pgTable(
  "art_snapshots",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    gameId: integer("game_id").notNull().references(() => games.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    author: text("author").notNull(),
    project: jsonb("project").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("art_snapshots_game_idx").on(t.gameId)],
).enableRLS();
