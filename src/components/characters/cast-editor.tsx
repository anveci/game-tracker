"use client";

import { PlusIcon, UsersRoundIcon } from "lucide-react";
import { useCallback, useDeferredValue, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { worstStatus } from "@/components/store/save-status";
import { useRecordStore } from "@/components/store/use-record-store";
import { CastGrid } from "@/components/story/cast-grid";
import { useArcRoles } from "@/components/story/use-arc-roles";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import { usePreference, useSelection } from "@/hooks/use-preference";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import type {
  Arc,
  ArcRole,
  Character,
  CharacterBrief,
  QuestBrief,
  Relationship,
  RelationshipKind,
  VoiceLine,
} from "@/lib/model";
import { cn } from "@/lib/utils";

import { CharacterList, SORT_KEYS, visibleCharacters, type RoleFilter, type SortKey } from "./character-list";
import { CharacterSheet } from "./character-sheet";
import { NewCharacterDialog, type NewCharacter } from "./new-character-dialog";

/** The neighbour of `id` in a list, to select once `id` goes away. */
function neighbour(list: { id: number }[], id: number): number | null {
  const index = list.findIndex((item) => item.id === id);
  if (index === -1) return null;
  return (list[index + 1] ?? list[index - 1])?.id ?? null;
}

type Props = {
  gameId: number;
  characters: Character[];
  arcs: Arc[];
  roles: ArcRole[];
  relationships: Relationship[];
  lines: VoiceLine[];
  quests: QuestBrief[];
};

/** The characters page: the cast on the left, a character's sheet (or everyone's journey) on the right. */
export function CastEditor({ gameId, arcs, quests, ...server }: Props) {
  const [store, { items: characters, status }] = useRecordStore<Character>(server.characters, {
    url: (id) => `/api/characters/${id}`,
    label: "character",
    topic: "characters",
  });
  const [relationshipStore, { items: relationships, status: relationshipStatus }] = useRecordStore<Relationship>(
    server.relationships,
    { url: (id) => `/api/relationships/${id}`, label: "relationship", topic: "relationships" },
  );
  const [lineStore, { items: lines, status: lineStatus }] = useRecordStore<VoiceLine>(server.lines, {
    url: (id) => `/api/voice-lines/${id}`,
    label: "line",
    topic: "voice-lines",
  });
  const roles = useArcRoles(server.roles);

  const briefs: CharacterBrief[] = useMemo(
    () =>
      characters.map(({ id, name, role, portraitVersion, playable }) => ({ id, name, role, portraitVersion, playable })),
    [characters],
  );
  const arcCounts = useMemo(() => {
    const arcIds = new Set(arcs.map((arc) => arc.id));
    const counts = new Map<number, number>();
    for (const role of roles.roles) {
      if (arcIds.has(role.arcId)) counts.set(role.characterId, (counts.get(role.characterId) ?? 0) + 1);
    }
    return counts;
  }, [arcs, roles.roles]);

  const [selectedId, setSelectedId] = useSelection("character", gameId);
  const selected = selectedId === null ? null : (characters.find((character) => character.id === selectedId) ?? null);
  const [focusNameFor, setFocusNameFor] = useState<number | null>(null);
  const select = useCallback(
    (id: number | null) => {
      setFocusNameFor(null);
      setSelectedId(id);
    },
    [setSelectedId],
  );

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [sort, setSort] = usePreference<SortKey>("game-tracker:character-sort", "role", SORT_KEYS);
  // The list may lag a frame behind typing so a big cast never slows the sheet down.
  const listCharacters = useDeferredValue(characters);
  const visible = useMemo(
    () => visibleCharacters(listCharacters, arcCounts, query, roleFilter, sort),
    [listCharacters, arcCounts, query, roleFilter, sort],
  );

  const searchRef = useRef<HTMLInputElement>(null);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<Character | null>(null);

  async function create(input: NewCharacter) {
    try {
      const character = await api<Character>(`/api/games/${gameId}/characters`, { method: "POST", body: input });
      store.add(character);
      setQuery("");
      setRoleFilter("all");
      setSelectedId(character.id);
      toast.success(`Added ${character.name}`);
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  async function remove(character: Character) {
    select(neighbour(visible, character.id));
    const removed = await store.remove(character.id, () => api(`/api/characters/${character.id}`, { method: "DELETE" }));
    if (removed) toast.success(`Deleted ${character.name}`);
  }

  async function removePortrait(id: number) {
    try {
      store.replace(await api<Character>(`/api/characters/${id}/portrait`, { method: "DELETE" }));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  const relationshipActions = useMemo(
    () => ({
      create: async (toId: number, kind: RelationshipKind) => {
        if (!selectedId) return;
        try {
          relationshipStore.add(
            await api<Relationship>(`/api/games/${gameId}/relationships`, {
              method: "POST",
              body: { fromId: selectedId, toId, kind },
            }),
          );
        } catch (error) {
          toast.error(errorMessage(error));
        }
      },
      update: (id: number, patch: Partial<Relationship>) => relationshipStore.update(id, patch),
      remove: (id: number) =>
        void relationshipStore.remove(id, () => api(`/api/relationships/${id}`, { method: "DELETE" })),
    }),
    [gameId, relationshipStore, selectedId],
  );

  const lineActions = useMemo(
    () => ({
      create: async () => {
        if (!selectedId) return;
        try {
          lineStore.add(
            await api<VoiceLine>(`/api/games/${gameId}/voice-lines`, { method: "POST", body: { characterId: selectedId } }),
          );
        } catch (error) {
          toast.error(errorMessage(error));
        }
      },
      update: (id: number, patch: Partial<VoiceLine>) => lineStore.update(id, patch),
      remove: (id: number) => void lineStore.remove(id, () => api(`/api/voice-lines/${id}`, { method: "DELETE" })),
    }),
    [gameId, lineStore, selectedId],
  );
  // Lines show in the order they were added.
  const orderedLines = useMemo(() => [...lines].sort((a, b) => a.sortIndex - b.sortIndex || a.id - b.id), [lines]);

  function step(delta: 1 | -1) {
    if (visible.length === 0) return;
    const index = visible.findIndex((character) => character.id === selectedId);
    const next =
      visible[index === -1 ? (delta > 0 ? 0 : visible.length - 1) : Math.min(visible.length - 1, Math.max(0, index + delta))];
    select(next.id);
    requestAnimationFrame(() =>
      document.querySelector(`[data-character-id="${next.id}"]`)?.scrollIntoView({ block: "nearest" }),
    );
  }

  const stores = [store, relationshipStore, lineStore, roles.store];
  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === "s") {
      event.preventDefault();
      void Promise.all(stores.map((item) => item.flushAll())).then(() => {
        if (!stores.some((item) => item.hasUnsavedChanges)) toast.success("All changes saved", { id: "saved", duration: 1500 });
      });
      return;
    }
    if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target instanceof HTMLElement ? event.target : null;
    if (target?.closest("input, textarea, select, [contenteditable='true'], [role='dialog'], [role='menu'], [role='listbox']")) return;
    switch (event.key) {
      case "/":
        event.preventDefault();
        searchRef.current?.focus();
        break;
      case "n":
      case "N":
        event.preventDefault();
        setCreating(true);
        break;
      case "j":
      case "k":
        event.preventDefault();
        step(event.key === "j" ? 1 : -1);
        break;
    }
  });

  useEffect(() => {
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div className="flex h-full min-h-0">
      {/* Below lg the list and the sheet take turns filling the screen. */}
      <div className={cn("h-full w-full shrink-0 border-r lg:block lg:w-80 xl:w-[22rem]", selected ? "hidden" : "block")}>
        <CharacterList
          characters={listCharacters}
          visible={visible}
          arcCounts={arcCounts}
          arcTotal={arcs.length}
          selectedId={selected?.id ?? null}
          query={query}
          onQueryChange={setQuery}
          sort={sort}
          onSortChange={setSort}
          role={roleFilter}
          onRoleChange={setRoleFilter}
          onSelect={select}
          onCreate={() => setCreating(true)}
          searchRef={searchRef}
        />
      </div>
      <main className={cn("h-full min-w-0 flex-1 lg:block", selected ? "block" : "hidden")}>
        {selected ? (
          <CharacterSheet
            key={selected.id}
            character={selected}
            gameId={gameId}
            arcs={arcs}
            characters={briefs}
            quests={quests}
            roles={roles.roles}
            relationships={relationships}
            lines={orderedLines}
            status={worstStatus([status, relationshipStatus, lineStatus, roles.status])}
            autoFocusName={focusNameFor === selected.id}
            onChange={(patch) => store.update(selected.id, patch)}
            onReplace={(character) => store.replace(character)}
            onRemovePortrait={() => void removePortrait(selected.id)}
            onRetry={() => stores.forEach((item) => item.retry())}
            onDelete={() => setDeleting(selected)}
            onBack={() => select(null)}
            onSelect={select}
            roleActions={roles}
            relationshipActions={relationshipActions}
            lineActions={lineActions}
          />
        ) : (
          <Overview
            characters={briefs}
            arcs={arcs}
            roles={roles.roles}
            onSelect={select}
            onCreate={() => setCreating(true)}
          />
        )}
      </main>

      <NewCharacterDialog open={creating} onOpenChange={setCreating} onSubmit={create} />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "this character"}?`}
        description="For everyone: their sheet, portrait, relationships, lines and their part in every arc go with them. Quests they give lose their giver."
        confirmLabel="Delete character"
        onConfirm={async () => {
          if (deleting) await remove(deleting);
        }}
      />
    </div>
  );
}

function Overview({
  characters,
  arcs,
  roles,
  onSelect,
  onCreate,
}: {
  characters: CharacterBrief[];
  arcs: Arc[];
  roles: ArcRole[];
  onSelect: (id: number) => void;
  onCreate: () => void;
}) {
  if (characters.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-8 text-center">
        <div className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand ring-1 ring-brand/15">
          <UsersRoundIcon className="size-5" />
        </div>
        <h2 className="mt-5 font-serif text-xl font-medium">Who&apos;s in this game?</h2>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Add a character to give them a sheet, stats, relationships and lines, and to track their part in every arc.
        </p>
        <Button className="mt-6" onClick={onCreate}>
          <PlusIcon />
          New character
        </Button>
      </div>
    );
  }

  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-10 sm:py-12">
        <h2 className="font-serif text-2xl font-medium tracking-tight">Who&apos;s in which arc</h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          {plural(characters.length, "character")} across {plural(arcs.length, "arc")}. Darker cells are bigger parts; hover
          one for their role. Pick a name to open their sheet.
        </p>
        <div className="mt-8">
          {arcs.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
              Add arcs on the Story page and you&apos;ll see who&apos;s in each one here.
            </p>
          ) : (
            <CastGrid arcs={arcs} characters={characters} roles={roles} onCharacter={onSelect} />
          )}
        </div>
        <dl className="mt-12 grid w-fit grid-cols-[auto_auto] items-center gap-x-4 gap-y-2.5 text-xs text-muted-foreground">
          <dt className="justify-self-end">
            <Kbd>/</Kbd>
          </dt>
          <dd>Search characters</dd>
          <dt className="justify-self-end">
            <Kbd>N</Kbd>
          </dt>
          <dd>New character</dd>
          <dt className="justify-self-end">
            <KbdGroup>
              <Kbd>J</Kbd>
              <Kbd>K</Kbd>
            </KbdGroup>
          </dt>
          <dd>Next and previous character</dd>
        </dl>
      </div>
    </div>
  );
}
