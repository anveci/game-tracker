import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { Awareness, applyAwarenessUpdate, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";

import type { SaveState } from "@/components/app/save-indicator";
import { fromBase64, toBase64 } from "@/lib/base64";

/*
 * Live editing for one doc over the private Realtime channel `doc:<id>`, Yjs style:
 *
 *   broadcast "update"     a Yjs update someone made (merged over ~50ms); applying it in any order converges
 *   broadcast "sync"       someone joined, with their state vector; everyone answers with an "update"
 *                          holding what they lack
 *   broadcast "awareness"  cursors and selections (y-protocols awareness), renewed by Awareness itself
 *   broadcast "refetch"    an update too big for a message was just saved: fetch the saved doc
 *
 * Local updates also go to the server (debounced), which merges them into the saved doc. Joining fetches
 * the saved doc too, so anything saved between the page loading and joining isn't missed.
 */

export type DocChannelStatus = "connecting" | "live" | "offline";

const BROADCAST_MS = 50;
const SAVE_MS = 800;
const SAVE_MAX_MS = 4_000;
/** Realtime messages are capped (256 KB on the free plan); base64 grows bytes by a third. */
const MESSAGE_BYTES = 150_000;
/** Browsers cap keepalive bodies at 64 KB. */
const KEEPALIVE_BYTES = 60_000;

export class DocSync {
  private channel: RealtimeChannel | null = null;
  private toBroadcast: Uint8Array[] = [];
  private toSave: Uint8Array[] = [];
  private broadcastTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private saveSince = 0;
  private saving: Promise<void> | null = null;
  /** An update was too large to broadcast; tell the others to refetch once it's saved. */
  private refetchAfterSave = false;
  private failed = false;
  private stopped = false;

  constructor(
    private docId: number,
    private doc: Y.Doc,
    private awareness: Awareness,
    private supabase: SupabaseClient,
    private events: {
      onStatus: (status: DocChannelStatus) => void;
      onSave: (state: SaveState) => void;
      onError: (message: string) => void;
    },
  ) {}

  async start() {
    this.doc.on("update", this.onDocUpdate);
    this.awareness.on("update", this.onAwarenessUpdate);
    this.events.onStatus("connecting");
    await this.supabase.realtime.setAuth();
    if (this.stopped) return;
    const channel = this.supabase.channel(`doc:${this.docId}`, {
      config: { private: true, broadcast: { self: false } },
    });
    this.channel = channel;
    channel
      .on("broadcast", { event: "update" }, ({ payload }) => this.applyRemote(payload.update))
      .on("broadcast", { event: "sync" }, ({ payload }) => this.answerSync(payload.vector))
      .on("broadcast", { event: "awareness" }, ({ payload }) => {
        if (typeof payload.update === "string") applyAwarenessUpdate(this.awareness, fromBase64(payload.update), this);
      })
      .on("broadcast", { event: "refetch" }, () => void this.catchUp())
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          this.events.onStatus("live");
          this.send("sync", { vector: toBase64(Y.encodeStateVector(this.doc)) });
          this.sendAwareness([this.doc.clientID]);
          void this.catchUp();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          if (!this.stopped) this.events.onStatus("offline");
        }
      });
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.broadcastTimer);
    this.flushBroadcast();
    // Take our cursor away for the others while the channel is still open.
    removeAwarenessStates(this.awareness, [this.doc.clientID], "local");
    this.doc.off("update", this.onDocUpdate);
    this.awareness.off("update", this.onAwarenessUpdate);
    await this.flushSave(true);
    if (this.channel) await this.supabase.removeChannel(this.channel);
    this.channel = null;
  }

  get hasUnsaved() {
    return this.toSave.length > 0 || this.saving !== null;
  }

  private send(event: string, payload: Record<string, unknown>) {
    void this.channel?.send({ type: "broadcast", event, payload });
  }

  private onDocUpdate = (update: Uint8Array, origin: unknown) => {
    // Our own applications of remote or saved state: already everyone's.
    if (origin === this) return;
    this.toBroadcast.push(update);
    this.toSave.push(update);
    if (this.broadcastTimer === undefined) this.broadcastTimer = setTimeout(() => this.flushBroadcast(), BROADCAST_MS);
    this.scheduleSave();
  };

  private onAwarenessUpdate = (
    { added, updated, removed }: { added: number[]; updated: number[]; removed: number[] },
    origin: unknown,
  ) => {
    if (origin === this) return;
    this.sendAwareness([...added, ...updated, ...removed]);
  };

  private sendAwareness(clients: number[]) {
    if (clients.length === 0) return;
    this.send("awareness", { update: toBase64(encodeAwarenessUpdate(this.awareness, clients)) });
  }

  private flushBroadcast() {
    this.broadcastTimer = undefined;
    if (this.toBroadcast.length === 0) return;
    const update = Y.mergeUpdates(this.toBroadcast);
    this.toBroadcast = [];
    if (update.length > MESSAGE_BYTES) {
      // A big paste: the others fetch it from the server once it's saved.
      this.refetchAfterSave = true;
      void this.flushSave();
      return;
    }
    this.send("update", { update: toBase64(update) });
  }

  private applyRemote(update: unknown) {
    if (typeof update !== "string") return;
    try {
      Y.applyUpdate(this.doc, fromBase64(update), this);
    } catch {
      // A malformed message: ignore it; the saved doc is still the source of truth on reload.
    }
  }

  private answerSync(vector: unknown) {
    if (typeof vector !== "string") return;
    try {
      const update = Y.encodeStateAsUpdate(this.doc, fromBase64(vector));
      // Too big to send: the newcomer already fetches the saved doc, which has all but unsaved edits.
      if (update.length <= MESSAGE_BYTES) this.send("update", { update: toBase64(update) });
    } catch {
      // Not a state vector.
    }
    this.sendAwareness([this.doc.clientID]);
  }

  private async catchUp() {
    try {
      const response = await fetch(`/api/docs/${this.docId}/content`, { cache: "no-store" });
      if (!response.ok) return;
      const { state } = (await response.json()) as { state: string };
      Y.applyUpdate(this.doc, fromBase64(state), this);
    } catch {
      // Offline for a moment: live updates still arrive, and the next join catches up again.
    }
  }

  private scheduleSave() {
    if (this.saveSince === 0) this.saveSince = Date.now();
    clearTimeout(this.saveTimer);
    const wait = Math.max(0, Math.min(SAVE_MS, SAVE_MAX_MS - (Date.now() - this.saveSince)));
    this.saveTimer = setTimeout(() => void this.flushSave(), wait);
    if (!this.saving) this.events.onSave(this.failed ? "error" : "pending");
  }

  /** Sends unsaved changes to the server. `keepalive` lets it finish while the page closes. */
  async flushSave(keepalive = false): Promise<void> {
    clearTimeout(this.saveTimer);
    this.saveSince = 0;
    if (this.saving) await this.saving;
    if (this.toSave.length === 0) return;
    const update = Y.mergeUpdates(this.toSave);
    this.toSave = [];
    const body = JSON.stringify({ update: toBase64(update) });
    this.events.onSave("saving");
    this.saving = fetch(`/api/docs/${this.docId}/content`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body,
      keepalive: keepalive && body.length < KEEPALIVE_BYTES,
    })
      .then(async (response) => {
        if (!response.ok) {
          const data = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(data?.error ?? `The server answered ${response.status}.`);
        }
        this.failed = false;
        if (this.refetchAfterSave) {
          this.refetchAfterSave = false;
          this.send("refetch", {});
        }
      })
      .catch((error: unknown) => {
        // Keep it for the next try; merging it again with newer updates is harmless.
        this.toSave.unshift(update);
        this.failed = true;
        if (!keepalive) {
          this.events.onError(`Couldn't save the doc. ${error instanceof Error ? error.message : ""}`.trim());
          clearTimeout(this.saveTimer);
          this.saveTimer = setTimeout(() => void this.flushSave(), 5_000);
        }
      })
      .finally(() => {
        this.saving = null;
        this.events.onSave(this.failed ? "error" : this.toSave.length > 0 ? "pending" : "saved");
      });
    await this.saving;
  }

  /** Retry now after a failed save. */
  retry() {
    void this.flushSave();
  }
}
