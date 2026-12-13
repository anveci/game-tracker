import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { MapEditor, MapEditorSkeleton } from "@/components/maps/map-editor";
import { requirePlayerPage } from "@/server/auth";
import { getGameCached } from "@/server/cached";
import { toId } from "@/server/http";
import { getMap, listMaps } from "@/server/maps";
import { listQuests } from "@/server/quests";

export const metadata: Metadata = { title: "Map" };

export default function MapPage({ params }: PageProps<"/games/[gameId]/maps/[mapId]">) {
  return (
    <Suspense fallback={<MapEditorSkeleton />}>
      <MapLoader params={params} />
    </Suspense>
  );
}

async function MapLoader({ params }: { params: Promise<{ gameId: string; mapId: string }> }) {
  await requirePlayerPage();
  const { gameId, mapId } = await params;
  const id = toId(mapId);
  const map = id ? await getMap(id) : null;
  if (!map || map.gameId !== toId(gameId)) notFound();
  const [game, maps, quests] = await Promise.all([getGameCached(map.gameId), listMaps(map.gameId), listQuests(map.gameId)]);
  if (!game) notFound();
  const here = quests
    .filter((quest) => quest.places.some((place) => place.mapId === map.id))
    .map(({ id: questId, title, kind, status, arcId, giverId, places }) => ({ id: questId, title, kind, status, arcId, giverId, places }));
  return <MapEditor key={map.id} map={map} game={{ id: game.id, name: game.title, maps }} quests={here} />;
}
