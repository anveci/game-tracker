"use client";

import { BrushIcon, CloudIcon, FolderOpenIcon, PlusIcon } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { SectionHeader } from "@/components/games/section-page";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { api, errorMessage } from "@/lib/api-client";
import { artProject, blankLayer, type Snapshot } from "@/lib/art";
import { type Drawing, localDrawings, persist } from "./local";
import { decode, render, surface, thumbnail } from "./paint";
import { Editor } from "./editor";

export function Studio({ gameId, userId, shared }: { gameId: number; userId: string; shared: Snapshot[] }) {
  const owner = userId + ":" + gameId;
  const [active, setActive] = useState<Drawing | null>(null);
  const [local, setLocal] = useState<Drawing[]>([]);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");

  useEffect(() => {
    if (active) return;
    let current = true;
    function refresh() {
      localDrawings(owner).then(items => {
        if (current) setLocal(items);
      }).catch(() => setProblem("IndexedDB is unavailable. Enable browser storage to use Art Studio."));
    }
    refresh();
    window.addEventListener("focus", refresh);
    return () => { current = false; window.removeEventListener("focus", refresh); };
  }, [active, owner]);

  async function create(source: Promise<unknown>) {
    setBusy(true);
    try {
      const art = artProject.parse(await source);
      const canvas = surface(art.width, art.height);
      render(canvas, await decode(art), art);
      const row = { id: crypto.randomUUID(), revision: crypto.randomUUID(), updated: Date.now(), owner, art, thumbnail: thumbnail(canvas) };
      await persist(row);
      setCreating(false);
      setActive(row);
    } catch (error) {
      toast.error("Could not open drawing. " + errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  const close = useCallback(() => { setLocal([]); setActive(null); }, []);
  if (active) return <Editor initial={active} gameId={gameId} close={close} />;

  return (
    <div className="scroll-quiet flex-1 overflow-y-auto">
      <SectionHeader title="Art Studio" description="Drawings autosave in this browser. Save a cloud copy to share editable layers."
        actions={<Button disabled={busy} onClick={() => setCreating(true)}><PlusIcon />New drawing</Button>} />
      <div className="space-y-9 px-5 py-6 sm:px-8">
        {problem && <p role="alert" className="text-destructive">{problem}</p>}
        <section>
          <div className="mb-4 flex items-center justify-between gap-2">
            <h2 className="font-serif text-xl">On this device</h2>
            <label className="flex cursor-pointer items-center gap-2 text-sm hover:underline focus-within:ring">
              <FolderOpenIcon className="size-4" />Import backup
              <input className="sr-only" type="file" accept=".json" disabled={busy} onChange={event => {
                const file = event.target.files?.[0];
                if (file) void create(file.text().then(text => JSON.parse(text)));
                event.target.value = "";
              }} />
            </label>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {local.map(row => (
              <button key={row.id} disabled={busy} className="overflow-hidden rounded-xl border bg-card text-left hover:border-brand"
                onClick={() => setActive(row)}>
                <span className="relative block aspect-[4/3] bg-muted">
                  <Image unoptimized fill className="object-contain" src={row.thumbnail} alt="" />
                </span>
                <span className="block truncate px-4 pt-3 font-medium">{row.art.name || "Untitled"}</span>
                <span className="block px-4 pb-3 text-xs text-muted-foreground">{row.art.width} × {row.art.height} · {new Date(row.updated).toLocaleString()}</span>
              </button>
            ))}
            {!local.length && <button className="col-span-full flex flex-col items-center gap-3 rounded-xl border border-dashed py-14 hover:bg-muted/40"
              disabled={busy} onClick={() => setCreating(true)}>
              <BrushIcon className="size-7 text-brand" />Start your first drawing
            </button>}
          </div>
        </section>
        <section>
          <h2 className="flex items-center gap-2 font-serif text-xl"><CloudIcon className="size-5" />Shared with this game</h2>
          <p className="my-2 text-sm text-muted-foreground">Open a cloud snapshot to edit a new local copy. The original stays here.</p>
          {!shared.length && <p className="py-4 text-sm text-muted-foreground">No cloud snapshots yet.</p>}
          {shared.map(item => (
            <div key={item.id} className="flex items-center justify-between gap-3 border-b py-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{item.name}</div>
                <div className="text-xs text-muted-foreground">{item.author} · <time suppressHydrationWarning>{new Date(item.createdAt).toLocaleString()}</time></div>
              </div>
              <Button variant="outline" size="sm" disabled={busy} onClick={() => create(api(`/api/games/${gameId}/studio/${item.id}`))}>Open copy</Button>
            </div>
          ))}
        </section>
      </div>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>New drawing</DialogTitle>
          <form className="grid gap-4 text-sm" onSubmit={event => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            void create(Promise.resolve({
              version: 1, name: String(data.get("name")).trim() || "Untitled",
              width: Number(data.get("width")), height: Number(data.get("height")),
              paper: data.has("paper"), layers: [blankLayer(1)],
            }));
          }}>
            <label>Name<input className="mt-1 w-full rounded-lg border p-2" name="name" maxLength={120} placeholder="Untitled" /></label>
            <div className="grid grid-cols-2 gap-3">
              {["width", "height"].map((key, i) => <label key={key}>{i ? "Height" : "Width"} (px)
                <input className="mt-1 w-full rounded-lg border p-2" name={key} type="number" required min={128} max={2048} defaultValue={i ? 1200 : 1600} />
              </label>)}
            </div>
            <label><input type="checkbox" name="paper" defaultChecked /> White background</label>
            <Button disabled={busy}>Create drawing</Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
