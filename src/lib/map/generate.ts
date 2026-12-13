/**
 * Procedural map generation: a seed and settings in, terrain and rivers out. Pure and environment-free,
 * so it runs in the browser (in a worker) and on the server (re-creating a damaged import).
 *
 * 1. Elevation: domain-warped fractal noise, shaped by a mask for the terrain type (a continent, islands,
 *    a coast, inland), with ridged noise for mountain ranges. Sea level is set so the requested share of
 *    the map is land.
 * 2. Climate: temperature from latitude and altitude, moisture from noise and distance to the sea, and a
 *    biome from the two.
 * 3. Water: a priority flood drains every cell to the sea (or off the map). Deep basins become lakes, and
 *    cells that collect enough rain become rivers, traced into polylines that widen downstream.
 */

import { BIOME, SEA_LEVEL, createTerrain, type Biome, type Terrain } from "./terrain";
import { mapDimensions, newId, type GeneratorSettings, type MapPath, type TerrainType } from "./model";
import { clamp, createNoise2D, fbm, lerp, ridged, smoothstep } from "./noise";
import { createRandom } from "./random";

export type GeneratedMap = { terrain: Terrain; rivers: MapPath[] };

type ShapeConfig = { frequency: number; noise: number; mask: number };

const SHAPES: Record<TerrainType, ShapeConfig> = {
  continent: { frequency: 1.9, noise: 1, mask: 0.95 },
  islands: { frequency: 3.6, noise: 1, mask: 0.45 },
  coast: { frequency: 2, noise: 0.9, mask: 1 },
  inland: { frequency: 2.2, noise: 1, mask: 0 },
};

/** How much latitude a map spans: small maps barely change climate top to bottom; huge ones reach the poles. */
const LATITUDE_SPAN = { small: 0.1, medium: 0.22, large: 0.42, huge: 1 } as const;

const NEIGHBOURS_X = [-1, 0, 1, -1, 1, -1, 0, 1];
const NEIGHBOURS_Y = [-1, -1, -1, 0, 0, 1, 1, 1];

export function generateMap(seed: string, settings: GeneratorSettings): GeneratedMap {
  const { width, height } = mapDimensions(settings.size, settings.shape);
  const cells = width * height;
  const terrain = createTerrain(width, height);

  const raw = new Float32Array(cells);
  const ridge = new Float32Array(cells);
  shapeElevation(seed, settings, width, height, raw, ridge);

  // Sea level: the elevation that leaves the requested share of cells above it.
  const sorted = raw.slice().sort();
  const landShare = clamp(settings.land, 0.05, 0.95);
  const sea = sorted[Math.min(cells - 1, Math.floor((1 - landShare) * cells))];
  const lowest = sorted[0];
  const highest = sorted[cells - 1];
  const mountains = clamp(settings.mountains, 0, 1);

  for (let index = 0; index < cells; index++) {
    const value = raw[index];
    if (value >= sea) {
      const above = (value - sea) / Math.max(1e-6, highest - sea);
      let height01 = Math.pow(above, 1.25) * (0.42 + mountains * 0.2);
      // Ranges rise away from the shore, so coasts stay walkable.
      const inland = smoothstep(0, 0.14, above);
      height01 += Math.pow(ridge[index], 1.7) * (0.2 + mountains * 0.85) * inland;
      terrain.elevation[index] = SEA_LEVEL + Math.min(1, height01) * (255 - SEA_LEVEL);
    } else {
      const depth = (sea - value) / Math.max(1e-6, sea - lowest);
      terrain.elevation[index] = (SEA_LEVEL - 1) * (1 - Math.pow(depth, 0.75) * 0.94);
    }
  }

  const moisture = assignClimate(seed, settings, terrain);
  const rivers = settings.rivers > 0 ? addWater(seed, settings, terrain, moisture) : [];
  return { terrain, rivers };
}

// ---------------------------------------------------------------------------
// Elevation
// ---------------------------------------------------------------------------

function shapeElevation(
  seed: string,
  settings: GeneratorSettings,
  width: number,
  height: number,
  raw: Float32Array,
  ridge: Float32Array,
) {
  const elevation = createNoise2D(createRandom(seed, "elevation"));
  const warpX = createNoise2D(createRandom(seed, "warp-x"));
  const warpY = createNoise2D(createRandom(seed, "warp-y"));
  const ridges = createNoise2D(createRandom(seed, "ridges"));
  const ranges = createNoise2D(createRandom(seed, "ranges"));
  const mask = shapeMask(settings.terrain, width, height, createRandom(seed, "layout"));

  const config = SHAPES[settings.terrain];
  const longSide = Math.max(width, height);
  // Enough octaves that the finest detail is about two cells across.
  const octaves = clamp(Math.ceil(Math.log2(longSide / (config.frequency * 2))), 4, 10);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const nx = x / longSide;
      const ny = y / longSide;
      // Warping the lookup bends coastlines and ranges into less regular shapes.
      const qx = nx + fbm(warpX, nx * 2.3, ny * 2.3, 3) * 0.11;
      const qy = ny + fbm(warpY, nx * 2.3, ny * 2.3, 3) * 0.11;
      const noise = fbm(elevation, qx * config.frequency, qy * config.frequency, octaves);
      raw[index] = noise * config.noise + mask[index] * config.mask;

      const crest = ridged(ridges, qx * 3.3 + 31.7, qy * 3.3 - 11.3, 5);
      const zone = smoothstep(-0.08, 0.38, fbm(ranges, nx * 1.5 + 7.1, ny * 1.5 + 3.9, 3));
      ridge[index] = crest * zone;
    }
  }
}

/** Large-scale bias per terrain type, roughly -1 (sea) to 1 (land). */
function shapeMask(type: TerrainType, width: number, height: number, random: () => number): Float32Array {
  const mask = new Float32Array(width * height);
  if (type === "inland") return mask;

  const edgeFalloff = (u: number, v: number) => {
    const edge = Math.min(u, 1 - u, v, 1 - v);
    return edge >= 0.12 ? 0 : (1 - edge / 0.12) ** 2 * 0.9;
  };
  const cx = 0.5 + (random() - 0.5) * 0.14;
  const cy = 0.5 + (random() - 0.5) * 0.14;
  const angle = random() * Math.PI * 2;
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / height;
      const distance = Math.hypot((u - cx) / 0.44, (v - cy) / 0.44);
      let value: number;
      if (type === "continent") {
        value = 0.55 - distance * 0.85 - edgeFalloff(u, v);
      } else if (type === "islands") {
        value = 0.2 - distance * 0.3 - edgeFalloff(u, v);
      } else {
        // Coast: land on the side the angle points away from.
        value = 0.08 - ((u - 0.5) * dirX + (v - 0.5) * dirY) * 1.7;
      }
      mask[y * width + x] = value;
    }
  }
  return mask;
}

// ---------------------------------------------------------------------------
// Climate and biomes
// ---------------------------------------------------------------------------

/** Sets every cell's biome (sea cells too, so raising the seabed later gives sensible land). Returns moisture. */
function assignClimate(seed: string, settings: GeneratorSettings, terrain: Terrain): Float32Array {
  const { width, height, elevation, biome } = terrain;
  const cells = width * height;
  const longSide = Math.max(width, height);
  const moistureNoise = createNoise2D(createRandom(seed, "moisture"));
  const temperatureNoise = createNoise2D(createRandom(seed, "temperature"));

  const sea = new Uint8Array(cells);
  for (let index = 0; index < cells; index++) sea[index] = elevation[index] < SEA_LEVEL ? 1 : 0;
  const toSea = distanceField(sea, width, height, longSide * 0.2);

  const span = LATITUDE_SPAN[settings.size];
  const moisture = new Float32Array(cells);
  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const latitude = settings.size === "huge" ? 1 - Math.abs(v - 0.5) * 1.9 : 0.58 + (v - 0.5) * span;
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const nx = x / longSide;
      const ny = y / longSide;
      const land = Math.max(0, (elevation[index] - SEA_LEVEL) / (255 - SEA_LEVEL));

      const temperature =
        latitude + settings.temperature * 0.3 - land * 0.62 + fbm(temperatureNoise, nx * 2, ny * 2, 3) * 0.06;
      const coastal = 1 - Math.min(1, toSea[index] / (longSide * 0.1));
      const wetness =
        (0.5 + fbm(moistureNoise, nx * 2.4 + 50, ny * 2.4, 5) * 0.55) * 0.75 +
        coastal * 0.25 +
        settings.rainfall * 0.3 +
        0.06;
      moisture[index] = clamp(wetness, 0, 1);
      biome[index] = classify(temperature, moisture[index], land);
    }
  }
  return moisture;
}

function classify(temperature: number, moisture: number, land: number): Biome {
  if (temperature < 0.1) return BIOME.snow;
  if (temperature < 0.24) return moisture < 0.42 ? BIOME.tundra : BIOME.taiga;
  if (temperature < 0.34) return moisture < 0.3 ? BIOME.steppe : moisture < 0.48 ? BIOME.grassland : BIOME.taiga;
  if (temperature < 0.66) {
    if (moisture < 0.2) return BIOME.desert;
    if (moisture < 0.34) return BIOME.steppe;
    if (moisture < 0.52) return BIOME.grassland;
    if (moisture > 0.8 && land < 0.05) return BIOME.swamp;
    return BIOME.forest;
  }
  if (moisture < 0.3) return BIOME.desert;
  if (moisture < 0.44) return BIOME.steppe;
  if (moisture < 0.56) return BIOME.grassland;
  if (moisture > 0.8 && land < 0.05) return BIOME.swamp;
  return BIOME.jungle;
}

/**
 * Approximate distance (in cells) from every cell to the nearest source cell, capped at `max`.
 * Two-pass chamfer transform with 1 / √2 steps.
 */
export function distanceField(source: Uint8Array, width: number, height: number, max: number): Float32Array {
  const distance = new Float32Array(width * height);
  for (let index = 0; index < distance.length; index++) distance[index] = source[index] ? 0 : max;
  const diagonal = Math.SQRT2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      let best = distance[index];
      if (best === 0) continue;
      if (x > 0) best = Math.min(best, distance[index - 1] + 1);
      if (y > 0) {
        best = Math.min(best, distance[index - width] + 1);
        if (x > 0) best = Math.min(best, distance[index - width - 1] + diagonal);
        if (x < width - 1) best = Math.min(best, distance[index - width + 1] + diagonal);
      }
      distance[index] = best;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const index = y * width + x;
      let best = distance[index];
      if (best === 0) continue;
      if (x < width - 1) best = Math.min(best, distance[index + 1] + 1);
      if (y < height - 1) {
        best = Math.min(best, distance[index + width] + 1);
        if (x < width - 1) best = Math.min(best, distance[index + width + 1] + diagonal);
        if (x > 0) best = Math.min(best, distance[index + width - 1] + diagonal);
      }
      distance[index] = best;
    }
  }
  return distance;
}

// ---------------------------------------------------------------------------
// Lakes and rivers
// ---------------------------------------------------------------------------

/** A binary min-heap of cell indices keyed by elevation. */
class CellHeap {
  private keys: Float32Array;
  private items: Int32Array;
  size = 0;

  constructor(capacity: number) {
    this.keys = new Float32Array(capacity);
    this.items = new Int32Array(capacity);
  }

  push(item: number, key: number) {
    let index = this.size++;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.keys[parent] <= key) break;
      this.keys[index] = this.keys[parent];
      this.items[index] = this.items[parent];
      index = parent;
    }
    this.keys[index] = key;
    this.items[index] = item;
  }

  pop(): number {
    const top = this.items[0];
    const lastKey = this.keys[--this.size];
    const lastItem = this.items[this.size];
    let index = 0;
    for (;;) {
      let child = index * 2 + 1;
      if (child >= this.size) break;
      if (child + 1 < this.size && this.keys[child + 1] < this.keys[child]) child++;
      if (this.keys[child] >= lastKey) break;
      this.keys[index] = this.keys[child];
      this.items[index] = this.items[child];
      index = child;
    }
    this.keys[index] = lastKey;
    this.items[index] = lastItem;
    return top;
  }
}

function addWater(seed: string, settings: GeneratorSettings, terrain: Terrain, moisture: Float32Array): MapPath[] {
  const { width, height, elevation, biome } = terrain;
  const cells = width * height;
  const isSea = (index: number) => elevation[index] < SEA_LEVEL;

  // Priority flood from the coast and the map's edges. Each land cell drains to the cell that reached it,
  // which gives every cell a downhill path out, even from basins (which fill up into lakes).
  const filled = new Float32Array(cells);
  const flowTo = new Int32Array(cells).fill(-1);
  const visited = new Uint8Array(cells);
  const order = new Int32Array(cells);
  let ordered = 0;
  const heap = new CellHeap(cells);

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      if (isSea(index)) {
        visited[index] = 1;
        let coastal = false;
        for (let k = 0; k < 8 && !coastal; k++) {
          const nx = x + NEIGHBOURS_X[k];
          const ny = y + NEIGHBOURS_Y[k];
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && !isSea(ny * width + nx)) coastal = true;
        }
        if (coastal) {
          filled[index] = elevation[index];
          heap.push(index, elevation[index]);
        }
      } else if (x === 0 || y === 0 || x === width - 1 || y === height - 1) {
        visited[index] = 1;
        filled[index] = elevation[index];
        heap.push(index, elevation[index]);
      }
    }
  }

  while (heap.size > 0) {
    const cell = heap.pop();
    if (!isSea(cell)) order[ordered++] = cell;
    const cx = cell % width;
    const cy = (cell - cx) / width;
    for (let k = 0; k < 8; k++) {
      const nx = cx + NEIGHBOURS_X[k];
      const ny = cy + NEIGHBOURS_Y[k];
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      const next = ny * width + nx;
      if (visited[next]) continue;
      visited[next] = 1;
      filled[next] = Math.max(elevation[next], filled[cell] + 1e-3);
      flowTo[next] = cell;
      heap.push(next, filled[next]);
    }
  }

  // Lakes: basins the flood had to fill noticeably.
  markLakes(terrain, filled);

  // Rain collects downstream, wetter cells contributing more.
  const flow = new Float32Array(cells);
  for (let k = ordered - 1; k >= 0; k--) {
    const cell = order[k];
    flow[cell] += 0.4 + moisture[cell] * 0.9;
    const down = flowTo[cell];
    if (down >= 0 && !isSea(down)) flow[down] += flow[cell];
  }

  const density = clamp(settings.rivers, 0, 1);
  const threshold = cells * lerp(0.011, 0.0014, density);
  const isLake = (index: number) => biome[index] === BIOME.lake;
  const isRiver = new Uint8Array(cells);
  for (let index = 0; index < cells; index++) {
    if (!isSea(index) && !isLake(index) && flow[index] >= threshold) isRiver[index] = 1;
  }

  // At each confluence the bigger branch carries on; the others end there.
  const mainUp = new Int32Array(cells).fill(-1);
  const anyUp = new Int32Array(cells).fill(-1);
  const hasRiverUp = new Uint8Array(cells);
  for (let index = 0; index < cells; index++) {
    const down = flowTo[index];
    if (down < 0) continue;
    if (anyUp[down] < 0 || flow[index] > flow[anyUp[down]]) anyUp[down] = index;
    if (!isRiver[index]) continue;
    hasRiverUp[down] = 1;
    if (mainUp[down] < 0 || flow[index] > flow[mainUp[down]]) mainUp[down] = index;
  }

  const widthAt = (amount: number) => Math.min(1.5, 0.2 + 0.42 * Math.sqrt(Math.max(0, amount / threshold - 1)));
  const meander = createNoise2D(createRandom(seed, "meander"));
  const point = (index: number): [number, number] => {
    const x = index % width;
    const y = (index - x) / width;
    // Nudge points off the grid so rivers wind instead of stepping in eight directions.
    return [
      x + 0.5 + fbm(meander, x * 0.11, y * 0.11, 2) * 0.45,
      y + 0.5 + fbm(meander, x * 0.11 + 40, y * 0.11 + 40, 2) * 0.45,
    ];
  };

  // Where a river meets open water it ends at the shore, about halfway between the two cells.
  const shore = (land: number, water: number): [number, number] => {
    const [ax, ay] = point(land);
    const [bx, by] = point(water);
    return [(ax + bx) / 2, (ay + by) / 2];
  };

  const rivers: MapPath[] = [];
  for (let source = 0; source < cells; source++) {
    if (!isRiver[source] || hasRiverUp[source]) continue;
    const trail: [number, number][] = [];
    // A river leaving a lake starts at the lake shore.
    if (anyUp[source] >= 0 && isLake(anyUp[source])) trail.push(shore(source, anyUp[source]));
    trail.push(point(source));

    // Follow the water down until it reaches the sea, a lake, the map's edge, or a bigger river.
    let cell = source;
    for (;;) {
      const down = flowTo[cell];
      if (down < 0) {
        trail.push(edgePoint(cell, width, height));
        break;
      }
      if (isSea(down) || isLake(down)) {
        trail.push(shore(cell, down));
        break;
      }
      trail.push(point(down));
      if (mainUp[down] !== cell) break;
      cell = down;
    }
    if (trail.length < 4) continue;

    const simplified = simplifyLine(trail, 0.3);
    const points: number[] = [];
    for (const [x, y] of simplified) points.push(round5(clamp(x / width, 0, 1)), round5(clamp(y / height, 0, 1)));
    rivers.push({
      id: newId(),
      type: "river",
      points,
      widths: [round2(widthAt(flow[source])), round2(widthAt(flow[cell]))],
      generated: true,
    });

    // River valleys stay green even in dry country.
    for (let walk = source; ; walk = flowTo[walk]) {
      if (biome[walk] === BIOME.desert || biome[walk] === BIOME.steppe) biome[walk] = BIOME.grassland;
      if (walk === cell) break;
    }
  }

  carveValleys(terrain, flow, isRiver, threshold);
  return rivers;
}

function markLakes(terrain: Terrain, filled: Float32Array) {
  const { width, height, elevation, biome } = terrain;
  const cells = width * height;
  const minimum = Math.max(5, Math.round(cells / 25_000));
  const seen = new Uint8Array(cells);
  const stack: number[] = [];
  const component: number[] = [];
  const isBasin = (index: number) => elevation[index] >= SEA_LEVEL && filled[index] - elevation[index] > 1.2;

  for (let start = 0; start < cells; start++) {
    if (seen[start] || !isBasin(start)) continue;
    component.length = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length > 0) {
      const cell = stack.pop()!;
      component.push(cell);
      const x = cell % width;
      const y = (cell - x) / width;
      const next = [x > 0 ? cell - 1 : -1, x < width - 1 ? cell + 1 : -1, y > 0 ? cell - width : -1, y < height - 1 ? cell + width : -1];
      for (const neighbour of next) {
        if (neighbour >= 0 && !seen[neighbour] && isBasin(neighbour)) {
          seen[neighbour] = 1;
          stack.push(neighbour);
        }
      }
    }
    if (component.length >= minimum) for (const cell of component) biome[cell] = BIOME.lake;
  }
}

/** Lowers land along rivers a little, so shaded relief shows the valleys they run in. */
function carveValleys(terrain: Terrain, flow: Float32Array, isRiver: Uint8Array, threshold: number) {
  const { width, height, elevation } = terrain;
  const cut = new Float32Array(width * height);
  for (let index = 0; index < cut.length; index++) {
    if (isRiver[index]) cut[index] = Math.min(7, 2 * Math.log2(flow[index] / threshold + 1));
  }
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const index = y * width + x;
      const around = Math.max(cut[index - 1], cut[index + 1], cut[index - width], cut[index + width]) * 0.5;
      const amount = Math.max(cut[index], around);
      if (amount > 0 && elevation[index] >= SEA_LEVEL) {
        elevation[index] = Math.max(SEA_LEVEL + 0.5, elevation[index] - amount);
      }
    }
  }
}

function edgePoint(cell: number, width: number, height: number): [number, number] {
  const x = cell % width;
  const y = (cell - x) / width;
  if (x === 0) return [0, y + 0.5];
  if (x === width - 1) return [width, y + 0.5];
  if (y === 0) return [x + 0.5, 0];
  return [x + 0.5, height];
}

/** Ramer–Douglas–Peucker simplification. */
export function simplifyLine(points: [number, number][], tolerance: number): [number, number][] {
  if (points.length <= 2) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  const squared = tolerance * tolerance;
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    const [ax, ay] = points[first];
    const [bx, by] = points[last];
    const dx = bx - ax;
    const dy = by - ay;
    const length = dx * dx + dy * dy;
    let worst = -1;
    let worstDistance = squared;
    for (let index = first + 1; index < last; index++) {
      const [px, py] = points[index];
      let t = length > 0 ? ((px - ax) * dx + (py - ay) * dy) / length : 0;
      t = clamp(t, 0, 1);
      const ex = ax + t * dx - px;
      const ey = ay + t * dy - py;
      const distance = ex * ex + ey * ey;
      if (distance > worstDistance) {
        worst = index;
        worstDistance = distance;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([first, worst], [worst, last]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

const round5 = (value: number) => Math.round(value * 100_000) / 100_000;
const round2 = (value: number) => Math.round(value * 100) / 100;
