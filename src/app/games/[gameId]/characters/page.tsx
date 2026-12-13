import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { CastEditor } from "@/components/characters/cast-editor";
import { EditorSkeleton } from "@/components/games/editor-skeleton";
import { listArcRoles, listArcs } from "@/server/arcs";
import { requirePlayerPage } from "@/server/auth";
import { getGameCached } from "@/server/cached";
import { listCharacters } from "@/server/characters";
import { toId } from "@/server/http";
import { listQuestBriefs } from "@/server/quests";
import { listRelationships } from "@/server/relationships";
import { listVoiceLines } from "@/server/voice-lines";

export const metadata: Metadata = { title: "Characters" };

export default function CharactersPage({ params }: PageProps<"/games/[gameId]/characters">) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <Characters params={params} />
    </Suspense>
  );
}

async function Characters({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  const [characters, arcs, roles, relationships, lines, quests] = await Promise.all([
    listCharacters(game.id),
    listArcs(game.id),
    listArcRoles(game.id),
    listRelationships(game.id),
    listVoiceLines(game.id),
    listQuestBriefs(game.id),
  ]);
  return (
    <CastEditor
      gameId={game.id}
      characters={characters}
      arcs={arcs}
      roles={roles}
      relationships={relationships}
      lines={lines}
      quests={quests}
    />
  );
}
