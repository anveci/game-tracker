"use client";

import { MinusIcon, PlusIcon } from "lucide-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { distanceUnit, kindInfo, type MapLocation, type MapPath, type MapSettings } from "@/lib/map/model";
import { pathPoints, segmentsToD, smoothPathD, taperedPieces } from "@/lib/map/paths";
import { PALETTES, type Palette } from "@/lib/map/render";
import { cn } from "@/lib/utils";

import { LocationIcon } from "./location-icon";
import type { MapState } from "./map-store";
import type { ToolSettings, Viewport } from "./map-viewport";

/** Area label sizes (label size 1–3) relative to the map's short side. */
const AREA_SIZES = [0.018, 0.026, 0.04];

export function MapView({
  viewport,
  state,
  tools,
  selectedId,
  gridSize,
  showLabels,
  onSelect,
  onPlace,
}: {
  viewport: Viewport;
  state: MapState;
  tools: ToolSettings;
  selectedId: string | null;
  gridSize: number;
  showLabels: boolean;
  onSelect: (id: string | null) => void;
  onPlace: (x: number, y: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pathsRef = useRef<SVGGElement>(null);
  const draftRef = useRef<SVGPathElement>(null);
  const draftStartRef = useRef<SVGCircleElement>(null);
  const markersRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    viewport.attach({
      container: containerRef.current!,
      canvas: canvasRef.current!,
      paths: pathsRef.current!,
      draft: draftRef.current!,
      draftStart: draftStartRef.current!,
      markers: markersRef.current!,
      cursor: cursorRef.current!,
    });
    return () => viewport.destroy();
  }, [viewport]);

  useEffect(() => {
    viewport.setProps({ tools, onSelect, onPlace });
  });

  useEffect(() => {
    viewport.setSettings(state.settings);
  }, [viewport, state.settings]);

  // Freshly rendered markers start at the corner until placed.
  useLayoutEffect(() => {
    viewport.positionOverlays();
  });

  const palette = PALETTES[state.settings.style];
  const inks = {
    "--map-ink": palette.ink.label,
    "--map-halo": palette.ink.halo,
    "--map-water": palette.ink.water,
    "--map-river": palette.ink.river,
  } as React.CSSProperties;
  const zoom = useSyncExternalStore(viewport.subscribeZoom, viewport.getZoom, viewport.getZoom);
  const gridStep = gridSize / state.settings.unitsPerCell;
  const gridHint = gridStep > 0 && gridStep * zoom < 2
    ? "Zoom in or increase the grid size"
    : gridStep >= Math.max(state.width, state.height)
      ? "Choose a grid size smaller than the map"
      : null;
  const interactive = tools.tool === "select" || tools.tool === "place" || tools.tool === "label";
  const erasable = tools.tool === "draw" && tools.erase;

  return (
    <div
      ref={containerRef}
      className="relative size-full touch-none overflow-hidden bg-[oklch(0.93_0.008_80)] select-none dark:bg-[oklch(0.13_0.005_60)]"
      style={inks}
    >
      <canvas ref={canvasRef} className="absolute inset-0 size-full" />
      <svg className="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden>
        <g ref={pathsRef}>
          {gridStep > 0 && !gridHint && (
            <DistanceGrid width={state.width} height={state.height} step={gridStep} />
          )}
          {state.paths.map((path) => (
            <PathShape key={path.id} path={path} width={state.width} height={state.height} palette={palette} erasable={erasable} />
          ))}
          <path ref={draftRef} className="map-draft" fill="none" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
          <circle ref={draftStartRef} className="map-draft-start" r={0} vectorEffect="non-scaling-stroke" />
        </g>
      </svg>
      {gridHint && (
        <span className="pointer-events-none absolute bottom-24 left-3 rounded bg-background/95 px-2 py-1 text-xs">
          {gridHint}
        </span>
      )}
      <div ref={markersRef} className="pointer-events-none absolute inset-0">
        {state.locations.map((location) => (
          <LocationMarker
            key={location.id}
            location={location}
            width={state.width}
            height={state.height}
            selected={location.id === selectedId}
            interactive={interactive}
            showLabel={showLabels}
          />
        ))}
      </div>
      <div
        ref={cursorRef}
        className="pointer-events-none absolute top-0 left-0 hidden rounded-full border-[1.5px] border-white/90 shadow-[0_0_0_1px_rgb(0_0_0/0.45),inset_0_0_0_1px_rgb(0_0_0/0.2)]"
      />
    </div>
  );
}

const PathShape = memo(function PathShape({
  path,
  width,
  height,
  palette,
  erasable,
}: {
  path: MapPath;
  width: number;
  height: number;
  palette: Palette;
  erasable: boolean;
}) {
  const shape = useMemo(() => {
    const points = pathPoints(path, width, height);
    return {
      d: smoothPathD(points),
      pieces: path.type === "river" ? taperedPieces(points, path.widths ?? [0.3, 0.8]).map((piece) => ({ d: segmentsToD(piece.segments), width: piece.width })) : [],
    };
  }, [path, width, height]);

  return (
    <g data-path-id={path.id}>
      {path.type === "river" ? (
        shape.pieces.map((piece, index) => (
          <path key={index} d={piece.d} fill="none" stroke={palette.ink.river} strokeWidth={piece.width} strokeLinecap="round" strokeLinejoin="round" />
        ))
      ) : (
        <path
          d={shape.d}
          fill="none"
          stroke={path.type === "road" ? palette.ink.road : palette.ink.border}
          strokeWidth={path.type === "road" ? 1.6 : 2.4}
          strokeDasharray={path.type === "road" ? "5 4" : "9 4 2 4"}
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity={path.type === "road" ? 0.9 : 0.75}
          vectorEffect="non-scaling-stroke"
        />
      )}
      {erasable && (
        <path
          d={shape.d}
          fill="none"
          stroke="transparent"
          strokeWidth={14}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          pointerEvents="stroke"
          className="cursor-pointer hover:stroke-destructive/45"
        >
          <title>Click to delete this {path.type}</title>
        </path>
      )}
    </g>
  );
});

const LocationMarker = memo(function LocationMarker({
  location,
  width,
  height,
  selected,
  interactive,
  showLabel,
}: {
  location: MapLocation;
  width: number;
  height: number;
  selected: boolean;
  interactive: boolean;
  showLabel: boolean;
}) {
  const info = kindInfo(location.kind);
  const name = location.name.trim();
  const x = location.x * width;
  const y = location.y * height;

  if (info.group === "areas") {
    const base = Math.min(width, height) * AREA_SIZES[(location.labelSize ?? 2) - 1];
    return (
      <div data-location-id={location.id} data-x={x} data-y={y} className="absolute top-0 left-0">
        <div
          className={cn(
            "absolute font-serif leading-none whitespace-nowrap",
            info.water ? "italic tracking-[0.16em]" : "font-medium tracking-[0.3em] uppercase",
            interactive && "pointer-events-auto cursor-pointer",
            selected && "rounded-sm outline-2 outline-offset-4 outline-brand",
            !showLabel && !selected && "hidden",
            !name && "opacity-60",
          )}
          style={{
            fontSize: `clamp(10px, calc(${base.toFixed(3)}px * var(--zoom)), 120px)`,
            transform: `translate(-50%, -50%) rotate(${location.rotation ?? 0}deg)`,
            color: info.water ? "var(--map-water)" : "var(--map-ink)",
            textShadow: "0 0 3px var(--map-halo), 0 0 6px var(--map-halo)",
          }}
        >
          {name || "Unnamed area"}
        </div>
      </div>
    );
  }

  const rank = info.rank ?? 1;
  return (
    <div data-location-id={location.id} data-x={x} data-y={y} className="absolute top-0 left-0">
      <div className={cn("group/marker absolute -translate-x-1/2 -translate-y-1/2", interactive && "pointer-events-auto cursor-pointer")}>
        <span
          className={cn(
            "relative grid place-items-center rounded-full border-[1.5px] shadow-[0_1px_3px_rgb(0_0_0/0.3)] transition-transform duration-150",
            rank === 3 ? "size-7" : rank === 2 ? "size-6" : "size-5",
            selected ? "scale-115 ring-2 ring-brand" : interactive && "group-hover/marker:scale-110",
          )}
          style={{ background: "var(--map-halo)", borderColor: "var(--map-ink)", color: "var(--map-ink)" }}
        >
          <LocationIcon kind={location.kind} className={rank >= 2 ? "size-3.5" : "size-3"} />
        </span>
        {(showLabel || selected) && (name || selected) && (
          <span
            className={cn(
              "map-label absolute top-1/2 left-full ml-1.5 -translate-y-1/2 font-serif leading-none whitespace-nowrap",
              rank >= 2 ? "text-[15.5px] font-semibold" : "text-[13.5px] font-semibold",
              rank === 1 && !selected && "map-minor",
              !name && "italic opacity-60",
            )}
          >
            {name || "Unnamed"}
          </span>
        )}
      </div>
    </div>
  );
});

export function ZoomControls({ viewport, className }: { viewport: Viewport; className?: string }) {
  const zoom = useSyncExternalStore(viewport.subscribeZoom, viewport.getZoom, viewport.getZoom);
  const percent = Math.round((zoom / viewport.fitZoomLevel()) * 100);
  return (
    <div className={cn("flex items-center gap-0.5 rounded-lg border bg-background/90 p-0.5 shadow-sm backdrop-blur", className)}>
      <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => viewport.zoomBy(1 / 1.5)}>
        <MinusIcon />
      </Button>
      <Tooltip>
        <TooltipTrigger asChild>
          <button
            type="button"
            onClick={() => viewport.fit()}
            className="h-7 w-12 rounded-md text-xs text-muted-foreground tabular-nums transition-colors hover:bg-muted hover:text-foreground"
          >
            {percent}%
          </button>
        </TooltipTrigger>
        <TooltipContent>Fit the map (F)</TooltipContent>
      </Tooltip>
      <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => viewport.zoomBy(1.5)}>
        <PlusIcon />
      </Button>
    </div>
  );
}

/** A distance bar with a round length, about 100 pixels long. */
export function ScaleBar({ viewport, settings, className }: { viewport: Viewport; settings: MapSettings; className?: string }) {
  const zoom = useSyncExternalStore(viewport.subscribeZoom, viewport.getZoom, viewport.getZoom);
  const perPixel = settings.unitsPerCell / zoom;
  const raw = perPixel * 110;
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const nice = [5, 2, 1].map((step) => step * magnitude).find((value) => value <= raw) ?? magnitude;
  const pixels = nice / perPixel;
  return (
    <div className={cn("pointer-events-none flex items-end gap-2 rounded-md bg-background/80 px-2 py-1 text-[11px] text-foreground/75 backdrop-blur", className)}>
      <div className="h-1.5 border-x-[1.5px] border-b-[1.5px] border-current" style={{ width: pixels }} />
      <span className="tabular-nums leading-none">
        {nice.toLocaleString("en-US")} {distanceUnit(settings.unit).short}
      </span>
    </div>
  );
}


// Draw in terrain coordinates so the grid shares the paths' pan and zoom.
function DistanceGrid({ width, height, step }: {
  width: number;
  height: number;
  step: number;
}) {
  const lines = [];
  for (let i = 1; i * step < width; i++) lines.push(`M${i * step} 0V${height}`);
  for (let i = 1; i * step < height; i++) lines.push(`M0 ${i * step}H${width}`);
  return (
    <path d={lines.join("")} stroke="var(--map-ink)" strokeOpacity={0.4}
      fill="none" vectorEffect="non-scaling-stroke" />
  );
}
