/**
 * Where maps sit on the shared plane a combined map is laid out on (kilometres), and how a combined map's
 * maps stand since its last sync. Light and client-safe; the combining itself is in ./combine.
 */

import type { AreaKm, CombineInfo, DistanceUnit, KeptArea, MapSettings } from "./model";

/** Kilometres per distance unit, so maps measured in different units line up. */
export const KM_PER_UNIT: Record<DistanceUnit, number> = { km: 1, mi: 1.609344, leagues: 4.828, li: 0.5 };

/** What placing a map needs to know about it. */
export type PieceInfo = { id: number; width: number; height: number; settings: MapSettings };

/** Where a map sits: its top-left corner on the shared plane, in kilometres. */
export type Placement = { id: number; x: number; y: number };

export function kmPerCell(settings: MapSettings): number {
  return settings.unitsPerCell * KM_PER_UNIT[settings.unit];
}

export function sizeKm(map: PieceInfo): { width: number; height: number } {
  const k = kmPerCell(map.settings);
  return { width: map.width * k, height: map.height * k };
}

/** Starting positions: side by side in a row, or stacked in a column, centred on each other. */
export function arrange(maps: PieceInfo[], direction: "row" | "column"): Placement[] {
  const sizes = maps.map((map) => sizeKm(map));
  const across = Math.max(...sizes.map((size) => (direction === "row" ? size.height : size.width)));
  let offset = 0;
  return maps.map((map, index) => {
    const size = sizes[index];
    const placement =
      direction === "row"
        ? { id: map.id, x: offset, y: (across - size.height) / 2 }
        : { id: map.id, x: (across - size.width) / 2, y: offset };
    offset += direction === "row" ? size.width : size.height;
    return placement;
  });
}

/** The distance scale of a combined map's cells, in its unit. */
export function unitsPerCellFor(cellKm: number, unit: DistanceUnit): number {
  return Math.round((cellKm / KM_PER_UNIT[unit]) * 1e6) / 1e6;
}

export type SourceStatus = {
  mapId: number;
  /** "changed": saved since the last sync (or resized); "deleted": gone, so its part stays as it is. */
  status: "current" | "changed" | "deleted";
  resized: boolean;
};

/** How each of a combined map's maps stands since its last sync, judged by the world's maps as they are now. */
export function sourceStatuses(info: CombineInfo, maps: (PieceInfo & { revision: number })[]): SourceStatus[] {
  const byId = new Map(maps.map((map) => [map.id, map]));
  return info.sources.map((source) => {
    const map = byId.get(source.mapId);
    if (!map) return { mapId: source.mapId, status: "deleted", resized: false };
    const size = sizeKm(map);
    const resized = !close(size.width, source.widthKm) || !close(size.height, source.heightKm);
    const changed = resized || info.revisions[String(source.mapId)] !== map.revision;
    return { mapId: source.mapId, status: changed ? "changed" : "current", resized };
  });
}

/** How many of a combined map's maps changed since its last sync (0 for any other map). */
export function changedSources(map: { combine: CombineInfo | null }, maps: (PieceInfo & { revision: number })[]): number {
  return map.combine ? sourceStatuses(map.combine, maps).filter((item) => item.status === "changed").length : 0;
}

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Where a combined map's maps go for a sync: where they were, a resized one staying centred on the same spot. */
export function syncPlacements(info: CombineInfo, sources: PieceInfo[]): Placement[] {
  const byId = new Map(sources.map((source) => [source.id, source]));
  return info.sources.flatMap((recorded) => {
    const source = byId.get(recorded.mapId);
    if (!source) return [];
    const size = sizeKm(source);
    if (close(size.width, recorded.widthKm) && close(size.height, recorded.heightKm)) {
      return [{ id: recorded.mapId, x: recorded.x, y: recorded.y }];
    }
    return [{ id: recorded.mapId, x: recorded.x + (recorded.widthKm - size.width) / 2, y: recorded.y + (recorded.heightKm - size.height) / 2 }];
  });
}

const overlaps = (a: AreaKm, b: AreaKm) =>
  a.x < b.x + b.widthKm && b.x < a.x + a.widthKm && a.y < b.y + b.heightKm && b.y < a.y + a.heightKm;

/**
 * Seams between maps on a combined map, in cells (`cells` is its longer side): how far the border wanders
 * from the straight line between two maps, and the radius heights are eased over on either side of it.
 */
export const seamWander = (cells: number) => Math.max(8, cells * 0.02);
export const seamRadius = (cells: number) => Math.round(Math.max(8, Math.min(16, cells * 0.012)));

/**
 * The part a combined map keeps of one of its maps once that map is deleted: where it was, plus the reach
 * of its blended border (whose ground can't be worked out again without it), over the maps it covered.
 */
export function keptPart(info: CombineInfo, index: number): KeptArea {
  const { layout } = info;
  const source = info.sources[index];
  const long = Math.max(layout.width, layout.height);
  const margin = (seamWander(long) + seamRadius(long) * 2 + 2) * layout.cellKm;
  const x0 = Math.max(layout.x, source.x - margin);
  const y0 = Math.max(layout.y, source.y - margin);
  const x1 = Math.min(layout.x + layout.widthKm, source.x + source.widthKm + margin);
  const y1 = Math.min(layout.y + layout.heightKm, source.y + source.heightKm + margin);
  const area = { x: x0, y: y0, widthKm: Math.max(x1 - x0, 1e-6), heightKm: Math.max(y1 - y0, 1e-6) };
  const over = info.sources
    .slice(0, index)
    .filter((other) => overlaps(other, area))
    .map((other) => other.mapId);
  return over.length > 0 ? { ...area, over } : area;
}
