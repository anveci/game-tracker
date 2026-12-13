import { errorMessage } from "@/lib/api-client";

export type SaveStatus = "saved" | "pending" | "saving" | "error";

/** What a send reports back: saved, the record no longer exists, or it changed elsewhere (409). */
export type SendOutcome = "saved" | "gone" | "conflict";

type Options<P, K> = {
  /** Sends one record's edits. Throws on failure; the edits are then kept for a retry. */
  send: (id: K, patch: P, keepalive: boolean) => Promise<SendOutcome>;
  /** Called whenever the save status may have changed. */
  onChange: () => void;
  onError: (message: string) => void;
  /** Quiet time after the last edit before saving. */
  delay: number;
  /** Longest an edit waits while typing carries on without a pause. */
  maxWait?: number;
};

/**
 * Debounced saving per record. Edits merge into one pending patch per record; each record has at
 * most one request in flight, and whatever arrives meanwhile goes out when it returns. A conflict
 * pauses that record until `resume`, keeping its edits.
 */
export class Saver<P extends object, K extends string | number = number> {
  private pending = new Map<K, P>();
  private inflight = new Map<K, P>();
  private running = new Map<K, Promise<void>>();
  private failed = new Set<K>();
  private paused = new Set<K>();
  private timers = new Map<K, ReturnType<typeof setTimeout>>();
  /** When the oldest unsent edit of each record was made, for `maxWait`. */
  private since = new Map<K, number>();

  constructor(private options: Options<P, K>) {}

  status(): SaveStatus {
    if (this.failed.size > 0) return "error";
    if (this.inflight.size > 0) return "saving";
    if (this.pending.size > 0) return "pending";
    return "saved";
  }

  get hasUnsaved(): boolean {
    return this.pending.size > 0 || this.inflight.size > 0;
  }

  /** Edits not yet confirmed by the server for a record, newest last. */
  unconfirmed(id: K): P | undefined {
    const inflight = this.inflight.get(id);
    const pending = this.pending.get(id);
    return inflight || pending ? ({ ...inflight, ...pending } as P) : undefined;
  }

  /** Edits made since the request in flight (if any) was sent. */
  pendingOf(id: K): P | undefined {
    return this.pending.get(id);
  }

  isBusy(id: K): boolean {
    return this.pending.has(id) || this.inflight.has(id);
  }

  queue(id: K, patch: P) {
    this.pending.set(id, { ...this.pending.get(id), ...patch } as P);
    this.failed.delete(id);
    if (!this.since.has(id)) this.since.set(id, Date.now());
    if (!this.paused.has(id)) this.schedule(id);
    this.options.onChange();
  }

  private schedule(id: K, delay?: number) {
    clearTimeout(this.timers.get(id));
    const waited = Date.now() - (this.since.get(id) ?? Date.now());
    const wait = delay ?? Math.max(0, Math.min(this.options.delay, (this.options.maxWait ?? Infinity) - waited));
    this.timers.set(
      id,
      setTimeout(() => void this.flush(id), wait),
    );
  }

  private cancelTimer(id: K) {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }

  /** Sends a record's pending edits now. */
  flush(id: K, options: { keepalive?: boolean } = {}): Promise<void> {
    this.cancelTimer(id);
    const running = this.running.get(id);
    if (running) return running; // it sends whatever is pending when it finishes
    const patch = this.pending.get(id);
    if (!patch || this.paused.has(id)) return Promise.resolve();

    this.pending.delete(id);
    this.since.delete(id);
    this.inflight.set(id, patch);
    const request = this.run(id, patch, options.keepalive ?? false).finally(() => {
      this.running.delete(id);
      if (this.pending.has(id) && !this.failed.has(id) && !this.paused.has(id)) this.schedule(id, 0);
      this.options.onChange();
    });
    this.running.set(id, request);
    this.options.onChange();
    return request;
  }

  private async run(id: K, patch: P, keepalive: boolean): Promise<void> {
    try {
      const outcome = await this.options.send(id, patch, keepalive);
      this.inflight.delete(id);
      if (outcome === "gone") {
        this.pending.delete(id);
        this.since.delete(id);
      } else if (outcome === "conflict") {
        // Keep the edits (under anything newer) until the conflict is settled.
        this.pending.set(id, { ...patch, ...this.pending.get(id) } as P);
        this.paused.add(id);
      }
      this.failed.delete(id);
    } catch (error) {
      this.inflight.delete(id);
      this.pending.set(id, { ...patch, ...this.pending.get(id) } as P);
      this.failed.add(id);
      this.options.onError(`Couldn't save your changes. ${errorMessage(error)}`);
    }
  }

  /** Waits until a record has nothing pending or in flight. */
  async settle(id: K): Promise<void> {
    for (let attempt = 0; attempt < 10; attempt++) {
      const running = this.running.get(id);
      if (running) {
        await running;
        continue;
      }
      if (this.pending.has(id) && !this.failed.has(id) && !this.paused.has(id)) {
        await this.flush(id);
        continue;
      }
      return;
    }
  }

  async flushAll(options: { keepalive?: boolean } = {}): Promise<void> {
    await Promise.all([...this.pending.keys()].map((id) => this.flush(id, options)));
  }

  retry() {
    for (const id of [...this.failed]) {
      this.failed.delete(id);
      void this.flush(id);
    }
    this.options.onChange();
  }

  /** Lets a paused record save again. */
  resume(id: K) {
    this.paused.delete(id);
    if (this.pending.has(id)) void this.flush(id);
    this.options.onChange();
  }

  /** Forgets a record's unsent edits (it was deleted, or its edits were discarded). */
  discard(id: K) {
    this.cancelTimer(id);
    this.pending.delete(id);
    this.since.delete(id);
    this.failed.delete(id);
    this.options.onChange();
  }

  /** Resolves once any request for the record has finished. */
  async idle(id: K): Promise<void> {
    await this.running.get(id);
  }
}
