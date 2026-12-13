/**
 * Writes lorebook entry text for a map location from what the map shows: which part of the map it's in,
 * the land around it (coast, island, river, hills, forest…) and the nearest places with direction and
 * distance. The author reviews and edits the text before it's saved. Pure and client-safe.
 */

import { BIOME, SEA_LEVEL, type Terrain } from "./terrain";
import {
  distanceUnit,
  isAreaKind,
  kindInfo,
  type MapLocation,
  type MapPath,
  type MapSettings,
} from "./model";
import { distanceToPolyline, pathPoints } from "./paths";

export type MapContext = {
  name: string;
  terrain: Terrain;
  paths: MapPath[];
  locations: MapLocation[];
  settings: MapSettings;
};

export type ComposeOptions = { description: boolean; geography: boolean; nearby: boolean };

export const DEFAULT_COMPOSE: ComposeOptions = { description: true, geography: true, nearby: true };

const DIRECTIONS = ["east", "south-east", "south", "south-west", "west", "north-west", "north", "north-east"];

/** Compass direction of a vector, with y pointing south (down the map). */
export function compassDirection(dx: number, dy: number): string {
  const angle = Math.atan2(dy, dx);
  const sector = Math.round(angle / (Math.PI / 4));
  return DIRECTIONS[(sector + 8) % 8];
}

/** "the north-west", "the centre", … for a position given as fractions of the map. */
export function partOfMap(x: number, y: number): string {
  const column = x < 1 / 3 ? "west" : x > 2 / 3 ? "east" : "";
  const row = y < 1 / 3 ? "north" : y > 2 / 3 ? "south" : "";
  if (!row && !column) return "the centre";
  return `the ${[row, column].filter(Boolean).join("-")}`;
}

/** Distance between two locations in grid cells (cells are square). */
export function cellDistance(a: { x: number; y: number }, b: { x: number; y: number }, terrain: Terrain): number {
  return Math.hypot((a.x - b.x) * terrain.width, (a.y - b.y) * terrain.height);
}

/** A rounded, readable distance: "about 40 km". */
export function formatDistance(cells: number, settings: MapSettings): string {
  const value = cells * settings.unitsPerCell;
  const unit = distanceUnit(settings.unit).prose;
  if (value < 1) return `less than 1 ${unit}`;
  const step = value < 10 ? 1 : value < 50 ? 5 : value < 200 ? 10 : value < 1000 ? 50 : value < 5000 ? 100 : 500;
  return `about ${(Math.round(value / step) * step).toLocaleString("en-US")} ${unit}`;
}

export type Surroundings = {
  /** Most common ground cover nearby. */
  biome: number | null;
  relief: "plains" | "hills" | "mountains" | "peaks";
  onWater: boolean;
  coast: boolean;
  lake: boolean;
  river: boolean;
  island: "none" | "island" | "small";
};

/** What the land looks like around a point. */
export function surroundings(context: MapContext, location: { x: number; y: number }): Surroundings {
  const { terrain } = context;
  const { width, height, elevation, biome } = terrain;
  const cx = Math.min(width - 1, Math.max(0, Math.floor(location.x * width)));
  const cy = Math.min(height - 1, Math.max(0, Math.floor(location.y * height)));
  const radius = Math.max(2, Math.round(Math.min(width, height) * 0.018));

  const counts = new Map<number, number>();
  let landCells = 0;
  let heightSum = 0;
  let highest = 0;
  let sea = 0;
  let lakes = 0;
  for (let y = Math.max(0, cy - radius); y <= Math.min(height - 1, cy + radius); y++) {
    for (let x = Math.max(0, cx - radius); x <= Math.min(width - 1, cx + radius); x++) {
      if ((x - cx) ** 2 + (y - cy) ** 2 > radius * radius) continue;
      const index = y * width + x;
      if (biome[index] === BIOME.lake) {
        lakes++;
      } else if (elevation[index] < SEA_LEVEL) {
        sea++;
      } else {
        landCells++;
        const h = (elevation[index] - SEA_LEVEL) / (255 - SEA_LEVEL);
        heightSum += h;
        highest = Math.max(highest, h);
        counts.set(biome[index], (counts.get(biome[index]) ?? 0) + 1);
      }
    }
  }
  const mean = landCells > 0 ? heightSum / landCells : 0;
  const relief = mean > 0.55 ? "peaks" : mean > 0.4 || highest > 0.62 ? "mountains" : mean > 0.16 || highest > 0.32 ? "hills" : "plains";
  let dominant: number | null = null;
  for (const [id, count] of counts) if (dominant === null || count > counts.get(dominant)!) dominant = id;

  const centre = cy * width + cx;
  const onWater = elevation[centre] < SEA_LEVEL || biome[centre] === BIOME.lake;
  const at = [location.x * width, location.y * height] as const;
  const river = context.paths.some(
    (path) => path.type === "river" && distanceToPolyline(pathPoints(path, width, height), at[0], at[1]) < 1.6,
  );
  return {
    biome: dominant,
    relief,
    onWater,
    coast: sea > 0,
    lake: lakes > 0,
    river,
    island: onWater ? "none" : islandSize(terrain, centre),
  };
}

/** Whether the land at `start` is a small piece of the map's land, found by flood fill. */
function islandSize(terrain: Terrain, start: number): Surroundings["island"] {
  const { width, height, elevation, biome } = terrain;
  const isLand = (index: number) => elevation[index] >= SEA_LEVEL && biome[index] !== BIOME.lake;
  let totalLand = 0;
  for (let index = 0; index < elevation.length; index++) if (isLand(index)) totalLand++;
  const limit = totalLand * 0.25;
  const seen = new Uint8Array(elevation.length);
  const stack = [start];
  seen[start] = 1;
  let size = 0;
  let touchesEdge = false;
  while (stack.length > 0 && size <= limit) {
    const cell = stack.pop()!;
    size++;
    const x = cell % width;
    const y = (cell - x) / width;
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
    const next = [x > 0 ? cell - 1 : -1, x < width - 1 ? cell + 1 : -1, y > 0 ? cell - width : -1, y < height - 1 ? cell + width : -1];
    for (const neighbour of next) {
      if (neighbour >= 0 && !seen[neighbour] && isLand(neighbour)) {
        seen[neighbour] = 1;
        stack.push(neighbour);
      }
    }
  }
  // Land running off the map's edge may continue beyond it, so don't call it an island.
  if (size > limit || touchesEdge) return "none";
  return size < totalLand * 0.02 ? "small" : "island";
}

const GROUND: Record<number, { flat: string; hilly: string }> = {
  [BIOME.grassland]: { flat: "on open grassland", hilly: "among grassy hills" },
  [BIOME.forest]: { flat: "in forest", hilly: "among forested hills" },
  [BIOME.taiga]: { flat: "in pine forest", hilly: "among pine-clad hills" },
  [BIOME.jungle]: { flat: "in jungle", hilly: "among jungle-covered hills" },
  [BIOME.steppe]: { flat: "on the steppe", hilly: "among dry hills" },
  [BIOME.desert]: { flat: "in the desert", hilly: "among barren desert hills" },
  [BIOME.tundra]: { flat: "on the tundra", hilly: "among bleak hills" },
  [BIOME.snow]: { flat: "on snowfields", hilly: "among snowbound hills" },
  [BIOME.swamp]: { flat: "in marshland", hilly: "among boggy hills" },
};

/** "It lies on the coast, by a river, among forested hills." or "" when there's nothing to say. */
export function geographySentence(context: MapContext, location: MapLocation): string {
  const around = surroundings(context, location);
  if (around.onWater) {
    return isAreaKind(location.kind) ? "" : "It lies out on the water.";
  }
  const phrases: string[] = [];
  if (around.island === "small") phrases.push("on a small island");
  else if (around.island === "island") phrases.push("on an island");
  if (around.coast && around.island === "none") phrases.push("on the coast");
  if (around.lake) phrases.push("by a lake");
  if (around.river) phrases.push("on a river");
  if (around.relief === "peaks") {
    phrases.push(around.biome === BIOME.snow || around.biome === BIOME.tundra ? "among snow-capped peaks" : "high in the mountains");
  } else if (around.relief === "mountains") {
    phrases.push("in the mountains");
  } else if (around.biome !== null) {
    const ground = GROUND[around.biome];
    if (ground) phrases.push(around.relief === "hills" ? ground.hilly : ground.flat);
  }
  if (phrases.length === 0) return "";
  return `${isAreaKind(location.kind) ? "Its heart lies" : "It lies"} ${phrases.join(", ")}.`;
}

/** The closest named places (not area labels), nearest first. */
export function nearbyPlaces(
  context: MapContext,
  location: MapLocation,
  limit = 3,
): { location: MapLocation; cells: number; direction: string }[] {
  const { terrain } = context;
  const reach = Math.hypot(terrain.width, terrain.height) * 0.3;
  return context.locations
    .filter((other) => other.id !== location.id && other.name.trim() && !isAreaKind(other.kind))
    .map((other) => ({
      location: other,
      cells: cellDistance(location, other, terrain),
      direction: compassDirection((other.x - location.x) * terrain.width, (other.y - location.y) * terrain.height),
    }))
    .filter((item) => item.cells <= reach && item.cells > 0.01)
    .sort((a, b) => a.cells - b.cells)
    .slice(0, limit);
}

export function locationKeys(location: MapLocation): string[] {
  return [...new Set([location.name, ...location.aliases].map((key) => key.trim()).filter(Boolean))];
}

/** Title, keywords and content for a lorebook entry about this location. */
export function composeEntry(
  context: MapContext,
  location: MapLocation,
  options: ComposeOptions = DEFAULT_COMPOSE,
): { title: string; keys: string[]; content: string } {
  const name = location.name.trim() || "This place";
  const info = kindInfo(location.kind);
  const mapName = context.name.trim();
  const where = partOfMap(location.x, location.y);
  const paragraphs = [`${name} is ${info.noun} in ${where}${mapName ? ` of ${mapName}` : " of the map"}.`];

  if (options.description && location.description.trim()) paragraphs.push(location.description.trim());

  if (options.geography) {
    const sentence = geographySentence(context, location);
    if (sentence) paragraphs.push(sentence);
  }

  if (options.nearby && !isAreaKind(location.kind)) {
    const places = nearbyPlaces(context, location);
    if (places.length > 0) {
      const list = places.map(
        (place) =>
          `${place.location.name.trim()}, ${kindInfo(place.location.kind).noun}, ${formatDistance(place.cells, context.settings)} to the ${place.direction}`,
      );
      paragraphs.push(`Nearby: ${list.join("; ")}.`);
    }
  }

  return { title: location.name.trim(), keys: locationKeys(location), content: paragraphs.join("\n\n") };
}
