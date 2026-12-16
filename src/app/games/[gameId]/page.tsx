import { EllipsisIcon, BrushIcon, ImagesIcon, MapIcon, PresentationIcon, RouteIcon, ScrollTextIcon, UsersRoundIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { RelativeTime } from "@/components/app/relative-time";
import { GameActions } from "@/components/games/game-actions";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { plural } from "@/lib/format";
import { boardsHref, studioHref, designsHref, charactersHref, mapsHref, questsHref, storyHref } from "@/lib/routes";
import { requirePlayerPage } from "@/server/auth";
import { getGameCached } from "@/server/cached";
import { toId } from "@/server/http";

export async function generateMetadata({ params }: PageProps<"/games/[gameId]">): Promise<Metadata> {
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  return { title: game?.title ?? "Game" };
}

export default function GameOverviewPage({ params }: PageProps<"/games/[gameId]">) {
  return (
    <div className="scroll-quiet min-h-0 flex-1 overflow-y-auto">
      <Suspense fallback={<OverviewSkeleton />}>
        <Overview params={params} />
      </Suspense>
    </div>
  );
}

async function Overview({ params }: { params: Promise<{ gameId: string }> }) {
  await requirePlayerPage();
  const id = toId((await params).gameId);
  const game = id ? await getGameCached(id) : null;
  if (!game) notFound();

  const sections = [
    { href: storyHref(game.id), icon: RouteIcon, title: "Story", count: plural(game.arcCount, "arc"), text: "The main progression, and each character's role in every arc." },
    { href: questsHref(game.id), icon: ScrollTextIcon, title: "Quests", count: plural(game.questCount, "quest"), text: "Main and side quests: objectives, cast, rewards and consequences." },
    { href: charactersHref(game.id), icon: UsersRoundIcon, title: "Characters", count: plural(game.characterCount, "character"), text: "Sheets, stats, relationships and voice lines." },
    { href: mapsHref(game.id), icon: MapIcon, title: "Maps", count: plural(game.mapCount, "map"), text: "Generated and painted world maps with named places." },
    { href: boardsHref(game.id), icon: PresentationIcon, title: "Whiteboards", count: plural(game.boardCount, "board"), text: "Draw together, live." },
    { href: designsHref(game.id), icon: ImagesIcon, title: "Designs", count: plural(game.designCount, "design"), text: "Browse drafts and final artwork." },
    { href: studioHref(game.id), icon: BrushIcon, title: "Art Studio", count: "Draw", text: "Paint in layers and share editable artwork." },
  ];

  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {game.genre && <p className="text-sm text-muted-foreground">{game.genre}</p>}
          <h1 className="mt-1 font-serif text-4xl font-medium tracking-tight">{game.title}</h1>
        </div>
        <GameActions
          game={game}
          trigger={
            <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${game.title}`} className="text-muted-foreground">
              <EllipsisIcon />
            </Button>
          }
        />
      </div>
      <p className="mt-4 max-w-2xl text-[15px] leading-relaxed whitespace-pre-line text-muted-foreground">
        {game.description || <span className="italic opacity-70">No pitch yet. Add one from the … menu.</span>}
      </p>
      <p className="mt-3 text-xs text-muted-foreground/80">
        Edited <RelativeTime date={game.updatedAt} />
        {game.updatedBy && <> by {game.updatedBy}</>}
      </p>

      <div className="mt-10 grid gap-3 sm:grid-cols-2">
        {sections.map((section) => (
          <Link
            key={section.href}
            href={section.href}
            className="group flex gap-3 rounded-2xl border bg-card p-4 transition-[border-color,box-shadow] outline-none hover:border-foreground/15 hover:shadow-[0_12px_32px_-18px_rgb(0_0_0/0.25)] focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand">
              <section.icon className="size-4" />
            </span>
            <span className="min-w-0">
              <span className="flex items-baseline gap-2">
                <span className="font-medium">{section.title}</span>
                <span className="text-xs text-muted-foreground tabular-nums">{section.count}</span>
              </span>
              <span className="mt-0.5 block text-sm leading-relaxed text-muted-foreground">{section.text}</span>
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div className="mx-auto w-full max-w-4xl px-5 py-8 sm:px-8 sm:py-12">
      <Skeleton className="h-10 w-72" />
      <Skeleton className="mt-4 h-16 w-full max-w-2xl" />
      <div className="mt-10 grid gap-3 sm:grid-cols-2">
        {Array.from({ length: 5 }, (_, index) => (
          <Skeleton key={index} className="h-24 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}
