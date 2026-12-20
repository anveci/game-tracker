/**
 * The map model. A game can have several maps; each map is a terrain grid generated from a seed and then
 * painted by hand, paths drawn over it (rivers, roads, borders), and named locations that can link to
 * lorebook entries. Client-safe.
 */

// ---------------------------------------------------------------------------
// Generation
// ---------------------------------------------------------------------------

export const MAP_SIZES = [
  { value: "small", label: "Small", hint: "A region or island", long: 256, unitsPerCell: 1 },
  { value: "medium", label: "Medium", hint: "A kingdom", long: 384, unitsPerCell: 2.5 },
  { value: "large", label: "Large", hint: "A continent", long: 512, unitsPerCell: 5 },
  { value: "huge", label: "Huge", hint: "A whole world", long: 768, unitsPerCell: 15 },
] as const;
export type MapSize = (typeof MAP_SIZES)[number]["value"];

export const MAP_SHAPES = [
  { value: "landscape", label: "Landscape", ratio: 3 / 2 },
  { value: "wide", label: "Wide", ratio: 2 },
  { value: "square", label: "Square", ratio: 1 },
  { value: "portrait", label: "Portrait", ratio: 2 / 3 },
] as const;
export type MapShape = (typeof MAP_SHAPES)[number]["value"];

export const TERRAIN_TYPES = [
  { value: "continent", label: "Continent", hint: "One large landmass in the sea" },
  { value: "islands", label: "Islands", hint: "An archipelago of many islands" },
  { value: "coast", label: "Coast", hint: "Land along one side, sea along the other" },
  { value: "inland", label: "Inland", hint: "Land to every edge, with lakes" },
] as const;
export type TerrainType = (typeof TERRAIN_TYPES)[number]["value"];

export type GeneratorSettings = {
  size: MapSize;
  shape: MapShape;
  terrain: TerrainType;
  /** Share of the map that is land, 0.05 to 0.95. */
  land: number;
  /** 0 gentle to 1 rugged. */
  mountains: number;
  /** -1 cold to 1 hot. */
  temperature: number;
  /** -1 dry to 1 wet. */
  rainfall: number;
  /** 0 none to 1 many. */
  rivers: number;
};

/** A sensible land share for each terrain type; the slider starts here when the type changes. */
export const DEFAULT_LAND: Record<TerrainType, number> = {
  continent: 0.42,
  islands: 0.3,
  coast: 0.55,
  inland: 0.9,
};

export const DEFAULT_GENERATOR: GeneratorSettings = {
  size: "medium",
  shape: "landscape",
  terrain: "continent",
  land: DEFAULT_LAND.continent,
  mountains: 0.5,
  temperature: 0,
  rainfall: 0,
  rivers: 0.5,
};

export const MAP_LIMITS = { minSide: 32, maxSide: 1024, maxCells: 1024 * 768 } as const;

/** Grid size in cells for a size preset and shape, rounded to multiples of 8. */
export function mapDimensions(size: MapSize, shape: MapShape): { width: number; height: number } {
  const long = (MAP_SIZES.find((item) => item.value === size) ?? MAP_SIZES[1]).long;
  const ratio = (MAP_SHAPES.find((item) => item.value === shape) ?? MAP_SHAPES[0]).ratio;
  const round = (value: number) => Math.max(MAP_LIMITS.minSide, Math.round(value / 8) * 8);
  if (ratio === 1) {
    const side = round(long * 0.8);
    return { width: side, height: side };
  }
  return ratio > 1
    ? { width: round(long), height: round(long / ratio) }
    : { width: round(long * ratio), height: round(long) };
}

// ---------------------------------------------------------------------------
// Display and scale
// ---------------------------------------------------------------------------

export const MAP_STYLES = [
  { value: "parchment", label: "Parchment", hint: "Inked lines and muted colour, like an old atlas" },
  { value: "atlas", label: "Atlas", hint: "Natural colours with shaded relief" },
] as const;
export type MapStyle = (typeof MAP_STYLES)[number]["value"];

export const DISTANCE_UNITS = [
  { value: "km", label: "Kilometres", short: "km", prose: "km" },
  { value: "mi", label: "Miles", short: "mi", prose: "miles" },
  { value: "leagues", label: "Leagues", short: "lea", prose: "leagues" },
  { value: "li", label: "Li", short: "li", prose: "li" },
] as const;
export type DistanceUnit = (typeof DISTANCE_UNITS)[number]["value"];

export type MapSettings = {
  style: MapStyle;
  /** Draw trees and mountains as little symbols. */
  relief: boolean;
  unit: DistanceUnit;
  /** Distance across one grid cell, in `unit`. */
  unitsPerCell: number;
};

export function defaultSettings(size: MapSize): MapSettings {
  return {
    style: "parchment",
    relief: true,
    unit: "km",
    unitsPerCell: (MAP_SIZES.find((item) => item.value === size) ?? MAP_SIZES[1]).unitsPerCell,
  };
}

export function distanceUnit(unit: DistanceUnit) {
  return DISTANCE_UNITS.find((item) => item.value === unit) ?? DISTANCE_UNITS[0];
}

// ---------------------------------------------------------------------------
// Paths and locations
// ---------------------------------------------------------------------------

export const PATH_TYPES = [
  { value: "river", label: "River" },
  { value: "road", label: "Road" },
  { value: "border", label: "Border" },
] as const;
export type PathType = (typeof PATH_TYPES)[number]["value"];

/**
 * On a combined map: where a path or location came from (the map it was made from, and its id there).
 * A path hidden in places under another map is cut into parts, numbered by `part`.
 */
export type Origin = { mapId: number; id: string; part?: number };

export type MapPath = {
  id: string;
  type: PathType;
  /** Flat [x0, y0, x1, y1, …] as fractions of the map's width and height. */
  points: number[];
  /** Rivers: width in cells at the start and end, so they widen downstream. */
  widths?: [number, number];
  /** Made by the generator; regenerating the terrain replaces these and keeps drawn ones. */
  generated?: boolean;
  origin?: Origin;
};

export const LOCATION_GROUPS = [
  { value: "settlements", label: "Settlements" },
  { value: "sites", label: "Sites" },
  { value: "wilds", label: "Wilds and wonders" },
  { value: "areas", label: "Area labels" },
] as const;
export type LocationGroup = (typeof LOCATION_GROUPS)[number]["value"];

type KindInfo = {
  value: string;
  label: string;
  group: LocationGroup;
  /** How the generated entry text introduces it: "Riverhold is a city in…". */
  noun: string;
  /** Marker prominence: 3 capital, 2 major, 1 everything else. */
  rank?: 1 | 2 | 3;
  /** Water features get italic labels in the water ink. */
  water?: boolean;
};

export const LOCATION_KINDS = [
  { value: "capital", label: "Capital", group: "settlements", noun: "a capital city", rank: 3 },
  { value: "city", label: "City", group: "settlements", noun: "a city", rank: 2 },
  { value: "town", label: "Town", group: "settlements", noun: "a town" },
  { value: "village", label: "Village", group: "settlements", noun: "a village" },
  { value: "camp", label: "Camp", group: "settlements", noun: "a camp" },
  { value: "farm", label: "Farmstead", group: "settlements", noun: "a farmstead" },
  { value: "fortress", label: "Fortress", group: "sites", noun: "a fortress", rank: 2 },
  { value: "tower", label: "Tower", group: "sites", noun: "a tower" },
  { value: "temple", label: "Temple", group: "sites", noun: "a temple" },
  { value: "shrine", label: "Shrine", group: "sites", noun: "a shrine" },
  { value: "sect", label: "Sect or guild", group: "sites", noun: "the seat of a sect" },
  { value: "port", label: "Port", group: "sites", noun: "a port" },
  { value: "inn", label: "Inn", group: "sites", noun: "an inn" },
  { value: "market", label: "Market", group: "sites", noun: "a market" },
  { value: "mine", label: "Mine", group: "sites", noun: "a mine" },
  { value: "bridge", label: "Bridge", group: "sites", noun: "a bridge" },
  { value: "ruins", label: "Ruins", group: "wilds", noun: "a ruin" },
  { value: "dungeon", label: "Dungeon", group: "wilds", noun: "a dungeon" },
  { value: "cave", label: "Cave", group: "wilds", noun: "a cave" },
  { value: "peak", label: "Peak", group: "wilds", noun: "a mountain peak" },
  { value: "grove", label: "Grove", group: "wilds", noun: "a grove" },
  { value: "spring", label: "Spring", group: "wilds", noun: "a spring" },
  { value: "battlefield", label: "Battlefield", group: "wilds", noun: "a battlefield" },
  { value: "landmark", label: "Landmark", group: "wilds", noun: "a landmark" },
  { value: "other", label: "Other", group: "wilds", noun: "a place" },
  { value: "label", label: "Label", group: "areas", noun: "a label" },
  { value: "region", label: "Region", group: "areas", noun: "a region" },
  { value: "sea", label: "Sea", group: "areas", noun: "a sea", water: true },
  { value: "lake", label: "Lake", group: "areas", noun: "a lake", water: true },
  { value: "river", label: "River", group: "areas", noun: "a river", water: true },
  { value: "mountains", label: "Mountains", group: "areas", noun: "a mountain range" },
  { value: "forest", label: "Forest", group: "areas", noun: "a forest" },
  { value: "desert", label: "Desert", group: "areas", noun: "a desert" },
  { value: "island", label: "Island", group: "areas", noun: "an island" },
] as const satisfies readonly KindInfo[];

export type LocationKind = (typeof LOCATION_KINDS)[number]["value"];
export const LOCATION_KIND_VALUES = LOCATION_KINDS.map((kind) => kind.value) as LocationKind[];

const KIND_INDEX = new Map<string, KindInfo>(LOCATION_KINDS.map((kind) => [kind.value, kind]));

export function kindInfo(kind: string): KindInfo {
  return KIND_INDEX.get(kind) ?? KIND_INDEX.get("other")!;
}

export function isAreaKind(kind: string): boolean {
  return kindInfo(kind).group === "areas";
}

export type MapLocation = {
  /** Client-made, stable id (see `newId`). */
  id: string;
  name: string;
  kind: LocationKind;
  /** Position as a fraction of the map's width (x) and height (y). */
  x: number;
  y: number;
  description: string;
  /** Other names. */
  aliases: string[];
  /** Kept from World Editor's format, where it linked a lorebook entry; always null here. */
  entryId: number | null;
  /** Area labels only: text size 1 to 3 and rotation in degrees. */
  labelSize?: number;
  rotation?: number;
  origin?: Origin;
};

export const LOCATION_LIMITS = {
  name: 200,
  description: 100_000,
  aliases: 100,
  locations: 5000,
  paths: 5000,
  pathPoints: 40_000,
} as const;

const ID_ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
export const ID_PATTERN = /^[a-z0-9]{6,32}$/;

/** A random id for a location or path. Works without a secure context. */
export function newId(): string {
  const values = new Uint32Array(10);
  globalThis.crypto.getRandomValues(values);
  return Array.from(values, (value) => ID_ALPHABET[value % ID_ALPHABET.length]).join("");
}

// ---------------------------------------------------------------------------
// Combined maps
// ---------------------------------------------------------------------------

/** Where a combined map lies on the shared plane its maps were placed on (kilometres), and its grid. */
export type CombinedLayout = {
  /** Top-left corner, in kilometres. */
  x: number;
  y: number;
  widthKm: number;
  heightKm: number;
  /** One cell, in kilometres. */
  cellKm: number;
  /** Grid size in cells. */
  width: number;
  height: number;
  /** It needed coarser cells than its most detailed map, so some detail was lost. */
  reduced: boolean;
};

/** A rectangle on the shared plane, in kilometres. */
export type AreaKm = { x: number; y: number; widthKm: number; heightKm: number };

/**
 * Part of a combined map kept as it is: where a deleted map was, with a margin for its blended border. It
 * lies over the maps it covered then (`over`), and under any other.
 */
export type KeptArea = AreaKm & { over?: number[] };

/** How a combined map was put together, so it can be synced with the maps it's made from. */
export type CombineInfo = {
  /** Its maps, bottom to top: where each sits and how big it was at the last sync. */
  sources: (AreaKm & { mapId: number })[];
  /** Parts kept as they are although no map covers them any more (where deleted maps were). */
  kept: KeptArea[];
  blend: boolean;
  layout: CombinedLayout;
  /** Each map's revision at the last sync, to tell when one has changed. */
  revisions: Record<string, number>;
  syncedAt: string;
};

/**
 * What the maps produced at the last sync. Comparing it with the combined map as it is shows what was
 * changed on the combined map itself, which a sync keeps.
 */
export type CombineBase = { terrain: string; paths: MapPath[]; locations: MapLocation[] };

// ---------------------------------------------------------------------------
// What the server hands out
// ---------------------------------------------------------------------------

export type MapSummary = {
  id: number;
  gameId: number;
  name: string;
  width: number;
  height: number;
  /** Style and distance scale; combining maps places them by their real size. */
  settings: MapSettings;
  /** Set for a map made by combining others. */
  combine: CombineInfo | null;
  locationCount: number;
  /** Bumped by every content save; versions the thumbnail URL. */
  revision: number;
  hasThumbnail: boolean;
  updatedAt: string;
  updatedBy: string;
};

export type MapContent = {
  width: number;
  height: number;
  seed: string;
  generator: GeneratorSettings;
  /** base64 of the deflate-compressed `packTerrain` bytes. */
  terrain: string;
  paths: MapPath[];
  locations: MapLocation[];
};

export type MapData = MapSummary &
  MapContent & {
    createdAt: string;
  };
