"use client";

import { ArrowLeftIcon, EllipsisIcon, ImageOffIcon, PlusIcon, ScrollTextIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { ChipInput } from "@/components/app/chip-input";
import { FieldLabel } from "@/components/app/fields";
import { RelativeTime } from "@/components/app/relative-time";
import { SaveIndicator } from "@/components/app/save-indicator";
import { SelectLink } from "@/components/app/select-link";
import { SimpleSelect } from "@/components/app/simple-select";
import type { SaveStatus } from "@/components/store/saver";
import { ArcRoleCard, INVOLVEMENT_TONE } from "@/components/story/arc-role-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePreference } from "@/hooks/use-preference";
import {
  CHARACTER_SECTIONS,
  LIMITS,
  QUEST_STATUSES,
  ROLES,
  STATUS_SUGGESTIONS,
  arcLabels,
  untitled,
  type Arc,
  type ArcRole,
  type Character,
  type CharacterBrief,
  type CharacterFields,
  type QuestBrief,
  type Relationship,
  type RelationshipKind,
  type VoiceLine,
} from "@/lib/model";
import { questsHref, storyHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { DetailsEditor } from "./details-editor";
import { EquipmentEditor, SkillsEditor, StatsEditor } from "./game-editors";
import { PointsEditor } from "./points-editor";
import { PortraitPicker } from "./portrait-picker";
import { RelationshipsEditor } from "./relationships-editor";
import { VoiceLinesEditor } from "./voice-lines-editor";

const TABS = ["profile", "game", "story", "relationships", "lines"] as const;
type Tab = (typeof TABS)[number];

export type SheetProps = {
  character: Character;
  gameId: number;
  arcs: Arc[];
  characters: CharacterBrief[];
  quests: QuestBrief[];
  roles: ArcRole[];
  relationships: Relationship[];
  lines: VoiceLine[];
  status: SaveStatus;
  autoFocusName: boolean;
  onChange: (patch: Partial<CharacterFields>) => void;
  onReplace: (character: Character) => void;
  onRemovePortrait: () => void;
  onRetry: () => void;
  onDelete: () => void;
  onBack: () => void;
  onSelect: (id: number) => void;
  roleActions: {
    add: (arcId: number, characterId: number) => void;
    update: (arcId: number, characterId: number, patch: Partial<ArcRole>) => void;
    remove: (arcId: number, characterId: number) => void;
  };
  relationshipActions: {
    create: (toId: number, kind: RelationshipKind) => Promise<void>;
    update: (id: number, patch: Partial<Relationship>) => void;
    remove: (id: number) => void;
  };
  lineActions: {
    create: () => void;
    update: (id: number, patch: Partial<VoiceLine>) => void;
    remove: (id: number) => void;
  };
};

export function CharacterSheet(props: SheetProps) {
  const { character, onChange } = props;
  const [tab, setTab] = usePreference<Tab>("game-tracker:character-tab", "profile", TABS, "session");
  const labels = arcLabels(props.arcs);
  const myRoles = props.roles.filter((role) => role.characterId === character.id);
  const myLines = props.lines.filter((line) => line.characterId === character.id);
  const myRelationships = props.relationships.filter((item) => item.fromId === character.id || item.toId === character.id);
  const counts: Partial<Record<Tab, number>> = {
    story: myRoles.length,
    relationships: myRelationships.length,
    lines: myLines.length,
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center gap-2 border-b px-2 sm:px-4">
        <Button variant="ghost" size="icon-sm" className="lg:hidden" aria-label="Back to characters" onClick={props.onBack}>
          <ArrowLeftIcon />
        </Button>
        <span className="truncate text-xs text-muted-foreground">
          Edited <RelativeTime date={character.updatedAt} />
          {character.updatedBy && <> by {character.updatedBy}</>}
        </span>
        <div className="ml-auto flex items-center gap-1">
          <SaveIndicator status={props.status} onRetry={props.onRetry} />
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Character actions">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem disabled={character.portraitVersion === 0} onSelect={props.onRemovePortrait}>
                <ImageOffIcon />
                Remove portrait
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={props.onDelete}>
                <Trash2Icon />
                Delete character
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto w-full max-w-3xl px-5 pt-8 pb-28 sm:px-10 sm:pt-10">
          <header className="flex items-start gap-5">
            <PortraitPicker character={character} onChanged={props.onReplace} />
            <div className="min-w-0 flex-1 pt-1">
              <NameInput value={character.name} autoFocus={props.autoFocusName} onChange={(name) => onChange({ name })} />
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <SimpleSelect
                  label="Role"
                  value={character.role}
                  options={ROLES}
                  onChange={(role) => role && onChange({ role })}
                  className="w-36"
                />
                <input
                  aria-label="Status"
                  list="character-status-suggestions"
                  value={character.status}
                  maxLength={LIMITS.name}
                  placeholder="Status, e.g. Alive"
                  onChange={(event) => onChange({ status: event.target.value })}
                  className="h-7 w-40 rounded-lg border border-input bg-transparent px-2.5 text-[0.8rem] outline-none transition-colors placeholder:text-muted-foreground focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
                />
                <datalist id="character-status-suggestions">
                  {STATUS_SUGGESTIONS.map((status) => (
                    <option key={status} value={status} />
                  ))}
                </datalist>
                <label className="flex items-center gap-2 pl-1 text-[0.8rem] text-muted-foreground">
                  <Switch
                    size="sm"
                    checked={character.playable}
                    onCheckedChange={(playable) => onChange({ playable })}
                    aria-label="Playable"
                  />
                  Playable
                </label>
              </div>
            </div>
          </header>

          <Tabs value={tab} onValueChange={(value) => setTab(value as Tab)} className="mt-8">
            <TabsList className="w-full justify-start overflow-x-auto">
              {TABS.map((value) => (
                <TabsTrigger key={value} value={value} className="flex-none capitalize">
                  {value}
                  {counts[value] ? <span className="text-xs text-muted-foreground tabular-nums">{counts[value]}</span> : null}
                </TabsTrigger>
              ))}
            </TabsList>

            <TabsContent value="profile" className="mt-6 grid gap-9">
              <ProfileTab {...props} labels={labels} />
            </TabsContent>
            <TabsContent value="game" className="mt-6 grid gap-9">
              <GameTab {...props} />
            </TabsContent>
            <TabsContent value="story" className="mt-6 grid gap-6">
              <StoryTab {...props} labels={labels} roles={myRoles} />
            </TabsContent>
            <TabsContent value="relationships" className="mt-6">
              <RelationshipsEditor
                character={character}
                relationships={myRelationships}
                characters={props.characters}
                onCreate={props.relationshipActions.create}
                onUpdate={props.relationshipActions.update}
                onDelete={props.relationshipActions.remove}
                onOpen={props.onSelect}
              />
            </TabsContent>
            <TabsContent value="lines" className="mt-6">
              <VoiceLinesEditor
                lines={myLines}
                arcs={props.arcs}
                arcLabel={(arcId) => labels.get(arcId)?.full ?? "Arc"}
                quests={props.quests}
                onCreate={props.lineActions.create}
                onUpdate={props.lineActions.update}
                onDelete={props.lineActions.remove}
              />
            </TabsContent>
          </Tabs>
        </div>
      </div>
    </div>
  );
}

/**
 * The name, typed freely: what's typed stays as typed while the field has focus (the server trims
 * names), and an emptied name isn't saved; the last one comes back on blur.
 */
function NameInput({ value, autoFocus, onChange }: { value: string; autoFocus: boolean; onChange: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      autoFocus={autoFocus}
      aria-label="Name"
      value={draft ?? value}
      maxLength={LIMITS.name}
      placeholder="Name"
      onChange={(event) => {
        setDraft(event.target.value);
        if (event.target.value.trim()) onChange(event.target.value);
      }}
      onBlur={() => setDraft(null)}
      className="w-full bg-transparent font-serif text-[1.9rem] leading-tight font-medium tracking-tight outline-none placeholder:text-muted-foreground/40 sm:text-[2.25rem]"
    />
  );
}

const areaClass =
  "min-h-[4.5rem] rounded-lg border border-input px-3.5 py-2.5 text-[15px] leading-relaxed transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30";

function ProfileTab({ character, onChange, arcs, labels }: SheetProps & { labels: ReturnType<typeof arcLabels> }) {
  return (
    <>
      <div className="grid gap-2">
        <FieldLabel htmlFor="character-aliases" label="Also called" help="Other names, titles and nicknames." />
        <ChipInput
          id="character-aliases"
          value={character.aliases}
          onChange={(aliases) => onChange({ aliases: aliases.slice(0, LIMITS.aliases) })}
          placeholder="Type a name and press Enter"
        />
      </div>

      <div className="grid gap-2">
        <FieldLabel
          htmlFor="character-last-event"
          label="Last event"
          help="The latest thing that happened to them, so everyone knows where the story left them."
        />
        <AutoTextarea
          id="character-last-event"
          value={character.lastEvent}
          placeholder="Where the story left them: escaped the tower with the map, wounded in the left arm…"
          onChange={(event) => onChange({ lastEvent: event.target.value })}
          className="min-h-[3rem] rounded-lg border border-input px-3.5 py-2.5 text-[15px] leading-relaxed transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30"
        />
        {arcs.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>Happened in</span>
            <SimpleSelect
              label="Arc of the last event"
              value={character.lastEventArcId}
              options={arcs.map((arc) => ({ value: arc.id, label: labels.get(arc.id)?.full ?? "Arc" }))}
              noneLabel="No particular arc"
              onChange={(lastEventArcId) => onChange({ lastEventArcId })}
              className="max-w-72"
            />
          </div>
        )}
      </div>

      {CHARACTER_SECTIONS.map((section) => (
        <div key={section.field} className="grid gap-2">
          <FieldLabel htmlFor={`character-${section.field}`} label={section.label} />
          <AutoTextarea
            id={`character-${section.field}`}
            value={character[section.field]}
            placeholder={section.placeholder}
            onChange={(event) => onChange({ [section.field]: event.target.value })}
            className={areaClass}
          />
        </div>
      ))}

      <div className="grid gap-2">
        <FieldLabel label="Details" help="Short facts with your own labels: age, eye colour, allegiance, anything." />
        <DetailsEditor value={character.details} onChange={(details) => onChange({ details })} />
      </div>

      <div className="grid gap-2">
        <FieldLabel label="Bullet points" help="Anything worth remembering, one point each. Enter starts the next." />
        <PointsEditor value={character.points} onChange={(points) => onChange({ points })} />
      </div>
    </>
  );
}

function GameTab({ character, onChange, quests, gameId }: SheetProps) {
  const given = quests.filter((quest) => quest.giverId === character.id);
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-[1fr_7rem_1fr]">
        <div className="grid gap-2">
          <FieldLabel htmlFor="character-class" label="Class" />
          <input
            id="character-class"
            value={character.gameClass}
            maxLength={LIMITS.name}
            placeholder="Ranger, Paladin, Merchant…"
            onChange={(event) => onChange({ gameClass: event.target.value })}
            className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
          />
        </div>
        <div className="grid gap-2">
          <FieldLabel htmlFor="character-level" label="Level" />
          <LevelInput value={character.level} onChange={(level) => onChange({ level })} />
        </div>
        <div className="grid gap-2">
          <FieldLabel htmlFor="character-faction" label="Faction" />
          <input
            id="character-faction"
            value={character.faction}
            maxLength={LIMITS.name}
            placeholder="Who they fight for"
            onChange={(event) => onChange({ faction: event.target.value })}
            className="h-9 rounded-lg border border-input bg-transparent px-3 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
          />
        </div>
      </div>

      <div className="grid gap-2">
        <FieldLabel label="Stats" help="Any stat the game uses. Give a maximum to see a bar." />
        <StatsEditor value={character.stats} onChange={(stats) => onChange({ stats })} />
      </div>

      <div className="grid gap-2">
        <FieldLabel label="Skills" />
        <SkillsEditor value={character.skills} onChange={(skills) => onChange({ skills })} />
      </div>

      <div className="grid gap-2">
        <FieldLabel label="Equipment" />
        <EquipmentEditor value={character.equipment} onChange={(equipment) => onChange({ equipment })} />
      </div>

      {given.length > 0 && (
        <div className="grid gap-2">
          <FieldLabel label="Quests they give" />
          <ul className="grid gap-1">
            {given.map((quest) => (
              <li key={quest.id}>
                <SelectLink
                  href={questsHref(gameId)}
                  scope="quest"
                  gameId={gameId}
                  id={quest.id}
                  className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/60"
                >
                  <ScrollTextIcon className="size-4 text-muted-foreground" />
                  <span className="truncate">{untitled(quest.title, "Untitled quest")}</span>
                  <span className="ml-auto text-xs text-muted-foreground">
                    {quest.kind === "main" ? "Main" : "Side"} · {QUEST_STATUSES.find((status) => status.value === quest.status)?.label}
                  </span>
                </SelectLink>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** A whole number or empty; what's typed stays as typed until it parses. */
function LevelInput({ value, onChange }: { value: number | null; onChange: (level: number | null) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      id="character-level"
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

/** Their journey through the main progression: their part in every arc, in story order. */
function StoryTab({
  character,
  arcs,
  roles,
  labels,
  roleActions,
  gameId,
}: SheetProps & { labels: ReturnType<typeof arcLabels> }) {
  if (arcs.length === 0) {
    return (
      <p className="text-sm leading-relaxed text-muted-foreground">
        The game has no arcs yet. Add them on the{" "}
        <Link href={storyHref(gameId)} className="text-foreground underline underline-offset-2">
          Story
        </Link>{" "}
        page, then write {character.name.trim() || "their"}&apos;s part in each one here.
      </p>
    );
  }
  const byArc = new Map(roles.map((role) => [role.arcId, role]));
  return (
    <>
      <p className="text-sm leading-relaxed text-muted-foreground">
        Their part in each arc of the main progression, in story order. In {roles.length} of {arcs.length}.
      </p>
      <ol className="relative grid gap-3 before:absolute before:top-3 before:bottom-3 before:left-[0.6875rem] before:w-px before:bg-border">
        {arcs.map((arc) => {
          const role = byArc.get(arc.id);
          const label = labels.get(arc.id);
          return (
            <li key={arc.id} className="relative grid grid-cols-[1.5rem_1fr] gap-3">
              <span
                aria-hidden
                className={cn(
                  "z-10 mt-3.5 size-[0.875rem] justify-self-center rounded-full border-2 border-background",
                  role ? INVOLVEMENT_TONE[role.involvement] : "bg-muted ring-1 ring-border",
                )}
              />
              {role ? (
                <ArcRoleCard
                  role={role}
                  heading={
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{label?.full}</div>
                    </div>
                  }
                  onChange={(patch) => roleActions.update(arc.id, character.id, patch)}
                  onRemove={() => roleActions.remove(arc.id, character.id)}
                />
              ) : (
                <div className="flex min-h-11 items-center gap-2 rounded-xl border border-dashed px-3.5 py-2">
                  <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{label?.full}</span>
                  <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => roleActions.add(arc.id, character.id)}>
                    <PlusIcon />
                    In this arc
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
