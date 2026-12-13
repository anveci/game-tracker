import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BoardView } from "@/components/boards/board-view";
import { Spinner } from "@/components/ui/spinner";
import { requirePlayerPage } from "@/server/auth";
import { getBoard, listElements } from "@/server/boards";
import { listBoardDocs } from "@/server/docs";
import { toId } from "@/server/http";

export const metadata: Metadata = { title: "Whiteboard" };

export default function BoardPage({ params }: PageProps<"/games/[gameId]/boards/[boardId]">) {
  return (
    <Suspense
      fallback={
        <div className="grid h-full place-items-center text-muted-foreground">
          <Spinner />
        </div>
      }
    >
      <Board params={params} />
    </Suspense>
  );
}

async function Board({ params }: { params: Promise<{ gameId: string; boardId: string }> }) {
  await requirePlayerPage();
  const { gameId, boardId } = await params;
  const id = toId(boardId);
  const board = id ? await getBoard(id) : null;
  if (!board || board.gameId !== toId(gameId)) notFound();
  // Keyed by board so moving between boards starts a fresh canvas and channel.
  const [elements, docs] = await Promise.all([listElements(board.id), listBoardDocs(board.id)]);
  return <BoardView key={board.id} board={board} elements={elements} docs={docs} />;
}
