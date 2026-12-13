"use client";

import { ArrowLeftIcon, EllipsisIcon, FileTextIcon, PresentationIcon, Trash2Icon } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { Monogram } from "@/components/app/monogram";
import { SaveIndicator, type SaveState } from "@/components/app/save-indicator";
import { useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { api, errorMessage } from "@/lib/api-client";
import type { DocData } from "@/lib/model";
import { boardHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { DocEditorHandle } from "./doc-editor";
import type { DocChannelStatus } from "./doc-sync";

const DocEditor = dynamic(() => import("./doc-editor"), {
  ssr: false,
  loading: () => (
    <div className="grid h-64 place-items-center text-muted-foreground">
      <Spinner />
    </div>
  ),
});

const STATUS: Record<DocChannelStatus, { label: string; dot: string }> = {
  connecting: { label: "Connecting…", dot: "bg-drafting" },
  live: { label: "Live: everyone here sees each other's typing", dot: "bg-done" },
  offline: { label: "Offline: your changes save, but others won't see them until you're back", dot: "bg-destructive" },
};

/** A doc made from a whiteboard: title bar with who's here, then the editor on a page. */
export function DocView({ doc }: { doc: DocData }) {
  const router = useRouter();
  const { me, others, announce } = useGameLive();
  const [status, setStatus] = useState<DocChannelStatus>("connecting");
  const [save, setSave] = useState<SaveState>("saved");
  const [deleting, setDeleting] = useState(false);
  const editorHandle = useRef<DocEditorHandle | null>(null);
  const here = others.filter((person) => person.page === `docs/${doc.id}`);

  async function remove() {
    try {
      await api(`/api/docs/${doc.id}`, { method: "DELETE" });
      announce("docs");
      toast.success(`Deleted ${doc.title}`);
      router.push(boardHref(doc.gameId, doc.boardId));
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2 sm:px-4">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" asChild>
              <Link href={boardHref(doc.gameId, doc.boardId)} aria-label={`Back to ${doc.boardName}`}>
                <ArrowLeftIcon />
              </Link>
            </Button>
          </TooltipTrigger>
          <TooltipContent>Back to {doc.boardName}</TooltipContent>
        </Tooltip>
        <FileTextIcon className="size-4 shrink-0 text-brand" />
        <TitleField doc={doc} onRenamed={() => announce("docs")} />
        <Link
          href={boardHref(doc.gameId, doc.boardId)}
          className="hidden shrink-0 items-center gap-1 rounded-md px-1.5 py-0.5 text-xs text-muted-foreground hover:bg-muted hover:text-foreground md:flex"
        >
          <PresentationIcon className="size-3.5" />
          {doc.boardName}
        </Link>
        <div className="ml-auto flex shrink-0 items-center gap-2 sm:gap-3">
          <div className="flex -space-x-1.5">
            {here.map((person) => (
              <Tooltip key={person.id}>
                <TooltipTrigger asChild>
                  <span className="rounded-full ring-2 ring-background">
                    <Monogram name={person.username} className="size-7 rounded-full font-sans text-xs" />
                  </span>
                </TooltipTrigger>
                <TooltipContent>{person.username} is here</TooltipContent>
              </Tooltip>
            ))}
          </div>
          <SaveIndicator status={save} onRetry={() => editorHandle.current?.retry()} />
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className={cn("size-2 rounded-full", STATUS[status].dot)} />
                <span className="sr-only">{STATUS[status].label}</span>
              </span>
            </TooltipTrigger>
            <TooltipContent>{STATUS[status].label}</TooltipContent>
          </Tooltip>
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Doc actions">
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem variant="destructive" onSelect={() => setDeleting(true)}>
                <Trash2Icon />
                Delete doc
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </header>
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto bg-muted/40">
        {me ? (
          <DocEditor doc={doc} me={me} onStatus={setStatus} onSave={setSave} handleRef={editorHandle} />
        ) : (
          <div className="grid h-64 place-items-center text-muted-foreground">
            <Spinner />
          </div>
        )}
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${doc.title}?`}
        description="The doc and everything written in it will be deleted for everyone. The whiteboard keeps its text, but its link to this doc will lead nowhere."
        confirmLabel="Delete doc"
        onConfirm={remove}
      />
    </div>
  );
}

/** The doc's name, edited in place like a Google Docs file name. Saves on Enter or when leaving it. */
function TitleField({ doc, onRenamed }: { doc: DocData; onRenamed: () => void }) {
  const router = useRouter();
  const [value, setValue] = useState(doc.title);
  const editing = useRef(false);
  const saved = useRef(doc.title);

  // Someone else renamed it: follow, unless it's being edited here.
  useEffect(() => {
    saved.current = doc.title;
    if (!editing.current) setValue(doc.title);
  }, [doc.title]);

  async function commit() {
    editing.current = false;
    const title = value.trim().replace(/\s+/g, " ");
    if (!title || title === saved.current) {
      setValue(saved.current);
      return;
    }
    try {
      await api(`/api/docs/${doc.id}`, { method: "PATCH", body: { title } });
      saved.current = title;
      setValue(title);
      onRenamed();
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      setValue(saved.current);
    }
  }

  return (
    <input
      value={value}
      aria-label="Doc title"
      maxLength={200}
      onFocus={() => (editing.current = true)}
      onChange={(event) => setValue(event.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(event) => {
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          setValue(saved.current);
          editing.current = false;
          requestAnimationFrame(() => (document.activeElement as HTMLElement | null)?.blur());
        }
      }}
      className="min-w-0 flex-1 truncate rounded-md border border-transparent bg-transparent px-1.5 py-0.5 font-serif text-lg font-medium outline-none hover:border-border focus:border-ring focus:ring-3 focus:ring-ring/30 sm:max-w-md"
    />
  );
}
