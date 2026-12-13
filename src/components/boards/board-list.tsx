"use client";

import { EllipsisIcon, PencilIcon, PlusIcon, PresentationIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { NameDialog } from "@/components/app/name-dialog";
import { RelativeTime } from "@/components/app/relative-time";
import { SectionHeader } from "@/components/games/section-page";
import { useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import type { BoardSummary } from "@/lib/model";
import { boardHref } from "@/lib/routes";

/** The game's whiteboards. */
export function BoardList({ gameId, boards }: { gameId: number; boards: BoardSummary[] }) {
  const router = useRouter();
  const { announce, others } = useGameLive();
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<BoardSummary | null>(null);
  const [deleting, setDeleting] = useState<BoardSummary | null>(null);

  async function create(name: string) {
    try {
      const board = await api<BoardSummary>(`/api/games/${gameId}/boards`, { method: "POST", body: { name } });
      announce("boards");
      router.push(boardHref(gameId, board.id));
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  async function rename(board: BoardSummary, name: string) {
    try {
      await api(`/api/boards/${board.id}`, { method: "PATCH", body: { name } });
      announce("boards");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  async function remove(board: BoardSummary) {
    try {
      await api(`/api/boards/${board.id}`, { method: "DELETE" });
      announce("boards");
      toast.success(`Deleted ${board.name}`);
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  const newButton = (
    <Button onClick={() => setCreating(true)}>
      <PlusIcon />
      New whiteboard
    </Button>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SectionHeader
        title="Whiteboards"
        description="Draw and plan together: everyone on a board sees changes and cursors as they happen."
        actions={boards.length > 0 ? newButton : undefined}
      />
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-8">
        {boards.length === 0 ? (
          <Empty className="rounded-2xl border border-dashed py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PresentationIcon />
              </EmptyMedia>
              <EmptyTitle className="font-serif text-xl font-medium">No whiteboards yet</EmptyTitle>
              <EmptyDescription className="max-w-md">
                Sketch level layouts, map out a quest line, or brainstorm with whoever is signed in.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{newButton}</EmptyContent>
          </Empty>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {boards.map((board) => {
              const here = others.filter((person) => person.page === `boards/${board.id}`);
              return (
                <li key={board.id} className="group relative rounded-2xl border bg-card transition-colors hover:border-foreground/15">
                  <Link href={boardHref(gameId, board.id)} className="block p-5">
                    <div className="grid size-10 place-items-center rounded-xl bg-brand-soft text-brand ring-1 ring-brand/15">
                      <PresentationIcon className="size-4" />
                    </div>
                    <h2 className="mt-4 truncate pr-8 font-serif text-lg font-medium">{board.name}</h2>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {plural(board.elementCount, "shape")}
                      {board.docCount > 0 && <> · {plural(board.docCount, "doc")}</>} · edited <RelativeTime date={board.updatedAt} />
                      {board.updatedBy && <> by {board.updatedBy}</>}
                    </p>
                    {here.length > 0 && (
                      <p className="mt-2 flex items-center gap-1.5 text-xs text-brand">
                        <span className="size-1.5 rounded-full bg-done" />
                        {here.map((person) => person.username).join(", ")} drawing now
                      </p>
                    )}
                  </Link>
                  <DropdownMenu modal={false}>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`${board.name} actions`}
                        className="absolute top-3 right-3 text-muted-foreground opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100"
                      >
                        <EllipsisIcon />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-44">
                      <DropdownMenuItem onSelect={() => setRenaming(board)}>
                        <PencilIcon />
                        Rename
                      </DropdownMenuItem>
                      <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(board)}>
                        <Trash2Icon />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <NameDialog
        open={creating}
        onOpenChange={setCreating}
        title="New whiteboard"
        label="Name"
        submitLabel="Create"
        onSubmit={create}
      />
      <NameDialog
        open={renaming !== null}
        onOpenChange={(open) => !open && setRenaming(null)}
        title="Rename whiteboard"
        label="Name"
        initial={renaming?.name}
        submitLabel="Rename"
        onSubmit={(name) => (renaming ? rename(renaming, name) : Promise.resolve())}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title={`Delete ${deleting?.name ?? "this whiteboard"}?`}
        description={
          deleting?.docCount
            ? `For everyone, with everything drawn on it and its ${plural(deleting.docCount, "doc")}.`
            : "For everyone, with everything drawn on it."
        }
        confirmLabel="Delete whiteboard"
        onConfirm={async () => {
          if (deleting) await remove(deleting);
        }}
      />
    </div>
  );
}
