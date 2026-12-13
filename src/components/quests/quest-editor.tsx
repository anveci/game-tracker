"use client";

import {
  ArrowLeftIcon,
  EllipsisIcon,
  ListFilterIcon,
  MessageSquareQuoteIcon,
  PlusIcon,
  ScrollTextIcon,
  SearchIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useDeferredValue, useMemo, useState } from "react";
import { toast } from "sonner";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FieldLabel } from "@/components/app/fields";
import { RelativeTime } from "@/components/app/relative-time";
import { SaveIndicator } from "@/components/app/save-indicator";
import { SelectLink } from "@/components/app/select-link";
import { SimpleSelect } from "@/components/app/simple-select";
import { StatusDot, statusLabel } from "@/components/app/status-dot";
import { CharacterAvatar } from "@/components/characters/character-avatar";
import type { SaveStatus } from "@/components/store/saver";
import { useRecordStore } from "@/components/store/use-record-store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from "@/components/ui/input-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { selectIn, useSelection } from "@/hooks/use-preference";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import {
  LIMITS,
  QUEST_STATUSES,
  arcLabels,
  untitled,
  type Arc,
  type CharacterBrief,
  type MapPlaces,
  type Quest,
  type QuestBrief,
  type QuestKind,
  type QuestStatus,
  type VoiceLine,
} from "@/lib/model";
import { charactersHref, mapHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { CharacterPicker, ObjectivesEditor, PlacesEditor, PrerequisitesEditor, QuestCastEditor } from "./quest-parts";

type Props = {
  gameId: number;
  quests: Quest[];
  arcs: Arc[];
  characters: CharacterBrief[];
  maps: MapPlaces[];
  lines: VoiceLine[];
};

type KindFilter = QuestKind | "all";
type StatusFilter = QuestStatus | "all" | "open";

const toBrief = ({ id, title, kind, status, arcId, giverId }: Quest): QuestBrief => ({ id, title, kind, status, arcId, giverId });

/** The Quests page: every quest grouped by arc, one quest's sheet, or the progress overview. */
export function QuestEditor({ gameId, arcs, characters, maps, lines, ...server }: Props) {
  const [store, { items: quests, status }] = useRecordStore<Quest>(server.quests, {
    url: (id) => `/api/quests/${id}`,
    label: "quest",
    topic: "quests",
  });
  const labels = useMemo(() => arcLabels(arcs), [arcs]);
  const briefs = useMemo(() => quests.map(toBrief), [quests]);

  const [selectedId, setSelectedId] = useSelection("quest", gameId);
  const selected = quests.find((quest) => quest.id === selectedId) ?? null;
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<KindFilter>("all");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [deleting, setDeleting] = useState<Quest | null>(null);
  const [focusTitleFor, setFocusTitleFor] = useState<number | null>(null);

  const listQuests = useDeferredValue(quests);
  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const shown = listQuests
      .filter((quest) => kind === "all" || quest.kind === kind)
      .filter((quest) =>
        statusFilter === "all"
          ? true
          : statusFilter === "open"
            ? quest.status !== "implemented" && quest.status !== "cut"
            : quest.status === statusFilter,
      )
      .filter((quest) => !needle || [quest.title, quest.summary].some((text) => text.toLowerCase().includes(needle)))
      .sort((a, b) => (a.kind === b.kind ? a.sortIndex - b.sortIndex || a.id - b.id : a.kind === "main" ? -1 : 1));
    const sections = arcs.map((arc) => ({
      key: String(arc.id),
      title: labels.get(arc.id)?.full ?? "Arc",
      quests: shown.filter((quest) => quest.arcId === arc.id),
    }));
    sections.push({ key: "none", title: "Not in an arc", quests: shown.filter((quest) => quest.arcId === null) });
    return { sections: sections.filter((section) => section.quests.length > 0), count: shown.length };
  }, [listQuests, arcs, labels, kind, statusFilter, query]);

  async function create(input: { kind: QuestKind; arcId: number | null }) {
    try {
      const quest = await api<Quest>(`/api/games/${gameId}/quests`, { method: "POST", body: input });
      store.add(quest);
      setSelectedId(quest.id);
      setFocusTitleFor(quest.id);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function remove(quest: Quest) {
    setSelectedId(null);
    const removed = await store.remove(quest.id, () => api(`/api/quests/${quest.id}`, { method: "DELETE" }));
    if (removed) toast.success(`Deleted ${untitled(quest.title, "the quest")}`);
  }

  const newQuest = (questKind: QuestKind) => void create({ kind: questKind, arcId: selected?.arcId ?? arcs.at(-1)?.id ?? null });

  return (
    <div className="flex h-full min-h-0">
      <div className={cn("flex h-full w-full shrink-0 flex-col border-r lg:w-80 xl:w-[22rem]", selected && "hidden lg:flex")}>
        <header className="flex items-start gap-2 px-4 pt-4">
          <button type="button" onClick={() => setSelectedId(null)} className="min-w-0 flex-1 text-left">
            <h1 className="truncate font-serif text-xl leading-tight font-medium tracking-tight">Quests</h1>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {plural(quests.filter((quest) => quest.kind === "main").length, "main quest")},{" "}
              {plural(quests.filter((quest) => quest.kind === "side").length, "side quest")}
            </p>
          </button>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button size="sm">
                <PlusIcon />
                Quest
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onSelect={() => newQuest("main")}>Main quest</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => newQuest("side")}>Side quest</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </header>

        <div className="flex items-center gap-1.5 px-3 pt-3 pb-2">
          <InputGroup className="h-8">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              value={query}
              placeholder="Search quests"
              aria-label="Search quests"
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <InputGroupAddon align="inline-end">
                <InputGroupButton size="icon-xs" aria-label="Clear search" onClick={() => setQuery("")}>
                  <XIcon />
                </InputGroupButton>
              </InputGroupAddon>
            )}
          </InputGroup>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="outline"
                size="icon-sm"
                aria-label="Filter"
                className={cn((kind !== "all" || statusFilter !== "all") && "border-brand/50 text-brand")}
              >
                <ListFilterIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Kind</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={kind} onValueChange={(value) => setKind(value as KindFilter)}>
                <DropdownMenuRadioItem value="all">All quests</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="main">Main quests</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="side">Side quests</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Status</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={statusFilter} onValueChange={(value) => setStatusFilter(value as StatusFilter)}>
                <DropdownMenuRadioItem value="all">Any</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="open">Not in the game yet</DropdownMenuRadioItem>
                {QUEST_STATUSES.map((item) => (
                  <DropdownMenuRadioItem key={item.value} value={item.value}>
                    {item.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {quests.length === 0 ? (
            <div className="px-3 py-10 text-center text-sm text-muted-foreground">
              <p>No quests yet.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => newQuest("main")}>
                <PlusIcon />
                First main quest
              </Button>
            </div>
          ) : groups.count === 0 ? (
            <p className="px-3 py-10 text-center text-sm text-muted-foreground">No quests match.</p>
          ) : (
            groups.sections.map((section) => (
              <section key={section.key} className="mt-2">
                <h2 className="truncate px-2.5 pt-2 pb-1 text-xs font-medium text-muted-foreground">{section.title}</h2>
                <ul className="grid gap-0.5">
                  {section.quests.map((quest) => {
                    const active = quest.id === selected?.id;
                    const steps = quest.objectives.length;
                    return (
                      <li key={quest.id}>
                        <button
                          type="button"
                          aria-current={active ? "true" : undefined}
                          onClick={() => setSelectedId(quest.id)}
                          className={cn(
                            "relative flex w-full items-start gap-2.5 rounded-xl px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                            active
                              ? "bg-accent before:absolute before:inset-y-3 before:-left-2 before:w-0.5 before:rounded-full before:bg-brand"
                              : "hover:bg-muted/60",
                          )}
                        >
                          <ScrollTextIcon
                            className={cn("mt-0.5 size-4 shrink-0", quest.kind === "main" ? "text-brand" : "text-muted-foreground/70")}
                          />
                          <span className="min-w-0 flex-1">
                            <span
                              className={cn(
                                "block truncate text-sm",
                                !quest.title.trim() && "italic opacity-70",
                                quest.status === "cut" && "text-muted-foreground line-through",
                                active && "font-medium",
                              )}
                            >
                              {untitled(quest.title, "Untitled quest")}
                            </span>
                            <span className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                              <StatusDot status={quest.status} />
                              {statusLabel(quest.status)}
                              {steps > 0 && <span>· {plural(steps, "step")}</span>}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>

      <main className={cn("h-full min-w-0 flex-1", !selected && "hidden lg:block")}>
        {selected ? (
          <QuestSheet
            key={selected.id}
            quest={selected}
            gameId={gameId}
            arcs={arcs}
            labels={labels}
            characters={characters}
            quests={briefs}
            maps={maps}
            lines={lines.filter((line) => line.questId === selected.id)}
            unlocks={briefs.filter((other) => quests.find((item) => item.id === other.id)?.prerequisites.includes(selected.id))}
            status={status}
            autoFocusTitle={focusTitleFor === selected.id}
            onChange={(patch) => store.update(selected.id, patch)}
            onRetry={() => store.retry()}
            onDelete={() => setDeleting(selected)}
            onBack={() => setSelectedId(null)}
            onOpenQuest={setSelectedId}
          />
        ) : (
          <Overview arcs={arcs} labels={labels} quests={quests} onSelect={setSelectedId} onCreate={newQuest} />
        )}
      </main>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting ? untitled(deleting.title, "this quest") : "this quest"}?`}
        description="For everyone. Quests that needed it done first no longer do, and lines tied to it stay with their characters."
        confirmLabel="Delete quest"
        onConfirm={async () => {
          if (deleting) await remove(deleting);
        }}
      />
    </div>
  );
}

const areaClass =
  "rounded-lg border border-input px-3.5 py-2.5 text-[15px] leading-relaxed transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30";

function QuestSheet({
  quest,
  gameId,
  arcs,
  labels,
  characters,
  quests,
  maps,
  lines,
  unlocks,
  status,
  autoFocusTitle,
  onChange,
  onRetry,
  onDelete,
  onBack,
  onOpenQuest,
}: {
  quest: Quest;
  gameId: number;
  arcs: Arc[];
  labels: ReturnType<typeof arcLabels>;
  characters: CharacterBrief[];
  quests: QuestBrief[];
  maps: MapPlaces[];
  lines: VoiceLine[];
  unlocks: QuestBrief[];
  status: SaveStatus;
  autoFocusTitle: boolean;
  onChange: (patch: Partial<Quest>) => void;
  onRetry: () => void;
  onDelete: () => void;
  onBack: () => void;
  onOpenQuest: (id: number) => void;
}) {
  const charactersById = new Map(characters.map((character) => [character.id, character]));
  const giver = quest.giverId ? charactersById.get(quest.giverId) : undefined;
  const router = useRouter();
  const openCharacter = (id: number) => {
    selectIn("character", gameId, id);
    router.push(charactersHref(gameId));
  };
  const done = quest.objectives.filter((objective) => objective.done).length;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2 sm:px-4">
        <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Back to quests" onClick={onBack}>
          <ArrowLeftIcon />
        </Button>
        <span className="truncate text-xs text-muted-foreground">
          Edited <RelativeTime date={quest.updatedAt} />
          {quest.updatedBy && <> by {quest.updatedBy}</>}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <SaveIndicator status={status} onRetry={onRetry} />
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Quest actions">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2Icon />
                Delete quest
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-5 pt-8 pb-28 sm:px-10 sm:pt-10">
          <div className="flex flex-wrap items-center gap-2">
            <ToggleGroup
              type="single"
              variant="outline"
              size="sm"
              value={quest.kind}
              onValueChange={(value) => value && onChange({ kind: value as QuestKind })}
            >
              <ToggleGroupItem value="main">Main</ToggleGroupItem>
              <ToggleGroupItem value="side">Side</ToggleGroupItem>
            </ToggleGroup>
            <SimpleSelect
              label="Status"
              value={quest.status}
              options={QUEST_STATUSES}
              onChange={(value) => value && onChange({ status: value })}
              className="w-36"
            />
            <SimpleSelect
              label="Arc"
              value={quest.arcId}
              options={arcs.map((arc) => ({ value: arc.id, label: labels.get(arc.id)?.full ?? "Arc" }))}
              noneLabel="Not in an arc"
              onChange={(arcId) => onChange({ arcId })}
              className="max-w-64"
            />
          </div>

          <input
            aria-label="Title"
            autoFocus={autoFocusTitle}
            value={quest.title}
            maxLength={LIMITS.name}
            placeholder={quest.kind === "main" ? "Untitled main quest" : "Untitled side quest"}
            onChange={(event) => onChange({ title: event.target.value })}
            className="mt-4 w-full bg-transparent font-serif text-[1.9rem] leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/40 sm:text-[2.25rem]"
          />
          <AutoTextarea
            aria-label="Summary"
            value={quest.summary}
            placeholder="The hook, in a sentence."
            onChange={(event) => onChange({ summary: event.target.value })}
            className="mt-2 text-[15px] leading-relaxed text-muted-foreground"
          />

          <div className="mt-8 grid gap-4 sm:grid-cols-[1fr_9rem]">
            <div className="grid gap-2">
              <FieldLabel label="Given by" />
              <div className="flex items-center gap-2">
                {giver ? (
                  <button
                    type="button"
                    onClick={() => openCharacter(giver.id)}
                    className="flex min-w-0 items-center gap-2 rounded-lg py-0.5 pr-1 text-sm hover:underline"
                  >
                    <CharacterAvatar character={giver} className="size-7 text-xs" />
                    <span className="truncate font-medium">{giver.name}</span>
                  </button>
                ) : (
                  <span className="text-sm text-muted-foreground">Nobody yet</span>
                )}
                <CharacterPicker
                  candidates={characters.filter((character) => character.id !== quest.giverId)}
                  onPick={(giverId) => onChange({ giverId, cast: quest.cast.filter((member) => member.characterId !== giverId) })}
                >
                  <Button variant="ghost" size="sm" className="text-muted-foreground">
                    {giver ? "Change" : "Choose"}
                  </Button>
                </CharacterPicker>
                {giver && (
                  <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onChange({ giverId: null })}>
                    Clear
                  </Button>
                )}
              </div>
            </div>
            <div className="grid gap-2">
              <FieldLabel htmlFor="quest-level" label="Recommended level" />
              <LevelInput value={quest.recommendedLevel} onChange={(recommendedLevel) => onChange({ recommendedLevel })} />
            </div>
          </div>

          <div className="mt-10 grid gap-10">
            <div className="grid gap-2">
              <FieldLabel htmlFor="quest-description" label="What happens" />
              <AutoTextarea
                id="quest-description"
                value={quest.description}
                placeholder="How it plays out, the twists, the choices the player gets…"
                onChange={(event) => onChange({ description: event.target.value })}
                className={cn(areaClass, "min-h-[7rem]")}
              />
            </div>

            <div className="grid gap-2">
              <FieldLabel
                label={quest.objectives.length > 0 ? `Steps · ${done} of ${quest.objectives.length} done` : "Steps"}
                help="The objectives the player follows. Tick a step once it's in the game."
              />
              <ObjectivesEditor value={quest.objectives} onChange={(objectives) => onChange({ objectives })} />
            </div>

            <div className="grid gap-2">
              <FieldLabel label="Characters involved" help="Besides the quest giver." />
              <QuestCastEditor
                value={quest.cast}
                characters={characters}
                giverId={quest.giverId}
                onChange={(cast) => onChange({ cast })}
                onOpen={openCharacter}
              />
            </div>

            <div className="grid gap-2">
              <FieldLabel label="Needs first" help="Quests that must be finished before this one opens up." />
              <PrerequisitesEditor
                questId={quest.id}
                value={quest.prerequisites}
                quests={quests}
                onChange={(prerequisites) => onChange({ prerequisites })}
                onOpen={onOpenQuest}
                unlocks={unlocks}
              />
            </div>

            <div className="grid gap-2">
              <FieldLabel htmlFor="quest-rewards" label="Rewards" />
              <AutoTextarea
                id="quest-rewards"
                value={quest.rewards}
                placeholder="Gold, items, experience, a new companion…"
                onChange={(event) => onChange({ rewards: event.target.value })}
                className={cn(areaClass, "min-h-[3rem]")}
              />
            </div>

            <div className="grid gap-2">
              <FieldLabel htmlFor="quest-consequences" label="Consequences" help="What changes afterwards: in the world, for characters, for later quests." />
              <AutoTextarea
                id="quest-consequences"
                value={quest.consequences}
                placeholder="The bridge stays down, Mira never forgives them…"
                onChange={(event) => onChange({ consequences: event.target.value })}
                className={cn(areaClass, "min-h-[3rem]")}
              />
            </div>

            <div className="grid gap-2">
              <FieldLabel label="Places" />
              <PlacesEditor value={quest.places} maps={maps} onChange={(places) => onChange({ places })} mapHref={(mapId) => mapHref(gameId, mapId)} />
            </div>

            {lines.length > 0 && (
              <div className="grid gap-2">
                <FieldLabel label="Lines" help="Voice lines tied to this quest, written on each character's sheet." />
                <ul className="grid gap-2">
                  {lines.map((line) => {
                    const speaker = charactersById.get(line.characterId);
                    return (
                      <li key={line.id} className="flex items-start gap-2.5 rounded-xl border bg-card p-3">
                        {speaker ? (
                          <CharacterAvatar character={speaker} className="size-7 text-xs" />
                        ) : (
                          <MessageSquareQuoteIcon className="size-4" />
                        )}
                        <div className="min-w-0">
                          <p className="font-serif text-[15px] leading-relaxed italic">“{line.text || "…"}”</p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {speaker && (
                              <SelectLink href={charactersHref(gameId)} scope="character" gameId={gameId} id={speaker.id} className="hover:underline">
                                {speaker.name}
                              </SelectLink>
                            )}
                            {line.context && <> · {line.context}</>}
                          </p>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function LevelInput({ value, onChange }: { value: number | null; onChange: (level: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      id="quest-level"
      inputMode="numeric"
      value={draft ?? (value === null ? "" : String(value))}
      placeholder="—"
      onChange={(event) => {
        const text = event.target.value;
        setDraft(text);
        if (text.trim() === "") onChange(null);
        else if (/^\d{1,7}$/.test(text.trim())) onChange(Number(text.trim()));
      }}
      onBlur={() => setDraft(null)}
      className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm tabular-nums outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
    />
  );
}

function Overview({
  arcs,
  labels,
  quests,
  onSelect,
  onCreate,
}: {
  arcs: Arc[];
  labels: ReturnType<typeof arcLabels>;
  quests: Quest[];
  onSelect: (id: number) => void;
  onCreate: (kind: QuestKind) => void;
}) {
  if (quests.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-8 text-center">
        <div className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand ring-1 ring-brand/15">
          <ScrollTextIcon className="size-5" />
        </div>
        <h2 className="mt-5 font-serif text-xl font-medium">What does the player do?</h2>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Main quests carry the story through its arcs; side quests fill the world. Each gets its steps, cast, rewards and
          consequences.
        </p>
        <div className="mt-6 flex gap-2">
          <Button onClick={() => onCreate("main")}>
            <PlusIcon />
            Main quest
          </Button>
          <Button variant="outline" onClick={() => onCreate("side")}>
            <PlusIcon />
            Side quest
          </Button>
        </div>
      </div>
    );
  }

  const progress = (list: Quest[]) => {
    const live = list.filter((quest) => quest.status !== "cut");
    return { total: live.length, done: live.filter((quest) => quest.status === "implemented").length };
  };
  const columns = [
    ...arcs.map((arc) => ({ key: String(arc.id), title: labels.get(arc.id)?.full ?? "Arc", quests: quests.filter((quest) => quest.arcId === arc.id) })),
    { key: "none", title: "Not in an arc", quests: quests.filter((quest) => quest.arcId === null) },
  ].filter((column) => column.quests.length > 0);
  const all = progress(quests);

  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="px-5 py-8 sm:px-10 sm:py-12">
        <h2 className="font-serif text-2xl font-medium tracking-tight">Quests through the story</h2>
        <p className="mt-1.5 text-sm text-muted-foreground">
          {all.done} of {all.total} in the game.
        </p>
        <div className="mt-3 h-1.5 max-w-md overflow-hidden rounded-full bg-muted">
          <div className="h-full rounded-full bg-done" style={{ width: `${all.total ? (all.done / all.total) * 100 : 0}%` }} />
        </div>
        <div className="scroll-quiet mt-8 flex gap-4 overflow-x-auto pb-4">
          {columns.map((column) => {
            const columnProgress = progress(column.quests);
            return (
              <section key={column.key} className="w-64 shrink-0">
                <h3 className="truncate text-sm font-medium" title={column.title}>
                  {column.title}
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {columnProgress.done}/{columnProgress.total} in the game
                </p>
                <div className="mt-3 grid gap-2">
                  {(["main", "side"] as const).map((questKind) =>
                    column.quests
                      .filter((quest) => quest.kind === questKind)
                      .sort((a, b) => a.sortIndex - b.sortIndex)
                      .map((quest) => (
                        <button
                          key={quest.id}
                          type="button"
                          onClick={() => onSelect(quest.id)}
                          className={cn(
                            "rounded-xl border bg-card p-3 text-left transition-colors hover:border-foreground/15",
                            questKind === "main" && "border-l-2 border-l-brand",
                          )}
                        >
                          <span className={cn("block truncate text-sm", !quest.title.trim() && "italic opacity-70", quest.status === "cut" && "line-through opacity-60")}>
                            {untitled(quest.title, "Untitled quest")}
                          </span>
                          <span className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                            <StatusDot status={quest.status} />
                            {statusLabel(quest.status)} · {questKind === "main" ? "Main" : "Side"}
                          </span>
                        </button>
                      )),
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
