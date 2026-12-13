import { notFound } from "next/navigation";
import { Suspense } from "react";

import { GameSidebar, GameSidebarSkeleton } from "@/components/games/game-sidebar";
import { GameLiveConnect, GameLiveProvider } from "@/components/live/game-live";
import { requirePlayerPage } from "@/server/auth";
import { getGameCached } from "@/server/cached";
import { toId } from "@/server/http";

export default function GameLayout({ children, params }: LayoutProps<"/games/[gameId]">) {
  return (
    // The live channel (presence, refresh hints) wraps the whole game, sidebar and page alike.
    <GameLiveProvider>
      <Suspense>
        <GameLiveConnect />
      </Suspense>
      <div className="flex h-dvh flex-col overflow-hidden md:flex-row">
        <Suspense fallback={<GameSidebarSkeleton />}>
          <Sidebar params={params} />
        </Suspense>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
      </div>
    </GameLiveProvider>
  );
}

async function Sidebar({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  return <GameSidebar game={game} />;
}
