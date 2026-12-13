"use client";

import { useEffect, useSyncExternalStore } from "react";

type Subscribable<S> = { subscribe: (listener: () => void) => () => void; getSnapshot: () => S };

export function useStoreState<S>(store: Subscribable<S>): S {
  return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
}

/**
 * Saves before the tab closes or hides, and when the page is hidden or unmounted (Next keeps recent
 * pages around hidden, which runs this cleanup too).
 */
export function useSaveOnLeave(store: {
  hasUnsavedChanges: boolean;
  flushAll: (options?: { keepalive?: boolean }) => Promise<void>;
}) {
  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!store.hasUnsavedChanges) return;
      void store.flushAll({ keepalive: true });
      event.preventDefault();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") void store.flushAll({ keepalive: true });
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      void store.flushAll();
    };
  }, [store]);
}
