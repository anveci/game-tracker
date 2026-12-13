import { CaptureUpdateAction, reconcileElements } from "@excalidraw/excalidraw";
import type { OrderedExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { RemoteExcalidrawElement } from "@excalidraw/excalidraw/data/reconcile";
import type {
  BinaryFileData,
  BinaryFiles,
  Collaborator,
  ExcalidrawImperativeAPI,
  SocketId,
} from "@excalidraw/excalidraw/types";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

import { hueOf } from "@/components/app/monogram";
import { BOARD_BACKGROUND, type BoardElement, type BoardFile, type Player } from "@/lib/model";

/*
 * Live sync for one whiteboard over the private Realtime channel `board:<id>`:
 *
 *   broadcast "elements"  elements someone changed (only those whose version went up), merged with
 *                         Excalidraw's own reconcileElements: per element, the higher version wins
 *   broadcast "pointer"   where someone's cursor is, for the collaborator cursors
 *   broadcast "files"     ids of images someone just uploaded, to fetch
 *   broadcast "background" the canvas colour someone picked (last pick wins; saved on the board row)
 *   presence              who's on the board
 *
 * Changes also go to the server (debounced) as the same element JSON; the server merges them with
 * the same rule, so a page opened later starts from what everyone sees. Deleted elements are kept
 * (as `isDeleted`), which is what stops a late copy bringing one back.
 */

export type Person = { id: string; username: string };

const BROADCAST_MS = 60;
const POINTER_MS = 50;
const SAVE_MS = 800;
const SAVE_MAX_MS = 4_000;
/** Realtime messages are capped (256 KB on the free plan); stay well under. */
const CHUNK_BYTES = 120_000;

const colorOf = (name: string) => {
  const hue = hueOf(name);
  return { background: `hsl(${hue} 80% 85%)`, stroke: `hsl(${hue} 70% 40%)` };
};

function chunks(elements: BoardElement[]): BoardElement[][] {
  const out: BoardElement[][] = [];
  let current: BoardElement[] = [];
  let size = 0;
  for (const element of elements) {
    const bytes = JSON.stringify(element).length;
    if (current.length > 0 && size + bytes > CHUNK_BYTES) {
      out.push(current);
      current = [];
      size = 0;
    }
    current.push(element);
    size += bytes;
  }
  if (current.length > 0) out.push(current);
  return out;
}

export class BoardSync {
  private channel: RealtimeChannel | null = null;
  /** Highest version seen of each element, sent or received: anything above it is a local change. */
  private known = new Map<string, number>();
  private toBroadcast = new Map<string, BoardElement>();
  private toSave = new Map<string, BoardElement>();
  private broadcastTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private saveSince = 0;
  private saving: Promise<void> | null = null;
  private lastPointer = 0;
  private uploaded = new Set<string>();
  private requested = new Set<string>();
  private collaborators = new Map<SocketId, Collaborator>();
  private stopped = false;
  /** The canvas colour as everyone last agreed on it; a different one in onChange is a local pick. */
  private background = BOARD_BACKGROUND;
  private backgroundToSave: string | null = null;

  constructor(
    private boardId: number,
    private me: Player,
    private api: ExcalidrawImperativeAPI,
    private supabase: SupabaseClient,
    private events: {
      onPeople: (people: Person[]) => void;
      onStatus: (status: "connecting" | "live" | "offline") => void;
      onError: (message: string) => void;
    },
  ) {}

  /** Call with what the page loaded with, before the first local change. */
  seed(elements: readonly BoardElement[], background: string) {
    this.background = background;
    for (const element of elements) this.known.set(element.id, element.version);
    void this.fetchMissingFiles(elements);
  }

  async start() {
    this.events.onStatus("connecting");
    await this.supabase.realtime.setAuth();
    if (this.stopped) return;
    const channel = this.supabase.channel(`board:${this.boardId}`, {
      config: { private: true, presence: { key: this.me.id }, broadcast: { self: false } },
    });
    this.channel = channel;

    channel
      .on("broadcast", { event: "elements" }, ({ payload }) => this.receive(payload.elements as BoardElement[]))
      .on("broadcast", { event: "pointer" }, ({ payload }) => this.receivePointer(payload))
      .on("broadcast", { event: "files" }, ({ payload }) => void this.fetchFiles(payload.ids as string[]))
      .on("broadcast", { event: "background" }, ({ payload }) => this.receiveBackground(payload.color))
      .on("presence", { event: "sync" }, () => {
        const people = Object.entries(channel.presenceState<Person>())
          .filter(([key]) => key !== this.me.id)
          .map(([, metas]) => metas[metas.length - 1])
          .filter(Boolean);
        const here = new Set(people.map((person) => person.id));
        for (const id of this.collaborators.keys()) if (!here.has(id)) this.collaborators.delete(id);
        this.api.updateScene({ collaborators: new Map(this.collaborators) });
        this.events.onPeople(people);
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          this.events.onStatus("live");
          await channel.track({ id: this.me.id, username: this.me.username });
          // Catch up on whatever was saved between the page loading and joining.
          void this.catchUp();
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          if (!this.stopped) this.events.onStatus("offline");
        }
      });
  }

  async stop() {
    this.stopped = true;
    clearTimeout(this.broadcastTimer);
    await this.flushSave(true);
    if (this.channel) await this.supabase.removeChannel(this.channel);
    this.channel = null;
  }

  /** Excalidraw's onChange: picks out the elements whose version went up and sends them. */
  onLocalChange(elements: readonly OrderedExcalidrawElement[], background: string, files: BinaryFiles) {
    if (background !== this.background) {
      this.background = background;
      this.backgroundToSave = background;
      void this.channel?.send({ type: "broadcast", event: "background", payload: { color: background } });
      this.scheduleSave();
    }
    for (const element of elements) {
      if ((this.known.get(element.id) ?? -1) >= element.version) continue;
      this.known.set(element.id, element.version);
      const plain = element as unknown as BoardElement;
      this.toBroadcast.set(element.id, plain);
      this.toSave.set(element.id, plain);
    }
    if (this.toBroadcast.size > 0 && this.broadcastTimer === undefined) {
      this.broadcastTimer = setTimeout(() => this.flushBroadcast(), BROADCAST_MS);
    }
    if (this.toSave.size > 0) this.scheduleSave();
    for (const file of Object.values(files)) {
      if (!this.uploaded.has(file.id) && !this.requested.has(file.id)) void this.upload(file);
    }
  }

  onPointer(pointer: { x: number; y: number; tool: "pointer" | "laser" }, button: "up" | "down") {
    const now = Date.now();
    if (now - this.lastPointer < POINTER_MS || !this.channel) return;
    this.lastPointer = now;
    void this.channel.send({
      type: "broadcast",
      event: "pointer",
      payload: { id: this.me.id, username: this.me.username, pointer, button, selected: this.api.getAppState().selectedElementIds },
    });
  }

  private flushBroadcast() {
    this.broadcastTimer = undefined;
    const elements = [...this.toBroadcast.values()];
    this.toBroadcast.clear();
    if (!this.channel || elements.length === 0) return;
    for (const part of chunks(elements)) {
      void this.channel.send({ type: "broadcast", event: "elements", payload: { elements: part } });
    }
  }

  private receive(remote: BoardElement[]) {
    if (!Array.isArray(remote) || remote.length === 0) return;
    const local = this.api.getSceneElementsIncludingDeleted();
    const merged = reconcileElements(local, remote as unknown as RemoteExcalidrawElement[], this.api.getAppState());
    for (const element of remote) {
      this.known.set(element.id, Math.max(this.known.get(element.id) ?? -1, element.version));
    }
    this.api.updateScene({ elements: merged, captureUpdate: CaptureUpdateAction.NEVER });
    void this.fetchMissingFiles(remote);
  }

  private receiveBackground(color: unknown) {
    if (typeof color !== "string" || color === this.background) return;
    this.background = color;
    // Theirs is the newer pick; they save it, so don't save ours over it.
    this.backgroundToSave = null;
    this.api.updateScene({ appState: { viewBackgroundColor: color }, captureUpdate: CaptureUpdateAction.NEVER });
  }

  private receivePointer(payload: {
    id: string;
    username: string;
    pointer: { x: number; y: number; tool: "pointer" | "laser" };
    button: "up" | "down";
    selected?: Record<string, true>;
  }) {
    if (!payload?.id || payload.id === this.me.id) return;
    this.collaborators.set(payload.id as SocketId, {
      id: payload.id,
      socketId: payload.id as SocketId,
      username: payload.username,
      pointer: payload.pointer,
      button: payload.button,
      selectedElementIds: payload.selected ?? {},
      color: colorOf(payload.username),
    });
    this.api.updateScene({ collaborators: new Map(this.collaborators) });
  }

  private async catchUp() {
    try {
      const response = await fetch(`/api/boards/${this.boardId}/elements`, { cache: "no-store" });
      if (!response.ok) return;
      const { elements, background } = (await response.json()) as { elements: BoardElement[]; background: string | null };
      this.receive(elements);
      if (this.backgroundToSave === null) this.receiveBackground(background ?? BOARD_BACKGROUND);
    } catch {
      // Offline for a moment: live updates still arrive, and the next join catches up again.
    }
  }

  private scheduleSave() {
    if (this.saveSince === 0) this.saveSince = Date.now();
    clearTimeout(this.saveTimer);
    const wait = Math.max(0, Math.min(SAVE_MS, SAVE_MAX_MS - (Date.now() - this.saveSince)));
    this.saveTimer = setTimeout(() => void this.flushSave(), wait);
  }

  /** Sends unsaved elements (and canvas colour) to the server. `keepalive` lets it finish while the page closes. */
  async flushSave(keepalive = false): Promise<void> {
    clearTimeout(this.saveTimer);
    this.saveSince = 0;
    if (this.saving) await this.saving;
    const elements = [...this.toSave.values()];
    const background = this.backgroundToSave;
    if (elements.length === 0 && background === null) return;
    this.toSave.clear();
    this.backgroundToSave = null;
    const send = async (url: string, method: string, body: string) => {
      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body,
        // Browsers cap keepalive bodies at 64 KB.
        keepalive: keepalive && body.length < 60_000,
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `The server answered ${response.status}.`);
      }
    };
    this.saving = Promise.all([
      elements.length > 0 && send(`/api/boards/${this.boardId}/elements`, "POST", JSON.stringify({ elements })),
      background !== null && send(`/api/boards/${this.boardId}`, "PATCH", JSON.stringify({ background })),
    ])
      .then(() => undefined)
      .catch((error: unknown) => {
        // Keep them (under anything newer) for the next save.
        for (const element of elements) if (!this.toSave.has(element.id)) this.toSave.set(element.id, element);
        if (background !== null && this.backgroundToSave === null && this.background === background) {
          this.backgroundToSave = background;
        }
        if (!keepalive) {
          this.events.onError(`Couldn't save the board. ${error instanceof Error ? error.message : ""}`.trim());
          this.scheduleSave();
        }
      })
      .finally(() => {
        this.saving = null;
      });
    await this.saving;
  }

  get hasUnsaved() {
    return this.toSave.size > 0 || this.backgroundToSave !== null;
  }

  private async upload(file: BinaryFileData) {
    this.uploaded.add(file.id);
    try {
      const response = await fetch(`/api/boards/${this.boardId}/files`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: file.id, dataURL: file.dataURL }),
      });
      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `The server answered ${response.status}.`);
      }
      void this.channel?.send({ type: "broadcast", event: "files", payload: { ids: [file.id] } });
    } catch (error) {
      this.uploaded.delete(file.id);
      this.events.onError(`Couldn't upload that image. ${error instanceof Error ? error.message : ""}`.trim());
    }
  }

  private fetchMissingFiles(elements: readonly BoardElement[]) {
    const have = this.api.getFiles();
    const missing = elements
      .filter((element) => element.type === "image" && typeof element.fileId === "string" && !element.isDeleted)
      .map((element) => element.fileId as string)
      .filter((id) => !have[id]);
    return this.fetchFiles(missing);
  }

  private async fetchFiles(ids: string[]) {
    const wanted = [...new Set(ids)].filter((id) => !this.requested.has(id) && !this.api.getFiles()[id]);
    if (wanted.length === 0) return;
    for (const id of wanted) this.requested.add(id);
    try {
      for (let start = 0; start < wanted.length; start += 3) {
        const batch = wanted.slice(start, start + 3);
        const response = await fetch(`/api/boards/${this.boardId}/files?ids=${batch.map(encodeURIComponent).join(",")}`);
        if (!response.ok) throw new Error();
        const { files } = (await response.json()) as { files: BoardFile[] };
        for (const file of files) this.uploaded.add(file.id);
        this.api.addFiles(files as unknown as BinaryFileData[]);
      }
    } catch {
      for (const id of wanted) this.requested.delete(id);
    }
  }
}
