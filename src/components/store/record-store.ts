import { ApiError, api, errorMessage } from "@/lib/api-client";

import { Saver, type SaveStatus, type SendOutcome } from "./saver";

type Item = { updatedAt: string };

type Key = string | number;

export type StoreHandlers = {
  /** Re-fetch server components after a change that alters counts elsewhere (sidebar, overview). */
  refresh: () => void;
  error: (message: string) => void;
};

export type RecordState<T> = { items: T[]; status: SaveStatus };

function pick<T>(source: T, keys: string[]): Partial<T> {
  const record = source as unknown as Record<string, unknown>;
  return Object.fromEntries(keys.map((key) => [key, record[key]])) as Partial<T>;
}

/**
 * Client-side state for a list of records (a game's characters, arcs, quests…). Records are told
 * apart by `key` (their `id` unless given), so rows keyed by two ids (a character's role in an arc)
 * work too.
 *
 * Edits apply locally at once and are saved per record after a short pause. Server snapshots
 * (from `router.refresh()` or navigating back) are merged under any edits that haven't been
 * confirmed yet, so a refresh never clobbers what the writer just typed.
 */
export class RecordStore<T extends Item> {
  private keyOf: (item: T) => Key;
  private items: T[];
  private state: RecordState<T>;
  private listeners = new Set<() => void>();
  private saver: Saver<Partial<T>, Key>;
  /** Created here but not yet seen in a server snapshot. */
  private created = new Set<Key>();
  /** Removed here; ignored if a stale snapshot still contains them. */
  private removed = new Set<Key>();
  private lastServer: T[];
  private handlers: StoreHandlers = { refresh: () => {}, error: () => {} };

  constructor(
    serverItems: T[],
    private options: {
      url: (key: Key) => string;
      label: string;
      /** Tells records apart. Defaults to their numeric `id`. */
      key?: (item: T) => Key;
      /** Called after each confirmed save, with the fields that were sent. */
      onSaved?: (item: T, patch: Partial<T>) => void;
    },
  ) {
    this.keyOf = options.key ?? ((item) => (item as unknown as { id: number }).id);
    this.items = serverItems;
    this.lastServer = serverItems;
    this.state = { items: serverItems, status: "saved" };
    this.saver = new Saver<Partial<T>, Key>({
      send: (id, patch, keepalive) => this.send(id, patch, keepalive),
      onChange: () => this.emit(),
      onError: (message) => this.handlers.error(message),
      delay: 700,
      maxWait: 5000,
    });
  }

  setHandlers(handlers: StoreHandlers) {
    this.handlers = handlers;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.state;

  private emit() {
    this.state = { items: this.items, status: this.saver.status() };
    for (const listener of this.listeners) listener();
  }

  get hasUnsavedChanges(): boolean {
    return this.saver.hasUnsaved;
  }

  find(id: Key): T | undefined {
    return this.items.find((item) => this.keyOf(item) === id);
  }

  private overlay(item: T): T {
    const unconfirmed = this.saver.unconfirmed(this.keyOf(item));
    return unconfirmed ? { ...item, ...unconfirmed } : item;
  }

  /** Takes a fresh server snapshot, keeping local edits and changes the server hasn't confirmed yet. */
  reconcile(server: T[]) {
    if (server === this.lastServer) return;
    this.lastServer = server;
    const serverIds = new Set(server.map((item) => this.keyOf(item)));
    for (const id of this.created) if (serverIds.has(id)) this.created.delete(id);
    for (const id of this.removed) if (!serverIds.has(id)) this.removed.delete(id);

    const local = new Map(this.items.map((item) => [this.keyOf(item), item]));
    this.items = [
      ...this.items.filter((item) => this.created.has(this.keyOf(item))),
      ...server
        .filter((item) => !this.removed.has(this.keyOf(item)))
        .map((item) => {
          // A snapshot rendered before one of our saves landed is older than what we already hold.
          const mine = local.get(this.keyOf(item));
          return this.overlay(mine && mine.updatedAt > item.updatedAt ? mine : item);
        }),
    ];
    this.emit();
  }

  update(id: Key, patch: Partial<T>) {
    if (!this.find(id)) return;
    this.items = this.items.map((item) => (this.keyOf(item) === id ? { ...item, ...patch } : item));
    this.saver.queue(id, patch);
  }

  private async send(id: Key, patch: Partial<T>, keepalive: boolean): Promise<SendOutcome> {
    try {
      const saved = await api<T>(this.options.url(id), { method: "PATCH", body: patch, keepalive });
      // Take the server's normalised values for the fields we sent, then re-apply newer edits.
      const confirmed = { ...pick(saved, Object.keys(patch)), updatedAt: saved.updatedAt };
      this.items = this.items.map((item) =>
        this.keyOf(item) === id ? { ...item, ...confirmed, ...this.saver.pendingOf(id) } : item,
      );
      this.options.onSaved?.(saved, patch);
      return "saved";
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) {
        this.items = this.items.filter((item) => this.keyOf(item) !== id);
        this.handlers.error(`That ${this.options.label} was deleted elsewhere, so its latest edits couldn't be saved.`);
        return "gone";
      }
      throw error;
    }
  }

  flush(id: Key) {
    return this.saver.flush(id);
  }

  flushAll(options: { keepalive?: boolean } = {}) {
    return this.saver.flushAll(options);
  }

  settle(id: Key) {
    return this.saver.settle(id);
  }

  retry() {
    this.saver.retry();
  }

  /** Adds a record the server just created. */
  add(item: T) {
    const key = this.keyOf(item);
    this.created.add(key);
    this.items = [item, ...this.items.filter((existing) => this.keyOf(existing) !== key)];
    this.emit();
    this.handlers.refresh();
  }

  /** Takes a newer copy of a record from the server (after an upload, say), keeping unsaved edits on top. */
  replace(item: T) {
    const key = this.keyOf(item);
    this.items = this.items.map((existing) => (this.keyOf(existing) === key ? this.overlay(item) : existing));
    this.emit();
  }

  /**
   * Removes a record at once, then runs `request` (the DELETE) once any save in flight has finished.
   * Resolves to the response and the edits that hadn't been saved, or null if it failed.
   */
  async remove<R>(id: Key, request: () => Promise<R>): Promise<{ result: R; unsaved: Partial<T> } | null> {
    const item = this.find(id);
    if (!item) return null;
    const unsaved = this.saver.unconfirmed(id) ?? {};
    this.saver.discard(id);
    this.removed.add(id);
    this.items = this.items.filter((existing) => this.keyOf(existing) !== id);
    this.emit();

    await this.saver.idle(id); // never race a delete against a save of the same record
    try {
      const result = await request();
      this.handlers.refresh();
      return { result, unsaved };
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) return null;
      this.removed.delete(id);
      this.items = [...this.items, item];
      this.emit();
      this.handlers.error(`Couldn't delete the ${this.options.label}. ${errorMessage(error)}`);
      return null;
    }
  }
}
