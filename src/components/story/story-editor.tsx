"use client";

import { ArrowLeftIcon, EllipsisIcon, PlusIcon, RouteIcon, ScrollTextIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { FieldLabel } from "@/components/app/fields";
import { RelativeTime } from "@/components/app/relative-time";
import { SaveIndicator } from "@/components/app/save-indicator";
import { SelectLink } from "@/components/app/select-link";
import { SimpleSelect } from "@/components/app/simple-select";
import { SortableList } from "@/components/app/sortable-list";
import { StatusDot, statusLabel } from "@/components/app/status-dot";
import { CharacterAvatar } from "@/components/characters/character-avatar";
import { useGameLive } from "@/components/live/game-live";
import { worstStatus } from "@/components/store/save-status";
import { useRecordStore } from "@/components/store/use-record-store";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { selectIn, useSelection } from "@/hooks/use-preference";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import {
  ARC_STATUSES,
  LIMITS,
  arcLabels,
  roleLabel,
  untitled,
  type Arc,
  type ArcRole,
  type CharacterBrief,
  type QuestBrief,
} from "@/lib/model";
import { charactersHref, questsHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { ArcRoleCard } from "./arc-role-card";
import { CastGrid } from "./cast-grid";
import { useArcRoles } from "./use-arc-roles";

type Props = {
  gameId: number;
  arcs: Arc[];
  characters: CharacterBrief[];
  roles: ArcRole[];
  quests: QuestBrief[];
};

const bySortIndex = (a: Arc, b: Arc) => a.sortIndex - b.sortIndex || a.id - b.id;

/** The Story page: the main progression's arcs in order, and each arc's cast and quests. */
export function StoryEditor({ gameId, characters, quests, ...server }: Props) {
  const router = useRouter();
  const { announce } = useGameLive();
  const [store, { items, status }] = useRecordStore<Arc>(server.arcs, {
    url: (id) => `/api/arcs/${id}`,
    label: "arc",
    topic: "arcs",
  });
  const roles = useArcRoles(server.roles);

  // A new order (after a drag or an insert) shows at once, until the refreshed server arcs arrive.
  const [optimistic, setOptimistic] = useState<{ base: Arc[]; ids: number[] } | null>(null);
  const arcs = useMemo(() => {
    if (!optimistic || optimistic.base !== server.arcs) return [...items].sort(bySortIndex);
    const position = new Map(optimistic.ids.map((id, index) => [id, index]));
    return [...items].sort(
      (a, b) => (position.get(a.id) ?? Infinity) - (position.get(b.id) ?? Infinity) || bySortIndex(a, b),
    );
  }, [items, optimistic, server.arcs]);
  const labels = useMemo(() => arcLabels(arcs), [arcs]);

  const [selectedId, setSelectedId] = useSelection("arc", gameId);
  const selected = arcs.find((arc) => arc.id === selectedId) ?? null;
  const [deleting, setDeleting] = useState<Arc | null>(null);
  const [creating, setCreating] = useState(false);

  async function reorder(ids: number[]) {
    setOptimistic({ base: server.arcs, ids });
    try {
      await api(`/api/games/${gameId}/arcs/reorder`, { method: "POST", body: { ids } });
      announce("arcs");
      router.refresh();
    } catch (error) {
      setOptimistic(null);
      toast.error(errorMessage(error));
    }
  }

  async function create(after: number | null) {
    if (creating) return;
    setCreating(true);
    try {
      const arc = await api<Arc>(`/api/games/${gameId}/arcs`, { method: "POST", body: { after } });
      const ids = arcs.map((item) => item.id);
      ids.splice(after === null ? ids.length : ids.indexOf(after) + 1, 0, arc.id);
      setOptimistic({ base: server.arcs, ids });
      store.add(arc);
      setSelectedId(arc.id);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setCreating(false);
    }
  }

  async function remove(arc: Arc) {
    const index = arcs.findIndex((item) => item.id === arc.id);
    setSelectedId((arcs[index + 1] ?? arcs[index - 1])?.id ?? null);
    const removed = await store.remove(arc.id, () => api(`/api/arcs/${arc.id}`, { method: "DELETE" }));
    if (removed) toast.success(`Deleted ${labels.get(arc.id)?.full ?? "the arc"}`);
  }

  async function createQuest(arcId: number, kind: "main" | "side") {
    try {
      const quest = await api<{ id: number }>(`/api/games/${gameId}/quests`, { method: "POST", body: { arcId, kind } });
      announce("quests");
      selectIn("quest", gameId, quest.id);
      router.push(questsHref(gameId));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <div className="flex h-full min-h-0">
      <div className={cn("h-full w-full shrink-0 border-r lg:block lg:w-80", selected ? "hidden" : "block")}>
        <ArcList
          arcs={arcs}
          labels={labels}
          roles={roles.roles}
          quests={quests}
          selectedId={selected?.id ?? null}
          creating={creating}
          onSelect={setSelectedId}
          onCreate={() => void create(selected?.id ?? null)}
          onReorder={(ids) => void reorder(ids)}
        />
      </div>
      <main className={cn("h-full min-w-0 flex-1 lg:block", selected ? "block" : "hidden")}>
        {selected ? (
          <ArcEditor
            key={selected.id}
            arc={selected}
            gameId={gameId}
            label={labels.get(selected.id)?.label ?? "Arc"}
            characters={characters}
            roles={roles.roles.filter((role) => role.arcId === selected.id)}
            quests={quests.filter((quest) => quest.arcId === selected.id)}
            status={worstStatus([status, roles.status])}
            onChange={(patch) => store.update(selected.id, patch)}
            onRetry={() => {
              store.retry();
              roles.store.retry();
            }}
            onDelete={() => setDeleting(selected)}
            onBack={() => setSelectedId(null)}
            onCreateQuest={(kind) => void createQuest(selected.id, kind)}
            roleActions={roles}
          />
        ) : (
          <Overview
            gameId={gameId}
            arcs={arcs}
            labels={labels}
            characters={characters}
            roles={roles.roles}
            quests={quests}
            onSelect={setSelectedId}
            onCreate={() => void create(null)}
          />
        )}
      </main>

      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting ? (labels.get(deleting.id)?.full ?? "this arc") : "this arc"}?`}
        description="For everyone: every character's part in it goes too. Its quests stay, no longer tied to an arc."
        confirmLabel="Delete arc"
        onConfirm={async () => {
          if (deleting) await remove(deleting);
        }}
      />
    </div>
  );
}

function ArcList({
  arcs,
  labels,
  roles,
  quests,
  selectedId,
  creating,
  onSelect,
  onCreate,
  onReorder,
}: {
  arcs: Arc[];
  labels: ReturnType<typeof arcLabels>;
  roles: ArcRole[];
  quests: QuestBrief[];
  selectedId: number | null;
  creating: boolean;
  onSelect: (id: number | null) => void;
  onCreate: () => void;
  onReorder: (ids: number[]) => void;
}) {
  const rows = arcs.map((arc) => ({ id: String(arc.id), arc }));
  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-start gap-2 px-4 pt-4 pb-3">
        <button type="button" onClick={() => onSelect(null)} className="min-w-0 flex-1 text-left">
          <h1 className="truncate font-serif text-xl leading-tight font-medium tracking-tight">Story</h1>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {plural(arcs.length, "arc")} in the main progression
          </p>
        </button>
        <Button size="sm" onClick={onCreate} disabled={creating}>
          <PlusIcon />
          Arc
        </Button>
      </header>
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-2 pb-3 pl-6">
        {arcs.length === 0 ? (
          <button
            type="button"
            onClick={onCreate}
            className="w-full rounded-lg border border-dashed px-3 py-4 text-center text-xs text-muted-foreground transition-colors hover:border-foreground/20 hover:text-foreground"
          >
            No arcs yet. Start the first one
          </button>
        ) : (
          <SortableList
            items={rows}
            onReorder={(next) => onReorder(next.map((row) => row.arc.id))}
            className="grid gap-0.5"
            renderRow={({ arc }, grip) => {
              const label = labels.get(arc.id);
              const active = arc.id === selectedId;
              const cast = roles.filter((role) => role.arcId === arc.id).length;
              const questCount = quests.filter((quest) => quest.arcId === arc.id).length;
              return (
                <div className="flex items-center gap-1">
                  {grip}
                  <button
                    type="button"
                    aria-current={active ? "true" : undefined}
                    onClick={() => onSelect(arc.id)}
                    className={cn(
                      "relative min-w-0 flex-1 rounded-xl px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                      active ? "bg-accent" : "hover:bg-muted/60",
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <StatusDot status={arc.status} />
                      <span className={cn("w-12 shrink-0 text-xs tabular-nums", active ? "text-brand" : "text-muted-foreground")}>
                        {label?.number !== null ? `Arc ${label?.number}` : "·"}
                      </span>
                      <span className={cn("min-w-0 flex-1 truncate text-sm", !arc.title.trim() && "italic opacity-70", active && "font-medium")}>
                        {untitled(arc.title)}
                      </span>
                    </span>
                    <span className="mt-0.5 block truncate pl-[4.5rem] text-xs text-muted-foreground">
                      {plural(cast, "character")} · {plural(questCount, "quest")}
                    </span>
                  </button>
                </div>
              );
            }}
          />
        )}
      </div>
    </div>
  );
}

function ArcEditor({
  arc,
  gameId,
  label,
  characters,
  roles,
  quests,
  status,
  onChange,
  onRetry,
  onDelete,
  onBack,
  onCreateQuest,
  roleActions,
}: {
  arc: Arc;
  gameId: number;
  label: string;
  characters: CharacterBrief[];
  roles: ArcRole[];
  quests: QuestBrief[];
  status: ReturnType<typeof worstStatus>;
  onChange: (patch: Partial<Arc>) => void;
  onRetry: () => void;
  onDelete: () => void;
  onBack: () => void;
  onCreateQuest: (kind: "main" | "side") => void;
  roleActions: ReturnType<typeof useArcRoles>;
}) {
  const byId = new Map(characters.map((character) => [character.id, character]));
  const inArc = roles
    .map((role) => ({ role, character: byId.get(role.characterId) }))
    .filter((item): item is { role: ArcRole; character: CharacterBrief } => Boolean(item.character))
    .sort(
      (a, b) =>
        ["major", "supporting", "cameo", "mentioned"].indexOf(a.role.involvement) -
          ["major", "supporting", "cameo", "mentioned"].indexOf(b.role.involvement) ||
        a.character.name.localeCompare(b.character.name),
    );
  const outside = characters.filter((character) => !roles.some((role) => role.characterId === character.id));

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2 sm:px-4">
        <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Back to the arcs" onClick={onBack}>
          <ArrowLeftIcon />
        </Button>
        <span className="truncate text-xs text-muted-foreground">
          Edited <RelativeTime date={arc.updatedAt} />
          {arc.updatedBy && <> by {arc.updatedBy}</>}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <SaveIndicator status={status} onRetry={onRetry} />
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Arc actions">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2Icon />
                Delete arc
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-5 pt-8 pb-28 sm:px-10 sm:pt-10">
          <p className="text-sm text-brand">{label}</p>
          <TitleInput value={arc.title} onChange={(title) => onChange({ title })} />
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <SimpleSelect
              label="Status"
              value={arc.status}
              options={ARC_STATUSES}
              onChange={(value) => value && onChange({ status: value })}
              className="w-36"
            />
            <label className="flex items-center gap-2 text-[0.8rem] text-muted-foreground" title="Off for a prologue, interlude or epilogue">
              <Switch size="sm" checked={arc.numbered} onCheckedChange={(numbered) => onChange({ numbered })} />
              Numbered
            </label>
          </div>

          <div className="mt-10 grid gap-10">
            <div className="grid gap-2">
              <FieldLabel htmlFor="arc-summary" label="What happens" />
              <AutoTextarea
                id="arc-summary"
                value={arc.summary}
                placeholder="The beats of this arc: where it starts, what turns, where it leaves the story…"
                onChange={(event) => onChange({ summary: event.target.value })}
                className="min-h-[7rem] rounded-lg border border-input px-3.5 py-2.5 text-[15px] leading-relaxed transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30"
              />
            </div>
            <div className="grid gap-3">
              <FieldLabel label="Arc ideas" help="Choose one final idea when you’re ready. The other drafts stay here.">
                <Button variant="ghost" size="sm" onClick={() => onChange({
                  ideas: [...arc.ideas, { id: crypto.randomUUID(), text: "", final: false }],
                })}>
                  <PlusIcon /> Add idea
                </Button>
              </FieldLabel>
              {arc.ideas.map((idea, index) => (
                <div key={idea.id} className={cn("rounded-lg border p-3 focus-within:border-ring", idea.final && "border-primary bg-primary/5")}>
                  <div className="mb-2 flex items-center gap-2">
                    <span className="mr-auto text-sm font-medium">Idea {index + 1}{idea.final && " · Final"}</span>
                    <Button size="sm" variant="ghost" disabled={!idea.text.trim()}
                      onClick={() => onChange({
                        ideas: arc.ideas.map((item) => ({ ...item, final: item.id === idea.id && !idea.final })),
                      })}>
                      {idea.final ? "Undo final" : "Make final"}
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Delete idea ${index + 1}`}
                      onClick={() => {
                        if (!idea.text.trim() || window.confirm(`Delete idea ${index + 1}?`)) {
                          onChange({ ideas: arc.ideas.filter((item) => item.id !== idea.id) });
                        }
                      }}>
                      <Trash2Icon />
                    </Button>
                  </div>
                  <AutoTextarea
                    aria-label={`Idea ${index + 1}`}
                    value={idea.text}
                    placeholder="How could this arc unfold?"
                    className="min-h-14 text-[15px] leading-relaxed"
                    onChange={(event) => {
                      const text = event.target.value;
                      onChange({
                        ideas: arc.ideas.map((item) => item.id === idea.id
                          ? { ...item, text, final: item.final && Boolean(text.trim()) }
                          : item),
                      });
                    }}
                  />
                </div>
              ))}
            </div>


            <div className="grid gap-3">
              <FieldLabel label={`Cast · ${inArc.length}`} help="Each character's role in this arc, how involved they are, and where it leaves them.">
                <AddCharacter
                  candidates={outside}
                  onAdd={(characterId) => void roleActions.add(arc.id, characterId)}
                  gameId={gameId}
                />
              </FieldLabel>
              {inArc.length === 0 ? (
                <p className="rounded-xl border border-dashed px-4 py-5 text-sm text-muted-foreground">
                  Nobody is in this arc yet. Add the characters who take part, and write their role in it.
                </p>
              ) : (
                inArc.map(({ role, character }) => (
                  <ArcRoleCard
                    key={character.id}
                    role={role}
                    heading={
                      <SelectLink
                        href={charactersHref(gameId)}
                        scope="character"
                        gameId={gameId}
                        id={character.id}
                        className="flex min-w-0 items-center gap-2 hover:underline"
                      >
                        <CharacterAvatar character={character} className="size-7 text-xs" />
                        <span className="truncate text-sm font-medium">{character.name}</span>
                        <span className="shrink-0 text-xs text-muted-foreground">{roleLabel(character.role)}</span>
                      </SelectLink>
                    }
                    onChange={(patch) => roleActions.update(arc.id, character.id, patch)}
                    onRemove={() => roleActions.remove(arc.id, character.id)}
                  />
                ))
              )}
            </div>

            <div className="grid gap-3">
              <FieldLabel label={`Quests · ${quests.length}`}>
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onCreateQuest("main")}>
                  <PlusIcon />
                  Main quest
                </Button>
                <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => onCreateQuest("side")}>
                  <PlusIcon />
                  Side quest
                </Button>
              </FieldLabel>
              {quests.length === 0 ? (
                <p className="rounded-xl border border-dashed px-4 py-5 text-sm text-muted-foreground">No quests in this arc yet.</p>
              ) : (
                <ul className="grid gap-1">
                  {[...quests]
                    .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === "main" ? -1 : 1))
                    .map((quest) => (
                      <li key={quest.id}>
                        <SelectLink
                          href={questsHref(gameId)}
                          scope="quest"
                          gameId={gameId}
                          id={quest.id}
                          className="flex items-center gap-2.5 rounded-lg border bg-card px-3 py-2 text-sm transition-colors hover:border-foreground/15"
                        >
                          <ScrollTextIcon className={cn("size-4", quest.kind === "main" ? "text-brand" : "text-muted-foreground")} />
                          <span className={cn("min-w-0 flex-1 truncate", !quest.title.trim() && "italic opacity-70")}>
                            {untitled(quest.title, "Untitled quest")}
                          </span>
                          <span className="text-xs text-muted-foreground">{quest.kind === "main" ? "Main" : "Side"}</span>
                          <StatusDot status={quest.status} />
                          <span className="w-20 text-xs text-muted-foreground">{statusLabel(quest.status)}</span>
                        </SelectLink>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function TitleInput({ value, onChange }: { value: string; onChange: (title: string) => void }) {
  return (
    <input
      aria-label="Title"
      value={value}
      maxLength={LIMITS.name}
      placeholder="Untitled arc"
      onChange={(event) => onChange(event.target.value)}
      className="mt-1 w-full bg-transparent font-serif text-[1.9rem] leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/40 sm:text-[2.25rem]"
    />
  );
}

function AddCharacter({
  candidates,
  onAdd,
  gameId,
}: {
  candidates: CharacterBrief[];
  onAdd: (characterId: number) => void;
  gameId: number;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const shown = candidates.filter((item) => item.name.toLowerCase().includes(query.trim().toLowerCase()));
  const pick = useCallback(
    (id: number) => {
      setOpen(false);
      setQuery("");
      onAdd(id);
    },
    [onAdd],
  );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="text-muted-foreground">
          <PlusIcon />
          Add a character
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        {candidates.length === 0 ? (
          <p className="p-2 text-sm text-muted-foreground">
            Everyone is already in this arc.{" "}
            <Link href={charactersHref(gameId)} className="underline">
              Add characters
            </Link>
          </p>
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

function Overview({
  gameId,
  arcs,
  labels,
  characters,
  roles,
  quests,
  onSelect,
  onCreate,
}: {
  gameId: number;
  arcs: Arc[];
  labels: ReturnType<typeof arcLabels>;
  characters: CharacterBrief[];
  roles: ArcRole[];
  quests: QuestBrief[];
  onSelect: (id: number) => void;
  onCreate: () => void;
}) {
  if (arcs.length === 0) {
    return (
      <div className="flex h-full flex-col items-center justify-center px-8 text-center">
        <div className="grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand ring-1 ring-brand/15">
          <RouteIcon className="size-5" />
        </div>
        <h2 className="mt-5 font-serif text-xl font-medium">How does the story go?</h2>
        <p className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted-foreground">
          Lay out the main progression as arcs: acts, chapters, whatever your game calls them. Then give each its cast
          and quests.
        </p>
        <Button className="mt-6" onClick={onCreate}>
          <PlusIcon />
          First arc
        </Button>
      </div>
    );
  }

  return (
    <div className="scroll-quiet h-full overflow-y-auto">
      <div className="mx-auto w-full max-w-5xl px-5 py-8 sm:px-10 sm:py-12">
        <h2 className="font-serif text-2xl font-medium tracking-tight">The main progression</h2>
        <ol className="mt-6 grid gap-2">
          {arcs.map((arc) => {
            const label = labels.get(arc.id);
            const arcQuests = quests.filter((quest) => quest.arcId === arc.id);
            return (
              <li key={arc.id}>
                <button
                  type="button"
                  onClick={() => onSelect(arc.id)}
                  className="grid w-full grid-cols-[4.5rem_1fr] gap-3 rounded-xl border bg-card p-4 text-left transition-colors hover:border-foreground/15"
                >
                  <span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                    <StatusDot status={arc.status} />
                    {label?.number !== null ? `Arc ${label?.number}` : "—"}
                  </span>
                  <span className="min-w-0">
                    <span className={cn("block font-medium", !arc.title.trim() && "italic opacity-70")}>{untitled(arc.title)}</span>
                    {arc.summary.trim() && (
                      <span className="mt-1 line-clamp-2 block text-sm leading-relaxed text-muted-foreground">{arc.summary}</span>
                    )}
                    <span className="mt-2 block text-xs text-muted-foreground/80">
                      {statusLabel(arc.status)} · {plural(roles.filter((role) => role.arcId === arc.id).length, "character")} ·{" "}
                      {plural(arcQuests.filter((quest) => quest.kind === "main").length, "main quest")},{" "}
                      {plural(arcQuests.filter((quest) => quest.kind === "side").length, "side quest")}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <h2 className="mt-14 font-serif text-2xl font-medium tracking-tight">Who&apos;s in which arc</h2>
        <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Click a cell to open that arc. Darker cells are bigger parts.
        </p>
        <div className="mt-6">
          {characters.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
              Add characters on the{" "}
              <Link href={charactersHref(gameId)} className="underline">
                Characters
              </Link>{" "}
              page to place them in arcs.
            </p>
          ) : (
            <CastGrid arcs={arcs} characters={characters} roles={roles} onCell={(arcId) => onSelect(arcId)} />
          )}
        </div>
      </div>
    </div>
  );
}
