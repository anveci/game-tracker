"use client";

import { GamepadIcon, ListFilterIcon, PlusIcon, SearchIcon, XIcon } from "lucide-react";
import { memo } from "react";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { Kbd } from "@/components/ui/kbd";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { plural } from "@/lib/format";
import { ROLES, ROLE_VALUES, roleLabel, type Character, type CharacterRole } from "@/lib/model";
import { cn } from "@/lib/utils";

import { CharacterAvatar } from "./character-avatar";

export const SORTS = [
  { value: "role", label: "Role" },
  { value: "name", label: "Name" },
  { value: "arcs", label: "Most arcs" },
  { value: "recent", label: "Edited most recently" },
] as const;
export type SortKey = (typeof SORTS)[number]["value"];
export const SORT_KEYS = SORTS.map((sort) => sort.value);

export type RoleFilter = CharacterRole | "all" | "playable";

const byName = (a: Character, b: Character) => a.name.localeCompare(b.name, undefined, { sensitivity: "base", numeric: true });

/** Searches names, aliases, class, faction and status, filters by role and sorts. */
export function visibleCharacters(
  characters: Character[],
  arcCounts: Map<number, number>,
  query: string,
  role: RoleFilter,
  sort: SortKey,
): Character[] {
  const needle = query.trim().toLowerCase();
  const arcsOf = (character: Character) => arcCounts.get(character.id) ?? 0;
  const compare: Record<SortKey, (a: Character, b: Character) => number> = {
    role: (a, b) => ROLE_VALUES.indexOf(a.role) - ROLE_VALUES.indexOf(b.role) || byName(a, b),
    name: byName,
    arcs: (a, b) => arcsOf(b) - arcsOf(a) || byName(a, b),
    recent: (a, b) => b.updatedAt.localeCompare(a.updatedAt) || byName(a, b),
  };
  return characters
    .filter((character) => role === "all" || (role === "playable" ? character.playable : character.role === role))
    .filter(
      (character) =>
        !needle ||
        [character.name, character.status, character.gameClass, character.faction, ...character.aliases].some((text) =>
          text.toLowerCase().includes(needle),
        ),
    )
    .sort(compare[sort]);
}

type Props = {
  characters: Character[];
  visible: Character[];
  arcCounts: Map<number, number>;
  arcTotal: number;
  selectedId: number | null;
  query: string;
  onQueryChange: (query: string) => void;
  sort: SortKey;
  onSortChange: (sort: SortKey) => void;
  role: RoleFilter;
  onRoleChange: (role: RoleFilter) => void;
  onSelect: (id: number | null) => void;
  onCreate: () => void;
  searchRef: React.RefObject<HTMLInputElement | null>;
};

/** Memoised: while you type on a sheet, only that character's row changes. */
export const CharacterList = memo(function CharacterList(props: Props) {
  const { characters, visible, arcCounts, arcTotal, selectedId, query } = props;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-2 px-4 pt-4">
        <button type="button" onClick={() => props.onSelect(null)} className="min-w-0 flex-1 text-left">
          <h1 className="truncate font-serif text-xl leading-tight font-medium tracking-tight">Characters</h1>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {plural(characters.length, "character")}, {characters.filter((character) => character.playable).length} playable
          </p>
        </button>
      </header>

      <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
        <InputGroup className="h-8">
          <InputGroupAddon>
            <SearchIcon />
          </InputGroupAddon>
          <InputGroupInput
            ref={props.searchRef}
            value={query}
            placeholder="Search the cast"
            aria-label="Search characters"
            onChange={(event) => props.onQueryChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                props.onQueryChange("");
                event.currentTarget.blur();
              }
            }}
          />
          {query ? (
            <InputGroupAddon align="inline-end">
              <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => props.onQueryChange("")}>
                <XIcon />
              </InputGroupButton>
            </InputGroupAddon>
          ) : (
            <InputGroupAddon align="inline-end">
              <Kbd>/</Kbd>
            </InputGroupAddon>
          )}
        </InputGroup>
        <DropdownMenu modal={false}>
          <Tooltip>
            <TooltipTrigger asChild>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Sort and filter"
                  className={cn(props.role !== "all" && "border-brand/50 text-brand")}
                >
                  <ListFilterIcon />
                </Button>
              </DropdownMenuTrigger>
            </TooltipTrigger>
            <TooltipContent>Sort and filter</TooltipContent>
          </Tooltip>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Sort by</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={props.sort} onValueChange={(value) => props.onSortChange(value as SortKey)}>
              {SORTS.map((sort) => (
                <DropdownMenuRadioItem key={sort.value} value={sort.value}>
                  {sort.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Show</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={props.role} onValueChange={(value) => props.onRoleChange(value as RoleFilter)}>
              <DropdownMenuRadioItem value="all">Everyone</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="playable">Playable</DropdownMenuRadioItem>
              {ROLES.map((role) => (
                <DropdownMenuRadioItem key={role.value} value={role.value}>
                  {role.label}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="icon-sm" aria-label="New character" onClick={props.onCreate}>
              <PlusIcon />
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            New character <Kbd className="ml-1">N</Kbd>
          </TooltipContent>
        </Tooltip>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-2 pb-3" aria-label="Characters">
        {visible.length === 0 ? (
          <div className="px-3 py-10 text-center text-sm text-muted-foreground">
            {characters.length === 0 ? (
              <>
                <p>No characters yet.</p>
                <Button variant="outline" size="sm" className="mt-3" onClick={props.onCreate}>
                  <PlusIcon />
                  Add the first one
                </Button>
              </>
            ) : (
              <p>Nobody matches.</p>
            )}
          </div>
        ) : (
          <ul className="grid gap-0.5">
            {visible.map((character) => {
              const active = character.id === selectedId;
              const arcs = arcCounts.get(character.id) ?? 0;
              const subtitle = [
                roleLabel(character.role),
                character.gameClass.trim(),
                character.level !== null ? `Lv ${character.level}` : "",
                character.status.trim().toLowerCase(),
              ].filter(Boolean);
              return (
                <li key={character.id}>
                  <button
                    type="button"
                    data-character-id={character.id}
                    aria-current={active ? "true" : undefined}
                    onClick={() => props.onSelect(character.id)}
                    className={cn(
                      "relative flex w-full items-start gap-3 rounded-xl px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      active
                        ? "bg-accent before:absolute before:inset-y-3 before:-left-2 before:w-0.5 before:rounded-full before:bg-brand"
                        : "hover:bg-muted/60",
                    )}
                  >
                    <CharacterAvatar character={character} className="mt-0.5" />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline gap-2">
                        <span className={cn("min-w-0 flex-1 truncate text-sm", active ? "font-medium" : "font-normal")}>
                          {character.name}
                        </span>
                        {character.playable && (
                          <GamepadIcon className="size-3.5 shrink-0 self-center text-brand" aria-label="Playable" />
                        )}
                        {arcTotal > 0 && (
                          <span
                            className="shrink-0 text-[11px] text-muted-foreground tabular-nums"
                            title={`In ${arcs} of ${arcTotal} arcs`}
                          >
                            {arcs}/{arcTotal}
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block truncate text-xs text-muted-foreground">{subtitle.join(" · ")}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <footer className="flex h-9 shrink-0 items-center gap-3 border-t px-4 text-xs text-muted-foreground">
        {visible.length !== characters.length ? (
          <span>
            Showing {visible.length} of {characters.length}
          </span>
        ) : (
          <span>Sorted by {SORTS.find((sort) => sort.value === props.sort)?.label.toLowerCase()}</span>
        )}
      </footer>
    </div>
  );
});
