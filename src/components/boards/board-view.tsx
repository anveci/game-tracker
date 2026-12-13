"use client";

import { ArrowLeftIcon } from "lucide-react";
import { useTheme } from "next-themes";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";

import { Monogram } from "@/components/app/monogram";
import { useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { BoardElement, BoardSummary, DocSummary } from "@/lib/model";
import { boardsHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { CanvasStatus } from "./board-canvas";
import type { Person } from "./board-sync";

const BoardCanvas = dynamic(() => import("./board-canvas"), {
  ssr: false,
  loading: () => (
    <div className="grid h-full place-items-center text-muted-foreground">
      <Spinner />
    </div>
  ),
});

const STATUS: Record<CanvasStatus, { label: string; dot: string }> = {
  connecting: { label: "Connecting…", dot: "bg-drafting" },
  live: { label: "Live", dot: "bg-done" },
  offline: { label: "Offline: changes save but others won't see them until you're back", dot: "bg-destructive" },
};

/** One whiteboard, full height, with who's on it. */
export function BoardView({ board, elements, docs }: { board: BoardSummary; elements: BoardElement[]; docs: DocSummary[] }) {
  const { me } = useGameLive();
  const { resolvedTheme } = useTheme();
  const [people, setPeople] = useState<Person[]>([]);
  const [status, setStatus] = useState<CanvasStatus>("connecting");

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex h-12 shrink-0 items-center gap-2 border-b px-2 sm:px-4">
        <Button variant="ghost" size="icon-sm" asChild>
          <Link href={boardsHref(board.gameId)} aria-label="All whiteboards">
            <ArrowLeftIcon />
          </Link>
        </Button>
        <h1 className="min-w-0 truncate font-serif text-lg font-medium">{board.name}</h1>
        <div className="ml-auto flex items-center gap-3">
          <div className="flex -space-x-1.5">
            {people.map((person) => (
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
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className={cn("size-2 rounded-full", STATUS[status].dot)} />
                <span className="hidden sm:inline">{status === "offline" ? "Offline" : STATUS[status].label}</span>
              </span>
            </TooltipTrigger>
            <TooltipContent>{STATUS[status].label}</TooltipContent>
          </Tooltip>
        </div>
      </header>
      <div className="relative min-h-0 flex-1">
        {me ? (
          <BoardCanvas
            boardId={board.id}
            gameId={board.gameId}
            me={me}
            elements={elements}
            docs={docs}
            background={board.background}
            dark={resolvedTheme === "dark"}
            onPeople={setPeople}
            onStatus={setStatus}
          />
        ) : (
          <div className="grid h-full place-items-center text-muted-foreground">
            <Spinner />
          </div>
        )}
      </div>
    </div>
  );
}
