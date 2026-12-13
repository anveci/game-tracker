/**
 * "Download image": the whole map as a PNG at the editor's full resolution, with relief, paths, markers
 * and labels. Loaded on demand from the editor's menu.
 */

import { kindInfo, type MapLocation, type MapPath, type MapSettings } from "@/lib/map/model";
import { baseScale, PALETTES } from "@/lib/map/render";
import type { Terrain } from "@/lib/map/terrain";

import { renderPreview } from "./terrain-canvas";

const AREA_SIZES = [0.018, 0.026, 0.04];

function cssVariable(name: string, fallback: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Couldn't draw a map icon."));
    image.src = src;
  });
}

/** Icons are copied from the markers already on screen, recoloured in the map's ink. */
async function iconImages(markers: HTMLElement, locations: MapLocation[], ink: string) {
  const images = new Map<string, HTMLImageElement>();
  for (const location of locations) {
    if (images.has(location.kind) || kindInfo(location.kind).group === "areas") continue;
    const svg = markers.querySelector(`[data-location-id="${CSS.escape(location.id)}"] svg`);
    if (!svg) continue;
    const clone = svg.cloneNode(true) as SVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", "48");
    clone.setAttribute("height", "48");
    clone.removeAttribute("class");
    const markup = clone.outerHTML.replaceAll("currentColor", ink);
    try {
      images.set(location.kind, await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(markup)}`));
    } catch {
      // Draw that kind without its icon.
    }
  }
  return images;
}

function haloText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, halo: string, width: number) {
  ctx.lineJoin = "round";
  ctx.strokeStyle = halo;
  ctx.lineWidth = width;
  ctx.strokeText(text, x, y);
  ctx.fillText(text, x, y);
}

export async function exportMapImage({
  name,
  terrain,
  paths,
  locations,
  settings,
  markers,
}: {
  name: string;
  terrain: Terrain;
  paths: MapPath[];
  locations: MapLocation[];
  settings: MapSettings;
  markers: HTMLElement | null;
}) {
  await document.fonts.ready;
  const scale = baseScale(terrain.width, terrain.height);
  const width = terrain.width * scale;
  const unit = width / 1600; // markers, lines and type scale with the image
  const canvas = renderPreview(terrain, paths, settings, width, unit * 1.4);
  const ctx = canvas.getContext("2d")!;
  const palette = PALETTES[settings.style];
  const serif = cssVariable("--font-fraunces", "Georgia, serif");
  const icons = markers ? await iconImages(markers, locations, palette.ink.label) : new Map<string, HTMLImageElement>();

  // Area labels first, so places sit on top of them.
  for (const location of locations) {
    const info = kindInfo(location.kind);
    if (info.group !== "areas" || !location.name.trim()) continue;
    const size = Math.max(14 * unit, Math.min(terrain.width, terrain.height) * AREA_SIZES[(location.labelSize ?? 2) - 1] * scale);
    ctx.save();
    ctx.translate(location.x * canvas.width, location.y * canvas.height);
    ctx.rotate(((location.rotation ?? 0) * Math.PI) / 180);
    ctx.font = `${info.water ? "italic 400" : "500"} ${size}px ${serif}`;
    ctx.letterSpacing = `${(info.water ? 0.16 : 0.3) * size}px`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.globalAlpha = info.water ? 0.9 : 0.78;
    ctx.fillStyle = info.water ? palette.ink.water : palette.ink.label;
    haloText(ctx, info.water ? location.name.trim() : location.name.trim().toUpperCase(), 0, 0, palette.ink.halo, size * 0.22);
    ctx.restore();
  }

  for (const location of locations) {
    const info = kindInfo(location.kind);
    if (info.group === "areas") continue;
    const rank = info.rank ?? 1;
    const radius = (rank === 3 ? 15 : rank === 2 ? 13 : 11) * unit;
    const x = location.x * canvas.width;
    const y = location.y * canvas.height;
    ctx.save();
    ctx.shadowColor = "rgb(0 0 0 / 0.3)";
    ctx.shadowBlur = 3 * unit;
    ctx.shadowOffsetY = unit;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink.halo;
    ctx.fill();
    ctx.restore();
    ctx.lineWidth = 1.6 * unit;
    ctx.strokeStyle = palette.ink.label;
    ctx.stroke();
    const icon = icons.get(location.kind);
    if (icon) {
      const side = radius * 1.15;
      ctx.drawImage(icon, x - side / 2, y - side / 2, side, side);
    }
    const label = location.name.trim();
    if (label) {
      const size = (rank >= 2 ? 19 : 16) * unit;
      ctx.font = `${rank >= 2 ? 600 : 500} ${size}px ${serif}`;
      ctx.letterSpacing = "0px";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = palette.ink.label;
      haloText(ctx, label, x + radius + 5 * unit, y, palette.ink.halo, 4 * unit);
    }
  }

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!blob) throw new Error("The browser couldn't create the image.");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "map"}.png`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
