"use client";

import { DownloadIcon, ImagesIcon, Trash2Icon, UploadIcon } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { api, errorMessage, upload } from "@/lib/api-client";
import { LIMITS } from "@/lib/model";
import type { listDesigns } from "@/server/designs";
import { SectionHeader } from "./section-page";

type Design = Awaited<ReturnType<typeof listDesigns>>[number];
const labels = { draft: "Draft", final: "Final" };

export function DesignGallery({ gameId, designs }: { gameId: number; designs: Design[] }) {
  const router = useRouter();
  const { announce } = useGameLive();
  const picker = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<Design["status"]>("draft");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<Design | null>(null);
  const [deleting, setDeleting] = useState<Design | null>(null);
  const path = `/api/games/${gameId}/designs`;
  const visible = designs.filter(item => item.status === status);
  const target = status === "draft" ? "final" : "draft";

  function refresh() {
    announce("designs");
    router.refresh();
  }

  async function add(files: File[]) {
    setBusy(true);
    let saved = 0;
    for (const file of files) {
      try {
        if (file.size > LIMITS.imageBytes) throw new Error("Choose an image up to 8 MB.");
        const name = file.name.replace(/\.[^.]+$/, "").trim().slice(0, 120) || "Untitled";
        await upload(`${path}?${new URLSearchParams({ name, status })}`, file);
        saved++;
      } catch (error) {
        toast.error(`${file.name} — ${errorMessage(error)}`);
      }
    }
    if (saved) {
      refresh();
      toast.success(`Added ${saved} to ${labels[status]}`);
    }
    setBusy(false);
  }

  async function move(item: Design) {
    setBusy(true);
    try {
      await api(`${path}/${item.id}`, { method: "PATCH", body: target });
      refresh();
      toast.success(`Moved ${item.name} to ${labels[target]}`);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SectionHeader title="Designs" description="Collect artwork and move finished designs from Draft to Final." />
      <input hidden ref={picker} type="file" multiple accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
        onChange={event => {
          const files = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (files.length) void add(files);
        }}
      />
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-5 py-6 sm:px-8">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Design status" className="flex gap-1 rounded-xl bg-muted p-1">
            {(["draft", "final"] as const).map(key => (
              <Button key={key} variant={key === status ? "outline" : "ghost"} size="sm"
                aria-pressed={key === status} disabled={busy} onClick={() => setStatus(key)}>
                {labels[key]}
                <span className="text-xs text-muted-foreground tabular-nums">{designs.filter(d => d.status === key).length}</span>
              </Button>
            ))}
          </div>
          <Button disabled={busy} onClick={() => picker.current?.click()}>
            <UploadIcon />{busy ? "Saving…" : `Upload to ${labels[status]}`}
          </Button>
        </div>
        {!visible.length ? (
          <Empty className="rounded-2xl border border-dashed py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon"><ImagesIcon /></EmptyMedia>
              <EmptyTitle className="font-serif text-xl font-medium">
                {status === "draft" ? "No drafts yet" : "No final designs yet"}
              </EmptyTitle>
              <EmptyDescription>
                {status === "draft" ? "Upload sketches, references or work in progress." : "Upload finished artwork or move a draft here."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visible.map(item => (
              <li key={item.id} className="min-w-0 overflow-hidden rounded-2xl border bg-card">
                <button className="relative block aspect-[4/3] w-full cursor-zoom-in bg-muted/50 focus-visible:outline-offset-[-3px]"
                  onClick={() => setPreview(item)} aria-label={`Preview ${item.name}`}>
                  <Image unoptimized fill src={`${path}/${item.id}`} alt={item.name} className="object-contain" />
                </button>
                <div className="space-y-3 p-4">
                  <h2 className="truncate font-medium" title={item.name}>{item.name}</h2>
                  <div className="flex items-center justify-between gap-2">
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => move(item)}>
                      Move to {labels[target]}
                    </Button>
                    <Button size="icon-sm" variant="ghost" aria-label={`Delete ${item.name}`}
                      disabled={busy} onClick={() => setDeleting(item)}><Trash2Icon /></Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Dialog open={!!preview} onOpenChange={open => !open && setPreview(null)}>
        {preview && (
          <DialogContent className="sm:max-w-4xl" aria-describedby={undefined}>
            <DialogTitle className="truncate pr-8">{preview.name}</DialogTitle>
            <div className="relative h-[65dvh]">
              <Image unoptimized fill src={`${path}/${preview.id}`} alt={preview.name} className="object-contain" />
            </div>
            <a href={`${path}/${preview.id}`} download={`${preview.name}.${preview.mimeType.slice(6)}`}
              className="flex w-fit items-center gap-2 font-medium hover:underline">
              <DownloadIcon className="size-4" />Download original
            </a>
          </DialogContent>
        )}
      </Dialog>
      <ConfirmDialog open={!!deleting} onOpenChange={open => !open && setDeleting(null)}
        title={`Delete ${deleting?.name}?`} description="This removes the design for everyone in this game."
        onConfirm={async () => {
          if (!deleting) return;
          try {
            await api(`${path}/${deleting.id}`, { method: "DELETE" });
            refresh();
          } catch (error) {
            toast.error(errorMessage(error));
            throw error;
          }
        }}
      />
    </div>
  );
}
