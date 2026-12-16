import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { DesignGallery } from "@/components/games/design-gallery";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePlayerPage } from "@/server/auth";
import { listDesigns } from "@/server/designs";
import { getGameCached } from "@/server/cached";
import { toId } from "@/server/http";

export const metadata: Metadata = { title: "Designs" };

export default function DesignsPage({ params }: PageProps<"/games/[gameId]/designs">) {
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
      <Designs params={params} />
    </Suspense>
  );
}

async function Designs({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();
  return <DesignGallery gameId={game.id} designs={await listDesigns(game.id)} />;
}
