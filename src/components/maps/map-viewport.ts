/**
 * The map editor's viewport: the rendered terrain on a canvas, the pan/zoom transform, and pointer input.
 * It lives outside React because it redraws every animation frame while panning or painting; React renders
 * the overlays (paths, markers) and the viewport positions them.
 */

import { paint, sculpt, stampsAlong, type SculptMode } from "@/lib/map/brush";
import { simplifyLine } from "@/lib/map/generate";
import { newId, type MapSettings, type PathType } from "@/lib/map/model";
import { fillOutline, outlineArea } from "@/lib/map/outline";
import { randomSeed } from "@/lib/map/random";
import type { Biome, CellRect } from "@/lib/map/terrain";

import type { MapStore } from "./map-store";
import { TerrainCanvas } from "./terrain-canvas";

export type Tool = "select" | "place" | "label" | "sculpt" | "paint" | "draw" | "land";

export type ToolSettings = {
  tool: Tool;
  sculptMode: SculptMode;
  biome: Biome;
  /** Brush radius in cells. */
  size: number;
  /** Brush strength, 0–1. */
  strength: number;
  pathType: PathType;
  /** Draw tool: clicking a path deletes it. */
  erase: boolean;
  /** Land tool: what water inside an outline becomes. */
  landBiome: Biome;
};

export type ViewportProps = {
  tools: ToolSettings;
  onSelect: (id: string | null) => void;
  /** Place tool: a click on empty map, at fractions of the map's size. */
  onPlace: (x: number, y: number) => void;
};

type Elements = {
  container: HTMLDivElement;
  canvas: HTMLCanvasElement;
  paths: SVGGElement;
  draft: SVGPathElement;
  /** Land tool: the start of the coastline being drawn; closing the line there makes the land. */
  draftStart: SVGCircleElement;
  markers: HTMLDivElement;
  cursor: HTMLDivElement;
};

type Gesture =
  | { type: "pan"; pointer: number; startX: number; startY: number; viewX: number; viewY: number; moved: boolean; click: "deselect" | "place" | null; at: [number, number] }
  | { type: "brush"; pointer: number; last: [number, number] }
  | { type: "draw"; pointer: number; points: [number, number][] }
  | { type: "outline"; pointer: number; done: boolean }
  | { type: "drag"; pointer: number; id: string; element: HTMLElement; startX: number; startY: number; offset: [number, number]; moved: boolean }
  | { type: "pinch"; distance: number; zoom: number; mid: [number, number]; viewX: number; viewY: number };

const MAX_ZOOM = 40;
/** Past this magnification of the base image, a sharper rendering of the visible area is drawn on top. */
const DETAIL_FROM = 1.2;
/** Upper bound on the detail rendering's size, in pixels. */
const DETAIL_PIXELS = 4_000_000;
const CLICK_SLOP = 4;
const RIVER_WIDTHS: [number, number] = [0.25, 0.9];
/** Land tool: how near the start (screen px) the line must come to close. */
const CLOSE_SNAP = 12;
/** Land tool: loops smaller than this (screen px across) from a wobbly crossing are ignored. */
const MIN_LOOP = 10;

/** Where segment a–b crosses c–d (not at c itself), or null. */
function crossing(a: [number, number], b: [number, number], c: [number, number], d: [number, number]): [number, number] | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const denominator = rx * sy - ry * sx;
  if (Math.abs(denominator) < 1e-12) return null;
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const t = (qx * sy - qy * sx) / denominator;
  const u = (qx * ry - qy * rx) / denominator;
  if (t <= 1e-9 || t >= 1 - 1e-9 || u <= 1e-9 || u > 1) return null;
  return [a[0] + t * rx, a[1] + t * ry];
}

function lineLength(points: readonly [number, number][]): number {
  let length = 0;
  for (let index = 1; index < points.length; index++) {
    length += Math.hypot(points[index][0] - points[index - 1][0], points[index][1] - points[index - 1][1]);
  }
  return length;
}

function distance(a: { x: number; y: number }, b: { x: number; y: number }) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export class Viewport {
  /** Screen offset of the map's top-left corner, and pixels per cell. */
  view = { x: 0, y: 0, zoom: 1 };
  private elements: Elements | null = null;
  private base: TerrainCanvas | null = null;
  private props: ViewportProps | null = null;
  private settings: MapSettings;
  private size = { width: 0, height: 0 };
  private fitted = false;
  private frame = 0;
  private dirty: CellRect | null = null;
  private gesture: Gesture | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private space = false;
  private hover: { x: number; y: number } | null = null;
  private animation = 0;
  private detail: { canvas: HTMLCanvasElement; scale: number; originX: number; originY: number } | null = null;
  private detailTimer: ReturnType<typeof setTimeout> | null = null;
  private detach: (() => void) | null = null;
  private zoomListeners = new Set<() => void>();

  constructor(private store: MapStore) {
    this.settings = store.getSnapshot().settings;
  }

  // -------------------------------------------------------------------------
  // Lifecycle
  // -------------------------------------------------------------------------

  attach(elements: Elements) {
    this.detach?.();
    this.elements = elements;
    if (!this.base || this.base.width !== this.store.terrain.width || this.base.height !== this.store.terrain.height) {
      this.base = new TerrainCanvas(this.store.terrain, this.settings);
    }
    const { container } = elements;
    const unsubscribe = this.store.onTerrainChange((rect) => {
      if (rect) {
        this.dirty = this.dirty
          ? { x0: Math.min(this.dirty.x0, rect.x0), y0: Math.min(this.dirty.y0, rect.y0), x1: Math.max(this.dirty.x1, rect.x1), y1: Math.max(this.dirty.y1, rect.y1) }
          : rect;
        this.request();
      } else {
        this.rebuild();
      }
    });
    const observer = new ResizeObserver(() => this.resize());
    observer.observe(container);

    const options = { passive: false } as const;
    container.addEventListener("pointerdown", this.onPointerDown);
    container.addEventListener("pointermove", this.onPointerMove);
    container.addEventListener("pointerup", this.onPointerUp);
    container.addEventListener("pointercancel", this.onPointerUp);
    container.addEventListener("pointerleave", this.onPointerLeave);
    container.addEventListener("wheel", this.onWheel, options);
    container.addEventListener("contextmenu", this.onContextMenu);
    window.addEventListener("keydown", this.onKey);
    window.addEventListener("keyup", this.onKey);
    window.addEventListener("blur", this.onBlur);

    this.resize();
    this.detach = () => {
      unsubscribe();
      observer.disconnect();
      container.removeEventListener("pointerdown", this.onPointerDown);
      container.removeEventListener("pointermove", this.onPointerMove);
      container.removeEventListener("pointerup", this.onPointerUp);
      container.removeEventListener("pointercancel", this.onPointerUp);
      container.removeEventListener("pointerleave", this.onPointerLeave);
      container.removeEventListener("wheel", this.onWheel);
      container.removeEventListener("contextmenu", this.onContextMenu);
      window.removeEventListener("keydown", this.onKey);
      window.removeEventListener("keyup", this.onKey);
      window.removeEventListener("blur", this.onBlur);
      this.cancelGesture();
      cancelAnimationFrame(this.frame);
      cancelAnimationFrame(this.animation);
      if (this.detailTimer) clearTimeout(this.detailTimer);
      this.detailTimer = null;
      this.frame = 0;
      this.elements = null;
      this.detach = null;
    };
  }

  destroy() {
    this.detach?.();
  }

  /** The markers layer, whose icons the image export copies. */
  markersElement(): HTMLElement | null {
    return this.elements?.markers ?? null;
  }

  setProps(props: ViewportProps) {
    const toolChanged = this.props?.tools.tool !== props.tools.tool || this.props?.tools.erase !== props.tools.erase;
    this.props = props;
    if (toolChanged) {
      this.cancelGesture();
      this.cancelOutline();
    }
    this.updateCursor();
  }

  // -------------------------------------------------------------------------
  // Land tool: draw a coastline in as many strokes and clicks as needed; it becomes land when it closes,
  // by coming back to its start or by crossing itself.
  // -------------------------------------------------------------------------

  /** The coastline being drawn, in cells, or null. */
  private outline: [number, number][] | null = null;

  /** Drops the coastline being drawn. False if there was none. */
  cancelOutline(): boolean {
    if (!this.outline) return false;
    this.outline = null;
    this.updateOutlineDraft();
    return true;
  }

  /** Closes the coastline with a straight line back to its start and makes the land. False if there's none. */
  closeOutline(): boolean {
    const line = this.outline;
    if (!line || line.length < 3) return false;
    this.finishOutline(line);
    return true;
  }

  private snapCells() {
    return CLOSE_SNAP / this.view.zoom;
  }

  private nearStart(point: [number, number]): boolean {
    const line = this.outline;
    if (!line || line.length < 2) return false;
    const [sx, sy] = line[0];
    if (Math.hypot(point[0] - sx, point[1] - sy) > this.snapCells()) return false;
    // Not while still leaving the start.
    const last = line[line.length - 1];
    return lineLength(line) + Math.hypot(point[0] - last[0], point[1] - last[1]) > this.snapCells() * 4;
  }

  /** Adds a point to the coastline; closes it (and makes the land) if that closes the loop. */
  private extendOutline(point: [number, number]): boolean {
    const line = this.outline;
    if (!line) return false;
    const last = line[line.length - 1];
    if (point[0] === last[0] && point[1] === last[1]) return false;
    // Crossing an earlier part of the line closes the loop at the crossing (the tail before it is dropped).
    const minArea = (MIN_LOOP / this.view.zoom) ** 2;
    for (let index = 0; index < line.length - 2; index++) {
      const hit = crossing(line[index], line[index + 1], last, point);
      if (!hit) continue;
      const loop: [number, number][] = [hit, ...line.slice(index + 1)];
      if (outlineArea(loop) < minArea) continue;
      this.finishOutline(loop);
      return true;
    }
    if (this.nearStart(point) && line.length >= 3) {
      this.finishOutline(line);
      return true;
    }
    line.push(point);
    return false;
  }

  /** The coastline as drawn so far, with a straight preview from its end to `to` (the pointer). */
  private updateOutlineDraft(to: [number, number] | null = null) {
    const elements = this.elements;
    if (!elements) return;
    const line = this.outline;
    if (!line) {
      if (elements.draft.dataset.type === "coast") elements.draft.setAttribute("d", "");
      elements.draftStart.setAttribute("r", "0");
      return;
    }
    const points = to ? [...line, to] : line;
    elements.draft.setAttribute(
      "d",
      points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`).join(""),
    );
    elements.draft.dataset.type = "coast";
    const closing = to !== null && this.nearStart(to);
    elements.draftStart.setAttribute("cx", line[0][0].toFixed(2));
    elements.draftStart.setAttribute("cy", line[0][1].toFixed(2));
    elements.draftStart.setAttribute("r", String((closing ? 7 : 5) / this.view.zoom));
    elements.draftStart.dataset.closing = String(closing);
  }

  /** Where the pointer is, in cells, while it's over the map. */
  private hoverCell(): [number, number] | null {
    return this.hover ? this.toMap([this.hover.x, this.hover.y]) : null;
  }

  setSettings(settings: MapSettings) {
    if (settings === this.settings && this.base) return;
    this.settings = settings;
    this.base?.setSettings(settings);
    this.detail = null;
    this.scheduleDetail();
    this.request();
  }

  /** The terrain was swapped wholesale (regenerated or synced, or that undone). The view stays if the size did. */
  private rebuild() {
    const resized = this.base?.width !== this.store.terrain.width || this.base?.height !== this.store.terrain.height;
    this.base = new TerrainCanvas(this.store.terrain, this.settings);
    this.dirty = null;
    this.detail = null;
    if (resized) {
      this.fit();
    } else {
      this.scheduleDetail();
      this.request();
    }
  }

  // -------------------------------------------------------------------------
  // View
  // -------------------------------------------------------------------------

  subscribeZoom = (listener: () => void) => {
    this.zoomListeners.add(listener);
    return () => {
      this.zoomListeners.delete(listener);
    };
  };

  getZoom = () => this.view.zoom;

  private get mapWidth() {
    return this.store.terrain.width;
  }

  private get mapHeight() {
    return this.store.terrain.height;
  }

  /** The zoom at which the whole map fits the view; zoom percentages are relative to it. */
  fitZoomLevel() {
    return this.fitZoom();
  }

  private fitZoom() {
    const pad = 32;
    return Math.max(
      0.05,
      Math.min((this.size.width - pad * 2) / this.mapWidth, (this.size.height - pad * 2) / this.mapHeight),
    );
  }

  private clamp(view: { x: number; y: number; zoom: number }) {
    const zoom = Math.min(MAX_ZOOM, Math.max(this.fitZoom() * 0.5, view.zoom));
    const margin = 80;
    const w = this.mapWidth * zoom;
    const h = this.mapHeight * zoom;
    return {
      zoom,
      x: Math.min(this.size.width - margin, Math.max(margin - w, view.x)),
      y: Math.min(this.size.height - margin, Math.max(margin - h, view.y)),
    };
  }

  private setView(view: { x: number; y: number; zoom: number }) {
    const previous = this.view.zoom;
    this.view = this.clamp(view);
    if (this.view.zoom !== previous) for (const listener of this.zoomListeners) listener();
    this.scheduleDetail();
    this.request();
  }

  fit() {
    const zoom = this.fitZoom();
    this.setView({
      zoom,
      x: (this.size.width - this.mapWidth * zoom) / 2,
      y: (this.size.height - this.mapHeight * zoom) / 2,
    });
  }

  zoomBy(factor: number, at?: [number, number]) {
    const [sx, sy] = at ?? [this.size.width / 2, this.size.height / 2];
    const zoom = Math.min(MAX_ZOOM, Math.max(this.fitZoom() * 0.5, this.view.zoom * factor));
    const k = zoom / this.view.zoom;
    this.setView({ zoom, x: sx - (sx - this.view.x) * k, y: sy - (sy - this.view.y) * k });
  }

  /** Glides to a point given as fractions of the map, zooming in if the map is shown small. */
  centerOn(fx: number, fy: number) {
    const zoom = Math.max(this.view.zoom, this.fitZoom() * 2.5);
    const target = this.clamp({
      zoom,
      x: this.size.width / 2 - fx * this.mapWidth * zoom,
      y: this.size.height / 2 - fy * this.mapHeight * zoom,
    });
    // Glide the map point under the middle of the view, zooming geometrically so it feels even.
    const cx = this.size.width / 2;
    const cy = this.size.height / 2;
    const from = { zoom: this.view.zoom, x: (cx - this.view.x) / this.view.zoom, y: (cy - this.view.y) / this.view.zoom };
    const to = { zoom: target.zoom, x: (cx - target.x) / target.zoom, y: (cy - target.y) / target.zoom };
    const started = performance.now();
    cancelAnimationFrame(this.animation);
    const step = (now: number) => {
      const t = Math.min(1, (now - started) / 320);
      const ease = 1 - (1 - t) ** 3;
      const zoom = from.zoom * (to.zoom / from.zoom) ** ease;
      const mx = from.x + (to.x - from.x) * ease;
      const my = from.y + (to.y - from.y) * ease;
      this.setView({ zoom, x: cx - mx * zoom, y: cy - my * zoom });
      if (t < 1) this.animation = requestAnimationFrame(step);
    };
    this.animation = requestAnimationFrame(step);
  }

  /** Whether a point (fractions of the map) is comfortably inside the view. */
  isVisible(fx: number, fy: number): boolean {
    const sx = this.view.x + fx * this.mapWidth * this.view.zoom;
    const sy = this.view.y + fy * this.mapHeight * this.view.zoom;
    return sx > 40 && sy > 40 && sx < this.size.width - 40 && sy < this.size.height - 40;
  }

  private resize() {
    const elements = this.elements;
    if (!elements) return;
    const { width, height } = elements.container.getBoundingClientRect();
    if (width === 0 || height === 0) return; // hidden (a preserved route): keep the last layout
    const dpr = window.devicePixelRatio || 1;
    elements.canvas.width = Math.round(width * dpr);
    elements.canvas.height = Math.round(height * dpr);
    const previous = this.size;
    this.size = { width, height };
    if (!this.fitted) {
      this.fitted = true;
      this.fit();
    } else {
      // Keep the middle of the view in the middle.
      this.setView({
        ...this.view,
        x: this.view.x + (width - previous.width) / 2,
        y: this.view.y + (height - previous.height) / 2,
      });
    }
    this.draw();
  }

  private request() {
    if (!this.frame && this.elements) this.frame = requestAnimationFrame(this.draw);
  }

  private draw = () => {
    this.frame = 0;
    const elements = this.elements;
    const base = this.base;
    if (!elements || !base) return;
    if (this.dirty) {
      const affected = base.update(this.dirty);
      this.dirty = null;
      this.patchDetail(affected);
    }
    const { canvas } = elements;
    const ctx = canvas.getContext("2d")!;
    const dpr = window.devicePixelRatio || 1;
    const { x, y, zoom } = this.view;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const k = zoom / base.scale;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * x, dpr * y);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(base.canvas, 0, 0);
    const detail = this.detail;
    if (detail) {
      // Drawn where it belongs in the current view, so panning keeps it until a fresh one is ready.
      const d = (dpr * zoom) / detail.scale;
      ctx.setTransform(d, 0, 0, d, detail.originX * d + dpr * x, detail.originY * d + dpr * y);
      ctx.drawImage(detail.canvas, 0, 0);
    }
    this.positionOverlays();
  };

  private scheduleDetail() {
    if (this.detailTimer) clearTimeout(this.detailTimer);
    this.detailTimer = setTimeout(() => {
      this.detailTimer = null;
      this.renderDetail();
    }, 160);
  }

  /** Renders the visible part of the map at screen resolution, once the view has settled. */
  private renderDetail() {
    const base = this.base;
    if (!base || !this.elements) return;
    if (this.gesture?.type === "brush" || this.gesture?.type === "pinch") {
      this.scheduleDetail();
      return;
    }
    const { x, y, zoom } = this.view;
    if (zoom / base.scale <= DETAIL_FROM) {
      if (this.detail) {
        this.detail = null;
        this.request();
      }
      return;
    }
    const left = Math.max(0, x);
    const top = Math.max(0, y);
    const right = Math.min(this.size.width, x + this.mapWidth * zoom);
    const bottom = Math.min(this.size.height, y + this.mapHeight * zoom);
    if (right <= left || bottom <= top) return;
    const dpr = Math.min(window.devicePixelRatio || 1, Math.sqrt(DETAIL_PIXELS / ((right - left) * (bottom - top))));
    const scale = zoom * dpr;
    const originX = Math.floor((left - x) * dpr);
    const originY = Math.floor((top - y) * dpr);
    const width = Math.ceil((right - x) * dpr) - originX;
    const height = Math.ceil((bottom - y) * dpr) - originY;
    this.detail = { canvas: base.renderDetail(originX, originY, width, height, scale), scale, originX, originY };
    this.request();
  }

  /** Keeps the detail rendering in step with edits, redrawing just the changed cells. */
  private patchDetail(cells: CellRect) {
    const detail = this.detail;
    const base = this.base;
    if (!detail || !base) return;
    const { canvas, scale, originX, originY } = detail;
    const x0 = Math.max(originX, Math.floor(cells.x0 * scale));
    const y0 = Math.max(originY, Math.floor(cells.y0 * scale));
    const x1 = Math.min(originX + canvas.width, Math.ceil(cells.x1 * scale));
    const y1 = Math.min(originY + canvas.height, Math.ceil(cells.y1 * scale));
    if (x1 <= x0 || y1 <= y0) return;
    canvas.getContext("2d")!.drawImage(base.renderDetail(x0, y0, x1 - x0, y1 - y0, scale), x0 - originX, y0 - originY);
  }

  /** Moves the SVG paths and HTML markers to match the view. Also called after React re-renders them. */
  positionOverlays() {
    const elements = this.elements;
    if (!elements) return;
    const { x, y, zoom } = this.view;
    elements.paths.setAttribute("transform", `translate(${x} ${y}) scale(${zoom})`);
    if (this.outline) this.updateOutlineDraft(this.gesture ? null : this.hoverCell());
    const layer = elements.markers;
    layer.style.setProperty("--zoom", String(zoom));
    // Minor names step aside only when they'd crowd: under ~9,000 px² of map per marker.
    const area = this.mapWidth * this.mapHeight * zoom * zoom;
    layer.dataset.detail = layer.children.length * 9000 > area ? "far" : "near";
    for (const child of layer.children) {
      const element = child as HTMLElement;
      const mx = Number(element.dataset.x);
      const my = Number(element.dataset.y);
      // Whole pixels keep the labels' text sharp.
      element.style.transform = `translate3d(${Math.round(x + mx * zoom)}px, ${Math.round(y + my * zoom)}px, 0)`;
    }
    this.updateCursor();
  }

  // -------------------------------------------------------------------------
  // Input
  // -------------------------------------------------------------------------

  private local(event: { clientX: number; clientY: number }): [number, number] {
    const rect = this.elements!.container.getBoundingClientRect();
    return [event.clientX - rect.left, event.clientY - rect.top];
  }

  /** Screen point to cells. */
  private toMap([sx, sy]: [number, number]): [number, number] {
    return [(sx - this.view.x) / this.view.zoom, (sy - this.view.y) / this.view.zoom];
  }

  private brushActive() {
    const tool = this.props?.tools.tool;
    return tool === "sculpt" || tool === "paint";
  }

  private updateCursor() {
    const elements = this.elements;
    if (!elements || !this.props) return;
    const { tools } = this.props;
    const panning = this.gesture?.type === "pan" && this.gesture.moved;
    elements.container.style.cursor =
      panning || this.space
        ? panning
          ? "grabbing"
          : "grab"
        : this.brushActive()
          ? "none"
          : tools.tool === "place" || tools.tool === "label" || tools.tool === "land" || (tools.tool === "draw" && !tools.erase)
            ? "crosshair"
            : "default";
    const cursor = elements.cursor;
    if (this.brushActive() && this.hover && !this.space) {
      const diameter = tools.size * 2 * this.view.zoom;
      cursor.style.display = "block";
      cursor.style.width = `${diameter}px`;
      cursor.style.height = `${diameter}px`;
      cursor.style.transform = `translate3d(${this.hover.x - diameter / 2}px, ${this.hover.y - diameter / 2}px, 0)`;
    } else {
      cursor.style.display = "none";
    }
  }

  private onPointerDown = (event: PointerEvent) => {
    const props = this.props;
    const elements = this.elements;
    if (!props || !elements || event.button === 2) return;
    const at = this.local(event);
    this.pointers.set(event.pointerId, { x: at[0], y: at[1] });

    if (this.pointers.size === 2) {
      // A second finger turns whatever was happening into a pinch.
      this.cancelGesture();
      const [a, b] = [...this.pointers.values()];
      this.gesture = {
        type: "pinch",
        distance: Math.max(1, distance(a, b)),
        zoom: this.view.zoom,
        mid: [(a.x + b.x) / 2, (a.y + b.y) / 2],
        viewX: this.view.x,
        viewY: this.view.y,
      };
      return;
    }
    if (this.gesture) return;
    elements.container.setPointerCapture(event.pointerId);
    cancelAnimationFrame(this.animation);

    const point = this.toMap(at);
    if (event.button === 1 || this.space) {
      this.startPan(event, at, null);
      return;
    }
    const target = event.target instanceof Element ? event.target : null;
    const marker = target?.closest<HTMLElement>("[data-location-id]");
    const { tools } = props;
    switch (tools.tool) {
      case "select":
      case "label":
      case "place":
        if (marker?.dataset.locationId) {
          const id = marker.dataset.locationId;
          props.onSelect(id);
          this.gesture = {
            type: "drag",
            pointer: event.pointerId,
            id,
            element: marker,
            startX: at[0],
            startY: at[1],
            offset: [Number(marker.dataset.x) - point[0], Number(marker.dataset.y) - point[1]],
            moved: false,
          };
        } else {
          this.startPan(event, at, tools.tool === "place" || tools.tool === "label" ? "place" : "deselect");
        }
        break;
      case "sculpt":
      case "paint":
        event.preventDefault();
        this.store.beginStroke();
        this.gesture = { type: "brush", pointer: event.pointerId, last: point };
        this.stampAt(point);
        break;
      case "draw": {
        if (tools.erase) {
          const path = target?.closest<SVGElement>("[data-path-id]");
          if (path?.dataset.pathId) this.store.removePath(path.dataset.pathId);
          else this.startPan(event, at, null);
          break;
        }
        this.gesture = { type: "draw", pointer: event.pointerId, points: [point] };
        this.updateDraft();
        break;
      }
      case "land": {
        event.preventDefault();
        const gesture = { type: "outline" as const, pointer: event.pointerId, done: false };
        this.gesture = gesture;
        // A press starts the coastline, or continues it from its end (a click adds a straight stretch).
        if (!this.outline) this.outline = [point];
        else gesture.done = this.extendOutline(point);
        this.updateOutlineDraft();
        break;
      }
    }
    this.updateCursor();
  };

  private startPan(event: PointerEvent, at: [number, number], click: "deselect" | "place" | null) {
    this.gesture = {
      type: "pan",
      pointer: event.pointerId,
      startX: at[0],
      startY: at[1],
      viewX: this.view.x,
      viewY: this.view.y,
      moved: false,
      click,
      at,
    };
  }

  private onPointerMove = (event: PointerEvent) => {
    const at = this.local(event);
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, { x: at[0], y: at[1] });
    this.hover = { x: at[0], y: at[1] };
    const gesture = this.gesture;
    if (!gesture) {
      if (this.outline) this.updateOutlineDraft(this.hoverCell());
      this.updateCursor();
      return;
    }
    switch (gesture.type) {
      case "pinch": {
        if (this.pointers.size < 2) return;
        const [a, b] = [...this.pointers.values()];
        const zoom = gesture.zoom * (distance(a, b) / gesture.distance);
        const mid: [number, number] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
        const k = zoom / gesture.zoom;
        this.setView({
          zoom,
          x: mid[0] - (gesture.mid[0] - gesture.viewX) * k,
          y: mid[1] - (gesture.mid[1] - gesture.viewY) * k,
        });
        break;
      }
      case "pan": {
        if (event.pointerId !== gesture.pointer) return;
        const dx = at[0] - gesture.startX;
        const dy = at[1] - gesture.startY;
        if (!gesture.moved && Math.hypot(dx, dy) < CLICK_SLOP) return;
        gesture.moved = true;
        this.setView({ ...this.view, x: gesture.viewX + dx, y: gesture.viewY + dy });
        break;
      }
      case "drag": {
        if (event.pointerId !== gesture.pointer) return;
        if (!gesture.moved && Math.hypot(at[0] - gesture.startX, at[1] - gesture.startY) < CLICK_SLOP) return;
        gesture.moved = true;
        const [mx, my] = this.toMap(at);
        const x = Math.min(this.mapWidth, Math.max(0, mx + gesture.offset[0]));
        const y = Math.min(this.mapHeight, Math.max(0, my + gesture.offset[1]));
        gesture.element.dataset.x = String(x);
        gesture.element.dataset.y = String(y);
        this.positionOverlays();
        break;
      }
      case "brush": {
        if (event.pointerId !== gesture.pointer) return;
        const point = this.toMap(at);
        const radius = this.props!.tools.size;
        for (const stamp of stampsAlong(gesture.last[0], gesture.last[1], point[0], point[1], radius)) {
          this.stampAt(stamp);
          gesture.last = stamp;
        }
        break;
      }
      case "outline": {
        if (event.pointerId !== gesture.pointer || gesture.done || !this.outline) return;
        const point = this.toMap(at);
        const last = this.outline[this.outline.length - 1];
        // About three screen pixels between samples.
        if (Math.hypot(point[0] - last[0], point[1] - last[1]) * this.view.zoom >= 3) {
          gesture.done = this.extendOutline(point);
          this.updateOutlineDraft();
        }
        break;
      }
      case "draw": {
        if (event.pointerId !== gesture.pointer) return;
        const point = this.toMap(at);
        const last = gesture.points[gesture.points.length - 1];
        // About three screen pixels between samples.
        if (Math.hypot(point[0] - last[0], point[1] - last[1]) * this.view.zoom >= 3) {
          gesture.points.push(point);
          this.updateDraft();
        }
        break;
      }
    }
    this.updateCursor();
  };

  private onPointerUp = (event: PointerEvent) => {
    this.pointers.delete(event.pointerId);
    const gesture = this.gesture;
    if (!gesture) return;
    if (gesture.type === "pinch") {
      if (this.pointers.size < 2) this.gesture = null;
      return;
    }
    if (event.pointerId !== gesture.pointer) return;
    this.gesture = null;
    const cancelled = event.type === "pointercancel";
    switch (gesture.type) {
      case "pan":
        if (!gesture.moved && !cancelled) {
          if (gesture.click === "deselect") this.props?.onSelect(null);
          if (gesture.click === "place") {
            const [mx, my] = this.toMap(gesture.at);
            if (mx >= 0 && my >= 0 && mx <= this.mapWidth && my <= this.mapHeight) {
              this.props?.onPlace(mx / this.mapWidth, my / this.mapHeight);
            }
          }
        }
        break;
      case "drag":
        if (gesture.moved) {
          const x = Number(gesture.element.dataset.x) / this.mapWidth;
          const y = Number(gesture.element.dataset.y) / this.mapHeight;
          this.store.moveLocation(gesture.id, Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y)));
        }
        break;
      case "brush":
        this.store.endStroke();
        break;
      case "draw":
        if (!cancelled) this.finishDrawing(gesture.points);
        this.clearDraft();
        break;
      case "outline":
        // The coastline stays open for more strokes until it closes (or Enter / Esc).
        this.updateOutlineDraft(this.hoverCell());
        break;
    }
    this.updateCursor();
  };

  private onPointerLeave = () => {
    this.hover = null;
    this.updateCursor();
  };

  private onWheel = (event: WheelEvent) => {
    event.preventDefault();
    const delta = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
    // Pinch gestures on trackpads arrive as ctrl+wheel with small deltas.
    this.zoomBy(Math.exp(-delta * (event.ctrlKey ? 0.01 : 0.0012)), this.local(event));
  };

  private onContextMenu = (event: Event) => {
    if (this.gesture) event.preventDefault();
  };

  private onKey = (event: KeyboardEvent) => {
    if (event.key !== " ") return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest("input, textarea, select, button, [contenteditable='true'], [role='dialog'], [role='menu']")) return;
    const down = event.type === "keydown";
    if (down) event.preventDefault();
    if (this.space !== down) {
      this.space = down;
      this.updateCursor();
    }
  };

  private onBlur = () => {
    this.space = false;
    this.cancelGesture();
    this.updateCursor();
  };

  /** Ends whatever gesture is running without applying a click (a stroke so far is kept). */
  private cancelGesture() {
    const gesture = this.gesture;
    this.gesture = null;
    if (!gesture) return;
    if (gesture.type === "brush") this.store.endStroke();
    if (gesture.type === "draw") this.clearDraft();
    if (gesture.type === "drag") this.positionOverlays();
  }

  private stampAt([x, y]: [number, number]) {
    const tools = this.props!.tools;
    const stamp = { x, y, radius: tools.size, strength: tools.strength };
    if (tools.tool === "sculpt") this.store.stamp((terrain) => sculpt(terrain, tools.sculptMode, stamp));
    else this.store.stamp((terrain) => paint(terrain, tools.biome, stamp));
  }

  private updateDraft() {
    const gesture = this.gesture;
    const draft = this.elements?.draft;
    if (!draft || gesture?.type !== "draw") return;
    draft.setAttribute(
      "d",
      gesture.points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(2)} ${y.toFixed(2)}`).join(""),
    );
    draft.dataset.type = this.props?.tools.pathType ?? "road";
  }

  private clearDraft() {
    this.elements?.draft.setAttribute("d", "");
  }

  /** Land tool: the closed coastline becomes land (one undo step), and drawing starts afresh. */
  private finishOutline(points: [number, number][]) {
    this.outline = null;
    this.updateOutlineDraft();
    const tools = this.props?.tools;
    if (!tools) return;
    const outline = simplifyLine(points, 1 / this.view.zoom);
    // Under about two cells is a click or a slip, not a shape.
    if (outline.length < 3 || outlineArea(outline) < 2) return;
    this.store.beginStroke();
    this.store.stamp((terrain) => fillOutline(terrain, outline, { biome: tools.landBiome, hills: tools.strength, seed: randomSeed() }));
    this.store.endStroke();
  }

  private finishDrawing(points: [number, number][]) {
    const tools = this.props?.tools;
    if (!tools) return;
    // Smooth out hand jitter of about a screen pixel and a half.
    const simplified = simplifyLine(points, 1.5 / this.view.zoom);
    let length = 0;
    for (let index = 1; index < simplified.length; index++) {
      length += Math.hypot(simplified[index][0] - simplified[index - 1][0], simplified[index][1] - simplified[index - 1][1]);
    }
    if (simplified.length < 2 || length < 1) return;
    const flat: number[] = [];
    for (const [x, y] of simplified) {
      flat.push(
        Math.round(Math.min(1, Math.max(0, x / this.mapWidth)) * 100_000) / 100_000,
        Math.round(Math.min(1, Math.max(0, y / this.mapHeight)) * 100_000) / 100_000,
      );
    }
    this.store.addPath({
      id: newId(),
      type: tools.pathType,
      points: flat,
      ...(tools.pathType === "river" ? { widths: RIVER_WIDTHS } : {}),
    });
  }
}
