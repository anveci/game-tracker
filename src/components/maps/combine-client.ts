import { ApiError, api } from "@/lib/api-client";
import { decodeTerrain } from "@/lib/map/codec";
import type { CombineSource } from "@/lib/map/combine";
import type { MapData } from "@/lib/map/model";

export type LoadedMap = { data: MapData; source: CombineSource };

/**
 * A map with its terrain decoded, ready to combine. Null if it was deleted, or isn't in `gameId` (which
 * only a damaged record could ask for).
 */
export async function loadForCombining(id: number, gameId: number): Promise<LoadedMap | null> {
  let map: MapData;
  try {
    ({ map } = await api<{ map: MapData }>(`/api/maps/${id}`));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
  if (map.gameId !== gameId) return null;
  return {
    data: map,
    source: {
      id: map.id,
      width: map.width,
      height: map.height,
      settings: map.settings,
      terrain: await decodeTerrain(map.terrain, map.width, map.height),
      paths: map.paths,
      locations: map.locations,
    },
  };
}

/** Waits a moment so a spinner can paint before blocking work (combining runs on the main thread). */
export function nextPaint(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 30));
}
