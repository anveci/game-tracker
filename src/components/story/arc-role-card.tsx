"use client";

import { XIcon } from "lucide-react";

import { AutoTextarea } from "@/components/app/auto-textarea";
import { SimpleSelect } from "@/components/app/simple-select";
import { Button } from "@/components/ui/button";
import { INVOLVEMENTS, LIMITS, type ArcRole } from "@/lib/model";
import { cn } from "@/lib/utils";

export const roleKey = (arcId: number, characterId: number) => `${arcId}:${characterId}`;
export const keyOfRole = (role: Pick<ArcRole, "arcId" | "characterId">) => roleKey(role.arcId, role.characterId);
export const roleUrl = (key: string | number) => {
  const [arcId, characterId] = String(key).split(":");
  return `/api/arcs/${arcId}/roles/${characterId}`;
};

/** How much an involvement shows in grids: major darkest, mentioned faintest. */
export const INVOLVEMENT_TONE: Record<ArcRole["involvement"], string> = {
  major: "bg-brand text-white",
  supporting: "bg-brand/55 text-white",
  cameo: "bg-brand/25 text-foreground",
  mentioned: "bg-brand/10 text-muted-foreground ring-1 ring-inset ring-brand/25",
};

/**
 * A character's part in one arc: their role in a few words, how involved they are, what they do
 * and where the arc leaves them. `heading` names the arc (on a character's sheet) or the character
 * (on an arc).
 */
export function ArcRoleCard({
  role,
  heading,
  onChange,
  onRemove,
  className,
}: {
  role: ArcRole;
  heading: React.ReactNode;
  onChange: (patch: Partial<ArcRole>) => void;
  onRemove: () => void;
  className?: string;
}) {
  return (
    <div className={cn("group/card grid gap-2.5 rounded-xl border bg-card p-3.5", className)}>
      <div className="flex min-w-0 items-center gap-2">
        <div className="min-w-0 flex-1">{heading}</div>
        <SimpleSelect
          label="Involvement"
          value={role.involvement}
          options={INVOLVEMENTS}
          onChange={(involvement) => involvement && onChange({ involvement })}
          className="w-32"
        />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Take out of this arc"
          title="Take out of this arc"
          className="text-muted-foreground opacity-60 group-hover/card:opacity-100"
          onClick={onRemove}
        >
          <XIcon />
        </Button>
      </div>
      <input
        aria-label="Role in this arc"
        value={role.role}
        maxLength={LIMITS.name}
        placeholder="Role in this arc: mentor, hidden traitor, rival…"
        onChange={(event) => onChange({ role: event.target.value })}
        className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm font-medium outline-none transition-colors focus:border-ring focus:ring-3 focus:ring-ring/50 dark:bg-input/30"
      />
      <AutoTextarea
        aria-label="What they do in this arc"
        value={role.summary}
        placeholder="What they do in this arc…"
        onChange={(event) => onChange({ summary: event.target.value })}
        className="min-h-[3.5rem] rounded-lg border border-input px-2.5 py-2 text-sm leading-relaxed transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 dark:bg-input/30"
      />
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-xs text-muted-foreground">Ends</span>
        <input
          aria-label="Where the arc leaves them"
          value={role.outcome}
          maxLength={LIMITS.shortText}
          placeholder="Where the arc leaves them: captured, joins the party…"
          onChange={(event) => onChange({ outcome: event.target.value })}
          className="h-8 min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 text-sm outline-none hover:border-input focus:border-ring focus:ring-3 focus:ring-ring/50"
        />
      </div>
    </div>
  );
}
