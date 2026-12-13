import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EditorSkeleton } from "@/components/games/editor-skeleton";
import { StoryEditor } from "@/components/story/story-editor";
import { listArcRoles, listArcs } from "@/server/arcs";
import { requirePlayerPage } from "@/server/auth";
import { getGameCached } from "@/server/cached";
import { listCharacterBriefs } from "@/server/characters";
import { toId } from "@/server/http";
import { listQuestBriefs } from "@/server/quests";

export const metadata: Metadata = { title: "Story" };

export default function StoryPage({ params }: PageProps<"/games/[gameId]/story">) {
  return (
    <Suspense fallback={<EditorSkeleton />}>
      <Story params={params} />
    </Suspense>
  );
}

async function Story({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  const [arcs, characters, roles, quests] = await Promise.all([
    listArcs(game.id),
    listCharacterBriefs(game.id),
    listArcRoles(game.id),
    listQuestBriefs(game.id),
  ]);
  return <StoryEditor gameId={game.id} arcs={arcs} characters={characters} roles={roles} quests={quests} />;
}
