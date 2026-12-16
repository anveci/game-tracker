import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { Studio } from "@/components/studio/studio";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePlayerPage } from "@/server/auth";
import { snapshots } from "@/server/art";
import { getGameCached } from "@/server/cached";
import { toId } from "@/server/http";

export const metadata: Metadata = { title: "Art Studio" };

export default function StudioPage({ params }: PageProps<"/games/[gameId]/studio">) {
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
      <Gallery params={params} />
    </Suspense>
  );
}

async function Gallery({ params }: { params: Promise<{ gameId: string }> }) {
  const player = await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  return <Studio key={player.id + game.id} userId={player.id} gameId={game.id} shared={await snapshots(game.id)} />;
}
