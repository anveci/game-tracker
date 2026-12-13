import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BoardList } from "@/components/boards/board-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePlayerPage } from "@/server/auth";
import { listBoards } from "@/server/boards";
import { getGameCached } from "@/server/cached";
import { toId } from "@/server/http";

export const metadata: Metadata = { title: "Whiteboards" };

export default function BoardsPage({ params }: PageProps<"/games/[gameId]/boards">) {
  return (
    <Suspense
      fallback={
        <div className="grid gap-3 px-5 py-8 sm:grid-cols-2 sm:px-8 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="h-40 rounded-2xl" />
          ))}
        </div>
      }
    >
      <Boards params={params} />
    </Suspense>
  );
}

async function Boards({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  return <BoardList gameId={game.id} boards={await listBoards(game.id)} />;
}
