"use client";

import { MessageSquareQuoteIcon, PlusIcon, XIcon } from "lucide-react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { SimpleSelect } from "@/components/app/simple-select";
import { Button } from "@/components/ui/button";
import { LIMITS, LINE_KINDS, untitled, type Arc, type QuestBrief, type VoiceLine } from "@/lib/model";

/** What a character says: key lines, catchphrases, barks and greetings, each optionally tied to an arc or quest. */
export function VoiceLinesEditor({
  lines,
  arcs,
  arcLabel,
  quests,
  onCreate,
  onUpdate,
  onDelete,
}: {
  lines: VoiceLine[];
  arcs: Arc[];
  arcLabel: (arcId: number) => string;
  quests: QuestBrief[];
  onCreate: () => void;
  onUpdate: (id: number, patch: Partial<VoiceLine>) => void;
  onDelete: (id: number) => void;
}) {
  const arcOptions = arcs.map((arc) => ({ value: arc.id, label: arcLabel(arc.id) }));
  const questOptions = quests.map((quest) => ({ value: quest.id, label: untitled(quest.title, "Untitled quest") }));

  return (
    <div className="grid gap-2.5">
      {lines.length === 0 && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <MessageSquareQuoteIcon className="size-4" />
          No lines yet: catchphrases, barks, the lines that matter.
        </p>
      )}
      {lines.map((line) => (
        <div key={line.id} className="group/card grid gap-2 rounded-xl border bg-card p-3">
          <div className="flex min-w-0 items-start gap-2">
            <span aria-hidden className="pt-1.5 font-serif text-2xl leading-none text-muted-foreground/50">
              “
            </span>
            <AutoTextarea
              aria-label="Line"
              value={line.text}
              placeholder="What they say…"
              onChange={(event) => onUpdate(line.id, { text: event.target.value })}
              className="min-w-0 flex-1 rounded-lg px-1.5 py-1 font-serif text-[15px] leading-relaxed italic hover:bg-muted/40 focus-within:bg-muted/60"
            />
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label="Delete line"
              className="text-muted-foreground opacity-60 group-hover/card:opacity-100"
              onClick={() => onDelete(line.id)}
            >
              <XIcon />
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2 pl-6">
            <SimpleSelect
              label="Kind of line"
              value={line.kind}
              options={LINE_KINDS}
              onChange={(kind) => kind && onUpdate(line.id, { kind })}
              className="w-32"
            />
            <input
              aria-label="When they say it"
              value={line.context}
              maxLength={LIMITS.name}
              placeholder="When: first meeting, low health…"
              onChange={(event) => onUpdate(line.id, { context: event.target.value })}
              className="h-7 min-w-40 flex-1 rounded-lg border border-input bg-transparent px-2.5 text-[0.8rem] outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
            />
            {arcOptions.length > 0 && (
              <SimpleSelect
                label="Arc"
                value={line.arcId}
                options={arcOptions}
                noneLabel="Any arc"
                onChange={(arcId) => onUpdate(line.id, { arcId })}
                className="w-40"
              />
            )}
            {questOptions.length > 0 && (
              <SimpleSelect
                label="Quest"
                value={line.questId}
                options={questOptions}
                noneLabel="No quest"
                onChange={(questId) => onUpdate(line.id, { questId })}
                className="w-44"
              />
            )}
          </div>
        </div>
      ))}
      <Button variant="ghost" size="sm" className="w-fit text-muted-foreground" onClick={onCreate}>
        <PlusIcon />
        Add a line
      </Button>
    </div>
  );
}
