"use client";

import { LockIcon, MapPinIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { SimpleSelect } from "@/components/app/simple-select";
import { SortableList } from "@/components/app/sortable-list";
import { StatusDot } from "@/components/app/status-dot";
import { CharacterAvatar } from "@/components/characters/character-avatar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  LIMITS,
  newId,
  roleLabel,
  untitled,
  type CharacterBrief,
  type MapPlaces,
  type QuestBrief,
  type QuestCast,
  type QuestObjective,
  type QuestPlace,
} from "@/lib/model";
import { cn } from "@/lib/utils";

/**
 * A quest's steps as a checklist. Enter adds the next step; Backspace in an empty one removes it.
 * "Optional" marks steps the player may skip.
 */
export function ObjectivesEditor({
  value,
  onChange,
}: {
  value: QuestObjective[];
  onChange: (objectives: QuestObjective[]) => void;
}) {
  const [focusId, setFocusId] = useState<string | null>(null);
  const update = (id: string, patch: Partial<QuestObjective>) =>
    onChange(value.map((item) => (item.id === id ? { ...item, ...patch } : item)));

  function insertAfter(index: number) {
    if (value.length >= LIMITS.objectives) return;
    const objective = { id: newId(), text: "", optional: false, done: false };
    onChange([...value.slice(0, index + 1), objective, ...value.slice(index + 1)]);
    setFocusId(objective.id);
  }

  return (
    <div className="grid gap-1.5">
      {value.length > 0 && (
        <SortableList
          items={value}
          onReorder={onChange}
          className="-ml-5 grid gap-0.5"
          renderRow={(objective, grip) => {
            const index = value.findIndex((item) => item.id === objective.id);
            return (
              <div className="flex items-start gap-1.5">
                <span className="pt-0.5">{grip}</span>
                <input
                  type="checkbox"
                  aria-label="Done"
                  title="Done (implemented in the game)"
                  checked={objective.done}
                  onChange={(event) => update(objective.id, { done: event.target.checked })}
                  className="mt-2 size-4 shrink-0 accent-brand"
                />
                <span className="w-5 shrink-0 pt-1.5 text-right text-xs text-muted-foreground tabular-nums">{index + 1}.</span>
                <AutoTextarea
                  aria-label={`Step ${index + 1}`}
                  autoFocus={focusId === objective.id}
                  value={objective.text}
                  placeholder="Talk to the ferryman, find the key…"
                  onChange={(event) => update(objective.id, { text: event.target.value })}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                      event.preventDefault();
                      insertAfter(index);
                    } else if (event.key === "Backspace" && objective.text === "") {
                      event.preventDefault();
                      onChange(value.filter((item) => item.id !== objective.id));
                      setFocusId(value[index - 1]?.id ?? null);
                    }
                  }}
                  className={cn(
                    "min-w-0 flex-1 rounded-md px-2 py-1 text-[15px] leading-relaxed hover:bg-muted/40 focus-within:bg-muted/60",
                    objective.done && "text-muted-foreground line-through decoration-muted-foreground/50",
                  )}
                />
                <button
                  type="button"
                  onClick={() => update(objective.id, { optional: !objective.optional })}
                  className={cn(
                    "mt-1 h-6 shrink-0 rounded-full border px-2 text-[11px] transition-colors",
                    objective.optional
                      ? "border-brand/40 bg-brand-soft text-brand"
                      : "border-transparent text-muted-foreground/60 opacity-0 group-hover/row:opacity-100 hover:border-border focus-visible:opacity-100",
                  )}
                >
                  Optional
                </button>
                <Button
                  variant="ghost"
                  size="icon-xs"
                  aria-label="Remove step"
                  className="mt-1 text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
                  onClick={() => onChange(value.filter((item) => item.id !== objective.id))}
                >
                  <XIcon />
                </Button>
              </div>
            );
          }}
        />
      )}
      <Button variant="ghost" size="sm" className="w-fit text-muted-foreground" onClick={() => insertAfter(value.length - 1)}>
        <PlusIcon />
        Add a step
      </Button>
    </div>
  );
}

/** A search-and-pick popover over characters. */
export function CharacterPicker({
  candidates,
  onPick,
  children,
  align = "start",
}: {
  candidates: CharacterBrief[];
  onPick: (id: number) => void;
  children: React.ReactNode;
  align?: "start" | "end";
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = candidates.filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  const pick = (id: number) => {
    setOpen(false);
    setQuery("");
    onPick(id);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align={align} className="w-72 p-2">
        {candidates.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">Nobody left to add. Add characters on the Characters page.</p>
        ) : (
          <>
            <input
              autoFocus
              value={query}
              placeholder="Search"
              aria-label="Search characters"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && shown[0]) pick(shown[0].id);
              }}
              className="mb-1 h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-sm outline-none focus:border-ring"
            />
            <div className="scroll-quiet grid max-h-64 gap-0.5 overflow-y-auto">
              {shown.map((candidate) => (
                <button
                  key={candidate.id}
                  type="button"
                  onClick={() => pick(candidate.id)}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent"
                >
                  <CharacterAvatar character={candidate} className="size-6 text-[11px]" />
                  <span className="truncate">{candidate.name}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{roleLabel(candidate.role)}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

/** Characters who take part, besides the giver, each with their part in the quest. */
export function QuestCastEditor({
  value,
  characters,
  giverId,
  onChange,
  onOpen,
}: {
  value: QuestCast[];
  characters: CharacterBrief[];
  giverId: number | null;
  onChange: (cast: QuestCast[]) => void;
  onOpen: (characterId: number) => void;
}) {
  const byId = new Map(characters.map((item) => [item.id, item]));
  const taken = new Set([...value.map((item) => item.characterId), ...(giverId ? [giverId] : [])]);
  return (
    <div className="grid gap-1.5">
      {value.map((member) => {
        const character = byId.get(member.characterId);
        if (!character) return null;
        return (
          <div key={member.characterId} className="group/row flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpen(character.id)}
              className="flex w-44 min-w-0 shrink-0 items-center gap-2 rounded-lg py-0.5 text-left text-sm hover:underline"
            >
              <CharacterAvatar character={character} className="size-7 text-xs" />
              <span className="truncate">{character.name}</span>
            </button>
            <input
              aria-label={`${character.name}'s part`}
              value={member.role}
              maxLength={LIMITS.name}
              placeholder="Their part: target, escort, companion…"
              onChange={(event) =>
                onChange(value.map((item) => (item.characterId === member.characterId ? { ...item, role: event.target.value } : item)))
              }
              className="h-8 min-w-0 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Remove ${character.name}`}
              className="text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
              onClick={() => onChange(value.filter((item) => item.characterId !== member.characterId))}
            >
              <XIcon />
            </Button>
          </div>
        );
      })}
      <CharacterPicker
        candidates={characters.filter((item) => !taken.has(item.id))}
        onPick={(characterId) => onChange([...value, { characterId, role: "" }])}
      >
        <Button variant="ghost" size="sm" className="w-fit text-muted-foreground">
          <PlusIcon />
          Add a character
        </Button>
      </CharacterPicker>
    </div>
  );
}

/** Quests that must be done first, and (read only) the quests this one unlocks. */
export function PrerequisitesEditor({
  questId,
  value,
  quests,
  onChange,
  onOpen,
  unlocks,
}: {
  questId: number;
  value: number[];
  quests: QuestBrief[];
  onChange: (prerequisites: number[]) => void;
  onOpen: (questId: number) => void;
  unlocks: QuestBrief[];
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const byId = new Map(quests.map((quest) => [quest.id, quest]));
  const candidates = quests.filter(
    (quest) =>
      quest.id !== questId &&
      !value.includes(quest.id) &&
      untitled(quest.title, "Untitled quest").toLowerCase().includes(query.trim().toLowerCase()),
  );

  const chip = (quest: QuestBrief, onRemove?: () => void) => (
    <span key={quest.id} className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border bg-card pr-1 pl-2.5 text-sm">
      <StatusDot status={quest.status} />
      <button type="button" onClick={() => onOpen(quest.id)} className="min-w-0 truncate hover:underline">
        {untitled(quest.title, "Untitled quest")}
      </button>
      {onRemove ? (
        <button
          type="button"
          aria-label="Remove"
          onClick={onRemove}
          className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <XIcon className="size-3" />
        </button>
      ) : (
        <span className="w-1" />
      )}
    </span>
  );

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-1.5">
        {value.map((id) => {
          const quest = byId.get(id);
          return quest ? chip(quest, () => onChange(value.filter((item) => item !== id))) : null;
        })}
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button variant="ghost" size="sm" className="text-muted-foreground">
              <LockIcon />
              {value.length === 0 ? "Needs another quest first" : "Add"}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-80 p-2">
            <input
              autoFocus
              value={query}
              placeholder="Search quests"
              aria-label="Search quests"
              onChange={(event) => setQuery(event.target.value)}
              className="mb-1 h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-sm outline-none focus:border-ring"
            />
            <div className="scroll-quiet grid max-h-64 gap-0.5 overflow-y-auto">
              {candidates.length === 0 && <p className="p-2 text-sm text-muted-foreground">No other quests.</p>}
              {candidates.map((quest) => (
                <button
                  key={quest.id}
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    setQuery("");
                    onChange([...value, quest.id]);
                  }}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent"
                >
                  <StatusDot status={quest.status} />
                  <span className="truncate">{untitled(quest.title, "Untitled quest")}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{quest.kind === "main" ? "Main" : "Side"}</span>
                </button>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>
      {unlocks.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
          <span className="mr-1">Unlocks</span>
          {unlocks.map((quest) => chip(quest))}
        </div>
      )}
    </div>
  );
}

/** Places on the game's maps where the quest happens. */
export function PlacesEditor({
  value,
  maps,
  onChange,
  mapHref,
}: {
  value: QuestPlace[];
  maps: MapPlaces[];
  onChange: (places: QuestPlace[]) => void;
  mapHref: (mapId: number) => string;
}) {
  const mapsById = new Map(maps.map((map) => [map.id, map]));
  const withPlaces = maps.filter((map) => map.locations.length > 0);
  if (maps.length === 0) {
    return <p className="text-sm text-muted-foreground">Make a map on the Maps page to point quests at its places.</p>;
  }
  return (
    <div className="grid gap-1.5">
      {value.map((place, index) => {
        const map = mapsById.get(place.mapId);
        const location = map?.locations.find((item) => item.id === place.locationId);
        return (
          <div key={`${place.mapId}:${place.locationId}:${index}`} className="group/row flex flex-wrap items-center gap-2">
            <MapPinIcon className="size-4 text-muted-foreground" />
            {map && location ? (
              <a href={mapHref(map.id)} className="text-sm hover:underline">
                {location.name || "Unnamed place"} <span className="text-muted-foreground">on {map.name}</span>
              </a>
            ) : (
              <span className="text-sm text-muted-foreground italic">A place that was removed from its map</span>
            )}
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Remove place"
              className="text-muted-foreground opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100"
              onClick={() => onChange(value.filter((_, other) => other !== index))}
            >
              <XIcon />
            </Button>
          </div>
        );
      })}
      {withPlaces.length === 0 ? (
        <p className="text-sm text-muted-foreground">The maps have no named places yet.</p>
      ) : (
        <AddPlace maps={withPlaces} taken={value} onAdd={(place) => value.length < LIMITS.places && onChange([...value, place])} />
      )}
    </div>
  );
}

function AddPlace({ maps, taken, onAdd }: { maps: MapPlaces[]; taken: QuestPlace[]; onAdd: (place: QuestPlace) => void }) {
  const [open, setOpen] = useState(false);
  const [mapId, setMapId] = useState<number>(maps[0].id);
  const [query, setQuery] = useState("");
  const map = maps.find((item) => item.id === mapId) ?? maps[0];
  const shown = map.locations.filter(
    (location) =>
      !taken.some((place) => place.mapId === map.id && place.locationId === location.id) &&
      location.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="w-fit text-muted-foreground">
          <PlusIcon />
          Add a place
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 p-2">
        <div className="mb-1 flex gap-1.5">
          {maps.length > 1 && (
            <SimpleSelect
              label="Map"
              value={map.id}
              options={maps.map((item) => ({ value: item.id, label: item.name }))}
              onChange={(value) => value && setMapId(value)}
              className="w-32"
            />
          )}
          <input
            autoFocus
            value={query}
            placeholder={`Places on ${map.name}`}
            aria-label="Search places"
            onChange={(event) => setQuery(event.target.value)}
            className="h-8 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2.5 text-sm outline-none focus:border-ring"
          />
        </div>
        <div className="scroll-quiet grid max-h-64 gap-0.5 overflow-y-auto">
          {shown.length === 0 && <p className="p-2 text-sm text-muted-foreground">No more places on this map.</p>}
          {shown.map((location) => (
            <button
              key={location.id}
              type="button"
              onClick={() => {
                setOpen(false);
                setQuery("");
                onAdd({ mapId: map.id, locationId: location.id });
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent"
            >
              <MapPinIcon className="size-3.5 text-muted-foreground" />
              <span className="truncate">{location.name || "Unnamed place"}</span>
              <span className="ml-auto text-xs text-muted-foreground capitalize">{location.kind}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
