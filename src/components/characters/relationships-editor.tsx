"use client";

import { ArrowLeftRightIcon, ArrowRightIcon, PlusIcon, XIcon } from "lucide-react";
import { useState } from "react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { SimpleSelect } from "@/components/app/simple-select";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { LIMITS, RELATIONSHIP_KINDS, type CharacterBrief, type Relationship, type RelationshipKind } from "@/lib/model";
import { cn } from "@/lib/utils";

import { CharacterAvatar } from "./character-avatar";

export const KIND_TONE: Record<RelationshipKind, string> = {
  ally: "text-sky-700 dark:text-sky-300",
  friend: "text-emerald-700 dark:text-emerald-300",
  family: "text-amber-700 dark:text-amber-300",
  romance: "text-rose-700 dark:text-rose-300",
  mentor: "text-violet-700 dark:text-violet-300",
  rival: "text-orange-700 dark:text-orange-300",
  enemy: "text-red-700 dark:text-red-300",
  other: "text-muted-foreground",
};

/**
 * A character's relationships: the ones they hold towards others, and the ones others hold towards
 * them (read from the other side, editable all the same).
 */
export function RelationshipsEditor({
  character,
  relationships,
  characters,
  onCreate,
  onUpdate,
  onDelete,
  onOpen,
}: {
  character: CharacterBrief;
  relationships: Relationship[];
  characters: CharacterBrief[];
  onCreate: (toId: number, kind: RelationshipKind) => Promise<void>;
  onUpdate: (id: number, patch: Partial<Relationship>) => void;
  onDelete: (id: number) => void;
  onOpen: (characterId: number) => void;
}) {
  const byId = new Map(characters.map((item) => [item.id, item]));
  const mine = relationships.filter((item) => item.fromId === character.id || item.toId === character.id);
  const linked = new Set(mine.filter((item) => item.fromId === character.id).map((item) => item.toId));
  const candidates = characters.filter((item) => item.id !== character.id && !linked.has(item.id));

  return (
    <div className="grid gap-2.5">
      {mine.length === 0 && (
        <p className="text-sm text-muted-foreground">No relationships yet. Add how they stand with someone else in the cast.</p>
      )}
      {mine.map((relationship) => {
        const outgoing = relationship.fromId === character.id;
        const other = byId.get(outgoing ? relationship.toId : relationship.fromId);
        if (!other) return null;
        return (
          <div key={relationship.id} className="group/card grid gap-2 rounded-xl border bg-card p-3">
            <div className="flex min-w-0 items-center gap-2">
              <button
                type="button"
                onClick={() => onOpen(other.id)}
                className="flex min-w-0 items-center gap-2 rounded-lg pr-1 text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <CharacterAvatar character={other} className="size-7 text-xs" />
                <span className="truncate text-sm font-medium">{other.name}</span>
              </button>
              <span
                className="text-muted-foreground"
                title={
                  relationship.mutual
                    ? "Both ways"
                    : outgoing
                      ? `How ${character.name} sees ${other.name}`
                      : `How ${other.name} sees ${character.name}`
                }
              >
                {relationship.mutual ? (
                  <ArrowLeftRightIcon className="size-3.5" />
                ) : (
                  <ArrowRightIcon className={cn("size-3.5", !outgoing && "rotate-180")} />
                )}
              </span>
              <SimpleSelect
                label="Kind of relationship"
                value={relationship.kind}
                options={RELATIONSHIP_KINDS}
                onChange={(kind) => kind && onUpdate(relationship.id, { kind })}
                className={cn("w-28", KIND_TONE[relationship.kind])}
              />
              <label className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={relationship.mutual}
                  onChange={(event) => onUpdate(relationship.id, { mutual: event.target.checked })}
                  className="accent-brand"
                />
                Both ways
              </label>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove relationship with ${other.name}`}
                className="text-muted-foreground opacity-60 group-hover/card:opacity-100"
                onClick={() => onDelete(relationship.id)}
              >
                <XIcon />
              </Button>
            </div>
            {!outgoing && !relationship.mutual && (
              <p className="text-xs text-muted-foreground">How {other.name} sees them.</p>
            )}
            <input
              aria-label="In a few words"
              value={relationship.label}
              maxLength={LIMITS.name}
              placeholder="In a few words: older sister, owes a life debt…"
              onChange={(event) => onUpdate(relationship.id, { label: event.target.value })}
              className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
            />
            <AutoTextarea
              aria-label="More about it"
              value={relationship.description}
              placeholder="History, tension, how it changes…"
              onChange={(event) => onUpdate(relationship.id, { description: event.target.value })}
              className="min-h-[2.5rem] rounded-lg border border-transparent px-2.5 py-1.5 text-sm leading-relaxed hover:border-input focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50"
            />
          </div>
        );
      })}
      <AddRelationship candidates={candidates} onCreate={onCreate} />
    </div>
  );
}

function AddRelationship({
  candidates,
  onCreate,
}: {
  candidates: CharacterBrief[];
  onCreate: (toId: number, kind: RelationshipKind) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<RelationshipKind>("ally");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="w-fit text-muted-foreground" disabled={candidates.length === 0}>
          <PlusIcon />
          Add a relationship
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-2">
        <div className="flex items-center gap-2 px-1 pb-2">
          <span className="text-xs text-muted-foreground">As</span>
          <SimpleSelect label="Kind" value={kind} options={RELATIONSHIP_KINDS} onChange={(value) => value && setKind(value)} className="w-32" />
        </div>
        <div className="scroll-quiet grid max-h-64 gap-0.5 overflow-y-auto">
          {candidates.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              onClick={() => {
                setOpen(false);
                void onCreate(candidate.id, kind);
              }}
              className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm hover:bg-accent"
            >
              <CharacterAvatar character={candidate} className="size-6 text-[11px]" />
              <span className="truncate">{candidate.name}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
