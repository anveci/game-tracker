/**
 * Brushes for editing terrain: each call applies one stamp at a point and reports the cells it touched.
 * Pure; the editor turns a drag into stamps spaced along the pointer's path.
 */

import { BIOME, SEA_LEVEL, type Biome, type CellRect, type Terrain } from "./terrain";
import { hash2 } from "./random";

export const SCULPT_MODES = [
  { value: "land", label: "Land", hint: "Raise sea into low land, or dry up lakes" },
  { value: "sea", label: "Sea", hint: "Sink land into shallow sea" },
  { value: "raise", label: "Raise", hint: "Build up hills and mountains" },
  { value: "lower", label: "Lower", hint: "Wear the ground down" },
  { value: "smooth", label: "Smooth", hint: "Soften slopes and coastlines" },
] as const;
export type SculptMode = (typeof SCULPT_MODES)[number]["value"];

/** A stamp: centre and radius in cells, strength 0–1. */
export type Stamp = { x: number; y: number; radius: number; strength: number };

// Far enough from sea level that brushed ground reads as clearly land or clearly sea.
const LAND_TARGET = SEA_LEVEL + 6;
const SEA_TARGET = SEA_LEVEL - 10;

function stampRect(terrain: Terrain, stamp: Stamp): CellRect | null {
  const x0 = Math.max(0, Math.floor(stamp.x - stamp.radius));
  const y0 = Math.max(0, Math.floor(stamp.y - stamp.radius));
  const x1 = Math.min(terrain.width, Math.ceil(stamp.x + stamp.radius) + 1);
  const y1 = Math.min(terrain.height, Math.ceil(stamp.y + stamp.radius) + 1);
  return x0 < x1 && y0 < y1 ? { x0, y0, x1, y1 } : null;
}

/** 1 at the centre, easing to 0 at the rim. */
function falloff(stamp: Stamp, x: number, y: number): number {
  const d2 = ((x + 0.5 - stamp.x) ** 2 + (y + 0.5 - stamp.y) ** 2) / (stamp.radius * stamp.radius);
  if (d2 >= 1) return 0;
  const k = 1 - d2;
  return k * k;
}

/** The commonest land biome around a cell, for ground that used to be a lake. */
function surroundingBiome(terrain: Terrain, cx: number, cy: number): Biome {
  const counts = new Uint16Array(16);
  for (let y = Math.max(0, cy - 3); y <= Math.min(terrain.height - 1, cy + 3); y++) {
    for (let x = Math.max(0, cx - 3); x <= Math.min(terrain.width - 1, cx + 3); x++) {
      const biome = terrain.biome[y * terrain.width + x];
      if (biome !== BIOME.lake) counts[biome]++;
    }
  }
  let best: Biome = BIOME.grassland;
  for (let biome = 0; biome < counts.length; biome++) if (counts[biome] > counts[best]) best = biome as Biome;
  return best;
}

export function sculpt(terrain: Terrain, mode: SculptMode, stamp: Stamp): CellRect | null {
  const rect = stampRect(terrain, stamp);
  if (!rect) return null;
  const { width, elevation, biome } = terrain;
  const strength = Math.max(0.02, Math.min(1, stamp.strength));

  // Smoothing reads the neighbourhood as it was before this stamp.
  let before: Float32Array | null = null;
  let bx0 = 0;
  let by0 = 0;
  let bw = 0;
  if (mode === "smooth") {
    bx0 = Math.max(0, rect.x0 - 1);
    by0 = Math.max(0, rect.y0 - 1);
    const bx1 = Math.min(width, rect.x1 + 1);
    const by1 = Math.min(terrain.height, rect.y1 + 1);
    bw = bx1 - bx0;
    before = new Float32Array(bw * (by1 - by0));
    for (let y = by0; y < by1; y++) {
      for (let x = bx0; x < bx1; x++) before[(y - by0) * bw + (x - bx0)] = elevation[y * width + x];
    }
  }

  for (let y = rect.y0; y < rect.y1; y++) {
    for (let x = rect.x0; x < rect.x1; x++) {
      const f = falloff(stamp, x, y);
      if (f <= 0) continue;
      const index = y * width + x;
      const value = elevation[index];
      switch (mode) {
        case "raise":
          elevation[index] = Math.min(255, value + 7 * strength * f);
          break;
        case "lower":
          elevation[index] = Math.max(0, value - 7 * strength * f);
          break;
        case "land": {
          if (value < LAND_TARGET) elevation[index] = value + (LAND_TARGET - value) * Math.min(1, f * strength * 1.6);
          if (biome[index] === BIOME.lake && f * strength > 0.3) biome[index] = surroundingBiome(terrain, x, y);
          break;
        }
        case "sea":
          if (value > SEA_TARGET) elevation[index] = value - (value - SEA_TARGET) * Math.min(1, f * strength * 1.6);
          break;
        case "smooth": {
          let sum = 0;
          let count = 0;
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = x + dx - bx0;
              const ny = y + dy - by0;
              if (nx < 0 || ny < 0 || nx >= bw || ny * bw + nx >= before!.length) continue;
              sum += before![ny * bw + nx];
              count++;
            }
          }
          elevation[index] = value + (sum / count - value) * Math.min(1, f * strength);
          break;
        }
      }
    }
  }
  return rect;
}

/** Paints a biome with a slightly ragged edge, or a lake with a clean one (ragged water leaves puddles). */
export function paint(terrain: Terrain, target: Biome, stamp: Stamp): CellRect | null {
  const rect = stampRect(terrain, stamp);
  if (!rect) return null;
  const { width, biome } = terrain;
  const ragged = target === BIOME.lake ? 0 : 0.3;
  let changed = false;
  for (let y = rect.y0; y < rect.y1; y++) {
    for (let x = rect.x0; x < rect.x1; x++) {
      const d2 = ((x + 0.5 - stamp.x) ** 2 + (y + 0.5 - stamp.y) ** 2) / (stamp.radius * stamp.radius);
      const edge = 1 - hash2(x, y, 31) * ragged;
      if (d2 > edge * edge) continue;
      const index = y * width + x;
      if (biome[index] !== target) {
        biome[index] = target;
        changed = true;
      }
    }
  }
  return changed ? rect : null;
}

/** Points to stamp along a stroke from (x0, y0) to (x1, y1), about a third of a radius apart. */
export function stampsAlong(x0: number, y0: number, x1: number, y1: number, radius: number): [number, number][] {
  const spacing = Math.max(0.35, radius * 0.3);
  const distance = Math.hypot(x1 - x0, y1 - y0);
  const steps = Math.floor(distance / spacing);
  const points: [number, number][] = [];
  for (let step = 1; step <= steps; step++) {
    const t = (step * spacing) / distance;
    points.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
  }
  return points;
}
