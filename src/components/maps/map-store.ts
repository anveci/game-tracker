import { ApiError, api, errorMessage } from "@/lib/api-client";
import { decodeTerrain, encodeTerrain } from "@/lib/map/codec";
import { unitsPerCellFor, type CombinedContent, type SyncResult } from "@/lib/map/combine";
import type {
  CombineBase,
  CombineInfo,
  GeneratorSettings,
  MapData,
  MapLocation,
  MapPath,
  MapSettings,
  Origin,
} from "@/lib/map/model";
import type { CellRect, Terrain } from "@/lib/map/terrain";

export type MapSaveStatus = "saved" | "pending" | "saving" | "error" | "conflict";

export type MapState = {
  width: number;
  height: number;
  seed: string;
  generator: GeneratorSettings;
  paths: MapPath[];
  locations: MapLocation[];
  settings: MapSettings;
  /** For a map made by combining others: how, so it can be synced with them. */
  combine: CombineInfo | null;
  /** Bumped by every terrain change, for things derived from the terrain. */
  terrainVersion: number;
  status: MapSaveStatus;
  canUndo: boolean;
  canRedo: boolean;
};

type TerrainPatch = { rect: CellRect; elevation: Float32Array; biome: Uint8Array };
type Shape = { width: number; height: number; seed: string; generator: GeneratorSettings; terrain: Terrain; paths: MapPath[] };
/** Everything a sync replaces: the content, the combined map's record and base, and its scale. */
type Snapshot = {
  terrain: Terrain;
  paths: MapPath[];
  locations: MapLocation[];
  combine: CombineInfo | null;
  base: CombinedContent | null;
  settings: MapSettings;
};

/** One undoable edit. Text edits to locations aren't here: their inputs have their own undo. */
type Change =
  | { type: "terrain"; before: TerrainPatch; after: TerrainPatch }
  | { type: "paths"; before: MapPath[]; after: MapPath[] }
  | { type: "add"; location: MapLocation }
  | { type: "remove"; location: MapLocation; index: number }
  | { type: "move"; id: string; from: [number, number]; to: [number, number] }
  | { type: "replace"; before: Shape; after: Shape }
  | { type: "sync"; before: Snapshot; after: Snapshot };

export type MapStoreHandlers = {
  error: (message: string) => void;
  /** A fresh preview image (data URL) of the map as it is now. */
  thumbnail: () => string;
};

type Part = "terrain" | "paths" | "locations" | "thumbnail" | "combine";

const SAVE_DELAY_MS = 800;
const HISTORY_LIMIT = 100;

function readPatch(elevation: Float32Array, biome: Uint8Array, width: number, rect: CellRect): TerrainPatch {
  const w = rect.x1 - rect.x0;
  const h = rect.y1 - rect.y0;
  const patch = { rect, elevation: new Float32Array(w * h), biome: new Uint8Array(w * h) };
  for (let y = 0; y < h; y++) {
    const from = (rect.y0 + y) * width + rect.x0;
    patch.elevation.set(elevation.subarray(from, from + w), y * w);
    patch.biome.set(biome.subarray(from, from + w), y * w);
  }
  return patch;
}

function writePatch(terrain: Terrain, patch: TerrainPatch) {
  const { rect } = patch;
  const w = rect.x1 - rect.x0;
  for (let y = 0; y < rect.y1 - rect.y0; y++) {
    const to = (rect.y0 + y) * terrain.width + rect.x0;
    terrain.elevation.set(patch.elevation.subarray(y * w, y * w + w), to);
    terrain.biome.set(patch.biome.subarray(y * w, y * w + w), to);
  }
}

function union(a: CellRect | null, b: CellRect): CellRect {
  if (!a) return b;
  return { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) };
}

/**
 * The map editor's document: terrain (mutable arrays), paths and locations, with undo and autosave.
 *
 * Edits apply at once and save as one PATCH a moment later, sending only the parts that changed. Each
 * save names the revision it builds on; if another tab saved in between, the server refuses and the
 * editor asks what to do instead of overwriting.
 */
export class MapStore {
  readonly id: number;
  terrain: Terrain;
  private state: MapState;
  private listeners = new Set<() => void>();
  private terrainListeners = new Set<(rect: CellRect | null) => void>();
  private handlers: MapStoreHandlers = { error: () => {}, thumbnail: () => "" };

  private undoStack: Change[] = [];
  private redoStack: Change[] = [];
  private stroke: { elevation: Float32Array; biome: Uint8Array; rect: CellRect | null } | null = null;

  private revision: number;
  private serverRevision: number;
  private versions: Record<Part, number> = { terrain: 0, paths: 0, locations: 0, thumbnail: 0, combine: 0 };
  private saved: Record<Part, number> = { terrain: 0, paths: 0, locations: 0, thumbnail: 0, combine: 0 };
  private timer: ReturnType<typeof setTimeout> | null = null;
  private saving: Promise<void> | null = null;
  private failed = false;
  private conflict = false;

  /** A combined map's base (see `CombineBase`), decoded. Undefined until a sync needs it (`loadBase`). */
  private base: CombinedContent | null | undefined = undefined;
  private baseRequest: Promise<CombinedContent | null> | null = null;

  constructor(map: MapData, terrain: Terrain) {
    this.id = map.id;
    this.terrain = terrain;
    this.revision = map.revision;
    this.serverRevision = map.revision;
    this.state = {
      width: map.width,
      height: map.height,
      seed: map.seed,
      generator: map.generator,
      paths: map.paths,
      locations: map.locations,
      settings: map.settings,
      combine: map.combine,
      terrainVersion: 0,
      status: "saved",
      canUndo: false,
      canRedo: false,
    };
  }

  /** Saves a fresh preview soon, e.g. for an imported map that arrived without one. */
  requestThumbnail() {
    this.versions.thumbnail++;
    this.schedule(1500);
  }

  setHandlers(handlers: MapStoreHandlers) {
    this.handlers = handlers;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.state;

  /** Called with the cells that changed, or null when the whole terrain (or its size) did. */
  onTerrainChange(listener: (rect: CellRect | null) => void) {
    this.terrainListeners.add(listener);
    return () => {
      this.terrainListeners.delete(listener);
    };
  }

  private emit() {
    this.state = {
      ...this.state,
      status: this.status(),
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
    };
    for (const listener of this.listeners) listener();
  }

  private terrainChanged(rect: CellRect | null) {
    for (const listener of this.terrainListeners) listener(rect);
  }

  private status(): MapSaveStatus {
    if (this.conflict) return "conflict";
    if (this.failed) return "error";
    if (this.saving) return "saving";
    if (this.isDirty() || this.stroke) return "pending";
    return "saved";
  }

  private isDirty(): boolean {
    return (Object.keys(this.versions) as Part[]).some((part) => this.versions[part] !== this.saved[part]);
  }

  get hasUnsavedChanges(): boolean {
    return this.isDirty() || this.saving !== null || this.stroke !== null;
  }

  /** Marks parts as changed, schedules a save and notifies subscribers. */
  private touch(...parts: Part[]) {
    for (const part of parts) {
      this.versions[part]++;
      if (part === "terrain" || part === "paths") this.versions.thumbnail++;
    }
    if (parts.includes("terrain")) this.state = { ...this.state, terrainVersion: this.state.terrainVersion + 1 };
    this.failed = false;
    this.schedule(SAVE_DELAY_MS);
    this.emit();
  }

  private record(change: Change) {
    this.undoStack.push(change);
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
  }

  // -------------------------------------------------------------------------
  // Terrain
  // -------------------------------------------------------------------------

  /** Starts a brush stroke; the stamps until `endStroke` undo as one step. */
  beginStroke() {
    if (this.stroke) this.endStroke();
    this.stroke = { elevation: this.terrain.elevation.slice(), biome: this.terrain.biome.slice(), rect: null };
    this.emit();
  }

  /** Runs one brush stamp on the terrain. `apply` returns the cells it changed. */
  stamp(apply: (terrain: Terrain) => CellRect | null) {
    if (!this.stroke) this.beginStroke();
    const rect = apply(this.terrain);
    if (!rect) return;
    this.stroke!.rect = union(this.stroke!.rect, rect);
    this.terrainChanged(rect);
  }

  endStroke() {
    const stroke = this.stroke;
    this.stroke = null;
    if (!stroke?.rect) {
      this.emit();
      return;
    }
    const before = readPatch(stroke.elevation, stroke.biome, this.terrain.width, stroke.rect);
    const after = readPatch(this.terrain.elevation, this.terrain.biome, this.terrain.width, stroke.rect);
    this.record({ type: "terrain", before, after });
    this.touch("terrain");
  }

  /** Replaces the terrain with a newly generated one. Drawn paths stay; generated rivers are swapped. */
  replaceTerrain(next: {
    width: number;
    height: number;
    seed: string;
    generator: GeneratorSettings;
    terrain: Terrain;
    rivers: MapPath[];
  }) {
    if (this.stroke) this.endStroke();
    const before = this.shape();
    const after: Shape = {
      width: next.width,
      height: next.height,
      seed: next.seed,
      generator: next.generator,
      terrain: next.terrain,
      paths: [...this.state.paths.filter((path) => !path.generated), ...next.rivers],
    };
    this.record({ type: "replace", before, after });
    this.applyShape(after);
  }

  private shape(): Shape {
    const { width, height, seed, generator, paths } = this.state;
    return { width, height, seed, generator, paths, terrain: this.terrain };
  }

  private applyShape(shape: Shape) {
    this.terrain = shape.terrain;
    const { width, height, seed, generator, paths } = shape;
    this.state = { ...this.state, width, height, seed, generator, paths };
    this.terrainChanged(null);
    this.touch("terrain", "paths");
  }

  // -------------------------------------------------------------------------
  // Paths
  // -------------------------------------------------------------------------

  private setPaths(after: MapPath[]) {
    this.record({ type: "paths", before: this.state.paths, after });
    this.state = { ...this.state, paths: after };
    this.touch("paths");
  }

  addPath(path: MapPath) {
    this.setPaths([...this.state.paths, path]);
  }

  removePath(id: string) {
    if (this.state.paths.some((path) => path.id === id)) this.setPaths(this.state.paths.filter((path) => path.id !== id));
  }

  // -------------------------------------------------------------------------
  // Locations
  // -------------------------------------------------------------------------

  findLocation(id: string): MapLocation | undefined {
    return this.state.locations.find((location) => location.id === id);
  }

  private setLocations(locations: MapLocation[]) {
    this.state = { ...this.state, locations };
    this.touch("locations");
  }

  addLocation(location: MapLocation) {
    this.record({ type: "add", location });
    this.setLocations([...this.state.locations, location]);
  }

  /** Edits fields in place, without an undo step (names and notes undo inside their own inputs). */
  updateLocation(id: string, patch: Partial<Omit<MapLocation, "id">>) {
    if (!this.findLocation(id)) return;
    this.setLocations(this.state.locations.map((location) => (location.id === id ? { ...location, ...patch } : location)));
  }

  moveLocation(id: string, x: number, y: number) {
    const location = this.findLocation(id);
    if (!location || (location.x === x && location.y === y)) return;
    this.record({ type: "move", id, from: [location.x, location.y], to: [x, y] });
    this.setLocations(this.state.locations.map((item) => (item.id === id ? { ...item, x, y } : item)));
  }

  removeLocation(id: string): MapLocation | null {
    const index = this.state.locations.findIndex((location) => location.id === id);
    if (index === -1) return null;
    const location = this.state.locations[index];
    this.record({ type: "remove", location, index });
    this.setLocations(this.state.locations.filter((item) => item.id !== id));
    return location;
  }

  /** Brings back a deleted location: undoes the deletion if it was the last change, or adds it back. */
  restoreLocation(location: MapLocation) {
    const last = this.undoStack[this.undoStack.length - 1];
    if (last?.type === "remove" && last.location.id === location.id) this.undo();
    else if (!this.findLocation(location.id)) this.addLocation(location);
  }

  /** Sets locations' `entryId` (unused here: always null). */
  linkEntries(links: Record<string, number | null>) {
    this.setLocations(
      this.state.locations.map((location) =>
        location.id in links ? { ...location, entryId: links[location.id] } : location,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // Combined maps
  // -------------------------------------------------------------------------

  /**
   * What a combined map's maps produced at its last sync (null if it isn't known), loaded from the server
   * the first time. A sync, or unlinking, needs it first.
   */
  loadBase(): Promise<CombinedContent | null> {
    if (this.base !== undefined) return Promise.resolve(this.base);
    const layout = this.state.combine?.layout;
    if (!layout) return Promise.resolve(null);
    this.baseRequest ??= api<{ combineBase: CombineBase | null }>(`/api/maps/${this.id}/sync-base`)
      .then(async ({ combineBase }) => {
        let base: CombinedContent | null = null;
        if (combineBase) {
          // Damaged data is as good as none: the sync then says it can't tell what was changed here.
          const terrain = await decodeTerrain(combineBase.terrain, layout.width, layout.height).catch(() => null);
          if (terrain) base = { terrain, paths: combineBase.paths, locations: combineBase.locations };
        }
        if (this.base === undefined) this.base = base;
        return this.base;
      })
      .finally(() => {
        this.baseRequest = null;
      });
    return this.baseRequest;
  }

  private snapshot(): Snapshot {
    if (this.base === undefined) throw new Error("The combined map's base isn't loaded.");
    const { paths, locations, combine, settings } = this.state;
    return { terrain: this.terrain, paths, locations, combine, base: this.base, settings };
  }

  private applySnapshot(snapshot: Snapshot) {
    const parts: Part[] = ["combine"];
    if (snapshot.terrain !== this.terrain) parts.push("terrain");
    if (snapshot.paths !== this.state.paths) parts.push("paths");
    if (snapshot.locations !== this.state.locations) parts.push("locations");
    const { terrain, paths, locations, combine, base, settings } = snapshot;
    this.terrain = terrain;
    this.base = base;
    this.state = { ...this.state, width: terrain.width, height: terrain.height, paths, locations, combine, settings };
    if (parts.includes("terrain")) this.terrainChanged(null);
    this.touch(...parts);
  }

  /**
   * Takes a sync's result (see `syncCombined`) as the map's content. One undo step, which is returned so a
   * toast can undo it. Call `loadBase` first.
   */
  applySync(result: SyncResult): Change {
    if (this.stroke) this.endStroke();
    const before = this.snapshot();
    const { terrain, paths, locations, info, base, layout } = result;
    // Cells of a new size (finer maps came in, or it outgrew the size limits) need a new scale.
    const settings =
      layout.cellKm === before.combine?.layout.cellKm
        ? before.settings
        : { ...before.settings, unitsPerCell: unitsPerCellFor(layout.cellKm, before.settings.unit) };
    const change: Change = { type: "sync", before, after: { terrain, paths, locations, combine: info, base, settings } };
    this.record(change);
    this.applySnapshot(change.after);
    return change;
  }

  /**
   * Makes a combined map an ordinary one: it forgets the maps it was made from, and what came from them
   * becomes its own. Undoable; call `loadBase` first.
   */
  unlink(): Change | null {
    if (!this.state.combine) return null;
    if (this.stroke) this.endStroke();
    const before = this.snapshot();
    const strip = <T extends { origin?: Origin }>(items: T[]) =>
      items.map((item) => {
        if (!item.origin) return item;
        const { origin: _origin, ...rest } = item;
        return rest as T;
      });
    const change: Change = {
      type: "sync",
      before,
      after: { ...before, paths: strip(before.paths), locations: strip(before.locations), combine: null, base: null },
    };
    this.record(change);
    this.applySnapshot(change.after);
    return change;
  }

  // -------------------------------------------------------------------------
  // Undo
  // -------------------------------------------------------------------------

  /** Undoes `change` if nothing was done since (for a toast's Undo button, which shouldn't undo something newer). */
  undoChange(change: Change) {
    if (this.undoStack[this.undoStack.length - 1] === change) this.undo();
  }

  undo() {
    if (this.stroke) return;
    const change = this.undoStack.pop();
    if (!change) return;
    this.apply(change, true);
    this.redoStack.push(change);
    this.emit();
  }

  redo() {
    if (this.stroke) return;
    const change = this.redoStack.pop();
    if (!change) return;
    this.apply(change, false);
    this.undoStack.push(change);
    this.emit();
  }

  private apply(change: Change, undo: boolean) {
    const locations = this.state.locations;
    switch (change.type) {
      case "terrain": {
        const patch = undo ? change.before : change.after;
        writePatch(this.terrain, patch);
        this.terrainChanged(patch.rect);
        this.touch("terrain");
        break;
      }
      case "paths":
        this.state = { ...this.state, paths: undo ? change.before : change.after };
        this.touch("paths");
        break;
      case "add":
      case "remove": {
        const removing = (change.type === "add") === undo;
        if (removing) {
          // Keep whatever was typed into it since, for when it comes back.
          change.location = this.findLocation(change.location.id) ?? change.location;
          this.setLocations(locations.filter((location) => location.id !== change.location.id));
        } else {
          const index = change.type === "remove" ? Math.min(change.index, locations.length) : locations.length;
          this.setLocations([...locations.slice(0, index), change.location, ...locations.slice(index)]);
        }
        break;
      }
      case "move": {
        const [x, y] = undo ? change.from : change.to;
        this.setLocations(locations.map((location) => (location.id === change.id ? { ...location, x, y } : location)));
        break;
      }
      case "replace":
        this.applyShape(undo ? change.before : change.after);
        break;
      case "sync":
        this.applySnapshot(undo ? change.before : change.after);
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Settings (saved straight away, outside the revisioned content)
  // -------------------------------------------------------------------------

  async updateSettings(patch: Partial<MapSettings>) {
    const previous = this.state.settings;
    const settings = { ...previous, ...patch };
    this.state = { ...this.state, settings };
    if (settings.style !== previous.style || settings.relief !== previous.relief) {
      this.versions.thumbnail++;
      this.schedule(SAVE_DELAY_MS);
    }
    this.emit();
    try {
      await api(`/api/maps/${this.id}`, { method: "PATCH", body: { settings } });
    } catch (error) {
      if (this.state.settings === settings) {
        this.state = { ...this.state, settings: previous };
        this.emit();
      }
      this.handlers.error(`Couldn't save the map settings. ${errorMessage(error)}`);
    }
  }

  // -------------------------------------------------------------------------
  // Saving
  // -------------------------------------------------------------------------

  private schedule(delay: number) {
    if (this.conflict) return;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.flush();
    }, delay);
  }

  /** Saves pending changes now. Resolves once nothing is left to save (or saving failed). */
  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (this.saving) {
      return this.saving.then(() => (this.isDirty() && !this.failed && !this.conflict ? this.flush() : undefined));
    }
    if (!this.isDirty() || this.conflict || this.stroke) return Promise.resolve();
    const request = this.save().finally(() => {
      this.saving = null;
      if (this.isDirty() && !this.failed && !this.conflict) this.schedule(SAVE_DELAY_MS);
      this.emit();
    });
    this.saving = request;
    this.emit();
    return request;
  }

  private async save() {
    const versions = { ...this.versions };
    const { width, height, seed, generator, paths, locations } = this.state;
    const body: Record<string, unknown> = { revision: this.revision };
    try {
      if (versions.paths !== this.saved.paths) body.paths = paths;
      if (versions.locations !== this.saved.locations) body.locations = locations;
      if (versions.thumbnail !== this.saved.thumbnail) body.thumbnail = this.handlers.thumbnail();
      if (versions.terrain !== this.saved.terrain) {
        Object.assign(body, { width, height, seed, generator, terrain: await encodeTerrain(this.terrain) });
      }
      if (versions.combine !== this.saved.combine) {
        const { combine } = this.state;
        // The base is only unknown here after "Keep this version" over another tab's save, whose base
        // doesn't belong with this version. Without one, the next sync can't trust anything as changed here.
        if (this.base === undefined) this.base = null;
        const base = combine ? this.base : null;
        // A sync can change the scale, which goes with it (settings otherwise save on their own).
        body.settings = this.state.settings;
        body.combine = combine;
        body.combineBase = base && {
          terrain: await encodeTerrain(base.terrain),
          paths: base.paths,
          locations: base.locations,
        };
      }
      const result = await api<{ revision: number }>(`/api/maps/${this.id}`, { method: "PATCH", body });
      this.revision = result.revision;
      this.serverRevision = result.revision;
      this.saved = versions;
      this.failed = false;
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        this.conflict = true;
        this.serverRevision = typeof error.data.revision === "number" ? error.data.revision : this.revision;
      } else {
        this.failed = true;
        this.handlers.error(
          error instanceof ApiError && error.status === 404
            ? "This map was deleted elsewhere, so the latest changes couldn't be saved."
            : `Couldn't save the map. ${errorMessage(error)}`,
        );
      }
    }
  }

  retry() {
    this.failed = false;
    void this.flush();
    this.emit();
  }

  /** After a conflict: save everything here over what the other tab saved. */
  keepMine() {
    this.conflict = false;
    this.failed = false;
    this.revision = this.serverRevision;
    this.saved = { terrain: -1, paths: -1, locations: -1, thumbnail: -1, combine: -1 };
    void this.flush();
    this.emit();
  }
}
