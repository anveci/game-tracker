"use client";

import { useCallback, useSyncExternalStore } from "react";

const CHANGE_EVENT = "game-tracker:preference";

type StorageKind = "local" | "session";

function storage(kind: StorageKind): Storage {
  return kind === "session" ? window.sessionStorage : window.localStorage;
}

function read(kind: StorageKind, key: string): string | null {
  try {
    return storage(kind).getItem(key);
  } catch {
    return null;
  }
}

/** Writes a preference and tells every subscribed component (in this tab) about it. */
export function writePreference(key: string, value: string | null, kind: StorageKind = "local") {
  try {
    if (value === null) storage(kind).removeItem(key);
    else storage(kind).setItem(key, value);
  } catch {
    // Storage blocked (private mode): the value just won't persist.
  }
  window.dispatchEvent(new CustomEvent(CHANGE_EVENT, { detail: key }));
}

/**
 * A string value kept in localStorage (or sessionStorage) and shared live between components.
 * Server renders and the hydration render use the fallback, so hydration always matches.
 */
export function usePreference<T extends string>(
  key: string,
  fallback: T,
  allowed?: readonly T[],
  kind: StorageKind = "local",
): [T, (value: T | null) => void] {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const handle = (event: Event) => {
        const changedKey = event instanceof StorageEvent ? event.key : (event as CustomEvent<string>).detail;
        if (changedKey === key) onChange();
      };
      window.addEventListener("storage", handle);
      window.addEventListener(CHANGE_EVENT, handle);
      return () => {
        window.removeEventListener("storage", handle);
        window.removeEventListener(CHANGE_EVENT, handle);
      };
    },
    [key],
  );
  const raw = useSyncExternalStore(subscribe, () => read(kind, key), () => null);
  const value = raw !== null && (!allowed || (allowed as readonly string[]).includes(raw)) ? (raw as T) : fallback;

  const setValue = useCallback((next: T | null) => writePreference(key, next, kind), [key, kind]);
  return [value, setValue];
}

export function useBooleanPreference(key: string, fallback: boolean): [boolean, (value: boolean) => void] {
  const [value, setValue] = usePreference<"1" | "0">(key, fallback ? "1" : "0", ["1", "0"]);
  const setBoolean = useCallback((next: boolean) => setValue(next ? "1" : "0"), [setValue]);
  return [value === "1", setBoolean];
}

/** Lists whose selection is kept per tab. */
type SelectionScope = "character" | "arc" | "quest";

const selectionKey = (scope: SelectionScope, ownerId: number) => `game-tracker:selected-${scope}:${ownerId}`;

/**
 * The item selected in a list (a game's characters, arcs or quests), kept per tab in
 * sessionStorage. It's deliberately not in the URL: Next's router owns the URL and rewrites it when
 * a refresh lands, which would race with selection changes.
 */
export function useSelection(scope: SelectionScope, ownerId: number): [number | null, (id: number | null) => void] {
  const [raw, setRaw] = usePreference<string>(selectionKey(scope, ownerId), "", undefined, "session");
  const select = useCallback((id: number | null) => setRaw(id === null ? null : String(id)), [setRaw]);
  return [Number(raw) || null, select];
}

/** Pre-selects an item on another page, before navigating there. */
export function selectIn(scope: SelectionScope, ownerId: number, id: number) {
  writePreference(selectionKey(scope, ownerId), String(id), "session");
}

/** Hides everything but the page while writing. */
export function useFocusMode(): [boolean, (value: boolean) => void] {
  return useBooleanPreference("game-tracker:focus-mode", false);
}

const focusKey = (mapId: number) => `game-tracker:map-focus:${mapId}`;

/** Asks a map's editor to select and show one of its locations when it opens (a quest's place, say). */
export function focusLocationIn(mapId: number, locationId: string) {
  writePreference(focusKey(mapId), locationId, "session");
}

/**
 * A location another page asked this map's editor to show (see `focusLocationIn`), and a function to
 * clear the request once handled. Live, so an editor kept alive in the background picks it up too.
 */
export function useLocationFocus(mapId: number): [string | null, () => void] {
  const [raw, setRaw] = usePreference<string>(focusKey(mapId), "", undefined, "session");
  const clear = useCallback(() => setRaw(null), [setRaw]);
  return [raw || null, clear];
}
