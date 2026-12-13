/**
 * Terrain rasteriser. Pure (no DOM), so the same code draws the editor's canvas, thumbnails and exports.
 *
 * Per-cell fields (land/water, colour, shading, distance to the shore) are cached and recomputed only
 * around edits. Pixels sample them bilinearly, so coastlines are smooth, anti-aliased curves at any scale
 * instead of cell-sized steps.
 */

import { BIOME, BIOME_COUNT, SEA_LEVEL, type CellRect, type Terrain } from "./terrain";
import type { MapStyle } from "./model";
import { hash2 } from "./random";

type RGB = readonly [number, number, number];

export type Palette = {
  /** Ground colour per biome id. */
  biomes: readonly RGB[];
  rock: RGB;
  snow: RGB;
  sand: RGB;
  deep: RGB;
  shallow: RGB;
  lake: RGB;
  coast: RGB;
  coastOpacity: number;
  ripple: RGB;
  /** Opacity of each ripple line drawn parallel to the shore, nearest first. */
  ripples: readonly number[];
  shadow: RGB;
  hillshade: number;
  grain: number;
  /** CSS colours for what's drawn over the terrain. */
  ink: { river: string; road: string; border: string; label: string; water: string; halo: string };
};

export const PALETTES: Record<MapStyle, Palette> = {
  parchment: {
    biomes: [
      [218, 207, 160], // grassland
      [176, 180, 126], // forest
      [154, 166, 128], // taiga
      [150, 168, 104], // jungle
      [224, 204, 150], // steppe
      [236, 214, 164], // desert
      [208, 203, 178], // tundra
      [245, 242, 233], // snow
      [166, 166, 124], // swamp
      [218, 207, 160], // lake (its shore)
    ],
    rock: [174, 155, 126],
    snow: [248, 245, 238],
    sand: [236, 221, 180],
    deep: [150, 174, 171],
    shallow: [173, 195, 187],
    lake: [176, 199, 190],
    coast: [84, 68, 50],
    coastOpacity: 0.85,
    ripple: [104, 128, 126],
    ripples: [0.42, 0.26, 0.14],
    shadow: [112, 88, 62],
    hillshade: 0.95,
    grain: 0.05,
    ink: {
      river: "#6f9294",
      road: "#7a5f45",
      border: "#8c4f3d",
      label: "#3d3127",
      water: "#45686a",
      halo: "#f3ead3",
    },
  },
  atlas: {
    biomes: [
      [170, 196, 122], // grassland
      [106, 150, 90], // forest
      [92, 128, 100], // taiga
      [72, 140, 72], // jungle
      [198, 192, 122], // steppe
      [229, 207, 146], // desert
      [178, 181, 160], // tundra
      [240, 244, 246], // snow
      [104, 130, 98], // swamp
      [170, 196, 122], // lake (its shore)
    ],
    rock: [150, 136, 118],
    snow: [250, 251, 252],
    sand: [233, 218, 170],
    deep: [60, 106, 150],
    shallow: [112, 166, 201],
    lake: [108, 160, 196],
    coast: [40, 62, 80],
    coastOpacity: 0.6,
    ripple: [86, 136, 176],
    ripples: [0.3, 0.16],
    shadow: [36, 46, 56],
    hillshade: 1,
    grain: 0.02,
    ink: {
      river: "#4f8ec2",
      road: "#6b4a2e",
      border: "#a03c3c",
      label: "#1f2a33",
      water: "#24507a",
      halo: "#f5f7f2",
    },
  },
};

/** Ripple lines sit at these distances (in cells) from the shore. */
const RIPPLE_AT = [1.15, 2.15, 3.4];
const MAX_DISTANCE = 6;
/** How far an edit's effect on the cached fields reaches, in cells. */
const REACH = MAX_DISTANCE + 2;

export function expandRect(rect: CellRect, by: number, width: number, height: number): CellRect {
  return {
    x0: Math.max(0, rect.x0 - by),
    y0: Math.max(0, rect.y0 - by),
    x1: Math.min(width, rect.x1 + by),
    y1: Math.min(height, rect.y1 + by),
  };
}

export class TerrainRaster {
  readonly width: number;
  readonly height: number;
  private palette: Palette;
  /** -1 water … 1 land, with the shore crossing zero between cells. */
  private landness: Float32Array;
  private landColor: Float32Array;
  private waterColor: Float32Array;
  /** Hillshade: negative in shadow, positive facing the light. */
  private shade: Float32Array;
  /** Water cells: distance to the nearest land cell, capped. */
  private shore: Float32Array;

  constructor(
    private terrain: Terrain,
    palette: Palette,
  ) {
    this.width = terrain.width;
    this.height = terrain.height;
    this.palette = palette;
    const cells = this.width * this.height;
    this.landness = new Float32Array(cells);
    this.landColor = new Float32Array(cells * 3);
    this.waterColor = new Float32Array(cells * 3);
    this.shade = new Float32Array(cells);
    this.shore = new Float32Array(cells);
    this.update();
  }

  setPalette(palette: Palette) {
    this.palette = palette;
    this.update();
  }

  /** Swaps in another terrain of the same size (after undoing a regenerate, say). */
  setTerrain(terrain: Terrain) {
    if (terrain.width !== this.width || terrain.height !== this.height) {
      throw new Error("TerrainRaster.setTerrain needs a terrain of the same size.");
    }
    this.terrain = terrain;
    this.update();
  }

  /**
   * Recomputes cached fields after the cells in `rect` changed (everything when omitted). Returns the cells
   * whose pixels may look different now.
   */
  update(rect?: CellRect): CellRect {
    const { width, height } = this;
    const changed = rect ?? { x0: 0, y0: 0, x1: width, y1: height };
    this.computeLand(expandRect(changed, 2, width, height));
    this.computeShade(expandRect(changed, 1, width, height));
    this.computeShore(expandRect(changed, MAX_DISTANCE + 1, width, height));
    return expandRect(changed, REACH, width, height);
  }

  private isWater(index: number): boolean {
    return this.terrain.elevation[index] < SEA_LEVEL || this.terrain.biome[index] === BIOME.lake;
  }

  private computeLand(rect: CellRect) {
    const { width, height, palette } = this;
    const { elevation, biome } = this.terrain;
    const isLake = (x: number, y: number) =>
      x >= 0 && y >= 0 && x < width && y < height && biome[y * width + x] === BIOME.lake ? 1 : 0;

    // Ground colour before blending: biome, then rock and snow by height. One cell wider than `rect`
    // so the blend below has neighbours to read.
    const outer = expandRect(rect, 1, width, height);
    const ow = outer.x1 - outer.x0;
    const ground = new Float32Array(ow * (outer.y1 - outer.y0) * 3);
    const isLand = (index: number) => elevation[index] >= SEA_LEVEL && biome[index] !== BIOME.lake;
    for (let y = outer.y0; y < outer.y1; y++) {
      for (let x = outer.x0; x < outer.x1; x++) {
        const index = y * width + x;
        if (!isLand(index)) continue;
        const color = palette.biomes[biome[index] < BIOME_COUNT ? biome[index] : 0];
        const h = (elevation[index] - SEA_LEVEL) / (255 - SEA_LEVEL);
        const rock = smooth(0.42, 0.7, h) * 0.85;
        const snow = smooth(0.74, 0.9, h);
        const o = ((y - outer.y0) * ow + (x - outer.x0)) * 3;
        for (let c = 0; c < 3; c++) {
          const base = color[c] + (palette.rock[c] - color[c]) * rock;
          ground[o + c] = base + (palette.snow[c] - base) * snow;
        }
      }
    }

    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        const index = y * width + x;
        const value = elevation[index];
        let land = Math.max(-1, Math.min(1, (value - (SEA_LEVEL - 0.5)) / 5));
        // Lakes are painted cell by cell; contouring a blurred copy of the mask rounds them off.
        const lake =
          (4 * isLake(x, y) +
            2 * (isLake(x - 1, y) + isLake(x + 1, y) + isLake(x, y - 1) + isLake(x, y + 1)) +
            isLake(x - 1, y - 1) +
            isLake(x + 1, y - 1) +
            isLake(x - 1, y + 1) +
            isLake(x + 1, y + 1)) /
          16;
        if (lake > 0) {
          // Kept clear of zero, so a stray cell or two of lake either vanishes or becomes a proper pond
          // instead of a speck that the shoreline ink fills in.
          let water = Math.max(-1, 1 - lake * 2.6);
          if (water > -0.25 && water < 0.25) water = water < 0 ? -0.25 : 0.25;
          land = Math.min(land, water);
        }
        this.landness[index] = land;

        const o = index * 3;
        if (land > 0) {
          // Tent-blur the ground colour over neighbouring land, softening biome borders. (A stray lake
          // cell that the smoothing above turned back into land takes its colour from around it.)
          let r = 0;
          let g = 0;
          let b = 0;
          let total = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const ny = y + dy;
            if (ny < outer.y0 || ny >= outer.y1) continue;
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx;
              if (nx < outer.x0 || nx >= outer.x1 || !isLand(ny * width + nx)) continue;
              const weight = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
              const go = ((ny - outer.y0) * ow + (nx - outer.x0)) * 3;
              r += ground[go] * weight;
              g += ground[go + 1] * weight;
              b += ground[go + 2] * weight;
              total += weight;
            }
          }
          const fallback = palette.sand;
          this.landColor[o] = total > 0 ? r / total : fallback[0];
          this.landColor[o + 1] = total > 0 ? g / total : fallback[1];
          this.landColor[o + 2] = total > 0 ? b / total : fallback[2];
        }

        // The open sea darkens quickly past a shallow shelf along the coast.
        const lakeCell = lake > 0;
        const depth = lakeCell ? 0.1 : Math.max(0, (SEA_LEVEL - value) / SEA_LEVEL);
        const deep = smooth(0, 0.13, depth);
        const top = lakeCell ? palette.lake : palette.shallow;
        for (let c = 0; c < 3; c++) this.waterColor[o + c] = top[c] + (palette.deep[c] - top[c]) * deep;
      }
    }
    // Water cells get a sandy version of the land beside them, which shows as a beach along the shore.
    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        const index = y * width + x;
        if (this.landness[index] > 0) continue;
        let r = 0;
        let g = 0;
        let b = 0;
        let count = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const ny = y + dy;
          if (ny < 0 || ny >= height) continue;
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            if (nx < 0 || nx >= width) continue;
            const neighbour = ny * width + nx;
            if (this.landness[neighbour] <= 0) continue;
            const no = neighbour * 3;
            r += this.landColor[no];
            g += this.landColor[no + 1];
            b += this.landColor[no + 2];
            count++;
          }
        }
        const o = index * 3;
        const sand = palette.sand;
        if (count > 0) {
          this.landColor[o] = (r / count) * 0.45 + sand[0] * 0.55;
          this.landColor[o + 1] = (g / count) * 0.45 + sand[1] * 0.55;
          this.landColor[o + 2] = (b / count) * 0.45 + sand[2] * 0.55;
        } else {
          this.landColor[o] = sand[0];
          this.landColor[o + 1] = sand[1];
          this.landColor[o + 2] = sand[2];
        }
      }
    }
  }

  private computeShade(rect: CellRect) {
    const { width, height } = this;
    const { elevation } = this.terrain;
    // The sea is flat for shading purposes, so coasts don't pick up the slope of the seabed.
    const at = (x: number, y: number) => {
      const index = (y < 0 ? 0 : y >= height ? height - 1 : y) * width + (x < 0 ? 0 : x >= width ? width - 1 : x);
      return elevation[index] >= SEA_LEVEL ? elevation[index] : SEA_LEVEL;
    };
    // Light from the north-west, fairly low, as on hand-drawn relief maps.
    const lx = -0.62;
    const ly = -0.62;
    const lz = 0.48;
    const exaggeration = 0.09;
    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        const index = y * width + x;
        if (this.landness[index] <= 0) {
          this.shade[index] = 0;
          continue;
        }
        const gx =
          (at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1)) / 8;
        const gy =
          (at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1)) / 8;
        const nx = -gx * exaggeration;
        const ny = -gy * exaggeration;
        const lambert = (nx * lx + ny * ly + lz) / Math.sqrt(nx * nx + ny * ny + 1);
        this.shade[index] = Math.max(-1, Math.min(1, lambert / lz - 1));
      }
    }
  }

  private computeShore(rect: CellRect) {
    const { width, height } = this;
    // Distances inside `rect` are exact if every land cell within MAX_DISTANCE is considered.
    const pad = expandRect(rect, MAX_DISTANCE + 1, width, height);
    const pw = pad.x1 - pad.x0;
    const ph = pad.y1 - pad.y0;
    const local = new Float32Array(pw * ph);
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        local[y * pw + x] = this.isWater((pad.y0 + y) * width + pad.x0 + x) ? MAX_DISTANCE : 0;
      }
    }
    const diagonal = Math.SQRT2;
    for (let y = 0; y < ph; y++) {
      for (let x = 0; x < pw; x++) {
        const i = y * pw + x;
        let best = local[i];
        if (best === 0) continue;
        if (x > 0) best = Math.min(best, local[i - 1] + 1);
        if (y > 0) {
          best = Math.min(best, local[i - pw] + 1);
          if (x > 0) best = Math.min(best, local[i - pw - 1] + diagonal);
          if (x < pw - 1) best = Math.min(best, local[i - pw + 1] + diagonal);
        }
        local[i] = best;
      }
    }
    for (let y = ph - 1; y >= 0; y--) {
      for (let x = pw - 1; x >= 0; x--) {
        const i = y * pw + x;
        let best = local[i];
        if (best === 0) continue;
        if (x < pw - 1) best = Math.min(best, local[i + 1] + 1);
        if (y < ph - 1) {
          best = Math.min(best, local[i + pw] + 1);
          if (x < pw - 1) best = Math.min(best, local[i + pw + 1] + diagonal);
          if (x > 0) best = Math.min(best, local[i + pw - 1] + diagonal);
        }
        local[i] = best;
      }
    }
    for (let y = rect.y0; y < rect.y1; y++) {
      for (let x = rect.x0; x < rect.x1; x++) {
        this.shore[y * width + x] = local[(y - pad.y0) * pw + (x - pad.x0)];
      }
    }
  }

  /**
   * Draws pixels [px0, px0 + w) × [py0, py0 + h) of the map rendered at `scale` pixels per cell into `out`
   * (RGBA rows of `w` pixels).
   */
  render(out: Uint8ClampedArray, px0: number, py0: number, w: number, h: number, scale: number) {
    const { width, height, palette } = this;
    const { landness, landColor, waterColor, shade, shore } = this;
    const lineHalf = Math.min(0.85, Math.max(0.35, scale * 0.16));
    const rippleWidth = Math.min(1.1, Math.max(0.5, scale * 0.17));
    const ripples = scale >= 1.5 ? palette.ripples : [];
    const coast = palette.coast;
    const shadow = palette.shadow;
    const grain = palette.grain;
    const hillshade = palette.hillshade;
    const noise = new Float32Array(3);

    // Column lookups are the same for every row.
    const colIndex = new Int32Array(w);
    const colT = new Float32Array(w);
    for (let i = 0; i < w; i++) {
      let fx = (px0 + i + 0.5) / scale - 0.5;
      fx = fx < 0 ? 0 : fx > width - 1 ? width - 1 : fx;
      let ix = Math.floor(fx);
      if (ix > width - 2) ix = width - 2;
      colIndex[i] = ix;
      colT[i] = fx - ix;
    }

    let o = 0;
    for (let j = 0; j < h; j++) {
      let fy = (py0 + j + 0.5) / scale - 0.5;
      fy = fy < 0 ? 0 : fy > height - 1 ? height - 1 : fy;
      let iy = Math.floor(fy);
      if (iy > height - 2) iy = height - 2;
      const ty = fy - iy;
      const row = iy * width;
      for (let i = 0; i < w; i++, o += 4) {
        const tx = colT[i];
        const i00 = row + colIndex[i];
        const i10 = i00 + 1;
        const i01 = i00 + width;
        const i11 = i01 + 1;
        const w00 = (1 - tx) * (1 - ty);
        const w10 = tx * (1 - ty);
        const w01 = (1 - tx) * ty;
        const w11 = tx * ty;

        const l00 = landness[i00];
        const l10 = landness[i10];
        const l01 = landness[i01];
        const l11 = landness[i11];
        let land = l00 * w00 + l10 * w10 + l01 * w01 + l11 * w11;
        // Signed distance to the shoreline in pixels, from the bilinear gradient.
        let dx = (1 - ty) * (l10 - l00) + ty * (l11 - l01);
        let dy = (1 - tx) * (l01 - l00) + tx * (l11 - l10);
        // Fine noise gives coasts and lakes small bays and headlands. Scaled by the slope, it moves the
        // shoreline by at most about a third of a cell, so it can wobble it but never sprinkle islets.
        const slope = Math.sqrt(dx * dx + dy * dy);
        if (slope > 1e-4 && Math.abs(land) < slope * 0.45) {
          detail((px0 + i + 0.5) / scale, (py0 + j + 0.5) / scale, noise);
          const shift = slope * 0.9;
          land += noise[0] * shift;
          dx += noise[1] * shift;
          dy += noise[2] * shift;
        }
        const gradient = Math.sqrt(dx * dx + dy * dy) / scale;
        const distance = gradient > 1e-6 ? land / gradient : land > 0 ? 1e3 : -1e3;
        const cover = distance <= -0.5 ? 0 : distance >= 0.5 ? 1 : distance + 0.5;

        let r = 0;
        let g = 0;
        let b = 0;
        if (cover > 0) {
          const c00 = i00 * 3;
          const c10 = i10 * 3;
          const c01 = i01 * 3;
          const c11 = i11 * 3;
          let lr = landColor[c00] * w00 + landColor[c10] * w10 + landColor[c01] * w01 + landColor[c11] * w11;
          let lg = landColor[c00 + 1] * w00 + landColor[c10 + 1] * w10 + landColor[c01 + 1] * w01 + landColor[c11 + 1] * w11;
          let lb = landColor[c00 + 2] * w00 + landColor[c10 + 2] * w10 + landColor[c01 + 2] * w01 + landColor[c11 + 2] * w11;
          const s = (shade[i00] * w00 + shade[i10] * w10 + shade[i01] * w01 + shade[i11] * w11) * hillshade;
          if (s < 0) {
            const k = Math.min(0.75, -s * 0.9);
            lr += (shadow[0] - lr) * k;
            lg += (shadow[1] - lg) * k;
            lb += (shadow[2] - lb) * k;
          } else {
            const k = Math.min(0.5, s * 0.55);
            lr += (255 - lr) * k;
            lg += (255 - lg) * k;
            lb += (255 - lb) * k;
          }
          r = lr * cover;
          g = lg * cover;
          b = lb * cover;
        }
        if (cover < 1) {
          const c00 = i00 * 3;
          const c10 = i10 * 3;
          const c01 = i01 * 3;
          const c11 = i11 * 3;
          let wr = waterColor[c00] * w00 + waterColor[c10] * w10 + waterColor[c01] * w01 + waterColor[c11] * w11;
          let wg = waterColor[c00 + 1] * w00 + waterColor[c10 + 1] * w10 + waterColor[c01 + 1] * w01 + waterColor[c11 + 1] * w11;
          let wb = waterColor[c00 + 2] * w00 + waterColor[c10 + 2] * w10 + waterColor[c01 + 2] * w01 + waterColor[c11 + 2] * w11;
          if (ripples.length > 0) {
            const d = shore[i00] * w00 + shore[i10] * w10 + shore[i01] * w01 + shore[i11] * w11;
            if (d < RIPPLE_AT[ripples.length - 1] + 1) {
              let k = 0;
              for (let ring = 0; ring < ripples.length; ring++) {
                const line = 1 - (Math.abs(d - RIPPLE_AT[ring]) * scale) / rippleWidth;
                if (line > 0) k = Math.max(k, line * ripples[ring]);
              }
              if (k > 0) {
                wr += (palette.ripple[0] - wr) * k;
                wg += (palette.ripple[1] - wg) * k;
                wb += (palette.ripple[2] - wb) * k;
              }
            }
          }
          const rest = 1 - cover;
          r += wr * rest;
          g += wg * rest;
          b += wb * rest;
        }

        const edge = lineHalf + 0.5 - Math.abs(distance);
        if (edge > 0) {
          const k = (edge > 1 ? 1 : edge) * palette.coastOpacity;
          r += (coast[0] - r) * k;
          g += (coast[1] - g) * k;
          b += (coast[2] - b) * k;
        }
        if (grain > 0) {
          const n = 1 + (hash2(px0 + i, py0 + j, 7) - 0.5) * grain;
          r *= n;
          g *= n;
          b *= n;
        }
        out[o] = r;
        out[o + 1] = g;
        out[o + 2] = b;
        out[o + 3] = 255;
      }
    }
  }
}

/** Value noise with derivatives (value, d/dx, d/dy) on one lattice, in grid units. */
function valueNoise(x: number, y: number, seed: number, out: Float32Array, amplitude: number) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const dux = 6 * fx * (1 - fx);
  const duy = 6 * fy * (1 - fy);
  const a = hash2(ix, iy, seed) * 2 - 1;
  const b = hash2(ix + 1, iy, seed) * 2 - 1;
  const c = hash2(ix, iy + 1, seed) * 2 - 1;
  const d = hash2(ix + 1, iy + 1, seed) * 2 - 1;
  const k = a - b - c + d;
  out[0] += amplitude * (a + (b - a) * ux + (c - a) * uy + k * ux * uy);
  out[1] += amplitude * dux * (b - a + k * uy);
  out[2] += amplitude * duy * (c - a + k * ux);
}

const fine = new Float32Array(3);

/** Two octaves of shoreline detail at grid position (x, y), with derivatives per cell. */
function detail(x: number, y: number, out: Float32Array) {
  out[0] = 0;
  out[1] = 0;
  out[2] = 0;
  valueNoise(x * 0.9, y * 0.9, 101, out, 0.24);
  out[1] *= 0.9;
  out[2] *= 0.9;
  fine[0] = 0;
  fine[1] = 0;
  fine[2] = 0;
  valueNoise(x * 2.3, y * 2.3, 202, fine, 0.1);
  out[0] += fine[0];
  out[1] += fine[1] * 2.3;
  out[2] += fine[2] * 2.3;
}

function smooth(edge0: number, edge1: number, x: number): number {
  const t = x <= edge0 ? 0 : x >= edge1 ? 1 : (x - edge0) / (edge1 - edge0);
  return t * t * (3 - 2 * t);
}

/** Pixels per cell for the editor's base image: about 2,000 pixels along the long side. */
export function baseScale(width: number, height: number): number {
  return Math.max(2, Math.min(8, Math.round(2048 / Math.max(width, height))));
}
