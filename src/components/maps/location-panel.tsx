"use client";

import {
  ArrowLeftIcon,
  ChevronDownIcon,
  CrosshairIcon,
  EllipsisIcon,
  MapPinPlusIcon,
  ScrollTextIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Segmented, SegmentedItem } from "@/components/app/fields";
import { ChipInput } from "@/components/app/chip-input";
import { StatusDot, statusLabel } from "@/components/app/status-dot";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { plural } from "@/lib/format";
import { geographySentence, type MapContext } from "@/lib/map/describe";
import {
  LOCATION_GROUPS,
  LOCATION_KINDS,
  LOCATION_LIMITS,
  isAreaKind,
  kindInfo,
  type LocationKind,
  type MapLocation,
} from "@/lib/map/model";
import { untitled, type QuestBrief } from "@/lib/model";
import { cn } from "@/lib/utils";

import { LocationIcon } from "./location-icon";

export type LocationActions = {
  select: (id: string | null) => void;
  center: (location: MapLocation) => void;
  change: (id: string, patch: Partial<Omit<MapLocation, "id">>) => void;
  remove: (id: string) => void;
  /** Quests that happen at this location. */
  questsAt: (location: MapLocation) => QuestBrief[];
  openQuest: (quest: QuestBrief) => void;
  /** On a combined map: the map a location came from, if it's still there to open. */
  source: (location: MapLocation) => { name: string; open: () => void } | null;
};

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export function LocationList({
  locations,
  actions,
}: {
  locations: MapLocation[];
  actions: LocationActions;
}) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const sorted = useMemo(
    () =>
      [...locations].sort(
        (a, b) =>
          Number(isAreaKind(a.kind)) - Number(isAreaKind(b.kind)) ||
          (a.name.trim() || "￿").localeCompare(b.name.trim() || "￿", undefined, { sensitivity: "base", numeric: true }),
      ),
    [locations],
  );
  const visible = needle
    ? sorted.filter(
        (location) =>
          location.name.toLowerCase().includes(needle) ||
          location.aliases.some((alias) => alias.toLowerCase().includes(needle)) ||
          kindInfo(location.kind).label.toLowerCase().includes(needle),
      )
    : sorted;
  const withQuests = locations.filter((location) => actions.questsAt(location).length > 0).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-2 px-4 pt-4">
        <div className="min-w-0 flex-1">
          <h2 className="font-serif text-lg leading-tight font-medium">Locations</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {plural(locations.length, "location")}
            {withQuests > 0 && ` · ${plural(withQuests, "with quests", "with quests")}`}
          </p>
        </div>
      </header>

      {locations.length > 6 && (
        <div className="px-3 pt-3">
          <InputGroup className="h-8">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              placeholder="Find a location"
              aria-label="Find a location"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  setQuery("");
                  event.currentTarget.blur();
                }
              }}
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" aria-label="Clear" onClick={() => setQuery("")}>
                  <XIcon />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
        </div>
      )}

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-3">
        {locations.length === 0 ? (
          <div className="flex flex-col items-center px-5 pt-10 text-center">
            <div className="grid size-11 place-items-center rounded-2xl bg-brand-soft text-brand ring-1 ring-brand/15">
              <MapPinPlusIcon className="size-5" />
            </div>
            <p className="mt-4 font-serif text-base font-medium">No locations yet</p>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              Pick <span className="font-medium text-foreground">Add location</span> <Kbd>L</Kbd> and click the map. Seas,
              regions and ranges go on as text labels.
            </p>
          </div>
        ) : visible.length === 0 ? (
          <p className="px-3 pt-6 text-center text-sm text-muted-foreground">Nothing matches “{query.trim()}”.</p>
        ) : (
          <ul className="flex flex-col gap-px" aria-label="Locations">
            {visible.map((location) => {
              const questCount = actions.questsAt(location).length;
              return (
                <li key={location.id}>
                  <button
                    type="button"
                    onClick={() => {
                      actions.select(location.id);
                      actions.center(location);
                    }}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                      <LocationIcon kind={location.kind} className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={cn("block truncate text-sm", !location.name.trim() && "text-muted-foreground italic")}>
                        {location.name.trim() || "Unnamed"}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground/80">{kindInfo(location.kind).label}</span>
                    </span>
                    {questCount > 0 && (
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground/80" title={plural(questCount, "quest")}>
                        <ScrollTextIcon className="size-3.5" />
                        {questCount}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Inspector
// ---------------------------------------------------------------------------

export function LocationInspector({
  location,
  context,
  terrainVersion,
  autoFocusName,
  actions,
}: {
  location: MapLocation;
  context: MapContext;
  terrainVersion: number;
  autoFocusName: boolean;
  actions: LocationActions;
}) {
  const info = kindInfo(location.kind);
  const area = info.group === "areas";
  const quests = actions.questsAt(location);
  const source = actions.source(location);
  // Where it sits, in words; follows the terrain as it's edited.
  const geography = useMemo(
    () => geographySentence(context, location),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- terrainVersion stands in for the mutable terrain
    [context.terrain, context.paths, location.x, location.y, location.kind, terrainVersion],
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-1 border-b px-2">
        <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => actions.select(null)}>
          <ArrowLeftIcon />
          All locations
        </Button>
        <div className="ml-auto flex items-center">
          <Button variant="ghost" size="icon-sm" aria-label="Show on the map" onClick={() => actions.center(location)}>
            <CrosshairIcon />
          </Button>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="More actions">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={() => actions.center(location)}>
                <CrosshairIcon />
                Show on the map
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={() => actions.remove(location.id)}>
                <Trash2Icon />
                Delete location
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-10">
        <KindPicker value={location.kind} onChange={(kind) => actions.change(location.id, { kind })} />
        <input
          key={location.id}
          autoFocus={autoFocusName}
          aria-label="Location name"
          value={location.name}
          maxLength={LOCATION_LIMITS.name}
          placeholder={area ? "Name this area" : "Name this place"}
          onChange={(event) => actions.change(location.id, { name: event.target.value })}
          onKeyDown={(event) => {
            if (event.key === "Enter") event.currentTarget.blur();
          }}
          className="mt-3 w-full bg-transparent font-serif text-2xl leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/40"
        />
        {source && (
          <p className="mt-1 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="truncate">From {source.name}</span>
            <span aria-hidden>·</span>
            <button
              type="button"
              onClick={source.open}
              className="shrink-0 rounded-sm underline-offset-2 outline-none hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Open there
            </button>
          </p>
        )}

        <div className="mt-5 grid gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">Also known as</span>
          <ChipInput
            aria-label="Other names"
            value={location.aliases}
            maxLength={LOCATION_LIMITS.name}
            onChange={(aliases) => actions.change(location.id, { aliases: aliases.slice(0, LOCATION_LIMITS.aliases) })}
            placeholder="Other names"
          />
        </div>

        <div className="mt-5 grid gap-1.5">
          <label htmlFor="location-details" className="text-xs font-medium text-muted-foreground">
            Details
          </label>
          <Textarea
            id="location-details"
            value={location.description}
            maxLength={LOCATION_LIMITS.description}
            placeholder={area ? "What this area is like, who lives there…" : "Who lives here, what it's known for, its history…"}
            onChange={(event) => actions.change(location.id, { description: event.target.value })}
            className="field-sizing-content min-h-28 resize-none text-sm leading-relaxed"
          />
        </div>

        {area && (
          <div className="mt-5 grid gap-4">
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-muted-foreground">Label size</span>
              <Segmented
                aria-label="Label size"
                value={String(location.labelSize ?? 2)}
                onValueChange={(value) => actions.change(location.id, { labelSize: Number(value) })}
              >
                <SegmentedItem value="1">Small</SegmentedItem>
                <SegmentedItem value="2">Medium</SegmentedItem>
                <SegmentedItem value="3">Large</SegmentedItem>
              </Segmented>
            </div>
            <div className="grid gap-2">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-medium text-muted-foreground">Rotation</span>
                <span className="text-muted-foreground tabular-nums">{Math.round(location.rotation ?? 0)}°</span>
              </div>
              <Slider
                aria-label="Rotation"
                min={-60}
                max={60}
                step={1}
                value={[location.rotation ?? 0]}
                onValueChange={([rotation]) => actions.change(location.id, { rotation })}
              />
            </div>
          </div>
        )}

        <section className="mt-7 border-t pt-5">
          <h3 className="text-xs font-medium text-muted-foreground">Quests here</h3>
          {quests.length === 0 ? (
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              None yet. Add this place to a quest from the quest&apos;s Places.
            </p>
          ) : (
            <ul className="mt-2 grid gap-1">
              {quests.map((quest) => (
                <li key={quest.id}>
                  <button
                    type="button"
                    onClick={() => actions.openQuest(quest)}
                    className="flex w-full items-center gap-2 rounded-lg border bg-card px-2.5 py-1.5 text-left text-sm transition-colors hover:border-foreground/15"
                  >
                    <ScrollTextIcon className={cn("size-3.5 shrink-0", quest.kind === "main" ? "text-brand" : "text-muted-foreground")} />
                    <span className={cn("min-w-0 flex-1 truncate", !quest.title.trim() && "italic opacity-70")}>
                      {untitled(quest.title, "Untitled quest")}
                    </span>
                    <StatusDot status={quest.status} />
                    <span className="sr-only">{statusLabel(quest.status)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {geography && (
          <p className="mt-6 text-xs leading-relaxed text-muted-foreground/80">
            <span className="font-medium text-muted-foreground">On the map: </span>
            {geography}
          </p>
        )}
      </div>
    </div>
  );
}

/** A popover grid of every kind, grouped, with icons. */
export function KindPicker({
  value,
  onChange,
  className,
  compact = false,
}: {
  value: LocationKind;
  onChange: (kind: LocationKind) => void;
  className?: string;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const info = kindInfo(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[13px] transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 aria-expanded:bg-muted",
            className,
          )}
        >
          <LocationIcon kind={value} className="size-3.5 text-muted-foreground" />
          {info.label}
          {!compact && <ChevronDownIcon className="size-3.5 text-muted-foreground" />}
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[22rem] gap-3 p-3">
        {LOCATION_GROUPS.map((group) => (
          <div key={group.value} className="grid gap-1.5">
            <span className="px-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">{group.label}</span>
            <div className="grid grid-cols-4 gap-1">
              {LOCATION_KINDS.filter((kind) => kind.group === group.value).map((kind) => (
                <button
                  key={kind.value}
                  type="button"
                  aria-pressed={kind.value === value}
                  onClick={() => {
                    onChange(kind.value);
                    setOpen(false);
                  }}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-lg px-1 py-2 text-[11px] leading-tight transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
                    kind.value === value ? "bg-brand-soft text-foreground" : "text-muted-foreground",
                  )}
                >
                  <LocationIcon kind={kind.value} className={cn("size-4", kind.value === value && "text-brand")} />
                  <span className="max-w-full truncate">{kind.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
      </PopoverContent>
    </Popover>
  );
}
