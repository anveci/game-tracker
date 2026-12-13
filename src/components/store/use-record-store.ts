"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useGameLive } from "@/components/live/game-live";

import { RecordStore } from "./record-store";
import { useSaveOnLeave, useStoreState } from "./use-store";

type Options<T> = ConstructorParameters<typeof RecordStore<T & { updatedAt: string }>>[1] & {
  /** What the others are told changed, for their refresh. */
  topic: string;
};

/**
 * A RecordStore wired into the page: server snapshots are merged in as they arrive (after
 * `router.refresh()`, including the ones other people's saves trigger), edits save on leaving, and
 * every confirmed save or structural change is announced on the game's live channel.
 */
export function useRecordStore<T extends { updatedAt: string }>(serverItems: T[], options: Options<T>) {
  const router = useRouter();
  const { announce } = useGameLive();
  const [store] = useState(
    () =>
      new RecordStore<T>(serverItems, {
        ...options,
        onSaved: (item, patch) => {
          options.onSaved?.(item, patch);
          announce(options.topic);
        },
      }),
  );

  useEffect(() => {
    store.setHandlers({
      refresh: () => {
        announce(options.topic);
        router.refresh();
      },
      error: (message) => toast.error(message, { id: "save-error" }),
    });
  }, [store, router, announce, options.topic]);

  useEffect(() => {
    store.reconcile(serverItems);
  }, [store, serverItems]);

  useSaveOnLeave(store);
  const state = useStoreState(store);
  return [store, state] as const;
}
