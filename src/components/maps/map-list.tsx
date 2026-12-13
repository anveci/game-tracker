"use client";

import { MapIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { SectionHeader } from "@/components/games/section-page";
import { useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import type { MapSummary } from "@/lib/map/model";

import { CombineMapsButton } from "./combine-dialog";
import { MapCard } from "./map-card";
import { NewMapDialog } from "./map-dialogs";

/** The game's maps, as cards with previews. */
export function MapList({ gameId, gameName, maps }: { gameId: number; gameName: string; maps: MapSummary[] }) {
  const [creating, setCreating] = useState(false);
  const { announce, others } = useGameLive();

  const newButton = (
    <Button onClick={() => setCreating(true)}>
      <PlusIcon />
      New map
    </Button>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <SectionHeader
        title="Maps"
        description="Generate terrain from a seed, shape it, draw roads and rivers, and pin the places your quests happen."
        actions={
          maps.length > 0 ? (
            <>
              <CombineMapsButton gameId={gameId} gameName={gameName} maps={maps} />
              {newButton}
            </>
          ) : undefined
        }
      />
      <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto px-5 py-8 sm:px-8">
        {maps.length === 0 ? (
          <Empty className="rounded-2xl border border-dashed py-16">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <MapIcon />
              </EmptyMedia>
              <EmptyTitle className="font-serif text-xl font-medium">No maps yet</EmptyTitle>
              <EmptyDescription className="max-w-md">
                Generate a world map, a region or a single dungeon level. Places you pin on it can be linked from quests.
              </EmptyDescription>
            </EmptyHeader>
            <EmptyContent>{newButton}</EmptyContent>
          </Empty>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {maps.map((map) => {
              const here = others.filter((person) => person.page === `maps/${map.id}`);
              return (
                <div key={map.id} className="relative">
                  <MapCard map={map} game={{ name: gameName, maps }} />
                  {here.length > 0 && (
                    <span className="pointer-events-none absolute top-2 right-2 flex items-center gap-1.5 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium shadow-sm">
                      <span aria-hidden className="size-1.5 rounded-full bg-done" />
                      {here.map((person) => person.username).join(", ")}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      <NewMapDialog
        open={creating}
        onOpenChange={setCreating}
        gameId={gameId}
        gameName={gameName}
        onCreated={() => announce("maps")}
      />
    </div>
  );
}
