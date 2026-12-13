/**
 * Relief symbols: little inked trees, hills and mountains scattered over the terrain, the way hand-drawn
 * maps show forests and ranges. Positions come from jittered grids hashed by position, so the same terrain
 * always gets the same symbols, and redrawing a region (after a brush stroke) matches what's around it.
 */

import { hash2 } from "@/lib/map/random";
import type { Palette } from "@/lib/map/render";
import { BIOME, SEA_LEVEL, type Terrain } from "@/lib/map/terrain";

type GlyphKind = "tree" | "pine" | "jungle" | "reed" | "dune" | "hill" | "mountain";
/** A symbol in pixels: (x, y) is the middle of its base. */
type Glyph = { kind: GlyphKind; x: number; y: number; size: number; seed: number; fill: string };

const VEGETATION_SPACING = 7.5;
const RELIEF_SPACING = 15;
/** The largest symbol's reach from its anchor, so a redrawn region includes symbols spilling into it. */
const MARGIN = 28;

function rgb([r, g, b]: readonly number[], k: number): string {
  return `rgb(${Math.round(r * k)} ${Math.round(g * k)} ${Math.round(b * k)})`;
}

/**
 * Symbols whose bounds may overlap the pixel rect [px0, px1) × [py0, py1) of the terrain drawn at `scale`
 * pixels per cell, sorted for drawing back to front. `size` scales spacing and symbols together (1 = the
 * editor's base image).
 */
export function glyphsIn(
  terrain: Terrain,
  palette: Palette,
  scale: number,
  rect: { px0: number; py0: number; px1: number; py1: number },
  size = 1,
): Glyph[] {
  const { width, height, elevation, biome } = terrain;
  const glyphs: Glyph[] = [];
  const margin = MARGIN * size;
  const x0 = rect.px0 - margin;
  const y0 = rect.py0 - margin;
  const x1 = rect.px1 + margin;
  const y1 = rect.py1 + margin;

  const sample = (px: number, py: number) => {
    const cx = Math.floor(px / scale);
    const cy = Math.floor(py / scale);
    if (cx < 0 || cy < 0 || cx >= width || cy >= height) return null;
    const index = cy * width + cx;
    const water = elevation[index] < SEA_LEVEL || biome[index] === BIOME.lake;
    return { cx, cy, index, water, height: (elevation[index] - SEA_LEVEL) / (255 - SEA_LEVEL), biome: biome[index] };
  };
  const nearWater = (cx: number, cy: number) => {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= width || y >= height) continue;
        const index = y * width + x;
        if (elevation[index] < SEA_LEVEL || biome[index] === BIOME.lake) return true;
      }
    }
    return false;
  };

  // Hills and mountains on a coarse grid.
  const relief = RELIEF_SPACING * size;
  for (let gy = Math.floor(y0 / relief); gy * relief < y1; gy++) {
    for (let gx = Math.floor(x0 / relief); gx * relief < x1; gx++) {
      const px = (gx + 0.5 + (hash2(gx, gy, 11) - 0.5) * 0.7) * relief;
      const py = (gy + 0.5 + (hash2(gx, gy, 12) - 0.5) * 0.7) * relief;
      const cell = sample(px, py);
      if (!cell || cell.water || nearWater(cell.cx, cell.cy)) continue;
      const chance = hash2(gx, gy, 13);
      if (cell.height > 0.46 || (cell.height > 0.4 && chance < 0.6)) {
        glyphs.push({
          kind: "mountain",
          x: px,
          y: py,
          size: (13 + Math.min(1, (cell.height - 0.4) / 0.5) * 12) * size * (0.85 + hash2(gx, gy, 14) * 0.3),
          seed: hash2(gx, gy, 15),
          fill: rgb(palette.rock, 1.05),
        });
      } else if (cell.height > 0.22 && chance < 0.55) {
        glyphs.push({ kind: "hill", x: px, y: py, size: (8 + hash2(gx, gy, 16) * 3) * size, seed: chance, fill: "" });
      }
    }
  }

  // Vegetation on a fine grid, kept off the mountains and away from the water's edge.
  const spacing = VEGETATION_SPACING * size;
  for (let gy = Math.floor(y0 / spacing); gy * spacing < y1; gy++) {
    for (let gx = Math.floor(x0 / spacing); gx * spacing < x1; gx++) {
      const px = (gx + 0.5 + (hash2(gx, gy, 21) - 0.5) * 0.9) * spacing;
      const py = (gy + 0.5 + (hash2(gx, gy, 22) - 0.5) * 0.9) * spacing;
      const cell = sample(px, py);
      if (!cell || cell.water || cell.height > 0.36) continue;
      const chance = hash2(gx, gy, 23);
      const seed = hash2(gx, gy, 24);
      const ground = palette.biomes[cell.biome] ?? palette.biomes[0];
      let kind: GlyphKind | null = null;
      if (cell.biome === BIOME.forest && chance < 0.8) kind = "tree";
      else if (cell.biome === BIOME.taiga && chance < 0.8) kind = "pine";
      else if (cell.biome === BIOME.jungle && chance < 0.85) kind = "jungle";
      else if (cell.biome === BIOME.swamp && chance < 0.4) kind = "reed";
      else if (cell.biome === BIOME.desert && chance < 0.07) kind = "dune";
      if (!kind || nearWater(cell.cx, cell.cy)) continue;
      glyphs.push({ kind, x: px, y: py, size: (kind === "pine" ? 7 : 6) * size * (0.85 + seed * 0.3), seed, fill: rgb(ground, 0.86) });
    }
  }

  return glyphs.sort((a, b) => a.y - b.y);
}

export function drawGlyphs(ctx: CanvasRenderingContext2D, glyphs: Glyph[], palette: Palette, size = 1) {
  const [r, g, b] = palette.coast;
  const ink = `rgb(${r} ${g} ${b} / 0.85)`;
  const soft = `rgb(${r} ${g} ${b} / 0.6)`;
  const faint = `rgb(${r} ${g} ${b} / 0.5)`;
  const light = rgb(palette.snow, 0.98);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = 0.85 * size;

  for (const glyph of glyphs) {
    const { x, y, size: s, seed } = glyph;
    switch (glyph.kind) {
      case "tree": {
        const radius = s * 0.34;
        ctx.strokeStyle = soft;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - s * 0.35);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y - s * 0.62, radius, 0, Math.PI * 2);
        ctx.fillStyle = glyph.fill;
        ctx.fill();
        ctx.stroke();
        break;
      }
      case "pine": {
        const half = s * 0.3;
        ctx.beginPath();
        ctx.moveTo(x - half, y - s * 0.12);
        ctx.lineTo(x, y - s);
        ctx.lineTo(x + half, y - s * 0.12);
        ctx.closePath();
        ctx.fillStyle = glyph.fill;
        ctx.fill();
        ctx.strokeStyle = soft;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(x, y - s * 0.12);
        ctx.lineTo(x, y + s * 0.08);
        ctx.stroke();
        break;
      }
      case "jungle": {
        ctx.fillStyle = glyph.fill;
        ctx.strokeStyle = soft;
        const offset = (seed - 0.5) * s * 0.3;
        for (const [dx, dy, k] of [
          [-s * 0.22 + offset, -s * 0.45, 0.3],
          [s * 0.2 + offset, -s * 0.55, 0.32],
        ] as const) {
          ctx.beginPath();
          ctx.arc(x + dx, y + dy, s * k, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
        break;
      }
      case "reed": {
        ctx.strokeStyle = faint;
        ctx.beginPath();
        for (const dx of [-0.3, 0, 0.3]) {
          ctx.moveTo(x + dx * s, y);
          ctx.lineTo(x + dx * s * 1.4, y - s * (dx === 0 ? 0.75 : 0.5));
        }
        ctx.moveTo(x - s * 0.45, y);
        ctx.lineTo(x + s * 0.45, y);
        ctx.stroke();
        break;
      }
      case "dune": {
        ctx.strokeStyle = faint;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.6, y);
        ctx.quadraticCurveTo(x - s * 0.1, y - s * 0.55, x + s * 0.6, y);
        ctx.stroke();
        break;
      }
      case "hill": {
        ctx.strokeStyle = faint;
        ctx.beginPath();
        ctx.moveTo(x - s * 0.55, y);
        ctx.quadraticCurveTo(x, y - s * 0.7, x + s * 0.55, y);
        ctx.stroke();
        break;
      }
      case "mountain": {
        const half = s * 0.55;
        const peakX = x + (seed - 0.5) * s * 0.25;
        const peakY = y - s * 0.85;
        // Body, lit from the west.
        ctx.beginPath();
        ctx.moveTo(x - half, y);
        ctx.lineTo(peakX, peakY);
        ctx.lineTo(x + half, y);
        ctx.closePath();
        ctx.fillStyle = glyph.fill;
        ctx.fill();
        // Shadowed eastern face.
        ctx.beginPath();
        ctx.moveTo(peakX, peakY);
        ctx.lineTo(x + half, y);
        ctx.lineTo(x + (seed - 0.5) * s * 0.2, y);
        ctx.closePath();
        ctx.fillStyle = `rgb(${r} ${g} ${b} / 0.28)`;
        ctx.fill();
        // A snowcap on the bigger ones.
        if (s > 19 * size) {
          ctx.beginPath();
          ctx.moveTo(peakX, peakY);
          ctx.lineTo(peakX - half * 0.3, peakY + s * 0.26);
          ctx.lineTo(peakX + half * 0.05, peakY + s * 0.2);
          ctx.lineTo(peakX + half * 0.32, peakY + s * 0.27);
          ctx.closePath();
          ctx.fillStyle = light;
          ctx.fill();
        }
        ctx.strokeStyle = ink;
        ctx.beginPath();
        ctx.moveTo(x - half, y);
        ctx.lineTo(peakX, peakY);
        ctx.lineTo(x + half, y);
        ctx.stroke();
        break;
      }
    }
  }
}
