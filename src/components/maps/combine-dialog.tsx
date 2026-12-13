"use client";

import { ArrowLeftIcon, Columns2Icon, MapIcon, PuzzleIcon, Rows2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import { encodeTerrain } from "@/lib/map/codec";
import {
  KM_PER_UNIT,
  arrange,
  combineInfo,
  combineMaps,
  combinedLayout,
  sizeKm,
  syncPlacements,
  type CombinedMap,
  type Placement,
  type SyncResult,
} from "@/lib/map/combine";
import { distanceUnit, isAreaKind, type AreaKm, type CombineInfo, type MapSettings, type MapSummary } from "@/lib/map/model";
import { randomSeed } from "@/lib/map/random";
import { PALETTES } from "@/lib/map/render";
import { mapHref, mapThumbnailUrl } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { loadForCombining, nextPaint, type LoadedMap } from "./combine-client";
import { makeThumbnail, renderPreview } from "./terrain-canvas";

/** For rearranging the maps an existing combined map is made from (opened from its editor). */
export type Rearrange = {
  /** The combined map. */
  mapId: number;
  name: string;
  combine: CombineInfo;
  settings: MapSettings;
  /** How it looks now (an image URL), drawn faintly behind the maps on the board. */
  image: string;
  /** Works out the combined map with its maps placed like this (see `syncCombined`). */
  merge: (input: { loaded: LoadedMap[]; placements: Placement[]; missing: number[]; blend: boolean }) => Promise<SyncResult>;
  /** Takes the previewed result; false if it couldn't (the dialog then stays open). */
  apply: (result: SyncResult) => boolean;
};

const BOARD_MAX_HEIGHT = 380;
const SNAP_PX = 10;

/**
 * Combines maps of one game into a new, bigger map: pick the maps, arrange them on a board (each at its
 * real size), preview the result, create it. The maps used stay as they are, and the new map remembers
 * them so it can be synced later. With `rearrange`, it moves, adds or takes out the maps of an existing
 * combined map instead.
 */
export function CombineMapsDialog({
  open,
  onOpenChange,
  gameId,
  gameName,
  maps,
  preselect,
  beforeLoad,
  rearrange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gameId: number;
  gameName: string;
  maps: MapSummary[];
  /** A map to start with, when opened from that map's menu. */
  preselect?: number;
  /** Runs before the maps are fetched, e.g. so an open editor saves its latest changes first. */
  beforeLoad?: () => Promise<void>;
  rearrange?: Rearrange;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl">
        {open && (
          <CombineForm
            gameId={gameId}
            gameName={gameName}
            maps={maps}
            preselect={preselect}
            beforeLoad={beforeLoad}
            rearrange={rearrange}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function initialChoice(maps: MapSummary[], preselect?: number): number[] {
  const first = maps.find((map) => map.id === preselect) ?? maps[0];
  const second = maps.find((map) => map.id !== first?.id);
  return [first, second].flatMap((map) => (map ? [map.id] : []));
}

function CombineForm({
  gameId,
  gameName,
  maps,
  preselect,
  beforeLoad,
  rearrange,
  onDone,
}: {
  gameId: number;
  gameName: string;
  maps: MapSummary[];
  preselect?: number;
  beforeLoad?: () => Promise<void>;
  rearrange?: Rearrange;
  onDone: () => void;
}) {
  const router = useRouter();
  // When rearranging, the map itself (and any map made from it) can't go into it.
  const [choices] = useState(() =>
    rearrange
      ? maps.filter((map) => map.id !== rearrange.mapId && !map.combine?.sources.some((source) => source.mapId === rearrange.mapId))
      : maps,
  );
  const byId = useMemo(() => new Map(choices.map((map) => [map.id, map])), [choices]);
  // Bottom to top: a map later in the list lies over earlier ones where they overlap.
  const [placements, setPlacements] = useState<Placement[]>(() =>
    rearrange
      ? syncPlacements(rearrange.combine, choices)
      : arrange(initialChoice(choices, preselect).map((id) => byId.get(id)!), "row"),
  );
  // Until a map is moved by hand, the arrangement follows the last layout button (side by side at first).
  const [arranged, setArranged] = useState<"row" | "column" | null>(rearrange ? null : "row");
  const [name, setName] = useState(gameName);
  const [blend, setBlend] = useState(rearrange?.combine.blend ?? true);
  const [step, setStep] = useState<"arrange" | "preview">("arrange");
  const [result, setResult] = useState<{ combined: CombinedMap | SyncResult; loaded: LoadedMap[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const cache = useRef(new Map<number, Promise<LoadedMap | null>>());
  const fewest = rearrange ? 1 : 2;

  // Parts of a combined map that stay whatever happens: where maps it was made from have been deleted.
  const [kept] = useState<AreaKm[]>(() =>
    rearrange
      ? [
          ...rearrange.combine.kept,
          ...rearrange.combine.sources
            .filter((source) => !maps.some((map) => map.id === source.mapId))
            .map(({ x, y, widthKm, heightKm }) => ({ x, y, widthKm, heightKm })),
        ]
      : [],
  );

  const chosen = placements.map((placement) => byId.get(placement.id)!).filter(Boolean);
  const layout =
    chosen.length > 0 || kept.length > 0 ? combinedLayout(chosen, placements, kept, rearrange?.combine.layout.cellKm) : null;
  // A new combined map takes its style and distance unit from the biggest map in it.
  const largest = (list: MapSummary[]) =>
    list.reduce<MapSummary | undefined>((best, map) => {
      const area = (size: { width: number; height: number }) => size.width * size.height;
      return !best || area(sizeKm(map)) > area(sizeKm(best)) ? map : best;
    }, undefined);
  const unit = rearrange?.settings.unit ?? largest(chosen)?.settings.unit ?? "km";
  const toUnit = (km: number) => Math.round(km / KM_PER_UNIT[unit]).toLocaleString("en-US");

  function toggle(map: MapSummary, include: boolean) {
    setPlacements((current) => {
      const ids = include ? [...current.map((placement) => placement.id), map.id] : current.map((placement) => placement.id).filter((id) => id !== map.id);
      if (arranged) return arrange(ids.map((id) => byId.get(id)!), arranged);
      if (!include) return current.filter((placement) => placement.id !== map.id);
      if (current.length === 0) return [{ id: map.id, x: rearrange?.combine.layout.x ?? 0, y: rearrange?.combine.layout.y ?? 0 }];
      // After hand arranging, a newly ticked map goes to the right of the others, level with their middle.
      const others = current.map((placement) => ({ placement, size: sizeKm(byId.get(placement.id)!) }));
      const right = Math.max(...others.map(({ placement, size }) => placement.x + size.width));
      const top = Math.min(...others.map(({ placement }) => placement.y));
      const bottom = Math.max(...others.map(({ placement, size }) => placement.y + size.height));
      return [...current, { id: map.id, x: right, y: (top + bottom) / 2 - sizeKm(map).height / 2 }];
    });
  }

  function layOut(direction: "row" | "column") {
    setArranged(direction);
    setPlacements(arrange(chosen, direction));
  }

  function load(id: number): Promise<LoadedMap | null> {
    let pending = cache.current.get(id);
    if (!pending) {
      pending = loadForCombining(id, gameId);
      pending.catch(() => cache.current.delete(id));
      cache.current.set(id, pending);
    }
    return pending;
  }

  async function preview() {
    if (busy || placements.length < fewest) return;
    setBusy(true);
    try {
      await beforeLoad?.();
      const found = await Promise.all(placements.map((placement) => load(placement.id)));
      const loaded = found.filter((item): item is LoadedMap => item !== null);
      const present = placements.filter((_, index) => found[index]);
      const missing = placements.filter((_, index) => !found[index]).map((placement) => placement.id);
      let combined: CombinedMap | SyncResult;
      if (rearrange) {
        // A map deleted since the dialog opened keeps its part, as it would in a sync.
        combined = await rearrange.merge({ loaded, placements: present, missing, blend });
      } else {
        if (missing.length > 0) {
          const names = missing.map((id) => `“${byId.get(id)?.name ?? "A map"}”`).join(", ");
          throw new Error(`${names} ${missing.length === 1 ? "was" : "were"} deleted. Untick ${missing.length === 1 ? "it" : "them"} to go on.`);
        }
        // Let the spinner paint before the (blocking) composite.
        await nextPaint();
        combined = combineMaps(
          loaded.map((item) => item.source),
          placements,
          { blend },
        );
      }
      setResult({ combined, loaded });
      setStep("preview");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  // A new map's style and scale come from its biggest map, with cells of the combined size.
  const biggest = result && !rearrange ? (result.loaded.find((item) => item.data.id === largest(chosen)?.id) ?? result.loaded[0]) : null;
  const settings: MapSettings | null = rearrange
    ? rearrange.settings
    : result && biggest
      ? {
          ...biggest.data.settings,
          unitsPerCell:
            Math.round((result.combined.layout.cellKm / KM_PER_UNIT[biggest.data.settings.unit]) * 1e6) / 1e6,
        }
      : null;

  async function create() {
    if (!result || !biggest || !settings || busy || !name.trim()) return;
    setBusy(true);
    try {
      const { combined, loaded } = result;
      const terrain = await encodeTerrain(combined.terrain);
      const created = await api<MapSummary>(`/api/games/${gameId}/maps`, {
        method: "POST",
        body: {
          name: name.trim(),
          width: combined.layout.width,
          height: combined.layout.height,
          seed: randomSeed(),
          generator: biggest.data.generator,
          settings,
          terrain,
          paths: combined.paths,
          locations: combined.locations,
          thumbnail: makeThumbnail(combined.terrain, combined.paths, settings),
          // What it's made from, so it can be synced with them later.
          combine: combineInfo(
            loaded.map((item) => item.source),
            placements,
            {
              layout: combined.layout,
              blend,
              revisions: Object.fromEntries(loaded.map((item) => [item.data.id, item.data.revision])),
            },
          ),
          combineBase: { terrain, paths: combined.paths, locations: combined.locations },
        },
      });
      toast.success(`Created “${created.name}” from ${plural(placements.length, "map")}`);
      onDone();
      router.push(mapHref(gameId, created.id));
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function apply() {
    if (!rearrange || !result || !("info" in result.combined)) return;
    if (rearrange.apply(result.combined)) onDone();
  }

  if (step === "preview" && result && settings) {
    const { layout } = result.combined;
    return (
      <div className="grid gap-5">
        <DialogHeader>
          <DialogTitle>{rearrange ? `Rearranged “${rearrange.name}”` : "Combined map"}</DialogTitle>
          <DialogDescription>
            {rearrange
              ? "Places and paths from its maps go where the maps are now. What was changed on it stays where it was."
              : `A new map of ${gameName}. The ${plural(placements.length, "map")} it was made from stay as they are, and it can be synced with them when they change.`}
          </DialogDescription>
        </DialogHeader>
        <CombinedPreview combined={result.combined} settings={settings} />
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          {rearrange ? (
            <span />
          ) : (
            <div className="grid gap-1.5">
              <Label htmlFor="combined-name" className="text-xs font-medium text-muted-foreground">
                Name
              </Label>
              <Input id="combined-name" value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
            </div>
          )}
          <p className="text-xs leading-relaxed text-muted-foreground sm:text-right">
            {toUnit(layout.widthKm)} × {toUnit(layout.heightKm)} {distanceUnit(unit).prose} · {layout.width} × {layout.height} cells
            <br />
            {plural(result.combined.locations.length, "location")} · {plural(result.combined.paths.length, "path")}
          </p>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={() => setStep("arrange")} disabled={busy} className="mr-auto">
            <ArrowLeftIcon />
            Back
          </Button>
          <Button variant="ghost" onClick={onDone} disabled={busy}>
            Cancel
          </Button>
          {rearrange ? (
            <Button onClick={apply}>Apply</Button>
          ) : (
            <Button onClick={() => void create()} disabled={busy || !name.trim()}>
              {busy && <Spinner />}
              Create map
            </Button>
          )}
        </DialogFooter>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{rearrange ? `Rearrange “${rearrange.name}”` : "Combine maps"}</DialogTitle>
        <DialogDescription>
          {rearrange ? (
            <>
              Move the maps it&apos;s made from, add others or take some out. What was changed on the combined map
              itself stays where it is.
            </>
          ) : (
            <>
              Put maps of {gameName} together to make a bigger one. Each keeps its real size, so places stay the
              right distance apart. The maps you use aren&apos;t changed.
            </>
          )}
        </DialogDescription>
      </DialogHeader>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div className="grid content-start gap-2.5">
          <Board
            maps={byId}
            placements={placements}
            backdrop={rearrange ? { area: rearrange.combine.layout, image: rearrange.image } : undefined}
            onChange={(next) => {
              setPlacements(next);
              setArranged(null);
            }}
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>
              Drag to arrange. A map you move goes on top where they overlap.
              {rearrange && " Faded: how it looks now."}
            </span>
            {layout && (
              <span className="ml-auto tabular-nums">
                {toUnit(layout.widthKm)} × {toUnit(layout.heightKm)} {distanceUnit(unit).prose}
              </span>
            )}
          </div>
          {layout?.reduced && (
            <p className="text-xs text-muted-foreground/90">
              That&apos;s more than one map can hold at full detail, so the most detailed parts will be a little coarser.
            </p>
          )}
        </div>

        <div className="grid content-start gap-5">
          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Maps</span>
            <ul className="scroll-quiet grid max-h-56 gap-px overflow-y-auto">
              {choices.map((map) => {
                const size = sizeKm(map);
                const checked = placements.some((placement) => placement.id === map.id);
                return (
                  <li key={map.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-muted/60">
                      <Checkbox checked={checked} onCheckedChange={(value) => toggle(map, value === true)} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm">{map.name}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {Math.round(size.width / KM_PER_UNIT[map.settings.unit]).toLocaleString("en-US")} ×{" "}
                          {Math.round(size.height / KM_PER_UNIT[map.settings.unit]).toLocaleString("en-US")}{" "}
                          {distanceUnit(map.settings.unit).short}
                        </span>
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="grid gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">Arrange</span>
            <div className="flex gap-1.5">
              <Button
                variant="outline"
                size="sm"
                disabled={placements.length < 2}
                onClick={() => layOut("row")}
              >
                <Columns2Icon />
                Side by side
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={placements.length < 2}
                onClick={() => layOut("column")}
              >
                <Rows2Icon />
                Stacked
              </Button>
            </div>
          </div>

          <label className="flex items-center justify-between gap-4">
            <span className="grid gap-0.5">
              <span className="text-sm">Blend the seams</span>
              <span className="text-xs text-muted-foreground">Ease coasts and ground across the joins</span>
            </span>
            <Switch checked={blend} onCheckedChange={setBlend} />
          </label>
        </div>
      </div>

      <DialogFooter>
        <Button variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button onClick={() => void preview()} disabled={busy || placements.length < fewest}>
          {busy && <Spinner />}
          {placements.length < fewest ? (fewest === 1 ? "Pick at least one map" : "Pick at least two maps") : "Preview"}
        </Button>
      </DialogFooter>
    </div>
  );
}

/**
 * The arrangement board: each map as its thumbnail at its real size. Pieces snap edge to edge and align
 * with each other; arrow keys nudge the focused one. A backdrop (the combined map being rearranged) lies
 * faintly underneath.
 */
function Board({
  maps,
  placements,
  backdrop,
  onChange,
}: {
  maps: Map<number, MapSummary>;
  placements: Placement[];
  backdrop?: { area: AreaKm; image: string };
  onChange: (placements: Placement[]) => void;
}) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [wrapperWidth, setWrapperWidth] = useState(600);
  const [drag, setDrag] = useState<{
    id: number;
    pointer: number;
    startX: number;
    startY: number;
    origin: Placement;
    view: { x: number; y: number; w: number; h: number };
  } | null>(null);

  useEffect(() => {
    const wrapper = wrapperRef.current;
    if (!wrapper) return;
    const observer = new ResizeObserver(([entry]) => setWrapperWidth(entry.contentRect.width));
    observer.observe(wrapper);
    return () => observer.disconnect();
  }, []);

  const rects = placements.flatMap((placement) => {
    const map = maps.get(placement.id);
    if (!map) return [];
    const size = sizeKm(map);
    return [{ map, x: placement.x, y: placement.y, w: size.width, h: size.height }];
  });

  // The visible area follows the pieces (and backdrop), with some sea around them; it holds still during a drag.
  const view =
    drag?.view ??
    fitView(backdrop ? [...rects, { x: backdrop.area.x, y: backdrop.area.y, w: backdrop.area.widthKm, h: backdrop.area.heightKm }] : rects);

  let boardWidth = wrapperWidth;
  let boardHeight = (boardWidth * view.h) / view.w;
  if (boardHeight > BOARD_MAX_HEIGHT) {
    boardHeight = BOARD_MAX_HEIGHT;
    boardWidth = (boardHeight * view.w) / view.h;
  }
  const scale = boardWidth / view.w; // pixels per km

  function move(id: number, x: number, y: number) {
    onChange(placements.map((placement) => (placement.id === id ? { id, x, y } : placement)));
  }

  /** Lines a dragged piece up with the others' edges when it's within a few pixels of them. */
  function snap(id: number, x: number, y: number): [number, number] {
    const self = rects.find((rect) => rect.map.id === id);
    if (!self) return [x, y];
    const threshold = SNAP_PX / scale;
    let bestX: number | null = null;
    let bestY: number | null = null;
    for (const other of rects) {
      if (other.map.id === id) continue;
      for (const candidate of [other.x + other.w, other.x - self.w, other.x, other.x + other.w - self.w]) {
        if (Math.abs(candidate - x) < threshold && (bestX === null || Math.abs(candidate - x) < Math.abs(bestX - x))) bestX = candidate;
      }
      for (const candidate of [other.y + other.h, other.y - self.h, other.y, other.y + other.h - self.h]) {
        if (Math.abs(candidate - y) < threshold && (bestY === null || Math.abs(candidate - y) < Math.abs(bestY - y))) bestY = candidate;
      }
    }
    return [bestX ?? x, bestY ?? y];
  }

  function raise(id: number) {
    const placement = placements.find((item) => item.id === id);
    if (!placement || placements[placements.length - 1].id === id) return placements;
    return [...placements.filter((item) => item.id !== id), placement];
  }

  const sea = PALETTES.parchment.deep;

  return (
    <div ref={wrapperRef} className="flex w-full justify-center">
      <div
        className="relative touch-none overflow-hidden rounded-xl border select-none"
        style={{ width: boardWidth, height: boardHeight, background: `rgb(${sea[0]} ${sea[1]} ${sea[2]})` }}
        onPointerMove={(event) => {
          if (!drag || event.pointerId !== drag.pointer) return;
          const x = drag.origin.x + (event.clientX - drag.startX) / scale;
          const y = drag.origin.y + (event.clientY - drag.startY) / scale;
          move(drag.id, ...snap(drag.id, x, y));
        }}
        onPointerUp={(event) => {
          if (drag && event.pointerId === drag.pointer) setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        {backdrop && (
          // eslint-disable-next-line @next/next/no-img-element -- a data URL drawn in the browser
          <img
            src={backdrop.image}
            alt=""
            draggable={false}
            className="pointer-events-none absolute rounded-[3px] object-fill opacity-40 outline-1 outline-white/50 outline-dashed"
            style={{
              left: (backdrop.area.x - view.x) * scale,
              top: (backdrop.area.y - view.y) * scale,
              width: backdrop.area.widthKm * scale,
              height: backdrop.area.heightKm * scale,
            }}
          />
        )}
        {rects.map((rect, index) => {
          const top = index === rects.length - 1;
          return (
            <div
              key={rect.map.id}
              role="button"
              tabIndex={0}
              aria-label={`${rect.map.name}: drag or use the arrow keys to move it`}
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.parentElement?.setPointerCapture(event.pointerId);
                const placement = placements.find((item) => item.id === rect.map.id)!;
                onChange(raise(rect.map.id));
                setDrag({ id: rect.map.id, pointer: event.pointerId, startX: event.clientX, startY: event.clientY, origin: placement, view });
              }}
              onKeyDown={(event) => {
                const step = (view.w / 50) * (event.shiftKey ? 5 : 1);
                const delta: Record<string, [number, number]> = {
                  ArrowLeft: [-step, 0],
                  ArrowRight: [step, 0],
                  ArrowUp: [0, -step],
                  ArrowDown: [0, step],
                };
                const [dx, dy] = delta[event.key] ?? [0, 0];
                if (!dx && !dy) return;
                event.preventDefault();
                move(rect.map.id, rect.x + dx, rect.y + dy);
              }}
              className={cn(
                "absolute cursor-grab overflow-hidden rounded-[3px] shadow-[0_2px_10px_rgb(0_0_0/0.25)] ring-1 ring-black/25 outline-none focus-visible:ring-3 focus-visible:ring-ring active:cursor-grabbing",
                drag?.id === rect.map.id && "ring-2 ring-brand",
              )}
              style={{
                left: (rect.x - view.x) * scale,
                top: (rect.y - view.y) * scale,
                width: rect.w * scale,
                height: rect.h * scale,
                zIndex: index + 1,
              }}
            >
              {rect.map.hasThumbnail ? (
                // eslint-disable-next-line @next/next/no-img-element -- a small preview from the app's own API
                <img
                  src={mapThumbnailUrl(rect.map.id, rect.map.revision)}
                  alt=""
                  draggable={false}
                  className="size-full object-fill"
                />
              ) : (
                <div className="grid size-full place-items-center bg-muted text-muted-foreground">
                  <MapIcon className="size-5" />
                </div>
              )}
              <span
                className={cn(
                  "absolute top-1 left-1 max-w-[calc(100%-0.5rem)] truncate rounded bg-background/85 px-1.5 py-0.5 text-[11px] leading-none font-medium",
                  !top && "opacity-80",
                )}
              >
                {rect.map.name}
              </span>
            </div>
          );
        })}
        {rects.length === 0 && !backdrop && (
          <div className="grid size-full place-items-center text-sm text-white/80">Tick the maps to combine</div>
        )}
      </div>
    </div>
  );
}

function fitView(rects: { x: number; y: number; w: number; h: number }[]) {
  if (rects.length === 0) return { x: 0, y: 0, w: 1000, h: 600 };
  const x0 = Math.min(...rects.map((rect) => rect.x));
  const y0 = Math.min(...rects.map((rect) => rect.y));
  const x1 = Math.max(...rects.map((rect) => rect.x + rect.w));
  const y1 = Math.max(...rects.map((rect) => rect.y + rect.h));
  const pad = Math.max(x1 - x0, y1 - y0) * 0.12;
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

/** The combined terrain and paths as they'll look, with dots where the locations landed. */
function CombinedPreview({ combined, settings }: { combined: CombinedMap; settings: MapSettings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round((canvas.clientWidth || 720) * dpr);
    const image = renderPreview(combined.terrain, combined.paths, settings, width);
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(image, 0, 0);
    const ink = PALETTES[settings.style].ink;
    ctx.lineWidth = 1.5 * dpr;
    for (const location of combined.locations) {
      if (isAreaKind(location.kind)) continue;
      ctx.beginPath();
      ctx.arc(location.x * image.width, location.y * image.height, 3.5 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = ink.halo;
      ctx.fill();
      ctx.strokeStyle = ink.label;
      ctx.stroke();
    }
  }, [combined, settings]);
  const { width, height } = combined.layout;
  return (
    <div className="flex justify-center">
      <canvas
        ref={ref}
        role="img"
        aria-label="Preview of the combined map"
        className="w-full rounded-xl border"
        style={{ aspectRatio: `${width} / ${height}`, maxHeight: BOARD_MAX_HEIGHT + 60, maxWidth: ((BOARD_MAX_HEIGHT + 60) * width) / height }}
      />
    </div>
  );
}

/** "Combine maps" for a game's maps list; only shown when there are two or more maps. */
export function CombineMapsButton({ gameId, gameName, maps }: { gameId: number; gameName: string; maps: MapSummary[] }) {
  const [open, setOpen] = useState(false);
  if (maps.length < 2) return null;
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        <PuzzleIcon />
        Combine maps
      </Button>
      <CombineMapsDialog open={open} onOpenChange={setOpen} gameId={gameId} gameName={gameName} maps={maps} />
    </>
  );
}
