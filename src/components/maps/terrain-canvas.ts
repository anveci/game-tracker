/**
 * Canvas drawing for maps in the browser: the editor's base image (terrain plus relief symbols, repainted
 * around edits), and previews, thumbnails and exports built from the same pieces.
 */

import type { MapPath, MapSettings } from "@/lib/map/model";
import { pathPoints, taperedPieces, smoothSegments, type Segment } from "@/lib/map/paths";
import { PALETTES, TerrainRaster, baseScale, type Palette } from "@/lib/map/render";
import type { CellRect, Terrain } from "@/lib/map/terrain";

import { drawGlyphs, glyphsIn } from "./relief";

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** The terrain drawn at a fixed scale (about 2,000 pixels wide), kept in step with edits. */
export class TerrainCanvas {
  readonly canvas: HTMLCanvasElement;
  readonly scale: number;
  private ctx: CanvasRenderingContext2D;
  private raster: TerrainRaster;
  private palette: Palette;

  constructor(
    private terrain: Terrain,
    private settings: MapSettings,
  ) {
    this.scale = baseScale(terrain.width, terrain.height);
    this.canvas = createCanvas(terrain.width * this.scale, terrain.height * this.scale);
    this.ctx = this.canvas.getContext("2d")!;
    this.palette = PALETTES[settings.style];
    this.raster = new TerrainRaster(terrain, this.palette);
    this.paint({ x0: 0, y0: 0, x1: terrain.width, y1: terrain.height });
  }

  get width() {
    return this.terrain.width;
  }

  get height() {
    return this.terrain.height;
  }

  /** Repaints after the cells in `rect` changed. Returns the cells whose look changed. */
  update(rect: CellRect): CellRect {
    const affected = this.raster.update(rect);
    this.paint(affected);
    return affected;
  }

  /** Repaints everything, e.g. after undo swapped the terrain arrays' contents wholesale. */
  refresh() {
    this.raster.update();
    this.paint({ x0: 0, y0: 0, x1: this.terrain.width, y1: this.terrain.height });
  }

  /**
   * Renders part of the map sharper than the base image, for close zoom: pixels [px0, px0 + w) ×
   * [py0, py0 + h) of the map drawn at `scale` pixels per cell. Relief symbols land where the base image
   * has them, just bigger.
   */
  renderDetail(px0: number, py0: number, w: number, h: number, scale: number): HTMLCanvasElement {
    const canvas = createCanvas(w, h);
    const ctx = canvas.getContext("2d")!;
    const image = ctx.createImageData(w, h);
    this.raster.render(image.data, px0, py0, w, h, scale);
    ctx.putImageData(image, 0, 0);
    if (this.settings.relief) {
      const size = scale / this.scale;
      ctx.translate(-px0, -py0);
      drawGlyphs(ctx, glyphsIn(this.terrain, this.palette, scale, { px0, py0, px1: px0 + w, py1: py0 + h }, size), this.palette, size);
    }
    return canvas;
  }

  setSettings(settings: MapSettings) {
    const restyle = settings.style !== this.settings.style;
    const relief = settings.relief !== this.settings.relief;
    this.settings = settings;
    if (restyle) {
      this.palette = PALETTES[settings.style];
      this.raster.setPalette(this.palette);
    }
    if (restyle || relief) this.paint({ x0: 0, y0: 0, x1: this.terrain.width, y1: this.terrain.height });
  }

  private paint(cells: CellRect) {
    const { scale, ctx } = this;
    const px0 = cells.x0 * scale;
    const py0 = cells.y0 * scale;
    const w = (cells.x1 - cells.x0) * scale;
    const h = (cells.y1 - cells.y0) * scale;
    if (w <= 0 || h <= 0) return;
    const image = ctx.createImageData(w, h);
    this.raster.render(image.data, px0, py0, w, h, scale);
    ctx.putImageData(image, px0, py0);
    if (this.settings.relief) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(px0, py0, w, h);
      ctx.clip();
      drawGlyphs(ctx, glyphsIn(this.terrain, this.palette, scale, { px0, py0, px1: px0 + w, py1: py0 + h }), this.palette);
      ctx.restore();
    }
  }
}

function traceSegments(ctx: CanvasRenderingContext2D, segments: Segment[], scale: number) {
  ctx.moveTo(segments[0][0][0] * scale, segments[0][0][1] * scale);
  for (const [, c1, c2, end] of segments) {
    ctx.bezierCurveTo(c1[0] * scale, c1[1] * scale, c2[0] * scale, c2[1] * scale, end[0] * scale, end[1] * scale);
  }
}

/**
 * Draws rivers, roads and borders. `scale` is pixels per cell; `lineScale` sizes the roads' and borders'
 * fixed-width strokes (they don't grow with zoom in the editor).
 */
export function drawPaths(
  ctx: CanvasRenderingContext2D,
  paths: MapPath[],
  terrain: { width: number; height: number },
  scale: number,
  palette: Palette,
  lineScale = 1,
) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const path of paths) {
    const points = pathPoints(path, terrain.width, terrain.height);
    if (points.length < 2) continue;
    if (path.type === "river") {
      ctx.strokeStyle = palette.ink.river;
      for (const piece of taperedPieces(points, path.widths ?? [0.3, 0.8])) {
        ctx.lineWidth = Math.max(0.6, piece.width * scale);
        ctx.beginPath();
        traceSegments(ctx, piece.segments, scale);
        ctx.stroke();
      }
    } else {
      const segments = smoothSegments(points);
      ctx.strokeStyle = path.type === "road" ? palette.ink.road : palette.ink.border;
      ctx.globalAlpha = path.type === "road" ? 0.9 : 0.75;
      ctx.lineWidth = (path.type === "road" ? 1.4 : 2.2) * lineScale;
      ctx.setLineDash(path.type === "road" ? [4 * lineScale, 3 * lineScale] : [7 * lineScale, 3 * lineScale, 1.5 * lineScale, 3 * lineScale]);
      ctx.beginPath();
      traceSegments(ctx, segments, scale);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

/**
 * A rendering of the whole map `width` pixels wide: terrain, relief (when big enough) and paths.
 * `lineScale` sizes roads and borders; by default they shrink with the relief symbols.
 */
export function renderPreview(
  terrain: Terrain,
  paths: MapPath[],
  settings: MapSettings,
  width: number,
  lineScale?: number,
): HTMLCanvasElement {
  const scale = width / terrain.width;
  const canvas = createCanvas(Math.round(terrain.width * scale), Math.round(terrain.height * scale));
  const ctx = canvas.getContext("2d")!;
  const palette = PALETTES[settings.style];
  const raster = new TerrainRaster(terrain, palette);
  const image = ctx.createImageData(canvas.width, canvas.height);
  raster.render(image.data, 0, 0, canvas.width, canvas.height, scale);
  ctx.putImageData(image, 0, 0);
  // Symbols keep their size relative to the map, so they're shrunk to match; tiny ones only add noise.
  const glyphSize = scale / baseScale(terrain.width, terrain.height);
  if (settings.relief && glyphSize >= 0.45) {
    drawGlyphs(ctx, glyphsIn(terrain, palette, scale, { px0: 0, py0: 0, px1: canvas.width, py1: canvas.height }, glyphSize), palette, glyphSize);
  }
  drawPaths(ctx, paths, terrain, scale, palette, lineScale ?? Math.max(0.5, glyphSize));
  return canvas;
}

/** A small preview image for the maps list, as a data URL. */
export function makeThumbnail(terrain: Terrain, paths: MapPath[], settings: MapSettings): string {
  const canvas = renderPreview(terrain, paths, settings, Math.min(560, terrain.width * 2));
  const webp = canvas.toDataURL("image/webp", 0.82);
  return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
}
