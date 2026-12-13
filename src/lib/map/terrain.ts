/**
 * Terrain: the painted grid under a map. Each cell has an elevation (0–255, sea below `SEA_LEVEL`) and a
 * biome. Mountains, snowcaps and beaches aren't biomes; the renderer derives them from elevation, so
 * sculpting a peak gives it rock and snow on its own. Client-safe.
 */

export const SEA_LEVEL = 96;

export const BIOME = {
  grassland: 0,
  forest: 1,
  taiga: 2,
  jungle: 3,
  steppe: 4,
  desert: 5,
  tundra: 6,
  snow: 7,
  swamp: 8,
  /** Fresh water: drawn as water at any elevation. */
  lake: 9,
} as const;

export type Biome = (typeof BIOME)[keyof typeof BIOME];

/** In the order the paint palette shows them. */
export const BIOMES: { id: Biome; label: string; noun: string }[] = [
  { id: BIOME.grassland, label: "Grassland", noun: "grassland" },
  { id: BIOME.forest, label: "Forest", noun: "forest" },
  { id: BIOME.taiga, label: "Pine forest", noun: "pine forest" },
  { id: BIOME.jungle, label: "Jungle", noun: "jungle" },
  { id: BIOME.steppe, label: "Steppe", noun: "steppe" },
  { id: BIOME.desert, label: "Desert", noun: "desert" },
  { id: BIOME.tundra, label: "Tundra", noun: "tundra" },
  { id: BIOME.snow, label: "Snow and ice", noun: "snowfields" },
  { id: BIOME.swamp, label: "Swamp", noun: "marshland" },
  { id: BIOME.lake, label: "Lake", noun: "lake" },
];

export const BIOME_COUNT = 10;

export type Terrain = {
  width: number;
  height: number;
  /** 0–255; fractional while editing so gentle brushes accumulate. */
  elevation: Float32Array;
  biome: Uint8Array;
};

export type CellRect = { x0: number; y0: number; x1: number; y1: number };

export function createTerrain(width: number, height: number): Terrain {
  return { width, height, elevation: new Float32Array(width * height), biome: new Uint8Array(width * height) };
}

export function cloneTerrain(terrain: Terrain): Terrain {
  return {
    width: terrain.width,
    height: terrain.height,
    elevation: terrain.elevation.slice(),
    biome: terrain.biome.slice(),
  };
}

/** Height above the sea as 0 (shore) to 1 (highest peak); negative below sea level, down to -1. */
export function landHeight(elevation: number): number {
  return elevation >= SEA_LEVEL ? (elevation - SEA_LEVEL) / (255 - SEA_LEVEL) : (elevation - SEA_LEVEL) / SEA_LEVEL;
}

export function isWater(terrain: Terrain, index: number): boolean {
  return terrain.elevation[index] < SEA_LEVEL || terrain.biome[index] === BIOME.lake;
}

// ---------------------------------------------------------------------------
// Serialisation: [version, elevation bytes…, biome bytes…], compressed by the caller.
// ---------------------------------------------------------------------------

export const TERRAIN_FORMAT = 1;

export function packTerrain(terrain: Terrain): Uint8Array {
  const cells = terrain.width * terrain.height;
  const bytes = new Uint8Array(1 + cells * 2);
  bytes[0] = TERRAIN_FORMAT;
  for (let index = 0; index < cells; index++) {
    const value = Math.round(terrain.elevation[index]);
    bytes[1 + index] = value < 0 ? 0 : value > 255 ? 255 : value;
  }
  bytes.set(terrain.biome, 1 + cells);
  return bytes;
}

/** Throws if the bytes don't hold a terrain of this size. */
export function unpackTerrain(bytes: Uint8Array, width: number, height: number): Terrain {
  const cells = width * height;
  if (bytes[0] !== TERRAIN_FORMAT || bytes.length !== 1 + cells * 2) {
    throw new Error("The terrain data doesn't match the map's size.");
  }
  const terrain = createTerrain(width, height);
  for (let index = 0; index < cells; index++) terrain.elevation[index] = bytes[1 + index];
  for (let index = 0; index < cells; index++) {
    const biome = bytes[1 + cells + index];
    terrain.biome[index] = biome < BIOME_COUNT ? biome : BIOME.grassland;
  }
  return terrain;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
  }
  return btoa(binary);
}

export function base64ToBytes(text: string): Uint8Array {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}
