"use client";

import { CopyIcon, PencilIcon, PlusIcon, PuzzleIcon, Trash2Icon } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import { encodeTerrain } from "@/lib/map/codec";
import {
  DEFAULT_GENERATOR,
  defaultSettings,
  mapDimensions,
  type GeneratorSettings,
  type MapSettings,
  type MapSummary,
} from "@/lib/map/model";
import { randomSeed } from "@/lib/map/random";
import { mapHref, mapsHref } from "@/lib/routes";

import { CombineMapsDialog } from "./combine-dialog";
import { GeneratorPanel, type Generated } from "./generator-panel";
import { makeThumbnail } from "./terrain-canvas";

const WIDE_DIALOG = "max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-4xl";

/** Generates a new map for a game and opens it. */
export function NewMapDialog({
  open,
  onOpenChange,
  gameId,
  gameName,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  gameId: number;
  gameName: string;
  onCreated?: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={WIDE_DIALOG}>
        {/* Mounted only while open, so every visit starts with a fresh seed. */}
        {open && (
          <NewMapForm gameId={gameId} gameName={gameName} onCreated={onCreated} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function NewMapForm({
  gameId,
  gameName,
  onCreated,
  onDone,
}: {
  gameId: number;
  gameName: string;
  onCreated?: () => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const [name, setName] = useState(gameName);
  const [seed, setSeed] = useState(() => randomSeed());
  const [settings, setSettings] = useState<GeneratorSettings>(DEFAULT_GENERATOR);
  const [result, setResult] = useState<Generated | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = result !== null && result.seed === seed && result.generator === settings;

  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || busy || !name.trim()) return;
    setBusy(true);
    try {
      const mapSettings = defaultSettings(settings.size);
      const { width, height } = mapDimensions(settings.size, settings.shape);
      const created = await api<MapSummary>(`/api/games/${gameId}/maps`, {
        method: "POST",
        body: {
          name: name.trim(),
          width,
          height,
          seed,
          generator: settings,
          settings: mapSettings,
          terrain: await encodeTerrain(result.terrain),
          paths: result.rivers,
          locations: [],
          thumbnail: makeThumbnail(result.terrain, result.rivers, mapSettings),
        },
      });
      onCreated?.();
      onDone();
      router.push(mapHref(gameId, created.id));
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={create} className="grid gap-5">
      <DialogHeader>
        <DialogTitle>New map</DialogTitle>
        <DialogDescription>
          Generate terrain from a seed. Afterwards you can reshape it by hand and place {gameName}&apos;s locations on it.
        </DialogDescription>
      </DialogHeader>
      <GeneratorPanel
        seed={seed}
        onSeedChange={setSeed}
        settings={settings}
        onSettingsChange={setSettings}
        onGenerated={setResult}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="map-name" className="text-xs font-medium text-muted-foreground">
            Name
          </Label>
          <Input
            id="map-name"
            value={name}
            maxLength={200}
            placeholder="Eldoria"
            onChange={(event) => setName(event.target.value)}
          />
        </div>
      </GeneratorPanel>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready || busy || !name.trim()}>
          {busy && <Spinner />}
          Create map
        </Button>
      </DialogFooter>
    </form>
  );
}

/** Generates replacement terrain for an existing map. Locations and drawn paths stay where they are. */
export function RegenerateDialog({
  open,
  onOpenChange,
  seed,
  generator,
  style,
  onRegenerate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seed: string;
  generator: GeneratorSettings;
  style: MapSettings;
  onRegenerate: (result: Generated) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={WIDE_DIALOG}>
        {open && (
          <RegenerateForm
            initialSeed={seed}
            initialGenerator={generator}
            style={style}
            onRegenerate={onRegenerate}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RegenerateForm({
  initialSeed,
  initialGenerator,
  style,
  onRegenerate,
  onDone,
}: {
  initialSeed: string;
  initialGenerator: GeneratorSettings;
  style: MapSettings;
  onRegenerate: (result: Generated) => void;
  onDone: () => void;
}) {
  const [seed, setSeed] = useState(initialSeed);
  const [settings, setSettings] = useState(initialGenerator);
  const [result, setResult] = useState<Generated | null>(null);
  const ready = result !== null && result.seed === seed && result.generator === settings;

  return (
    <form
      className="grid gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        onRegenerate(result);
        onDone();
      }}
    >
      <DialogHeader>
        <DialogTitle>Regenerate terrain</DialogTitle>
        <DialogDescription>
          Replaces the terrain, your painting on it and the generated rivers. Locations, roads, borders and rivers you
          drew stay where they are. You can undo this.
        </DialogDescription>
      </DialogHeader>
      <GeneratorPanel
        seed={seed}
        onSeedChange={setSeed}
        settings={settings}
        onSettingsChange={setSettings}
        style={style}
        onGenerated={setResult}
      />
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" disabled={!ready}>
          Replace terrain
        </Button>
      </DialogFooter>
    </form>
  );
}

/** A name-only form, for renaming a map. */
export function RenameMapDialog({
  open,
  onOpenChange,
  name,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  name: string;
  /** Resolve to close; throw (after reporting) to keep the dialog open. */
  onSubmit: (name: string) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && <RenameForm initial={name} onSubmit={onSubmit} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function RenameForm({ initial, onSubmit, onDone }: { initial: string; onSubmit: (name: string) => Promise<void>; onDone: () => void }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="grid gap-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!name.trim() || busy) return;
        setBusy(true);
        try {
          await onSubmit(name.trim());
          onDone();
        } catch {
          // Already reported; keep the dialog open.
        } finally {
          setBusy(false);
        }
      }}
    >
      <DialogHeader>
        <DialogTitle>Rename map</DialogTitle>
        <DialogDescription>Shown on the maps list and in quests that point at its places.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="rename-map">Name</Label>
        <Input id="rename-map" autoFocus value={name} maxLength={200} onChange={(event) => setName(event.target.value)} />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim() || busy}>
          {busy && <Spinner />}
          Save
        </Button>
      </DialogFooter>
    </form>
  );
}

/** The "…" menu for a map in the sidebar and on its card. */
export function MapActions({
  map,
  trigger,
  align = "end",
  game,
}: {
  map: Pick<MapSummary, "id" | "gameId" | "name" | "locationCount">;
  trigger: React.ReactNode;
  align?: "start" | "end";
  /** The game's maps, for "Combine with other maps"; offered when there are two or more. */
  game?: { name: string; maps: MapSummary[] };
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [dialog, setDialog] = useState<"rename" | "delete" | "combine" | null>(null);
  const href = mapHref(map.gameId, map.id);

  async function rename(name: string) {
    try {
      await api(`/api/maps/${map.id}`, { method: "PATCH", body: { name } });
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  async function duplicate() {
    try {
      const copy = await api<MapSummary>(`/api/maps/${map.id}/duplicate`, { method: "POST" });
      toast.success(`Created “${copy.name}”`, {
        action: { label: "Open", onClick: () => router.push(mapHref(copy.gameId, copy.id)) },
      });
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  async function remove() {
    try {
      await api(`/api/maps/${map.id}`, { method: "DELETE" });
      toast.success(`Deleted “${map.name}”`);
      if (pathname.startsWith(href)) router.push(mapsHref(map.gameId));
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-52">
          <DropdownMenuItem onSelect={() => setDialog("rename")}>
            <PencilIcon />
            Rename
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={duplicate}>
            <CopyIcon />
            Duplicate map
          </DropdownMenuItem>
          {game && game.maps.length > 1 && (
            <DropdownMenuItem onSelect={() => setDialog("combine")}>
              <PuzzleIcon />
              Combine with other maps…
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
            <Trash2Icon />
            Delete map
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {game && (
        <CombineMapsDialog
          open={dialog === "combine"}
          onOpenChange={(open) => setDialog(open ? "combine" : null)}
          gameId={map.gameId}
          gameName={game.name}
          maps={game.maps}
          preselect={map.id}
        />
      )}
      <RenameMapDialog
        open={dialog === "rename"}
        onOpenChange={(open) => setDialog(open ? "rename" : null)}
        name={map.name}
        onSubmit={rename}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        title={`Delete “${map.name}”?`}
        description={
          <>
            This permanently deletes the map and its {plural(map.locationCount, "location")}. Quests that point at them
            lose those places.
          </>
        }
        confirmLabel="Delete map"
        onConfirm={remove}
      />
    </>
  );
}

export function NewMapButton({
  gameId,
  gameName,
  variant = "default",
}: {
  gameId: number;
  gameName: string;
  variant?: "default" | "outline";
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant={variant} onClick={() => setOpen(true)}>
        <PlusIcon />
        New map
      </Button>
      <NewMapDialog open={open} onOpenChange={setOpen} gameId={gameId} gameName={gameName} />
    </>
  );
}
