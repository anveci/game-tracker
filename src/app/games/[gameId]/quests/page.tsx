import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EditorSkeleton } from "@/components/games/editor-skeleton";
import { QuestEditor } from "@/components/quests/quest-editor";
import { listArcs } from "@/server/arcs";
import { requirePlayerPage } from "@/server/auth";
import { getGameCached } from "@/server/cached";
import { listCharacterBriefs } from "@/server/characters";
import { toId } from "@/server/http";
import { listMapPlaces } from "@/server/maps";
import { listQuests } from "@/server/quests";
import { listVoiceLines } from "@/server/voice-lines";

export const metadata: Metadata = { title: "Quests" };

export default function QuestsPage({ params }: PageProps<"/games/[gameId]/quests">) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <Quests params={params} />
    </Suspense>
  );
}

async function Quests({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  const [quests, arcs, characters, maps, lines] = await Promise.all([
    listQuests(game.id),
    listArcs(game.id),
    listCharacterBriefs(game.id),
    listMapPlaces(game.id),
    listVoiceLines(game.id),
  ]);
  return <QuestEditor gameId={game.id} quests={quests} arcs={arcs} characters={characters} maps={maps} lines={lines} />;
}
