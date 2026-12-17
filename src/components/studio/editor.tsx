"use client";

import {
  ArrowLeft, Brush as BrushIcon, CloudUpload, Download, Eraser, Eye, EyeOff, Hand, Layers,
  PaintBucket, Pencil, Pipette, Plus, Redo2, RotateCw, SquareDashed, Trash2, Undo2, Upload,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";
import { useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api, errorMessage, upload } from "@/lib/api-client";
import { blankLayer, maxCloudBytes, type Art } from "@/lib/art";
import { confirmExport, persist, type Drawing } from "./local";
import { decode, download, render, surface, thumbnail, type Box } from "./paint";
import { Workspace, type Tool, type Brush } from "./workspace";

const tools = { Brush: BrushIcon, Pencil, Eraser, Fill: PaintBucket, Eyedropper: Pipette, Select: SquareDashed, Pan: Hand };
const defaults: Brush = { color: "#252536", size: 12, opacity: 100, pressure: true };

export function Editor({ initial, gameId, close }: { initial: Drawing; gameId: number; close: () => void }) {
  const router = useRouter();
  const { announce } = useGameLive();
  const canvas = useRef<HTMLCanvasElement>(null);
  const layers = useRef<HTMLCanvasElement[]>([]);
  const drawing = useRef(false);
  const past = useRef<Art[]>([]);
  const future = useRef<Art[]>([]);
  const latest = useRef(initial);
  const saved = useRef(initial.revision);
  const queue = useRef(Promise.resolve());
  const [art, setArt] = useState(initial.art);
  const [active, setActive] = useState(art.layers.length - 1);
  const [busy, setBusy] = useState("Opening…");
  const [state, setState] = useState("Saved locally");
  const [tool, setTool] = useState<Tool>("Brush");
  const [brush, setBrush] = useState<Brush>(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem("studio-brush") ?? "{}") }; }
    catch { return defaults; }
  });
  const [selection, select] = useState<Box | null>(null);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [panel, setPanel] = useState(true);

  useEffect(() => {
    let live = true;
    decode(initial.art).then(items => {
      if (!live) return;
      layers.current = items;
      render(canvas.current!, items, initial.art);
      setBusy("");
    }).catch(() => {
      if (live) { toast.error("Unable to decode drawing. Original kept locally."); close(); }
    });
    return () => { live = false; };
  }, [initial, close]);

  useEffect(() => {
    function warn(event: BeforeUnloadEvent) {
      if (drawing.current || saved.current !== latest.current.revision) event.preventDefault();
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, []);

  function changeBrush(patch: Partial<Brush>) {
    const next = { ...brush, ...patch };
    setBrush(next);
    try { localStorage.setItem("studio-brush", JSON.stringify(next)); } catch { /* Preferences are optional. */ }
  }

  function save(row: Drawing) {
    setState("Saving…");
    queue.current = queue.current.then(async () => {
      try {
        await persist(row, saved.current);
        saved.current = row.revision;
        if (row === latest.current) setState("Saved locally");
      } catch (error) {
        setState("Save failed");
        toast.error(errorMessage(error) + " Download an editable backup.");
      }
    });
  }

  function commit(next: Art, history = true) {
    if (history) {
      past.current = [...past.current.slice(-19), latest.current.art];
      future.current = [];
    }
    render(canvas.current!, layers.current, next);
    latest.current = { ...initial, revision: crypto.randomUUID(), updated: Date.now(), art: next, thumbnail: thumbnail(canvas.current!) };
    setArt(next);
    save(latest.current);
  }

  function patchLayer(i: number, patch: Partial<Art["layers"][number]>) {
    commit({ ...art, layers: art.layers.map((layer, index) => index === i ? { ...layer, ...patch } : layer) });
  }

  async function history(back: boolean) {
    const source = back ? past : future;
    const next = source.current.at(-1);
    if (!next || busy || drawing.current) return;
    setBusy("Restoring…");
    try {
      layers.current = await decode(next);
      source.current.pop();
      (back ? future : past).current.push(art);
      setActive(Math.min(active, next.layers.length - 1));
      commit(next, false);
    } catch (error) { toast.error(errorMessage(error)); }
    finally { setBusy(""); }
  }

  const handleHistoryKey = useEffectEvent((event: KeyboardEvent) => {
    if (exporting || event.defaultPrevented || event.isComposing || event.altKey) return;
    if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "z") return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable ||
      target.matches('textarea, input:not([type]), input[type="text"], input[type="search"]'))) return;

    event.preventDefault();
    void history(!event.shiftKey);
  });

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      handleHistoryKey(event);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function run(label: string, action: (row: Drawing) => Promise<void>) {
    if (busy || drawing.current) return;
    setBusy(label);
    try {
      await queue.current;
      if (latest.current.revision !== saved.current) throw new Error("Local save failed. Download a backup before leaving.");
      await action(latest.current);
    } catch (error) { toast.error(errorMessage(error)); }
    finally { setBusy(""); }
  }

  const name = art.name.trim() || "Untitled";
  const png = () => new Promise<Blob>((resolve, reject) => {
    canvas.current!.toBlob(blob => blob ? resolve(blob) : reject(new Error("PNG export failed.")));
  });

  function cloud() {
    void run("Sharing…", async row => {
      if (new Blob([JSON.stringify(row.art)]).size > maxCloudBytes) {
        throw new Error("Drawing exceeds the 4 MB cloud limit. Download a backup instead.");
      }
      await api(`/api/games/${gameId}/studio`, { method: "POST", body: row.art });
      announce("studio");
      router.refresh();
      toast.success("Editable snapshot shared with this game.");
    });
  }

  function publish(status: string, remove: boolean) {
    void run("Uploading…", async row => {
      const params = new URLSearchParams({ name, status, requireDrive: "1" });
      const receipt = await upload<{ id: number; savedToDrive: boolean }>(`/api/games/${gameId}/designs?${params}`, await png());
      await confirmExport(row, receipt, remove);
      setExporting(false);
      announce("designs");
      router.refresh();
      toast.success(remove ? "Saved to Designs. Local drawing removed." : "Saved to Designs. Local drawing kept.");
      if (remove) close();
    });
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex flex-wrap items-center gap-2 border-b p-2">
        <Button variant="ghost" size="icon-sm" aria-label="Art Studio gallery" disabled={!!busy}
          onClick={() => run("Saving…", async () => close())}><ArrowLeft /></Button>
        <input aria-label="Drawing name" maxLength={120} placeholder="Untitled" disabled={!!busy}
          className="w-36 min-w-0 flex-1 rounded px-1 font-medium" value={art.name}
          onChange={e => commit({ ...art, name: e.target.value })} />
        <span role="status" className="text-xs text-muted-foreground">{busy || state}</span>
        {state === "Save failed" && <Button size="sm" onClick={() => save(latest.current)}>Retry</Button>}
        <Button variant="outline" size="sm" disabled={!!busy} onClick={cloud}><CloudUpload />Save to cloud</Button>
        <Button size="sm" disabled={!!busy} onClick={() => setExporting(true)}><Upload />Export</Button>
      </header>
      <fieldset disabled={!!busy} className="flex min-h-0 min-w-0 flex-1 flex-col">
        <div className="flex items-center gap-1 overflow-x-auto border-b px-2 py-1.5">
          <Button size="icon-sm" variant="ghost" aria-label="Undo" onClick={() => history(true)}><Undo2 /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Redo" onClick={() => history(false)}><Redo2 /></Button>
          <span className="mx-1 h-5 border-l" />
          {(Object.keys(tools) as Tool[]).map(key => {
            const Icon = tools[key];
            return <Button key={key} size="icon-sm" title={key} aria-label={key} aria-pressed={tool === key}
              variant={tool === key ? "default" : "ghost"} onClick={() => setTool(key)}><Icon /></Button>;
          })}
          {selection && <Button size="sm" variant="outline" onClick={() => select(null)}>Deselect</Button>}
          <input aria-label="Paint color" type="color" value={brush.color} className="mx-1 size-7 shrink-0 cursor-pointer"
            onChange={e => changeBrush({ color: e.target.value })} />
          <Button size="icon-sm" className="ml-auto" variant="ghost" aria-label="Zoom out" onClick={() => setZoom(Math.max(.25, zoom - .25))}>−</Button>
          <Button size="sm" variant="ghost" title="Fit canvas" onClick={() => { setZoom(1); setRotation(0); }}>{zoom * 100}%</Button>
          <Button size="icon-sm" variant="ghost" aria-label="Zoom in" onClick={() => setZoom(Math.min(6, zoom + .25))}><Plus /></Button>
          <Button size="icon-sm" variant="ghost" aria-label="Rotate view" onClick={() => setRotation((rotation + 90) % 360)}><RotateCw /></Button>
          <Button size="icon-sm" variant="outline" aria-label="Brush and layers" aria-pressed={panel} onClick={() => setPanel(!panel)}><Layers /></Button>
        </div>
        <div className="relative flex min-h-0 flex-1">
          <Workspace canvas={canvas} layers={layers} art={art} active={active} brush={brush} tool={tool}
            drawingRef={drawing} locked={!!busy || exporting} zoom={zoom} rotation={rotation} selection={selection} select={select}
            pick={color => { changeBrush({ color }); setTool("Brush"); }} commit={png => patchLayer(active, { png })} />
          {panel && <aside className="absolute inset-y-0 right-0 w-52 space-y-4 overflow-y-auto border-l bg-background p-3 text-sm lg:static">
            <div className="flex justify-between font-medium">{tool}<span className="font-mono text-xs">{brush.color}</span></div>
            <div className="flex justify-between">
              {["#252536", "#fafafa", "#d15156", "#edac48", "#40997a", "#387acf", "#9a65cc"].map(color =>
                <button key={color} aria-label={color} style={{ background: color }} className="size-5 rounded-full border"
                  onClick={() => changeBrush({ color })} />)}
            </div>
            <label className="block">Size · {brush.size} px
              <input className="w-full" type="range" min="1" max="160" value={brush.size} onChange={e => changeBrush({ size: +e.target.value })} />
            </label>
            <label className="block">Opacity · {brush.opacity}%
              <input className="w-full" type="range" min="1" max="100" value={brush.opacity} onChange={e => changeBrush({ opacity: +e.target.value })} />
            </label>
            <label className="block"><input type="checkbox" checked={brush.pressure} onChange={e => changeBrush({ pressure: e.target.checked })} /> Pen pressure</label>
            <div className="flex items-center justify-between border-t pt-3 font-medium">
              Layers
              <Button variant="outline" size="icon-sm" aria-label="Add layer" disabled={art.layers.length >= 12} onClick={() => {
                layers.current.push(surface(art.width, art.height));
                setActive(art.layers.length);
                commit({ ...art, layers: [...art.layers, blankLayer(art.layers.length + 1)] });
              }}><Plus /></Button>
            </div>
            <div className="flex flex-col-reverse gap-1">
              {art.layers.map((layer, i) => (
                <div key={i} className={`flex items-center rounded-lg ${i === active ? "bg-brand-soft text-brand" : ""}`}>
                  <Button size="icon-sm" variant="ghost" aria-label={`Toggle ${layer.name}`} aria-pressed={layer.visible}
                    onClick={() => patchLayer(i, { visible: !layer.visible })}>{layer.visible ? <Eye /> : <EyeOff />}</Button>
                  <button className="min-w-0 flex-1 truncate py-2 text-left" aria-pressed={i === active} onClick={() => setActive(i)}>{layer.name}</button>
                  <Button size="icon-sm" variant="ghost" aria-label={`Remove ${layer.name}`} disabled={art.layers.length === 1} onClick={() => {
                    layers.current.splice(i, 1);
                    setActive(Math.max(0, active - Number(i <= active)));
                    commit({ ...art, layers: art.layers.filter((_, index) => index !== i) });
                  }}><Trash2 /></Button>
                </div>
              ))}
            </div>
            <label className="block"><input type="checkbox" checked={art.paper} onChange={e => commit({ ...art, paper: e.target.checked })} /> White background</label>
            <div className="text-xs text-muted-foreground">{art.width} × {art.height} px</div>
          </aside>}
        </div>
      </fieldset>
      <Dialog open={exporting} onOpenChange={open => !busy && setExporting(open)}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Export artwork</DialogTitle>
          <div className="flex flex-wrap gap-2">
            <Button disabled={!!busy} variant="outline" size="sm" onClick={async () => download(await png(), name + ".png")}><Download />PNG</Button>
            <Button disabled={!!busy} variant="outline" size="sm" onClick={() => download(new Blob([JSON.stringify(art)], { type: "application/json" }), name + ".art.json")}>Editable backup</Button>
          </div>
          <form className="grid gap-4 border-t pt-4 text-sm" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            publish(String(data.get("status")), data.has("remove"));
          }}>
            <p>Send visible layers as a single PNG to Designs in Google Drive.</p>
            <div className="flex gap-5">
              <label><input type="radio" name="status" defaultChecked value="draft" /> Draft</label>
              <label><input type="radio" name="status" value="final" /> Final</label>
            </div>
            <label className="flex items-start gap-2">
              <input type="checkbox" name="remove" className="mt-1" disabled={!!busy} />
              <span>Delete local drawing after successful upload
                <span className="mt-1 block text-xs text-muted-foreground">This removes all editable layers from this browser. Save a backup first. Cloud snapshots stay available.</span>
              </span>
            </label>
            <Button disabled={!!busy}>{busy || "Upload to Designs"}</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
