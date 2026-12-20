"use client";

import {
  EraserIcon,
  TypeIcon,
  LassoIcon,
  MapPinPlusIcon,
  MountainIcon,
  MousePointer2Icon,
  PaintbrushIcon,
  SplineIcon,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";

import { Segmented, SegmentedItem } from "@/components/app/fields";
import { Kbd } from "@/components/ui/kbd";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SCULPT_MODES, type SculptMode } from "@/lib/map/brush";
import { PATH_TYPES, type LocationKind, type MapStyle, type PathType } from "@/lib/map/model";
import { PALETTES } from "@/lib/map/render";
import { BIOME, BIOMES, type Biome } from "@/lib/map/terrain";
import { cn } from "@/lib/utils";

import { KindPicker } from "./location-panel";
import type { Tool, ToolSettings } from "./map-viewport";

export const TOOLS: { value: Tool; label: string; key: string; icon: LucideIcon }[] = [
  { value: "select", label: "Select and move", key: "V", icon: MousePointer2Icon },
  { value: "place", label: "Add location", key: "L", icon: MapPinPlusIcon },
  { value: "label", label: "Add label", key: "T", icon: TypeIcon },
  { value: "sculpt", label: "Sculpt terrain", key: "E", icon: MountainIcon },
  { value: "paint", label: "Paint terrain", key: "B", icon: PaintbrushIcon },
  { value: "draw", label: "Draw rivers, roads and borders", key: "D", icon: SplineIcon },
  { value: "land", label: "Draw land: draw a coastline; closing it makes the land", key: "N", icon: LassoIcon },
];

export const BRUSH_LIMITS = { min: 1, max: 60 } as const;

export function ToolPalette({ tool, onChange, className }: { tool: Tool; onChange: (tool: Tool) => void; className?: string }) {
  return (
    <div
      role="toolbar"
      aria-label="Map tools"
      aria-orientation="vertical"
      className={cn("flex flex-col gap-0.5 rounded-xl border bg-background/95 p-1 shadow-sm backdrop-blur", className)}
    >
      {TOOLS.map((item) => {
        const Icon = item.icon;
        const active = item.value === tool;
        return (
          <Tooltip key={item.value}>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={item.label}
                aria-pressed={active}
                onClick={() => onChange(item.value)}
                className={cn(
                  "grid size-9 place-items-center rounded-lg transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-[18px]",
                  active ? "bg-brand-soft text-brand" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon />
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">
              {item.label} <Kbd className="ml-1">{item.key}</Kbd>
            </TooltipContent>
          </Tooltip>
        );
      })}
    </div>
  );
}

/** Settings for the active tool, in a bar over the top of the map. */
export function ToolOptions({
  tools,
  onChange,
  placeKind,
  onPlaceKindChange,
  style,
  className,
}: {
  tools: ToolSettings;
  onChange: (patch: Partial<ToolSettings>) => void;
  placeKind: LocationKind;
  onPlaceKindChange: (kind: LocationKind) => void;
  style: MapStyle;
  className?: string;
}) {
  if (tools.tool === "select") return null;
  return (
    <div
      className={cn(
        "flex max-w-[calc(100%-1.5rem)] flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-background/95 px-3 py-2 shadow-sm backdrop-blur",
        className,
      )}
    >
      {tools.tool === "label" && <span className="text-xs">Click the map to add a text label</span>}
      {tools.tool === "place" && (
        <>
          <span className="text-xs text-muted-foreground">New location</span>
          <KindPicker value={placeKind} onChange={onPlaceKindChange} />
          <span className="hidden text-xs text-muted-foreground lg:inline">Click the map to add one</span>
        </>
      )}

      {tools.tool === "sculpt" && (
        <>
          <Segmented aria-label="Sculpt mode" value={tools.sculptMode} onValueChange={(value) => onChange({ sculptMode: value as SculptMode })}>
            {SCULPT_MODES.map((mode) => (
              <Tooltip key={mode.value}>
                <TooltipTrigger asChild>
                  <SegmentedItem value={mode.value} className="px-2.5">
                    {mode.label}
                  </SegmentedItem>
                </TooltipTrigger>
                <TooltipContent>{mode.hint}</TooltipContent>
              </Tooltip>
            ))}
          </Segmented>
          <BrushSlider label="Size" value={tools.size} min={BRUSH_LIMITS.min} max={BRUSH_LIMITS.max} onChange={(size) => onChange({ size })} />
          <BrushSlider
            label="Strength"
            value={Math.round(tools.strength * 100)}
            min={5}
            max={100}
            suffix="%"
            onChange={(strength) => onChange({ strength: strength / 100 })}
          />
        </>
      )}

      {tools.tool === "paint" && (
        <>
          <BiomeSwatches value={tools.biome} style={style} onChange={(biome) => onChange({ biome })} />
          <BrushSlider label="Size" value={tools.size} min={BRUSH_LIMITS.min} max={BRUSH_LIMITS.max} onChange={(size) => onChange({ size })} />
        </>
      )}

      {tools.tool === "land" && (
        <>
          <BiomeSwatches value={tools.landBiome} style={style} withLake={false} onChange={(landBiome) => onChange({ landBiome })} />
          <BrushSlider
            label="Hills"
            value={Math.round(tools.strength * 100)}
            min={0}
            max={100}
            suffix="%"
            onChange={(strength) => onChange({ strength: strength / 100 })}
          />
          <span className="hidden text-xs text-muted-foreground lg:inline">
            Drag or click to draw the coast, in as many strokes as you like. Back at the start (or crossing it), it becomes land ·{" "}
            <Kbd>Enter</Kbd> close · <Kbd>Esc</Kbd> cancel
          </span>
        </>
      )}

      {tools.tool === "draw" && (
        <>
          <Segmented
            aria-label="Path type"
            value={tools.erase ? "" : tools.pathType}
            onValueChange={(value) => onChange({ pathType: value as PathType, erase: false })}
          >
            {PATH_TYPES.map((type) => (
              <SegmentedItem key={type.value} value={type.value} className="px-3">
                {type.label}
              </SegmentedItem>
            ))}
          </Segmented>
          <button
            type="button"
            aria-pressed={tools.erase}
            onClick={() => onChange({ erase: !tools.erase })}
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
              tools.erase ? "bg-destructive/10 text-destructive" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            <EraserIcon className="size-4" />
            Erase
          </button>
          <span className="hidden text-xs text-muted-foreground lg:inline">
            {tools.erase ? "Click a path to delete it" : "Drag to draw"}
          </span>
        </>
      )}
    </div>
  );
}

function BrushSlider({
  label,
  value,
  min,
  max,
  suffix = "",
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  suffix?: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-center gap-2.5 text-xs text-muted-foreground">
      {label}
      <Slider aria-label={label} className="w-24" min={min} max={max} step={1} value={[value]} onValueChange={([next]) => onChange(next)} />
      <span className="w-8 text-right text-foreground/80 tabular-nums">
        {value}
        {suffix}
      </span>
    </label>
  );
}

function BiomeSwatches({
  value,
  style,
  withLake = true,
  onChange,
}: {
  value: Biome;
  style: MapStyle;
  withLake?: boolean;
  onChange: (biome: Biome) => void;
}) {
  const palette = PALETTES[style];
  const [hovered, setHovered] = useState<string | null>(null);
  const current = BIOMES.find((biome) => biome.id === value);
  return (
    <div className="flex items-center gap-2.5">
      <div role="radiogroup" aria-label="Terrain to paint" className="flex items-center gap-1">
        {BIOMES.filter((biome) => withLake || biome.id !== BIOME.lake).map((biome) => {
          const [r, g, b] = biome.id === BIOME.lake ? palette.lake : palette.biomes[biome.id];
          return (
            <button
              key={biome.id}
              type="button"
              role="radio"
              aria-checked={biome.id === value}
              aria-label={biome.label}
              onClick={() => onChange(biome.id)}
              onPointerEnter={() => setHovered(biome.label)}
              onPointerLeave={() => setHovered(null)}
              className={cn(
                "size-6 rounded-full border border-foreground/15 transition-transform outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                biome.id === value ? "scale-110 ring-2 ring-brand ring-offset-2 ring-offset-background" : "hover:scale-110",
              )}
              style={{ background: `rgb(${r} ${g} ${b})` }}
            />
          );
        })}
      </div>
      <span className="w-20 truncate text-xs text-muted-foreground">{hovered ?? current?.label}</span>
    </div>
  );
}
