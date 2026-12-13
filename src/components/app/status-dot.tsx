import { ARC_STATUSES, QUEST_STATUSES, type ArcStatus, type QuestStatus } from "@/lib/model";
import { cn } from "@/lib/utils";

const DOT: Record<ArcStatus | QuestStatus, string> = {
  idea: "border border-muted-foreground/60 bg-transparent",
  outlined: "bg-drafting",
  designed: "bg-drafting",
  written: "bg-revising",
  done: "bg-done",
  implemented: "bg-done",
  cut: "border border-dashed border-muted-foreground/50 bg-transparent",
};

const LABELS = new Map<string, string>([...ARC_STATUSES, ...QUEST_STATUSES].map((item) => [item.value, item.label]));

export const statusLabel = (status: ArcStatus | QuestStatus) => LABELS.get(status) ?? status;

/** An arc's or quest's status as a small dot: hollow while it's only an idea. */
export function StatusDot({ status, className }: { status: ArcStatus | QuestStatus; className?: string }) {
  return (
    <span
      role="img"
      aria-label={statusLabel(status)}
      title={statusLabel(status)}
      className={cn("inline-block size-2 shrink-0 rounded-full", DOT[status], className)}
    />
  );
}
