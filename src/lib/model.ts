/**
 * The game model as the browser sees it. Client-safe: no server imports.
 *
 * games → arcs (the main progression, in order)
 *       → characters → their role in each arc, relationships, stats, voice lines
 *       → quests (main or side, each in an arc) → objectives, characters involved, prerequisites
 *       → maps (World Editor's map documents)
 *       → whiteboards (shared live, see src/components/whiteboard)
 */

// ─── Characters (the Novel Writer sheet, plus the game parts) ────────────────────────────────

export const ROLES = [
  { value: "protagonist", label: "Protagonist" },
  { value: "antagonist", label: "Antagonist" },
  { value: "supporting", label: "Supporting" },
  { value: "minor", label: "Minor" },
] as const;
export type CharacterRole = (typeof ROLES)[number]["value"];
export const ROLE_VALUES = ROLES.map((role) => role.value);
export const roleLabel = (role: CharacterRole) => ROLES.find((item) => item.value === role)?.label ?? role;

/** Offered while typing a status. Any text is allowed. */
export const STATUS_SUGGESTIONS = ["Alive", "Deceased", "Missing", "Captured", "Unknown"];

/** The long-form sections of a character sheet, in the order they're shown. */
export const CHARACTER_SECTIONS = [
  { field: "description", label: "Description", placeholder: "Appearance, manner, the first thing people notice…" },
  { field: "personality", label: "Personality", placeholder: "Temperament, habits, fears, what makes them laugh…" },
  { field: "weapon", label: "Weapon", placeholder: "What they fight with, and how they carry it…" },
  { field: "abilities", label: "Abilities", placeholder: "Skills, powers, training, weaknesses…" },
  { field: "backstory", label: "Backstory", placeholder: "Where they come from and what shaped them…" },
  { field: "goals", label: "Goals", placeholder: "What they want, and what they need…" },
] as const;
export type CharacterSectionField = (typeof CHARACTER_SECTIONS)[number]["field"];

/** Labels offered for a new detail row. */
export const DETAIL_SUGGESTIONS = ["Age", "Height", "Hair", "Eyes", "Occupation", "Affiliation", "Hometown", "Family", "Voice"];

/** A custom "label: value" row on a character sheet. */
export type CharacterDetail = { id: string; label: string; value: string };
/** A custom bullet point on a character sheet. */
export type CharacterPoint = { id: string; text: string };

/** Labels offered for a new stat. */
export const STAT_SUGGESTIONS = ["HP", "MP", "Strength", "Dexterity", "Intelligence", "Defense", "Speed", "Luck"];

/** A game stat. `max` is optional, for bars such as HP 80 / 120. Values are text so "12d6" or "S" fit. */
export type CharacterStat = { id: string; label: string; value: string; max: string };
/** A skill or ability as the game has it. */
export type CharacterSkill = { id: string; name: string; description: string };
/** Something they carry or wear. */
export type CharacterItem = { id: string; name: string; slot: string; description: string };

/** The fields of a character a client can edit. */
export type CharacterFields = {
  name: string;
  aliases: string[];
  role: CharacterRole;
  status: string;
  description: string;
  personality: string;
  weapon: string;
  abilities: string;
  backstory: string;
  goals: string;
  details: CharacterDetail[];
  points: CharacterPoint[];
  lastEvent: string;
  lastEventArcId: number | null;
  playable: boolean;
  gameClass: string;
  level: number | null;
  faction: string;
  stats: CharacterStat[];
  skills: CharacterSkill[];
  equipment: CharacterItem[];
};

export type Character = CharacterFields & {
  id: number;
  gameId: number;
  /** 0 without a portrait; bumped whenever it changes, so its URL changes too. */
  portraitVersion: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
};

/** Just enough of a character to name and picture them elsewhere. */
export type CharacterBrief = Pick<Character, "id" | "name" | "role" | "portraitVersion" | "playable">;

export const RELATIONSHIP_KINDS = [
  { value: "ally", label: "Ally" },
  { value: "friend", label: "Friend" },
  { value: "family", label: "Family" },
  { value: "romance", label: "Romance" },
  { value: "mentor", label: "Mentor" },
  { value: "rival", label: "Rival" },
  { value: "enemy", label: "Enemy" },
  { value: "other", label: "Other" },
] as const;
export type RelationshipKind = (typeof RELATIONSHIP_KINDS)[number]["value"];
export const RELATIONSHIP_KIND_VALUES = RELATIONSHIP_KINDS.map((kind) => kind.value);

/**
 * How one character stands with another. Directed (`fromId` sees `toId` this way); `mutual` means it
 * holds both ways, so the other side needn't be written.
 */
export type Relationship = {
  id: number;
  gameId: number;
  fromId: number;
  toId: number;
  kind: RelationshipKind;
  /** Short and specific: "older sister", "owes a life debt". */
  label: string;
  description: string;
  mutual: boolean;
  updatedAt: string;
  updatedBy: string;
};

export const LINE_KINDS = [
  { value: "key", label: "Key line", hint: "A line that matters to the story" },
  { value: "catchphrase", label: "Catchphrase", hint: "What they're known for saying" },
  { value: "bark", label: "Bark", hint: "Short ambient or combat line" },
  { value: "greeting", label: "Greeting", hint: "When the player walks up" },
] as const;
export type LineKind = (typeof LINE_KINDS)[number]["value"];
export const LINE_KIND_VALUES = LINE_KINDS.map((kind) => kind.value);

/** Something a character says, optionally tied to the arc or quest it belongs to. */
export type VoiceLine = {
  id: number;
  gameId: number;
  characterId: number;
  kind: LineKind;
  text: string;
  /** When or why they say it: "on low health", "first meeting". */
  context: string;
  arcId: number | null;
  questId: number | null;
  sortIndex: number;
  updatedAt: string;
  updatedBy: string;
};

// ─── Story progression ───────────────────────────────────────────────────────────────────────

export const ARC_STATUSES = [
  { value: "idea", label: "Idea", hint: "Roughly where the story might go" },
  { value: "outlined", label: "Outlined", hint: "Beats worked out" },
  { value: "written", label: "Written", hint: "Story and dialogue written" },
  { value: "done", label: "Done", hint: "In the game" },
] as const;
export type ArcStatus = (typeof ARC_STATUSES)[number]["value"];
export const ARC_STATUS_VALUES = ARC_STATUSES.map((status) => status.value);

/** One stage of the main progression: an act, chapter or arc, in story order. */
export type ArcIdea = { id: string; text: string; final: boolean };

export type Arc = {
  ideas: ArcIdea[];
  id: number;
  gameId: number;
  title: string;
  summary: string;
  status: ArcStatus;
  /** Off for a prologue, interlude or epilogue: it keeps its title and takes no number. */
  numbered: boolean;
  sortIndex: number;
  updatedAt: string;
  updatedBy: string;
};

/** Labels for arcs in story order: numbered ones count 1, 2, 3…; the others show their title. */
export function arcLabels(arcs: Arc[]): Map<number, { number: number | null; label: string; full: string }> {
  const labels = new Map<number, { number: number | null; label: string; full: string }>();
  let count = 0;
  for (const arc of arcs) {
    const number = arc.numbered ? ++count : null;
    const title = arc.title.trim();
    const label = number !== null ? `Arc ${number}` : title || "Interlude";
    labels.set(arc.id, { number, label, full: number !== null && title ? `${label}: ${title}` : label });
  }
  return labels;
}

export const INVOLVEMENTS = [
  { value: "major", label: "Major", hint: "Drives this arc" },
  { value: "supporting", label: "Supporting", hint: "Takes part" },
  { value: "cameo", label: "Cameo", hint: "Shows up briefly" },
  { value: "mentioned", label: "Mentioned", hint: "Talked about, not seen" },
] as const;
export type Involvement = (typeof INVOLVEMENTS)[number]["value"];
export const INVOLVEMENT_VALUES = INVOLVEMENTS.map((item) => item.value);

/** A character's part in one arc. A character without a row isn't in that arc. */
export type ArcRole = {
  arcId: number;
  characterId: number;
  /** Their role in a few words: "Mentor", "Hidden traitor". */
  role: string;
  involvement: Involvement;
  /** What they do in this arc. */
  summary: string;
  /** Where the arc leaves them: "Captured", "Joins the party". */
  outcome: string;
  updatedAt: string;
  updatedBy: string;
};

// ─── Quests ──────────────────────────────────────────────────────────────────────────────────

export const QUEST_KINDS = [
  { value: "main", label: "Main quest", plural: "Main quests" },
  { value: "side", label: "Side quest", plural: "Side quests" },
] as const;
export type QuestKind = (typeof QUEST_KINDS)[number]["value"];
export const QUEST_KIND_VALUES = QUEST_KINDS.map((kind) => kind.value);

export const QUEST_STATUSES = [
  { value: "idea", label: "Idea", hint: "Not worked out yet" },
  { value: "designed", label: "Designed", hint: "Steps and outcome decided" },
  { value: "written", label: "Written", hint: "Dialogue and text written" },
  { value: "implemented", label: "Implemented", hint: "In the game" },
  { value: "cut", label: "Cut", hint: "Dropped, kept for reference" },
] as const;
export type QuestStatus = (typeof QUEST_STATUSES)[number]["value"];
export const QUEST_STATUS_VALUES = QUEST_STATUSES.map((status) => status.value);

/** One step of a quest. */
export type QuestObjective = { id: string; text: string; optional: boolean; done: boolean };
/** A place on one of the game's maps. `locationId` is a location's id in that map's document. */
export type QuestPlace = { mapId: number; locationId: string };

export type Quest = QuestFields & {
  id: number;
  gameId: number;
  sortIndex: number;
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
};

/** A map's named places, for pointing quests at them. */
export type MapPlaces = { id: number; name: string; locations: { id: string; name: string; kind: string }[] };

/** Just enough of a quest to name and link it elsewhere. */
export type QuestBrief = Pick<Quest, "id" | "title" | "kind" | "status" | "arcId" | "giverId">;

/** A character taking part in a quest, other than its giver. */
export type QuestCast = { characterId: number; role: string };

/** The fields of a quest a client can edit. Cast and prerequisites are saved with the quest. */
export type QuestFields = {
  kind: QuestKind;
  arcId: number | null;
  title: string;
  summary: string;
  description: string;
  status: QuestStatus;
  giverId: number | null;
  objectives: QuestObjective[];
  rewards: string;
  consequences: string;
  recommendedLevel: number | null;
  places: QuestPlace[];
  cast: QuestCast[];
  /** Quests that must be done before this one can start. */
  prerequisites: number[];
};

// ─── Games ───────────────────────────────────────────────────────────────────────────────────

export type GameSummary = {
  id: number;
  title: string;
  description: string;
  genre: string;
  updatedAt: string;
  updatedBy: string;
  arcCount: number;
  questCount: number;
  characterCount: number;
};

export type Game = GameSummary & {
  createdAt: string;
  mapCount: number;
  boardCount: number;
  designCount: number;
};

/** The arcs, cast and quests of a game in brief: what pages need to name and link things. */
export type GameIndex = {
  arcs: Arc[];
  characters: CharacterBrief[];
  quests: QuestBrief[];
};

export const untitled = (title: string, fallback = "Untitled") => title.trim() || fallback;

/** Short random id for items inside a record (details, stats, objectives…). Client and server. */
export function newId(): string {
  const bytes = new Uint8Array(9);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => (byte % 36).toString(36)).join("");
}

// ─── Whiteboards ─────────────────────────────────────────────────────────────────────────────

export type BoardSummary = {
  id: number;
  gameId: number;
  name: string;
  updatedAt: string;
  updatedBy: string;
  /** Elements on it, not counting deleted ones. */
  elementCount: number;
  /** The canvas colour everyone sees (Excalidraw's `viewBackgroundColor`); null for the default. */
  background: string | null;
  /** Docs made from it. */
  docCount: number;
};

/** A doc made from a whiteboard, as lists show it. */
export type DocSummary = {
  id: number;
  gameId: number;
  boardId: number;
  /** The whiteboard element it was made from, if any. */
  elementId: string | null;
  /**
   * The highlighted words it was made from, shown on the board as a link to it (`anchorOccurrence` picks
   * which, if they repeat in the element's text). Null when made from the whole element, which then
   * carries the link itself.
   */
  anchorText: string | null;
  anchorOccurrence: number;
  title: string;
  /** The start of its text, for previews. */
  excerpt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
};

/** A doc with what its page needs: the Yjs state (base64) and its board's name. */
export type DocData = DocSummary & { boardName: string; state: string };

/**
 * A new board's canvas colour. Excalidraw's dark theme inverts the whole canvas, so this is the
 * light-theme colour for everyone; dark-theme users see it (and every stroke) inverted.
 */
export const BOARD_BACKGROUND = "#fdfbf7";

/**
 * An Excalidraw element as stored and synced. Only the fields the app relies on are typed; the rest
 * pass through untouched.
 */
export type BoardElement = {
  id: string;
  version: number;
  versionNonce: number;
  isDeleted?: boolean;
  index?: string | null;
  fileId?: string | null;
  [key: string]: unknown;
};

/** An image on a whiteboard, as Excalidraw's BinaryFileData. */
export type BoardFile = { id: string; mimeType: string; dataURL: string; created: number };

/** The signed-in person, as the app shows them. */
export type Player = { id: string; username: string };

export const LIMITS = {
  name: 200,
  username: 32,
  shortText: 2_000,
  longText: 200_000,
  aliases: 50,
  details: 200,
  points: 500,
  stats: 100,
  skills: 200,
  items: 300,
  objectives: 200,
  places: 50,
  imageBytes: 8 * 1024 * 1024,
} as const;

/** Usernames: letters, digits, dot, dash and underscore. Case is ignored for sign-in. */
export const USERNAME_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{1,31}$/;
