"use client";

import {
  CopyIcon,
  EllipsisIcon,
  EyeIcon,
  ImageDownIcon,
  MapIcon,
  MoveIcon,
  PanelRightCloseIcon,
  PanelRightOpenIcon,
  PuzzleIcon,
  Redo2Icon,
  RefreshCcwIcon,
  Settings2Icon,
  Trash2Icon,
  TriangleAlertIcon,
  Undo2Icon,
  UnlinkIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { SaveIndicator } from "@/components/app/save-indicator";
import { Monogram } from "@/components/app/monogram";
import { useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { focusLocationIn, selectIn, useBooleanPreference, useLocationFocus, usePreference } from "@/hooks/use-preference";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import { decodeTerrain } from "@/lib/map/codec";
import { syncCombined, syncPlacements, type Placement, type SyncResult } from "@/lib/map/combine";
import type { MapContext } from "@/lib/map/describe";
import {
  distanceUnit,
  LOCATION_KIND_VALUES,
  isAreaKind,
  mapDimensions,
  newId,
  type CombineInfo,
  type LocationKind,
  type MapData,
  type MapLocation,
  type MapSummary,
} from "@/lib/map/model";
import { BIOME } from "@/lib/map/terrain";
import type { QuestBrief, QuestPlace } from "@/lib/model";
import { mapHref, mapsHref, questsHref } from "@/lib/routes";

import { loadForCombining, nextPaint, type LoadedMap } from "./combine-client";
import { CombineMapsDialog } from "./combine-dialog";
import { SyncButton } from "./combined-sync";
import type { Generated } from "./generator-panel";
import { LocationInspector, LocationList, type LocationActions } from "./location-panel";
import { RegenerateDialog } from "./map-dialogs";
import { MapSettingsDialog } from "./map-settings-dialog";
import { MapStore } from "./map-store";
import { BRUSH_LIMITS, ToolOptions, ToolPalette } from "./map-tools";
import { MapView, ScaleBar, ZoomControls } from "./map-view";
import { Viewport, type ToolSettings } from "./map-viewport";
import { makeThumbnail } from "./terrain-canvas";

type GameInfo = { id: number; name: string; maps: MapSummary[] };

/** A quest that happens somewhere on this map. */
export type QuestAtPlace = QuestBrief & { places: QuestPlace[] };

const TYPING = "input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']";

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest(TYPING) !== null;
}

/**
 * The map editor. It decodes the terrain once, then owns the map's content: later server renders (after a
 * rename, say) only refresh the name and the quests shown at its places.
 */
export function MapEditor({ map, game, quests }: { map: MapData; game: GameInfo; quests: QuestAtPlace[] }) {
  const [initial] = useState(map);
  const [loaded, setLoaded] = useState<{ store: MapStore; viewport: Viewport } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    decodeTerrain(initial.terrain, initial.width, initial.height).then(
      (terrain) => {
        if (cancelled) return;
        const store = new MapStore(initial, terrain);
        setLoaded({ store, viewport: new Viewport(store) });
      },
      (error: unknown) => {
        if (!cancelled) setFailure(errorMessage(error));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [initial]);

  if (failure) {
    return (
      <div className="grid h-full place-items-center px-6">
        <div className="max-w-sm text-center">
          <TriangleAlertIcon className="mx-auto size-7 text-destructive" />
          <h1 className="mt-4 font-serif text-xl font-medium">This map couldn&apos;t be opened</h1>
          <p className="mt-2 text-sm text-muted-foreground">{failure}</p>
          <Button asChild variant="outline" className="mt-6">
            <Link href={mapsHref(game.id)}>Back to the maps</Link>
          </Button>
        </div>
      </div>
    );
  }
  if (!loaded) return <MapEditorSkeleton />;
  return (
    <MapWorkspace store={loaded.store} viewport={loaded.viewport} map={map} game={game} quests={quests} />
  );
}

export function MapEditorSkeleton() {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-3 border-b px-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="ml-auto h-6 w-40" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div className="relative flex-1 bg-muted/60 p-6">
          <Skeleton className="size-full rounded-xl" />
        </div>
        <div className="hidden w-80 shrink-0 flex-col gap-3 border-l p-4 lg:flex xl:w-[22rem]">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-3 w-20" />
          {Array.from({ length: 6 }, (_, index) => (
            <Skeleton key={index} className="h-9" />
          ))}
        </div>
      </div>
    </div>
  );
}

function MapWorkspace({
  store,
  viewport,
  map,
  game,
  quests,
}: {
  store: MapStore;
  viewport: Viewport;
  map: MapData;
  game: GameInfo;
  quests: QuestAtPlace[];
}) {
  const router = useRouter();
  // Others with this map open: map saves are whole-document, so two editors can conflict (see the banner).
  const { others } = useGameLive();
  const editingHere = others.filter((person) => person.page === `maps/${map.id}`);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  const [tools, setTools] = useState<ToolSettings>({
    tool: "select",
    sculptMode: "raise",
    biome: BIOME.forest,
    size: 6,
    strength: 0.5,
    pathType: "road",
    erase: false,
    landBiome: BIOME.grassland,
  });
  const updateTools = useCallback((patch: Partial<ToolSettings>) => setTools((current) => ({ ...current, ...patch })), []);
  const [placeKind, setPlaceKind] = usePreference<LocationKind>("game-tracker:place-kind", "town", LOCATION_KIND_VALUES);
  const [panelOpen, setPanelOpen] = useBooleanPreference("game-tracker:map-panel", true);
  const [showGrid, setShowGrid] = useState(false);
  const [gridSize, setGridSize] = useState("10");
  const [showLabels, setShowLabels] = useBooleanPreference("game-tracker:map-labels", true);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusNameFor, setFocusNameFor] = useState<string | null>(null);
  const selected = selectedId ? (state.locations.find((location) => location.id === selectedId) ?? null) : null;
  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      setFocusNameFor(null);
      if (id) setPanelOpen(true);
    },
    [setPanelOpen],
  );

  // The name is edited in place; adopt the server's when it changes (renamed from the sidebar, say).
  const [name, setName] = useState(map.name);
  const [syncedName, setSyncedName] = useState(map.name);
  if (syncedName !== map.name) {
    setSyncedName(map.name);
    setName(map.name);
  }

  // Quests at each place on this map.
  const questsAt = useMemo(() => {
    const byLocation = new Map<string, QuestAtPlace[]>();
    for (const quest of quests) {
      for (const place of quest.places) {
        if (place.mapId !== map.id) continue;
        const list = byLocation.get(place.locationId) ?? [];
        if (!list.includes(quest)) list.push(quest);
        byLocation.set(place.locationId, list);
      }
    }
    return byLocation;
  }, [quests, map.id]);

  // The game's maps, fetched afresh (lighter than refreshing the page) where a combined map's sync status
  // matters: when the Sync popover opens, after a sync, and on coming back to this window. A newer server
  // render wins.
  const [fetchedMaps, setFetchedMaps] = useState<{ basis: MapSummary[]; maps: MapSummary[] } | null>(null);
  const gameMaps = fetchedMaps?.basis === game.maps ? fetchedMaps.maps : game.maps;
  const mapsRequest = useRef(0);
  function refreshMaps() {
    const request = ++mapsRequest.current;
    const basis = game.maps;
    api<MapSummary[]>(`/api/games/${game.id}/maps`).then(
      (maps) => {
        if (request === mapsRequest.current) setFetchedMaps({ basis, maps });
      },
      () => {},
    );
  }
  const onWindowFocus = useEffectEvent(refreshMaps);
  const combined = state.combine !== null;
  useEffect(() => {
    if (!combined) return;
    const onFocus = () => onWindowFocus();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [combined]);

  const [dialog, setDialog] = useState<"settings" | "regenerate" | "combine" | "rearrange" | "delete" | null>(null);

  const terrain = store.terrain;
  const context: MapContext = useMemo(
    () => ({ name: name.trim() || map.name, terrain, paths: state.paths, locations: state.locations, settings: state.settings }),
    [name, map.name, terrain, state.paths, state.locations, state.settings],
  );

  const [needsThumbnail] = useState(!map.hasThumbnail);
  useEffect(() => {
    store.setHandlers({
      error: (message) => toast.error(message, { id: "map-store-error" }),
      thumbnail: () => {
        const snapshot = store.getSnapshot();
        return makeThumbnail(store.terrain, snapshot.paths, snapshot.settings);
      },
    });
    if (needsThumbnail) store.requestThumbnail();
  }, [store, needsThumbnail]);

  // Save when the tab closes or hides, and when this page is left (or kept alive in the background).
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!store.hasUnsavedChanges) return;
      void store.flush();
      event.preventDefault();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void store.flush();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void store.flush();
    };
  }, [store]);

  // Another page (a quest's place) asked to show a location: select it while
  // rendering, then centre the view on it and clear the request.
  const [focusRequest, clearFocus] = useLocationFocus(map.id);
  const [focused, setFocused] = useState<string | null>(null);
  if (focusRequest !== focused) {
    setFocused(focusRequest);
    if (focusRequest && store.findLocation(focusRequest)) {
      setSelectedId(focusRequest);
      setFocusNameFor(null);
    }
  }
  const centerRequested = useEffectEvent((id: string) => {
    const location = store.findLocation(id);
    if (!location) return;
    setPanelOpen(true);
    viewport.centerOn(location.x, location.y);
  });
  useEffect(() => {
    if (!focused) return;
    centerRequested(focused);
    clearFocus();
  }, [focused, clearFocus]);

  // -------------------------------------------------------------------------
  // Locations
  // -------------------------------------------------------------------------

  const place = useCallback(
    (x: number, y: number) => {
      const kind = tools.tool === "label" ? "label" : placeKind;
      const location: MapLocation = {
        id: newId(),
        name: "",
        kind,
        x,
        y,
        description: "",
        aliases: [],
        entryId: null,
        ...(isAreaKind(kind) ? { labelSize: 2, rotation: 0 } : {}),
      };
      store.addLocation(location);
      setSelectedId(location.id);
      setFocusNameFor(location.id);
      setPanelOpen(true);
    },
    [store, tools.tool, placeKind, setPanelOpen],
  );

  function removeLocation(id: string) {
    const removed = store.removeLocation(id);
    if (!removed) return;
    if (selectedId === id) setSelectedId(null);
    toast(`Deleted “${removed.name.trim() || "Unnamed location"}”`, {
      duration: 8000,
      action: { label: "Undo", onClick: () => store.restoreLocation(removed) },
    });
  }

  function openQuest(quest: QuestBrief) {
    void store.flush();
    selectIn("quest", game.id, quest.id);
    router.push(questsHref(game.id));
  }

  const actions: LocationActions = {
    select,
    center: (location) => viewport.centerOn(location.x, location.y),
    change: (id, patch) => store.updateLocation(id, patch),
    remove: removeLocation,
    questsAt: (location) => questsAt.get(location.id) ?? [],
    openQuest,
    source: (location) => {
      const origin = location.origin;
      if (!origin || !state.combine?.sources.some((source) => source.mapId === origin.mapId)) return null;
      const from = gameMaps.find((item) => item.id === origin.mapId);
      if (!from) return null;
      return {
        name: from.name,
        open: () => {
          void store.flush();
          focusLocationIn(from.id, origin.id);
          router.push(mapHref(game.id, from.id));
        },
      };
    },
  };

  // -------------------------------------------------------------------------
  // The map itself
  // -------------------------------------------------------------------------

  async function saveName() {
    const trimmed = name.trim();
    if (!trimmed) {
      setName(map.name);
      return;
    }
    if (trimmed === map.name) return;
    try {
      await api(`/api/maps/${map.id}`, { method: "PATCH", body: { name: trimmed } });
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setName(map.name);
    }
  }

  function regenerate(result: Generated) {
    const { width, height } = mapDimensions(result.generator.size, result.generator.shape);
    store.replaceTerrain({
      width,
      height,
      seed: result.seed,
      generator: result.generator,
      terrain: result.terrain,
      rivers: result.rivers,
    });
    toast("Terrain replaced", { action: { label: "Undo", onClick: () => store.undo() } });
  }

  async function downloadImage() {
    const pending = toast.loading("Drawing the map…");
    try {
      const { exportMapImage } = await import("./export-image");
      await exportMapImage({
        name: name.trim() || map.name,
        terrain: store.terrain,
        paths: state.paths,
        locations: state.locations,
        settings: state.settings,
        markers: viewport.markersElement(),
      });
      toast.dismiss(pending);
    } catch (error) {
      toast.error(errorMessage(error), { id: pending });
    }
  }

  async function duplicate() {
    try {
      await store.flush();
      const copy = await api<MapSummary>(`/api/maps/${map.id}/duplicate`, { method: "POST" });
      toast.success(`Created “${copy.name}”`, {
        action: { label: "Open", onClick: () => router.push(mapHref(copy.gameId, copy.id)) },
      });
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function deleteMap() {
    try {
      await api(`/api/maps/${map.id}`, { method: "DELETE" });
      toast.success(`Deleted “${map.name}”`);
      router.push(mapsHref(game.id));
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  // -------------------------------------------------------------------------
  // Combined maps
  // -------------------------------------------------------------------------

  const [syncing, setSyncing] = useState(false);
  const [rearrangeImage, setRearrangeImage] = useState("");

  // What each merge was worked out from, so a rearrangement isn't applied over changes made since its preview.
  const mergedFrom = useRef(new WeakMap<SyncResult, unknown[]>());
  const contentStamp = () => {
    const snapshot = store.getSnapshot();
    return [snapshot.terrainVersion, snapshot.paths, snapshot.locations, snapshot.combine];
  };

  /** Works out the combined map with these maps placed like this (see `syncCombined`). */
  async function merge(input: {
    combine: CombineInfo;
    loaded: LoadedMap[];
    placements: Placement[];
    /** Maps that turned out to be deleted when they were loaded. */
    missing: number[];
    blend: boolean;
    relayout: boolean;
  }): Promise<{ result: SyncResult; known: boolean }> {
    const { combine } = input;
    const base = await store.loadBase();
    await nextPaint();
    if (store.getSnapshot().combine !== combine) throw new Error("The map changed in the meantime. Try again.");
    // Deleted maps keep their part. Maps merely left out of a rearrangement don't.
    const placed = new Set(input.loaded.map((item) => item.data.id));
    const existing = new Set(gameMaps.map((item) => item.id));
    const gone = combine.sources
      .map((source) => source.mapId)
      .filter((id) => input.missing.includes(id) || (!placed.has(id) && !existing.has(id)));
    const snapshot = store.getSnapshot();
    const stamp = contentStamp();
    const result = syncCombined({
      current: { terrain: store.terrain, paths: snapshot.paths, locations: snapshot.locations },
      info: combine,
      base,
      sources: input.loaded.map((item) => item.source),
      placements: input.placements,
      gone,
      blend: input.blend,
      revisions: Object.fromEntries(input.loaded.map((item) => [item.data.id, item.data.revision])),
      relayout: input.relayout,
    });
    mergedFrom.current.set(result, stamp);
    return { result, known: base !== null };
  }

  /** After a sync, rearranging or unlinking: save, then refresh the page so the sidebar's status follows. */
  const saveAndRefresh = () => void store.flush().then(() => router.refresh());

  async function syncNow() {
    const combine = store.getSnapshot().combine;
    if (!combine || syncing) return;
    setSyncing(true);
    try {
      const found = await Promise.all(combine.sources.map((source) => loadForCombining(source.mapId, game.id)));
      const loaded = found.filter((item): item is LoadedMap => item !== null);
      if (loaded.length === 0) {
        await unlinkMaps();
        return;
      }
      const { result, known } = await merge({
        combine,
        loaded,
        placements: syncPlacements(combine, loaded.map((item) => item.source)),
        missing: combine.sources.filter((_, index) => !found[index]).map((source) => source.mapId),
        blend: combine.blend,
        relayout: false,
      });
      const change = store.applySync(result);
      saveAndRefresh();
      toast.success(`Synced with ${plural(loaded.length, "map")}`, {
        description: known
          ? undefined
          : "There was no record of the last sync, so changes made on this map itself were replaced too.",
        action: { label: "Undo", onClick: () => store.undoChange(change) },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSyncing(false);
    }
  }

  async function unlinkMaps() {
    try {
      await store.loadBase();
      const change = store.unlink();
      if (!change) return;
      saveAndRefresh();
      toast.success("Unlinked from its maps", {
        description: "It's an ordinary map now, and everything on it is its own.",
        action: { label: "Undo", onClick: () => store.undoChange(change) },
      });
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  function openRearrange() {
    setRearrangeImage(makeThumbnail(store.terrain, state.paths, state.settings));
    setDialog("rearrange");
  }

  function applyRearrangement(result: SyncResult): boolean {
    const stamp = mergedFrom.current.get(result);
    const now = contentStamp();
    if (!stamp || stamp.some((value, index) => value !== now[index])) {
      toast.error("The map changed since that preview. Go back and preview it again.");
      return false;
    }
    const change = store.applySync(result);
    saveAndRefresh();
    toast.success("Rearranged its maps", { action: { label: "Undo", onClick: () => store.undoChange(change) } });
    return true;
  }

  // -------------------------------------------------------------------------
  // Keyboard
  // -------------------------------------------------------------------------

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey) {
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        void store.flush().then(() => {
          if (!store.hasUnsavedChanges) toast.success("Map saved", { id: "map-saved", duration: 1500 });
        });
        return;
      }
      // Text fields keep their own undo.
      if (isTyping(event.target)) return;
      if (key === "z") {
        event.preventDefault();
        if (event.shiftKey) store.redo();
        else store.undo();
      } else if (key === "y") {
        event.preventDefault();
        store.redo();
      }
      return;
    }
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey || isTyping(event.target)) return;
    switch (event.key) {
      case "v":
      case "V":
        updateTools({ tool: "select" });
        break;
      case "t":
      case "T":
        updateTools({ tool: "label" });
        break;
      case "l":
      case "L":
        updateTools({ tool: "place" });
        break;
      case "e":
      case "E":
        updateTools({ tool: "sculpt" });
        break;
      case "b":
      case "B":
        updateTools({ tool: "paint" });
        break;
      case "d":
      case "D":
        updateTools({ tool: "draw" });
        break;
      case "n":
      case "N":
        updateTools({ tool: "land" });
        break;
      case "[":
        updateTools({ size: Math.max(BRUSH_LIMITS.min, Math.min(tools.size - 1, Math.round(tools.size / 1.25))) });
        break;
      case "]":
        updateTools({ size: Math.min(BRUSH_LIMITS.max, Math.max(tools.size + 1, Math.round(tools.size * 1.25))) });
        break;
      case "f":
      case "F":
        viewport.fit();
        break;
      case "+":
      case "=":
        viewport.zoomBy(1.5);
        break;
      case "-":
        viewport.zoomBy(1 / 1.5);
        break;
      case "Delete":
      case "Backspace":
        if (!selectedId) return;
        removeLocation(selectedId);
        break;
      case "Enter":
        if (tools.tool !== "land" || !viewport.closeOutline()) return;
        break;
      case "Escape":
        if (tools.tool === "land" && viewport.cancelOutline()) break;
        if (selectedId) select(null);
        else if (tools.tool !== "select") updateTools({ tool: "select" });
        else return;
        break;
      default:
        return;
    }
    event.preventDefault();
  });

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2 sm:px-3">
        <MapIcon className="ml-1 size-4 shrink-0 text-muted-foreground" />
        <input
          aria-label="Map name"
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => void saveName()}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
            if (event.key === "Escape") {
              setName(map.name);
              requestAnimationFrame(() => (event.target as HTMLInputElement).blur());
            }
          }}
          className="min-w-0 flex-1 truncate rounded-md bg-transparent px-1.5 py-1 font-serif text-[17px] font-medium tracking-tight outline-none hover:bg-muted/50 focus:bg-muted/60 sm:max-w-sm"
        />
        <div className="ml-auto flex shrink-0 items-center gap-0.5">
          {state.combine && (
            <>
              <SyncButton
                combine={state.combine}
                maps={gameMaps}
                gameId={game.id}
                syncing={syncing}
                onOpen={refreshMaps}
                onSync={() => void syncNow()}
                onRearrange={openRearrange}
                onUnlink={() => void unlinkMaps()}
              />
              <div className="mx-1 h-5 w-px bg-border" />
            </>
          )}
          <ToolbarButton label="Undo" keys={["Ctrl", "Z"]} disabled={!state.canUndo} onClick={() => store.undo()}>
            <Undo2Icon />
          </ToolbarButton>
          <ToolbarButton label="Redo" keys={["Ctrl", "Shift", "Z"]} disabled={!state.canRedo} onClick={() => store.redo()}>
            <Redo2Icon />
          </ToolbarButton>
          <div className="mx-1 h-5 w-px bg-border" />
          {state.status !== "conflict" && <SaveIndicator status={state.status} onRetry={() => store.retry()} />}
          <DropdownMenu modal={false}>
            <Tooltip>
              <TooltipTrigger asChild>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon-sm" aria-label="View options">
                    <EyeIcon />
                  </Button>
                </DropdownMenuTrigger>
              </TooltipTrigger>
              <TooltipContent>View</TooltipContent>
            </Tooltip>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuCheckboxItem checked={showGrid} onCheckedChange={setShowGrid}>
                Square grid
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={showLabels} onCheckedChange={setShowLabels}>
                Place names and labels
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem
                checked={state.settings.relief}
                onCheckedChange={(relief) => void store.updateSettings({ relief })}
              >
                Trees and mountains
              </DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={() => viewport.fit()}>
                Fit the map
                <Kbd className="ml-auto">F</Kbd>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Map actions">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-60">
              <DropdownMenuItem onSelect={() => setDialog("settings")}>
                <Settings2Icon />
                Style and scale…
              </DropdownMenuItem>
              {state.combine ? (
                <>
                  <DropdownMenuItem onSelect={openRearrange}>
                    <MoveIcon />
                    Rearrange its maps…
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => void unlinkMaps()}>
                    <UnlinkIcon />
                    <span className="grid">
                      Unlink from its maps
                      <span className="text-xs text-muted-foreground">Keep it as it is, without syncing</span>
                    </span>
                  </DropdownMenuItem>
                </>
              ) : (
                <DropdownMenuItem onSelect={() => setDialog("regenerate")}>
                  <RefreshCcwIcon />
                  Regenerate terrain…
                </DropdownMenuItem>
              )}
              <DropdownMenuItem onSelect={() => void downloadImage()}>
                <ImageDownIcon />
                <span className="grid">
                  Download image
                  <span className="text-xs text-muted-foreground">PNG with places and labels</span>
                </span>
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void duplicate()}>
                <CopyIcon />
                Duplicate map
              </DropdownMenuItem>
              {game.maps.length > 1 && (
                <DropdownMenuItem onSelect={() => setDialog("combine")}>
                  <PuzzleIcon />
                  Combine with other maps…
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
                <Trash2Icon />
                Delete map
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <ToolbarButton label={panelOpen ? "Hide locations" : "Show locations"} onClick={() => setPanelOpen(!panelOpen)}>
            {panelOpen ? <PanelRightCloseIcon /> : <PanelRightOpenIcon />}
          </ToolbarButton>
        </div>
      </header>

      {editingHere.length > 0 && state.status !== "conflict" && (
        <div className="flex items-center gap-2 border-b bg-brand-soft/60 px-4 py-1.5 text-xs text-muted-foreground">
          <span className="flex -space-x-1">
            {editingHere.map((person) => (
              <Monogram key={person.id} name={person.username} className="size-5 rounded-full font-sans text-[10px] ring-2 ring-background" />
            ))}
          </span>
          {editingHere.map((person) => person.username).join(", ")} {editingHere.length === 1 ? "has" : "have"} this map
          open too. A map saves as a whole, so take turns: if you both change it, one of you will be asked which
          version to keep.
        </div>
      )}
      {state.status === "conflict" && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-warning/10 px-4 py-2 text-sm">
          <span className="flex items-center gap-2">
            <TriangleAlertIcon className="size-4 text-warning" />
            Someone else saved this map since you opened it, so your changes are on hold.
          </span>
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" onClick={() => window.location.reload()}>
              Load the other version
            </Button>
            <Button size="sm" onClick={() => store.keepMine()}>
              Keep this version
            </Button>
          </span>
        </div>
      )}

      <div className="relative flex min-h-0 flex-1">
        <div className="relative min-w-0 flex-1">
          <MapView
            viewport={viewport}
            state={state}
            tools={tools}
            selectedId={selectedId}
            gridSize={showGrid ? Number(gridSize) : 0}
            showLabels={showLabels}
            onSelect={select}
            onPlace={place}
          />
          <ToolPalette className="absolute top-3 left-3" tool={tools.tool} onChange={(tool) => updateTools({ tool })} />
          <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center pr-3 pl-16">
            <ToolOptions
              className="pointer-events-auto"
              tools={tools}
              onChange={updateTools}
              placeKind={placeKind}
              onPlaceKindChange={setPlaceKind}
              style={state.settings.style}
            />
          </div>
          {showGrid && (
            <div className="absolute bottom-12 left-3 flex items-center gap-2 rounded-lg border bg-background/95 px-2 py-1 text-xs shadow-sm">
              <label className="flex items-center gap-2">
                Grid side
                <input type="number" min="0" step="any" required
                  className="w-20 rounded border bg-background px-2 py-1 aria-invalid:border-destructive"
                  aria-invalid={!(Number(gridSize) > 0)}
                  value={gridSize} onChange={(event) => setGridSize(event.target.value)} />
                {distanceUnit(state.settings.unit).short}
              </label>
              <Button variant="ghost" size="sm" onClick={() => setShowGrid(false)}>Hide grid</Button>
            </div>
          )}
          <ScaleBar className="absolute bottom-3 left-3" viewport={viewport} settings={state.settings} />
          <ZoomControls className="absolute right-3 bottom-3" viewport={viewport} />
        </div>
        {panelOpen && (
          <aside className="absolute inset-y-0 right-0 z-20 w-80 max-w-[85vw] border-l bg-background shadow-xl lg:static lg:z-auto lg:shadow-none xl:w-[22rem]">
            {selected ? (
              <LocationInspector
                location={selected}
                context={context}
                terrainVersion={state.terrainVersion}
                autoFocusName={focusNameFor === selected.id}
                actions={actions}
              />
            ) : (
              <LocationList locations={state.locations} actions={actions} />
            )}
          </aside>
        )}
      </div>

      <MapSettingsDialog
        open={dialog === "settings"}
        onOpenChange={(open) => setDialog(open ? "settings" : null)}
        settings={state.settings}
        width={state.width}
        onSave={(settings) => void store.updateSettings(settings)}
      />
      <RegenerateDialog
        open={dialog === "regenerate"}
        onOpenChange={(open) => setDialog(open ? "regenerate" : null)}
        seed={state.seed}
        generator={state.generator}
        style={state.settings}
        onRegenerate={regenerate}
      />
      <CombineMapsDialog
        open={dialog === "combine"}
        onOpenChange={(open) => setDialog(open ? "combine" : null)}
        gameId={game.id}
        gameName={game.name}
        maps={game.maps}
        preselect={map.id}
        beforeLoad={() => store.flush()}
      />
      {state.combine && (
        <CombineMapsDialog
          open={dialog === "rearrange"}
          onOpenChange={(open) => setDialog(open ? "rearrange" : null)}
          gameId={game.id}
          gameName={game.name}
          maps={gameMaps}
          rearrange={{
            mapId: map.id,
            name: name.trim() || map.name,
            combine: state.combine,
            settings: state.settings,
            image: rearrangeImage,
            merge: async ({ loaded, placements, missing, blend }) =>
              (await merge({ combine: state.combine!, loaded, placements, missing, blend, relayout: true })).result,
            apply: applyRearrangement,
          }}
        />
      )}
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        title={`Delete “${map.name}”?`}
        description={
          <>
            This deletes the map and its {plural(state.locations.length, "location")} for everyone. Quests that
            point at them lose those places.
          </>
        }
        confirmLabel="Delete map"
        onConfirm={deleteMap}
      />
    </div>
  );
}

function ToolbarButton({
  label,
  keys,
  disabled,
  onClick,
  children,
}: {
  label: string;
  keys?: string[];
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={label} disabled={disabled} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {keys && (
          <KbdGroup className="ml-1.5">
            {keys.map((key) => (
              <Kbd key={key}>{key}</Kbd>
            ))}
          </KbdGroup>
        )}
      </TooltipContent>
    </Tooltip>
  );
}
