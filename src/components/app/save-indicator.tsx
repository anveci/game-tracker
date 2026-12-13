"use client";

import { CheckIcon, CircleAlertIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";

export type SaveState = "saved" | "pending" | "saving" | "error";

/** "Saved" / "Unsaved" / "Saving" in an editor's toolbar, or a retry button after a failed save. */
export function SaveIndicator({ status, onRetry }: { status: SaveState; onRetry: () => void }) {
  if (status === "error") {
    return (
      <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={onRetry}>
        <CircleAlertIcon />
        Not saved · Retry
      </Button>
    );
  }
  return (
    <span className="flex items-center gap-1.5 px-2 text-xs text-muted-foreground" aria-live="polite">
      {status === "saved" && (
        <>
          <CheckIcon className="size-3.5" />
          Saved
        </>
      )}
      {status === "pending" && (
        <>
          <span className="size-1.5 rounded-full bg-brand" />
          Unsaved
        </>
      )}
      {status === "saving" && (
        <>
          <Spinner className="size-3" />
          Saving
        </>
      )}
    </span>
  );
}
