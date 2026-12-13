/**
 * Combining maps of a world into one bigger map. Each map keeps its real size (from its distance scale),
 * placed on a shared plane measured in kilometres. The combined map covers their bounding box with square
 * cells, as fine as the most detailed map's where the size limits allow. Where maps overlap, the one placed
 * later lies on top.
 *
 * Seams can be blended: the border between maps wanders a little and the ground eases across it, so
 * coasts and ranges join instead of meeting along straight cuts. Paths and locations come along, keeping
 * their lorebook links. Pure and client-safe.
 */

import { distanceField } from "./generate";
import {
  MAP_LIMITS,
  newId,
  type AreaKm,
  type CombineInfo,
  type CombinedLayout,
  type KeptArea,
  type MapLocation,
  type MapPath,
  type Origin,
} from "./model";
import { clamp, createNoise2D, fbm, smoothstep } from "./noise";
import { keptPart, kmPerCell, seamRadius, seamWander, sizeKm, type PieceInfo, type Placement } from "./placement";
import { createRandom } from "./random";
import { BIOME, SEA_LEVEL, createTerrain, type Terrain } from "./terrain";

// The light parts (scales, placements, sync status) live in ./placement, for pages that don't combine.
export * from "./placement";

type Bounds = { x0: number; y0: number; x1: number; y1: number; finest: number };

/** The area the placed maps (and any extra areas) cover, and the finest cell size among the maps. */
function boundsOf(maps: PieceInfo[], placements: Placement[], extra: AreaKm[]): Bounds {
  const byId = new Map(maps.map((map) => [map.id, map]));
  const bounds = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity, finest: Infinity };
  const include = (x: number, y: number, width: number, height: number) => {
    bounds.x0 = Math.min(bounds.x0, x);
    bounds.y0 = Math.min(bounds.y0, y);
    bounds.x1 = Math.max(bounds.x1, x + width);
    bounds.y1 = Math.max(bounds.y1, y + height);
  };
  for (const placement of placements) {
    const map = byId.get(placement.id);
    if (!map) continue;
    const size = sizeKm(map);
    include(placement.x, placement.y, size.width, size.height);
    bounds.finest = Math.min(bounds.finest, kmPerCell(map.settings));
  }
  for (const area of extra) include(area.x, area.y, area.widthKm, area.heightKm);
  return bounds;
}

/**
 * Size and position of the map that covers all the placed maps, plus any extra areas that must stay on it.
 * `fallbackCell` is the cell size to use when no map is left to take it from.
 */
export function combinedLayout(maps: PieceInfo[], placements: Placement[], extra: AreaKm[] = [], fallbackCell?: number): CombinedLayout {
  const { x0, y0, x1, y1, finest: found } = boundsOf(maps, placements, extra);
  const finest = Number.isFinite(found) ? found : fallbackCell;
  if (finest === undefined || !Number.isFinite(x0)) throw new Error("Place at least one map.");

  const spanX = x1 - x0;
  const spanY = y1 - y0;
  let cell = Math.max(finest, spanX / MAP_LIMITS.maxSide, spanY / MAP_LIMITS.maxSide, Math.sqrt((spanX * spanY) / MAP_LIMITS.maxCells));
  let width = 0;
  let height = 0;
  for (;;) {
    width = Math.max(MAP_LIMITS.minSide, Math.ceil(spanX / cell - 1e-9));
    height = Math.max(MAP_LIMITS.minSide, Math.ceil(spanY / cell - 1e-9));
    if (width <= MAP_LIMITS.maxSide && height <= MAP_LIMITS.maxSide && width * height <= MAP_LIMITS.maxCells) break;
    // Rounding up to whole cells tipped it over the limits: widen the cells a little.
    cell *= 1.01;
  }
  // Whole cells cover a little more than the maps; share the slack evenly around them.
  return {
    x: x0 - (width * cell - spanX) / 2,
    y: y0 - (height * cell - spanY) / 2,
    widthKm: width * cell,
    heightKm: height * cell,
    cellKm: cell,
    width,
    height,
    reduced: cell > finest * 1.001,
  };
}

export type CombineSource = PieceInfo & {
  terrain: Terrain;
  paths: MapPath[];
  locations: MapLocation[];
  /**
   * Cut from the combined map itself (a kept part, which takes in its old blended border): its cells stay
   * exactly as they are, the border doesn't wander across its edge, and only the maps around it ease
   * towards it. That keeps syncing repeatable, where blending ground that was blended already would wear
   * it down a little more every time.
   */
  frozen?: boolean;
};

export type CombinedMap = { layout: CombinedLayout; terrain: Terrain; paths: MapPath[]; locations: MapLocation[] };

type Piece = { source: CombineSource; x0: number; y0: number; x1: number; y1: number; k: number };

/** Where no map lies: open sea. */
const OPEN_SEA = SEA_LEVEL * 0.35;
/**
 * Seam handling, in cells of the combined map. An edge facing empty space is continued outward (mirrored)
 * and faded into the sea over a distance that varies along it; borders between maps wander, and heights
 * ease across them. All grow with the map, so long borders still look natural.
 */
const extendReach = (cells: number) => Math.max(16, cells * 0.06);

const round5 = (value: number) => Math.round(value * 100_000) / 100_000;

/**
 * Composites the placed maps (later placements on top) into one terrain, with their paths and locations,
 * each marked with its `origin`. Into `options.layout` when given, else one that just covers the maps.
 */
export function combineMaps(
  sources: CombineSource[],
  placements: Placement[],
  options: { blend: boolean; layout?: CombinedLayout },
): CombinedMap {
  const byId = new Map(sources.map((source) => [source.id, source]));
  const pieces: Piece[] = placements.flatMap((placement) => {
    const source = byId.get(placement.id);
    if (!source) return [];
    const k = kmPerCell(source.settings);
    return [{ source, x0: placement.x, y0: placement.y, x1: placement.x + source.width * k, y1: placement.y + source.height * k, k }];
  });
  const layout = options.layout ?? combinedLayout(sources, placements);
  const { width, height, cellKm } = layout;
  const terrain = createTerrain(width, height);
  const owner = new Int16Array(width * height);
  // Cells of frozen pieces, which must come out exactly as they went in.
  const fixed = new Uint8Array(width * height);
  const topmost = (x: number, y: number) => {
    for (let index = pieces.length - 1; index >= 0; index--) {
      const piece = pieces[index];
      if (x >= piece.x0 && x < piece.x1 && y >= piece.y0 && y < piece.y1) return index;
    }
    return -1;
  };

  // A cell inside a map takes that map's terrain (the top map's where they overlap). With blending, the
  // border between two maps wanders: near it, a cell may take the neighbouring map's terrain, continued
  // past that map's edge as a mirror image. Borders with empty space never move, so nothing inside a map
  // turns into open sea.
  const noise = options.blend ? createNoise2D(createRandom("combine", "seams")) : null;
  const longSide = Math.max(width, height);
  const wanderCells = seamWander(longSide);
  const amplitude = wanderCells * cellKm;
  const frequency = 0.9 / wanderCells;
  const read = { elevation: 0, biome: 0 };
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const index = j * width + i;
      const px = layout.x + (i + 0.5) * cellKm;
      const py = layout.y + (j + 0.5) * cellKm;
      let chosen = topmost(px, py);
      let mirrored = false;
      if (noise && chosen >= 0 && !pieces[chosen].source.frozen) {
        const neighbour = topmost(
          px + wobble(noise, i * frequency + 101, j * frequency) * amplitude,
          py + wobble(noise, i * frequency, j * frequency + 101) * amplitude,
        );
        if (neighbour >= 0 && neighbour !== chosen && !pieces[neighbour].source.frozen) {
          chosen = neighbour;
          mirrored = true;
        }
      }
      owner[index] = chosen;
      if (chosen >= 0 && pieces[chosen].source.frozen) fixed[index] = 1;
      if (chosen < 0) {
        terrain.elevation[index] = OPEN_SEA;
        terrain.biome[index] = BIOME.grassland;
      } else {
        sample(pieces[chosen], px, py, cellKm, read, mirrored);
        terrain.elevation[index] = read.elevation;
        terrain.biome[index] = read.biome;
      }
    }
  }

  if (noise) {
    extendIntoSea(terrain, owner, pieces, layout, noise, extendReach(longSide));
    blendSeams(terrain, owner, pieces.map((piece) => piece.source.frozen === true), fixed, seamRadius(longSide));
  }
  return { layout, terrain, paths: placePaths(pieces, layout), locations: placeLocations(pieces, layout) };
}

/**
 * Reads a map's terrain at a point of the plane: averaged over the cell when shrinking, else bilinear.
 * With `mirror`, a point outside the map reads its reflection across the nearest edge.
 */
function sample(
  piece: Piece,
  px: number,
  py: number,
  cellKm: number,
  out: { elevation: number; biome: number },
  mirror: boolean,
) {
  const { source, x0, y0, x1, y1, k } = piece;
  const sw = source.width;
  const sh = source.height;
  const elevation = source.terrain.elevation;
  if (mirror) {
    px = reflect(px, x0, x1);
    py = reflect(py, y0, y1);
  }
  const u = clamp((px - x0) / k, 0, sw - 1e-6);
  const v = clamp((py - y0) / k, 0, sh - 1e-6);
  const ratio = cellKm / k;

  if (ratio > 1.5) {
    const n = Math.min(6, Math.ceil(ratio));
    let sum = 0;
    for (let a = 0; a < n; a++) {
      const su = clamp(u + ((a + 0.5) / n - 0.5) * ratio, 0, sw - 1e-6);
      for (let b = 0; b < n; b++) {
        const sv = clamp(v + ((b + 0.5) / n - 0.5) * ratio, 0, sh - 1e-6);
        sum += elevation[Math.floor(sv) * sw + Math.floor(su)];
      }
    }
    out.elevation = sum / (n * n);
  } else {
    const fx = clamp(u - 0.5, 0, sw - 1);
    const fy = clamp(v - 0.5, 0, sh - 1);
    const ix = Math.min(sw - 2, Math.floor(fx));
    const iy = Math.min(sh - 2, Math.floor(fy));
    const tx = fx - ix;
    const ty = fy - iy;
    const i00 = iy * sw + ix;
    out.elevation =
      elevation[i00] * (1 - tx) * (1 - ty) +
      elevation[i00 + 1] * tx * (1 - ty) +
      elevation[i00 + sw] * (1 - tx) * ty +
      elevation[i00 + sw + 1] * tx * ty;
  }
  out.biome = source.terrain.biome[Math.floor(v) * sw + Math.floor(u)];
}

/** Reflects a coordinate back into [low, high] across the edge it's past. */
function reflect(value: number, low: number, high: number): number {
  if (value < low) value = low + (low - value);
  else if (value > high) value = high - (value - high);
  return clamp(value, low, high);
}

/** Noise stretched to cover about -1 to 1 (plain fBm mostly stays within ±0.4). */
function wobble(noise: ReturnType<typeof createNoise2D>, x: number, y: number, octaves = 3): number {
  return clamp(fbm(noise, x, y, octaves) * 2.4, -1, 1);
}

/**
 * Fills empty space near maps with their edges continued outward (mirrored) and faded into open sea.
 * Where an edge is land, the new shore lies a varying distance out, so a coast that ran off a map's edge
 * winds naturally through the new sea instead of stopping at a straight line. Near several maps the
 * continuations are weighted by distance, so the nearest edge always matches exactly.
 *
 * Just past the edge the ground carries on the way it was going before the mirror takes over, and the
 * fall towards the shore starts gently: a plain mirror folds the ground into a crease, which the shading
 * shows as a straight line along the edge.
 */
function extendIntoSea(
  terrain: Terrain,
  owner: Int16Array,
  pieces: Piece[],
  layout: CombinedLayout,
  noise: ReturnType<typeof createNoise2D>,
  reachCells: number,
) {
  const { width, height, cellKm } = layout;
  const reach = reachCells * cellKm;
  const furthest = reach * 1.7;
  const frequency = 0.4 / reachCells;
  const nearest = (0.5 * cellKm) ** 2;
  const ease = reach * 0.3;
  const read = { elevation: 0, biome: 0 };
  const edge = { elevation: 0, biome: 0 };
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const index = j * width + i;
      if (owner[index] >= 0) continue;
      const px = layout.x + (i + 0.5) * cellKm;
      const py = layout.y + (j + 0.5) * cellKm;
      const roughness = wobble(noise, i * frequency, j * frequency, 5);
      let total = 0;
      let weighted = 0;
      let strongest = 0;
      let biome: number = BIOME.grassland;
      for (const piece of pieces) {
        const dx = px < piece.x0 ? piece.x0 - px : px > piece.x1 ? px - piece.x1 : 0;
        const dy = py < piece.y0 ? piece.y0 - py : py > piece.y1 ? py - piece.y1 : 0;
        const distance = Math.hypot(dx, dy);
        if (distance >= furthest) continue;
        sample(piece, px, py, cellKm, read, true);
        // Near the edge, lean from the mirror image towards its point reflection through the edge, which
        // continues the slope instead of reversing it.
        sample(piece, clamp(px, piece.x0, piece.x1 - 1e-6), clamp(py, piece.y0, piece.y1 - 1e-6), cellKm, edge, false);
        const ground = clamp(read.elevation + 2 * (edge.elevation - read.elevation) * (1 - smoothstep(0, ease, distance)), 0, 255);
        // Distance with a gentle start, so the fall towards the shore doesn't begin with a crease either.
        const run = distance < ease ? (distance * distance) / (2 * ease) : distance - ease / 2;
        let value: number;
        if (ground >= SEA_LEVEL) {
          // The shore lies further out off high ground (headlands) than off low ground (bays), and
          // wanders. Land slopes down to it; beyond, shallow sea deepens into the open sea.
          const rise = (ground - SEA_LEVEL) / (255 - SEA_LEVEL);
          const shore = reach * clamp(0.35 + rise * 1.5 + roughness * 0.55, 0.04, 1.2);
          value =
            run < shore
              ? SEA_LEVEL + (ground - SEA_LEVEL) * Math.pow(1 - run / shore, 0.75)
              : SEA_LEVEL - 1 - (SEA_LEVEL - 1 - OPEN_SEA) * smoothstep(shore, Math.max(shore, furthest - reach * 0.1), run);
        } else {
          value = ground + (OPEN_SEA - ground) * smoothstep(0, furthest, distance);
        }
        // A map's pull fades out before its reach ends, so there's no step where it stops counting.
        const weight = (1 / (distance * distance + nearest)) * (1 - smoothstep(furthest * 0.5, furthest, distance));
        total += weight;
        weighted += weight * value;
        if (weight > strongest) {
          strongest = weight;
          biome = read.biome;
        }
      }
      if (total === 0) continue;
      terrain.elevation[index] = weighted / total;
      terrain.biome[index] = biome;
    }
  }
}

/**
 * Eases the ground across borders between two maps. Near a border, each side's broad shape (its blurred
 * height, from its own cells only) is shifted towards the blurred height of both sides together, while its
 * fine detail stays. Steps vanish without the border flattening into a band. The `fixed` cells of frozen
 * pieces (kept parts) don't move: the other side eases towards them, and two frozen pieces meet as they are.
 */
function blendSeams(terrain: Terrain, owner: Int16Array, frozen: boolean[], fixed: Uint8Array, radius: number) {
  const { width, height, elevation } = terrain;
  const cells = width * height;
  const pieceCount = frozen.length;
  const seam = new Uint8Array(cells);
  const differs = (o: number, other: number) => other >= 0 && other !== o && !(frozen[o] && frozen[other]);
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const index = j * width + i;
      const o = owner[index];
      if (o < 0) continue;
      if (
        (i > 0 && differs(o, owner[index - 1])) ||
        (i < width - 1 && differs(o, owner[index + 1])) ||
        (j > 0 && differs(o, owner[index - width])) ||
        (j < height - 1 && differs(o, owner[index + width]))
      ) {
        seam[index] = 1;
      }
    }
  }
  if (!seam.includes(1)) return;
  const reach = radius * 2;
  const distance = distanceField(seam, width, height, reach);
  const together = smoothBlur(elevation, width, height, radius);

  // Each side's own broad shape: a blur of its cells only (normalised by how many of them were nearby).
  const own = new Float32Array(cells);
  const values = new Float32Array(cells);
  const weights = new Float32Array(cells);
  for (let o = 0; o < pieceCount; o++) {
    let present = false;
    for (let index = 0; index < cells; index++) {
      const mine = owner[index] === o;
      values[index] = mine ? elevation[index] : 0;
      weights[index] = mine ? 1 : 0;
      present ||= mine;
    }
    if (!present) continue;
    const sum = smoothBlur(values, width, height, radius);
    const count = smoothBlur(weights, width, height, radius);
    for (let index = 0; index < cells; index++) {
      if (owner[index] === o && distance[index] < reach) own[index] = count[index] > 1e-6 ? sum[index] / count[index] : elevation[index];
    }
  }

  for (let index = 0; index < cells; index++) {
    if (distance[index] >= reach || owner[index] < 0 || fixed[index]) continue;
    const fade = 1 - smoothstep(0, reach, distance[index]);
    elevation[index] = Math.max(0, Math.min(255, elevation[index] + (together[index] - own[index]) * fade));
  }
}

/** Two box-blur passes: close to a Gaussian of about this radius. */
function smoothBlur(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  const half = Math.max(1, Math.round(radius / 2));
  return boxBlur(boxBlur(values, width, height, half), width, height, half);
}

/** Separable box blur with clamped edges. */
function boxBlur(values: Float32Array, width: number, height: number, radius: number): Float32Array {
  const across = new Float32Array(values.length);
  const out = new Float32Array(values.length);
  const span = radius * 2 + 1;
  for (let j = 0; j < height; j++) {
    const row = j * width;
    let sum = 0;
    for (let i = -radius; i <= radius; i++) sum += values[row + clamp(i, 0, width - 1)];
    for (let i = 0; i < width; i++) {
      across[row + i] = sum / span;
      sum += values[row + Math.min(width - 1, i + radius + 1)] - values[row + Math.max(0, i - radius)];
    }
  }
  for (let i = 0; i < width; i++) {
    let sum = 0;
    for (let j = -radius; j <= radius; j++) sum += across[clamp(j, 0, height - 1) * width + i];
    for (let j = 0; j < height; j++) {
      out[j * width + i] = sum / span;
      sum += across[Math.min(height - 1, j + radius + 1) * width + i] - across[Math.max(0, j - radius) * width + i];
    }
  }
  return out;
}

/** True if no map placed above `index` covers the point. */
function visible(pieces: Piece[], index: number, x: number, y: number): boolean {
  for (let above = index + 1; above < pieces.length; above++) {
    const piece = pieces[above];
    if (x >= piece.x0 && x < piece.x1 && y >= piece.y0 && y < piece.y1) return false;
  }
  return true;
}

/** Moves each map's paths onto the combined map. A path that runs under a map placed above it is cut there. */
function placePaths(pieces: Piece[], layout: CombinedLayout): MapPath[] {
  const used = new Set<string>();
  const placed: MapPath[] = [];
  pieces.forEach((piece, index) => {
    const { source, x0, y0, k } = piece;
    const widthKm = source.width * k;
    const heightKm = source.height * k;
    for (const path of source.paths) {
      const runs: number[][] = [];
      let run: number[] = [];
      for (let p = 0; p + 1 < path.points.length; p += 2) {
        const x = x0 + path.points[p] * widthKm;
        const y = y0 + path.points[p + 1] * heightKm;
        if (!visible(pieces, index, x, y)) {
          if (run.length >= 4) runs.push(run);
          run = [];
          continue;
        }
        run.push(round5(clamp((x - layout.x) / layout.widthKm, 0, 1)), round5(clamp((y - layout.y) / layout.heightKm, 0, 1)));
      }
      if (run.length >= 4) runs.push(run);
      runs.forEach((points, part) => {
        const id = part === 0 && !used.has(path.id) ? path.id : newId();
        used.add(id);
        placed.push({
          ...path,
          id,
          points,
          origin: { mapId: source.id, id: path.id, part },
          // River widths are in cells, which may be bigger or smaller here.
          ...(path.widths
            ? { widths: path.widths.map((w) => Math.max(0.12, Math.round(((w * k) / layout.cellKm) * 100) / 100)) as [number, number] }
            : {}),
        });
      });
    }
  });
  return placed;
}

/** Moves every location onto the combined map, keeping its lorebook link. Repeated ids get new ones. */
function placeLocations(pieces: Piece[], layout: CombinedLayout): MapLocation[] {
  const used = new Set<string>();
  const placed: MapLocation[] = [];
  for (const { source, x0, y0, k } of pieces) {
    for (const location of source.locations) {
      const x = x0 + location.x * source.width * k;
      const y = y0 + location.y * source.height * k;
      const id = used.has(location.id) ? newId() : location.id;
      used.add(id);
      placed.push({
        ...location,
        id,
        x: round5(clamp((x - layout.x) / layout.widthKm, 0, 1)),
        y: round5(clamp((y - layout.y) / layout.heightKm, 0, 1)),
        origin: { mapId: source.id, id: location.id },
      });
    }
  }
  return placed;
}

// ---------------------------------------------------------------------------
// Syncing a combined map with the maps it's made from
// ---------------------------------------------------------------------------

/** The record a combined map keeps of how it was made, as of now. */
export function combineInfo(
  sources: PieceInfo[],
  placements: Placement[],
  options: { layout: CombinedLayout; blend: boolean; revisions: Record<string, number>; kept?: KeptArea[] },
): CombineInfo {
  const byId = new Map(sources.map((source) => [source.id, source]));
  return {
    sources: placements.flatMap((placement) => {
      const source = byId.get(placement.id);
      if (!source) return [];
      const size = sizeKm(source);
      return [{ mapId: placement.id, x: placement.x, y: placement.y, widthKm: size.width, heightKm: size.height }];
    }),
    kept: options.kept ?? [],
    blend: options.blend,
    layout: options.layout,
    revisions: Object.fromEntries(
      placements.flatMap((placement) => (placement.id in options.revisions ? [[String(placement.id), options.revisions[placement.id]]] : [])),
    ),
    syncedAt: new Date().toISOString(),
  };
}

export type CombinedContent = { terrain: Terrain; paths: MapPath[]; locations: MapLocation[] };

export type SyncInput = {
  /** The combined map as it is now. */
  current: CombinedContent;
  info: CombineInfo;
  /**
   * What its maps produced at the last sync. Without it, changes made on the combined map itself can't be
   * told apart from its maps', and are replaced.
   */
  base: CombinedContent | null;
  /** The maps to combine now and where they go, bottom to top (not deleted ones). */
  sources: CombineSource[];
  placements: Placement[];
  /** Maps that were in it but have been deleted: their part stays as it is. */
  gone: number[];
  blend: boolean;
  /** Each map's current revision. */
  revisions: Record<string, number>;
  /** Lay the map out afresh (after rearranging) rather than keeping its grid while everything still fits. */
  relayout: boolean;
};

export type SyncResult = CombinedContent & { info: CombineInfo; base: CombinedContent; layout: CombinedLayout };

const locationKey = (origin: Origin) => `${origin.mapId}:${origin.id}`;
const pathKey = (origin: Origin) => `${origin.mapId}:${origin.id}:${origin.part ?? 0}`;
const FIELDS = ["name", "kind", "description", "aliases", "entryId", "labelSize", "rotation"] as const;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

function sameLayout(a: CombinedLayout, b: CombinedLayout): boolean {
  return a.width === b.width && a.height === b.height && a.x === b.x && a.y === b.y && a.cellKm === b.cellKm;
}

/**
 * Brings a combined map up to date with its maps: a three-way merge between what the maps produced at the
 * last sync (`base`), the combined map now, and the maps now.
 *
 * - Terrain: cells changed on the combined map keep their change; the rest takes the maps' terrain.
 * - Paths: ones drawn on the combined map stay; the maps' paths are replaced by their current ones, except
 *   any deleted on the combined map.
 * - Locations: ones added on the combined map stay. A location from a map keeps whatever was changed on the
 *   combined map (field by field, and its position) and takes everything else from its map; one deleted on
 *   the combined map stays deleted; one gone from its map goes too, unless it was changed here.
 * - A deleted map's part, and everything that came from it, stays as it is and becomes the combined map's own.
 *   It goes back in as a map of its own, over the maps it covered, so its seams still blend.
 */
export function syncCombined(input: SyncInput): SyncResult {
  const { current, info, sources, placements, blend } = input;
  // The grid the combined map has now (normally the one its record says).
  const old: CombinedLayout =
    current.terrain.width === info.layout.width && current.terrain.height === info.layout.height
      ? info.layout
      : { ...info.layout, width: current.terrain.width, height: current.terrain.height, cellKm: info.layout.widthKm / current.terrain.width, heightKm: (current.terrain.height * info.layout.widthKm) / current.terrain.width };
  const base = input.base && input.base.terrain.width === old.width && input.base.terrain.height === old.height ? input.base : null;

  const gone = new Set(input.gone);
  const kept = [...info.kept, ...info.sources.flatMap((source, index) => (gone.has(source.mapId) ? [keptPart(info, index)] : []))];
  const isOwn = (item: { origin?: Origin }) => !item.origin || gone.has(item.origin.mapId);

  // What was changed on the combined map, and how far it reaches: it all has to stay on the map.
  const edited = new Uint8Array(old.width * old.height);
  if (base) {
    for (let index = 0; index < edited.length; index++) {
      if (Math.abs(current.terrain.elevation[index] - base.terrain.elevation[index]) > 0.5 || current.terrain.biome[index] !== base.terrain.biome[index]) {
        edited[index] = 1;
      }
    }
  }
  const own = ownExtent(edited, current, isOwn, old);
  const extra = own ? [...kept, own] : kept;

  // Keep the grid while everything still fits on it, so edits carry over cell for cell.
  const needed = boundsOf(sources, placements, extra);
  const fits =
    needed.x0 >= old.x - 1e-6 &&
    needed.y0 >= old.y - 1e-6 &&
    needed.x1 <= old.x + old.widthKm + 1e-6 &&
    needed.y1 <= old.y + old.heightKm + 1e-6;
  // A fresh layout that comes out the same size as the grid it would replace isn't worth shifting cells for.
  const fresh = input.relayout || !fits ? combinedLayout(sources, placements, extra, old.cellKm) : old;
  const layout =
    fits && fresh.width === old.width && fresh.height === old.height && Math.abs(fresh.cellKm - old.cellKm) <= old.cellKm * 1e-9
      ? old
      : fresh;
  const unchanged = sameLayout(layout, old);
  const move = (x: number, y: number): [number, number] =>
    unchanged
      ? [x, y]
      : [
          round5(clamp((old.x + x * old.widthKm - layout.x) / layout.widthKm, 0, 1)),
          round5(clamp((old.y + y * old.heightKm - layout.y) / layout.heightKm, 0, 1)),
        ];

  // Kept parts go in as maps of their own, cut from the combined map as it is, so their borders blend like
  // any other seam. Each lies just over the highest of the live maps it covered, under all the others.
  const byId = new Map(sources.map((source) => [source.id, source]));
  const stack = placements.flatMap((placement) => {
    const source = byId.get(placement.id);
    return source ? [{ source, placement }] : [];
  });
  kept.forEach((area, index) => {
    const piece = keptPiece(area, current.terrain, old, -1 - index);
    if (!piece) return;
    const below = stack.findLastIndex((entry) => area.over?.includes(entry.placement.id));
    stack.splice(below + 1, 0, piece);
  });
  const composite = combineMaps(
    stack.map((entry) => entry.source),
    stack.map((entry) => entry.placement),
    { blend, layout },
  );

  // Terrain: the maps' new terrain, except where it was changed here.
  const terrain = createTerrain(layout.width, layout.height);
  terrain.elevation.set(composite.terrain.elevation);
  terrain.biome.set(composite.terrain.biome);
  for (let j = 0; j < layout.height; j++) {
    for (let i = 0; i < layout.width; i++) {
      const index = j * layout.width + i;
      let from = index;
      if (!unchanged) {
        const oi = Math.floor((layout.x + (i + 0.5) * layout.cellKm - old.x) / old.cellKm);
        const oj = Math.floor((layout.y + (j + 0.5) * layout.cellKm - old.y) / old.cellKm);
        if (oi < 0 || oj < 0 || oi >= old.width || oj >= old.height) continue;
        from = oj * old.width + oi;
      }
      if (edited[from]) {
        terrain.elevation[index] = current.terrain.elevation[from];
        terrain.biome[index] = current.terrain.biome[from];
      }
    }
  }

  const used = new Set<string>();
  const unique = (id: string) => {
    const free = used.has(id) ? newId() : id;
    used.add(free);
    return free;
  };

  // Paths.
  const paths: MapPath[] = [];
  for (const path of current.paths) {
    if (!isOwn(path)) continue;
    const { origin: _origin, ...rest } = path;
    const points: number[] = [];
    for (let p = 0; p + 1 < path.points.length; p += 2) points.push(...move(path.points[p], path.points[p + 1]));
    paths.push({ ...rest, id: unique(path.id), points });
  }
  const currentPaths = new Map(current.paths.flatMap((path) => (path.origin && !isOwn(path) ? [[pathKey(path.origin), path] as const] : [])));
  const basePaths = base ? new Set(base.paths.flatMap((path) => (path.origin ? [pathKey(path.origin)] : []))) : null;
  for (const path of composite.paths) {
    const key = pathKey(path.origin!);
    if (basePaths?.has(key) && !currentPaths.has(key)) continue; // deleted on the combined map
    paths.push({ ...path, id: unique(currentPaths.get(key)?.id ?? path.id) });
  }

  // Locations.
  const locations: MapLocation[] = [];
  const keep = (location: MapLocation) => {
    const { origin: _origin, ...rest } = location;
    const [x, y] = move(location.x, location.y);
    locations.push({ ...rest, id: unique(location.id), x, y });
  };
  for (const location of current.locations) if (isOwn(location)) keep(location);
  const baseLocations = base ? new Map(base.locations.flatMap((location) => (location.origin ? [[locationKey(location.origin), location] as const] : []))) : null;
  const nextLocations = new Map(composite.locations.map((location) => [locationKey(location.origin!), location] as const));
  const seen = new Set<string>();
  for (const location of current.locations) {
    if (isOwn(location)) continue;
    const key = locationKey(location.origin!);
    seen.add(key);
    const was = baseLocations?.get(key);
    const now = nextLocations.get(key);
    const moved = was !== undefined && (location.x !== was.x || location.y !== was.y);
    const changed = was !== undefined && (moved || FIELDS.some((field) => !same(location[field], was[field])));
    if (now) {
      // What was changed here stays; everything else follows its map.
      const merged: MapLocation = { ...now, id: unique(location.id) };
      if (was) {
        for (const field of FIELDS) {
          if (!same(location[field], was[field])) (merged as Record<string, unknown>)[field] = location[field];
        }
        if (moved) [merged.x, merged.y] = move(location.x, location.y);
      }
      locations.push(merged);
    } else if (changed) {
      // Gone from its map (or its map was taken out), but changed here: it stays, as the combined map's own.
      keep(location);
    }
  }
  for (const [key, now] of nextLocations) {
    if (seen.has(key) || baseLocations?.has(key)) continue; // still here, or deleted on the combined map
    locations.push({ ...now, id: unique(now.id) });
  }

  return {
    terrain,
    paths,
    locations,
    layout,
    info: combineInfo(sources, placements, { layout, blend, revisions: input.revisions, kept }),
    base: { terrain: composite.terrain, paths: composite.paths, locations: composite.locations },
  };
}

/**
 * A kept part as a map of its own: the combined map's cells over it, snapped to its grid so that on an
 * unchanged grid they come back exactly.
 */
function keptPiece(
  area: AreaKm,
  terrain: Terrain,
  layout: CombinedLayout,
  id: number,
): { source: CombineSource; placement: Placement } | null {
  const k = layout.cellKm;
  const i0 = Math.max(0, Math.floor((area.x - layout.x) / k + 1e-6));
  const j0 = Math.max(0, Math.floor((area.y - layout.y) / k + 1e-6));
  const i1 = Math.min(layout.width, Math.ceil((area.x + area.widthKm - layout.x) / k - 1e-6));
  const j1 = Math.min(layout.height, Math.ceil((area.y + area.heightKm - layout.y) / k - 1e-6));
  const width = i1 - i0;
  const height = j1 - j0;
  if (width < 2 || height < 2) return null;
  const cut = createTerrain(width, height);
  for (let j = 0; j < height; j++) {
    const from = (j0 + j) * layout.width + i0;
    cut.elevation.set(terrain.elevation.subarray(from, from + width), j * width);
    cut.biome.set(terrain.biome.subarray(from, from + width), j * width);
  }
  return {
    source: {
      id,
      width,
      height,
      settings: { style: "parchment", relief: true, unit: "km", unitsPerCell: k },
      terrain: cut,
      paths: [],
      locations: [],
      frozen: true,
    },
    placement: { id, x: layout.x + i0 * k, y: layout.y + j0 * k },
  };
}

/** The area covering cells changed on the combined map and its own paths and locations, in kilometres. */
function ownExtent(
  edited: Uint8Array,
  current: CombinedContent,
  isOwn: (item: { origin?: Origin }) => boolean,
  layout: CombinedLayout,
): AreaKm | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const include = (x: number, y: number, size = 0) => {
    x0 = Math.min(x0, x);
    y0 = Math.min(y0, y);
    x1 = Math.max(x1, x + size);
    y1 = Math.max(y1, y + size);
  };
  for (let index = 0; index < edited.length; index++) {
    if (!edited[index]) continue;
    const i = index % layout.width;
    const j = (index - i) / layout.width;
    include(layout.x + i * layout.cellKm, layout.y + j * layout.cellKm, layout.cellKm);
  }
  for (const location of current.locations) {
    if (isOwn(location)) include(layout.x + location.x * layout.widthKm, layout.y + location.y * layout.heightKm);
  }
  for (const path of current.paths) {
    if (!isOwn(path)) continue;
    for (let p = 0; p + 1 < path.points.length; p += 2) {
      include(layout.x + path.points[p] * layout.widthKm, layout.y + path.points[p + 1] * layout.heightKm);
    }
  }
  return Number.isFinite(x0) ? { x: x0, y: y0, widthKm: Math.max(x1 - x0, 1e-6), heightKm: Math.max(y1 - y0, 1e-6) } : null;
}
