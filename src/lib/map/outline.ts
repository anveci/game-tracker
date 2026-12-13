/**
 * Land from an outline: the cells inside a hand-drawn closed shape become land, low at the drawn coast and
 * rising inland in gentle, noisy hills. Pure; the editor calls it once when the outline is let go.
 * Not in World Editor's library (which `brush.ts` and the rest are copied from).
 */

import { createNoise2D, fbm } from "./noise";
import { createRandom } from "./random";
import { BIOME, SEA_LEVEL, type Biome, type CellRect, type Terrain } from "./terrain";

/** The area an outline encloses, in square cells (shoelace formula). */
export function outlineArea(outline: readonly [number, number][]): number {
  let twice = 0;
  for (let index = 0; index < outline.length; index++) {
    const [ax, ay] = outline[index];
    const [bx, by] = outline[(index + 1) % outline.length];
    twice += ax * by - bx * ay;
  }
  return Math.abs(twice) / 2;
}

/** Cells inside the outline (cell centres, even-odd rule), as a mask over `rect`. */
function rasterize(outline: readonly [number, number][], rect: CellRect): Uint8Array {
  const width = rect.x1 - rect.x0;
  const mask = new Uint8Array(width * (rect.y1 - rect.y0));
  const crossings: number[] = [];
  for (let y = rect.y0; y < rect.y1; y++) {
    const cy = y + 0.5;
    crossings.length = 0;
    for (let index = 0; index < outline.length; index++) {
      const [ax, ay] = outline[index];
      const [bx, by] = outline[(index + 1) % outline.length];
      if ((ay <= cy && by > cy) || (by <= cy && ay > cy)) crossings.push(ax + ((cy - ay) / (by - ay)) * (bx - ax));
    }
    crossings.sort((a, b) => a - b);
    for (let index = 0; index + 1 < crossings.length; index += 2) {
      // Cells whose centre x + 0.5 lies between this pair of crossings.
      const from = Math.max(rect.x0, Math.ceil(crossings[index] - 0.5));
      const to = Math.min(rect.x1 - 1, Math.floor(crossings[index + 1] - 0.5));
      for (let x = from; x <= to; x++) mask[(y - rect.y0) * width + (x - rect.x0)] = 1;
    }
  }
  return mask;
}

/** Distance in cells from each masked cell to the nearest unmasked one (two-pass chamfer). */
function distanceInside(mask: Uint8Array, width: number, height: number): Float32Array {
  const far = width + height;
  const distance = new Float32Array(mask.length);
  for (let index = 0; index < mask.length; index++) distance[index] = mask[index] ? far : 0;
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : distance[y * width + x]);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (!mask[index]) continue;
      distance[index] = Math.min(distance[index], at(x - 1, y) + 1, at(x, y - 1) + 1, at(x - 1, y - 1) + Math.SQRT2, at(x + 1, y - 1) + Math.SQRT2);
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const index = y * width + x;
      if (!mask[index]) continue;
      distance[index] = Math.min(distance[index], at(x + 1, y) + 1, at(x, y + 1) + 1, at(x + 1, y + 1) + Math.SQRT2, at(x - 1, y + 1) + Math.SQRT2);
    }
  }
  return distance;
}

/**
 * Fills a closed outline (points in cells; the last joins the first) with land. Water inside becomes
 * `biome` ground; land already there keeps its biome and is only ever raised, never lowered. `hills` 0–1
 * sets how high the middle rises. Returns the cells changed.
 */
export function fillOutline(
  terrain: Terrain,
  outline: readonly [number, number][],
  options: { biome: Biome; hills: number; seed: string },
): CellRect | null {
  if (outline.length < 3 || outlineArea(outline) < 1) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of outline) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const rect: CellRect = {
    x0: Math.max(0, Math.floor(minX)),
    y0: Math.max(0, Math.floor(minY)),
    x1: Math.min(terrain.width, Math.ceil(maxX) + 1),
    y1: Math.min(terrain.height, Math.ceil(maxY) + 1),
  };
  if (rect.x0 >= rect.x1 || rect.y0 >= rect.y1) return null;

  const boxWidth = rect.x1 - rect.x0;
  const boxHeight = rect.y1 - rect.y0;
  const mask = rasterize(outline, rect);
  const distance = distanceInside(mask, boxWidth, boxHeight);
  const noise = createNoise2D(createRandom(options.seed, "outline"));
  const biome = options.biome === BIOME.lake ? BIOME.grassland : options.biome;
  // How high the middle of a large shape gets above the shore, before noise.
  const peak = 10 + 80 * Math.max(0, Math.min(1, options.hills));
  // Inland rise: most of it within the first dozen cells, so small islands still get some relief.
  const reach = 7;

  let changed: CellRect | null = null;
  const { width, elevation, biome: biomes } = terrain;
  for (let y = rect.y0; y < rect.y1; y++) {
    for (let x = rect.x0; x < rect.x1; x++) {
      const local = (y - rect.y0) * boxWidth + (x - rect.x0);
      if (!mask[local]) continue;
      const index = y * width + x;
      const rise = 1 - Math.exp(-(distance[local] - 0.5) / reach);
      const roughness = 0.55 + 0.45 * fbm(noise, x / 22, y / 22, 4);
      const target = SEA_LEVEL + 4 + Math.max(0, rise) * peak * roughness;
      const wasWater = elevation[index] < SEA_LEVEL || biomes[index] === BIOME.lake;
      if (!wasWater && elevation[index] >= target) continue;
      if (wasWater) biomes[index] = biome;
      elevation[index] = Math.max(elevation[index], target);
      changed = changed
        ? { x0: Math.min(changed.x0, x), y0: Math.min(changed.y0, y), x1: Math.max(changed.x1, x + 1), y1: Math.max(changed.y1, y + 1) }
        : { x0: x, y0: y, x1: x + 1, y1: y + 1 };
    }
  }
  return changed;
}
