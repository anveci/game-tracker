import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { MapList } from "@/components/maps/map-list";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePlayerPage } from "@/server/auth";
import { getGameCached } from "@/server/cached";
import { toId } from "@/server/http";
import { listMaps } from "@/server/maps";

export const metadata: Metadata = { title: "Maps" };

export default function MapsPage({ params }: PageProps<"/games/[gameId]/maps">) {
  return (
    <Suspense
      fallback={
        <div className="grid gap-3 px-5 py-8 sm:grid-cols-2 sm:px-8 xl:grid-cols-3">
          {Array.from({ length: 3 }, (_, index) => (
            <Skeleton key={index} className="aspect-[3/2.4] rounded-xl" />
          ))}
        </div>
      }
    >
      <Maps params={params} />
    </Suspense>
  );
}

async function Maps({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  return <MapList gameId={game.id} gameName={game.title} maps={await listMaps(game.id)} />;
}
