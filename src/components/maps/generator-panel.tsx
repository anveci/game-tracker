"use client";

import { ChevronRightIcon, DicesIcon } from "lucide-react";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { Segmented, SegmentedItem } from "@/components/app/fields";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Spinner } from "@/components/ui/spinner";
import { useBooleanPreference } from "@/hooks/use-preference";
import { errorMessage } from "@/lib/api-client";
import type { GeneratedMap } from "@/lib/map/generate";
import {
  DEFAULT_LAND,
  MAP_SHAPES,
  MAP_SIZES,
  TERRAIN_TYPES,
  defaultSettings,
  distanceUnit,
  mapDimensions,
  type GeneratorSettings,
  type MapSettings,
} from "@/lib/map/model";
import { randomSeed } from "@/lib/map/random";
import { cn } from "@/lib/utils";

import { generateInBackground } from "./generate-client";
import { renderPreview } from "./terrain-canvas";

/** The settings and seed a result was generated from, so callers can tell whether it's current. */
export type Generated = GeneratedMap & { seed: string; generator: GeneratorSettings };

/**
 * Generator settings with a live preview. Every change regenerates in a worker; `onGenerated` receives
 * each finished result (or null while one is on its way).
 */
export function GeneratorPanel({
  seed,
  onSeedChange,
  settings,
  onSettingsChange,
  style,
  onGenerated,
  children,
}: {
  seed: string;
  onSeedChange: (seed: string) => void;
  settings: GeneratorSettings;
  onSettingsChange: (settings: GeneratorSettings) => void;
  /** How the preview is drawn (an existing map's style, or the default). */
  style?: MapSettings;
  onGenerated: (result: Generated | null) => void;
  /** Extra fields shown above the generator settings, e.g. the map's name. */
  children?: React.ReactNode;
}) {
  const [result, setResult] = useState<Generated | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useBooleanPreference("game-tracker:generator-more", false);
  const report = useEffectEvent((next: Generated | null) => onGenerated(next));

  const busy = !result || result.seed !== seed || result.generator !== settings;

  useEffect(() => {
    let cancelled = false;
    report(null);
    // A short pause lets a slider settle before the (fairly heavy) generation starts.
    const timer = setTimeout(() => {
      generateInBackground(seed, settings).then(
        (generated) => {
          if (cancelled) return;
          const next = { ...generated, seed, generator: settings };
          setResult(next);
          setError(null);
          report(next);
        },
        (failure: unknown) => {
          if (!cancelled) setError(errorMessage(failure));
        },
      );
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [seed, settings]);

  const { width, height } = mapDimensions(settings.size, settings.shape);
  const size = MAP_SIZES.find((item) => item.value === settings.size) ?? MAP_SIZES[1];
  const terrainType = TERRAIN_TYPES.find((item) => item.value === settings.terrain) ?? TERRAIN_TYPES[0];
  const preview = useMemo(() => style ?? defaultSettings(settings.size), [style, settings.size]);
  const across = Math.round(width * preview.unitsPerCell);
  const update = (patch: Partial<GeneratorSettings>) => onSettingsChange({ ...settings, ...patch });

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_19rem]">
      <div className="grid content-start gap-3">
        <div
          className="relative overflow-hidden rounded-xl border bg-muted"
          style={{ aspectRatio: `${width} / ${height}` }}
        >
          {result && <PreviewCanvas result={result} style={preview} />}
          {(busy || error) && (
            <div className="absolute inset-0 grid place-items-center bg-background/30 backdrop-blur-[1px]">
              {error ? (
                <p className="max-w-xs px-4 text-center text-sm text-destructive">{error}</p>
              ) : (
                <Spinner className="size-5 text-foreground/70" />
              )}
            </div>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Label htmlFor="map-seed" className="text-xs font-medium text-muted-foreground">
            Seed
          </Label>
          <Input
            id="map-seed"
            value={seed}
            maxLength={60}
            spellCheck={false}
            onChange={(event) => onSeedChange(event.target.value)}
            className="h-8 max-w-44 font-mono text-[13px]"
          />
          <button
            type="button"
            onClick={() => onSeedChange(randomSeed())}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <DicesIcon className="size-4" />
            Another
          </button>
          <span className="ml-auto hidden text-xs text-muted-foreground tabular-nums sm:inline">
            {width} × {height} cells
          </span>
        </div>
      </div>

      <div className="grid content-start gap-5">
        {children}
        <Choice label="Size" hint={`${size.hint}, about ${across.toLocaleString("en-US")} ${distanceUnit(preview.unit).prose} across`}>
          <Segmented aria-label="Map size" value={settings.size} onValueChange={(value) => update({ size: value as GeneratorSettings["size"] })}>
            {MAP_SIZES.map((item) => (
              <SegmentedItem key={item.value} value={item.value} className="flex-1 px-2">
                {item.label}
              </SegmentedItem>
            ))}
          </Segmented>
        </Choice>
        <Choice label="Shape">
          <Segmented aria-label="Map shape" value={settings.shape} onValueChange={(value) => update({ shape: value as GeneratorSettings["shape"] })}>
            {MAP_SHAPES.map((item) => (
              <SegmentedItem key={item.value} value={item.value} className="flex-1 px-2">
                {item.label}
              </SegmentedItem>
            ))}
          </Segmented>
        </Choice>
        <Choice label="Terrain" hint={terrainType.hint}>
          <Segmented
            aria-label="Terrain"
            value={settings.terrain}
            onValueChange={(value) => {
              const terrain = value as GeneratorSettings["terrain"];
              update({ terrain, land: DEFAULT_LAND[terrain] });
            }}
          >
            {TERRAIN_TYPES.map((item) => (
              <SegmentedItem key={item.value} value={item.value} className="flex-1 px-2">
                {item.label}
              </SegmentedItem>
            ))}
          </Segmented>
        </Choice>

        <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
          <CollapsibleTrigger className="group/more flex items-center gap-1.5 text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:text-foreground">
            <ChevronRightIcon className="size-3.5 transition-transform group-data-[state=open]/more:rotate-90" />
            Land, climate and rivers
          </CollapsibleTrigger>
          <CollapsibleContent className="data-[state=closed]:animate-collapsible-up data-[state=open]:animate-collapsible-down overflow-hidden">
            <div className="grid gap-4 pt-4">
              <Range label="Land" low="More sea" high="More land" min={0.05} max={0.95} value={settings.land} onChange={(land) => update({ land })} />
              <Range label="Mountains" low="Gentle" high="Rugged" min={0} max={1} value={settings.mountains} onChange={(mountains) => update({ mountains })} />
              <Range label="Temperature" low="Cold" high="Hot" min={-1} max={1} value={settings.temperature} onChange={(temperature) => update({ temperature })} />
              <Range label="Rainfall" low="Dry" high="Wet" min={-1} max={1} value={settings.rainfall} onChange={(rainfall) => update({ rainfall })} />
              <Range label="Rivers" low="None" high="Many" min={0} max={1} value={settings.rivers} onChange={(rivers) => update({ rivers })} />
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </div>
  );
}

function Choice({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="[&>[data-slot=toggle-group]]:w-full">{children}</div>
      {hint && <span className="text-xs text-muted-foreground/80">{hint}</span>}
    </div>
  );
}

/** A slider that only reports when let go, so each drag regenerates once. */
function Range({
  label,
  low,
  high,
  min,
  max,
  value,
  onChange,
}: {
  label: string;
  low: string;
  high: string;
  min: number;
  max: number;
  value: number;
  onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<number | null>(null);
  return (
    <div className="grid gap-2">
      <div className="flex items-baseline justify-between text-xs">
        <span className="font-medium text-muted-foreground">{label}</span>
        <span className="text-muted-foreground/70">
          {low} · {high}
        </span>
      </div>
      <Slider
        aria-label={label}
        min={min}
        max={max}
        step={(max - min) / 100}
        value={[draft ?? value]}
        onValueChange={([next]) => setDraft(next)}
        onValueCommit={([next]) => {
          setDraft(null);
          onChange(Math.round(next * 1000) / 1000);
        }}
      />
    </div>
  );
}

function PreviewCanvas({ result, style }: { result: Generated; style: MapSettings }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const width = Math.round((canvas.clientWidth || 560) * Math.min(2, window.devicePixelRatio || 1));
    const image = renderPreview(result.terrain, result.rivers, style, width);
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext("2d")!.drawImage(image, 0, 0);
  }, [result, style]);
  return <canvas ref={ref} className={cn("absolute inset-0 size-full")} aria-label="Map preview" role="img" />;
}
