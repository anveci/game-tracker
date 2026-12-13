import { Gamepad2Icon } from "lucide-react";
import { connection } from "next/server";
import { Suspense } from "react";

import { AppMark } from "@/components/app/app-mark";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { PlayerMenu } from "@/components/auth/player-menu";
import { GameCard } from "@/components/games/game-card";
import { NewGameButton } from "@/components/games/new-game-button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { requirePlayerPage } from "@/server/auth";
import { listGames } from "@/server/games";

export default function HomePage() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-6xl flex-col px-5 pb-20 sm:px-8">
      <header className="flex h-16 items-center justify-between gap-2">
        <AppMark />
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Suspense fallback={<Skeleton className="h-8 w-24" />}>
            <Me />
          </Suspense>
        </div>
      </header>

      <section className="mt-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 sm:mt-14">
        <div>
          <h1 className="font-serif text-4xl font-medium tracking-tight sm:text-5xl">Your games</h1>
          <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
            Plan the story together: who&apos;s who and what they do in each arc, the main and side quests, the maps,
            and a whiteboard everyone draws on at once.
          </p>
        </div>
        <NewGameButton />
      </section>

      <Suspense fallback={<GameGridSkeleton />}>
        <GameGrid />
      </Suspense>
    </div>
  );
}

async function Me() {
  const player = await requirePlayerPage();
  return <PlayerMenu player={player} />;
}

async function GameGrid() {
  await connection();
  const games = await listGames();

  if (games.length === 0) {
    return (
      <Empty className="mt-12 rounded-2xl border border-dashed py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Gamepad2Icon />
          </EmptyMedia>
          <EmptyTitle className="font-serif text-xl font-medium">No games yet</EmptyTitle>
          <EmptyDescription>Start one with a working title. Everyone who signs in will see it.</EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="flex-row justify-center">
          <NewGameButton />
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <div className="mt-10 grid gap-4 md:grid-cols-2">
      {games.map((game) => (
        <GameCard key={game.id} game={game} />
      ))}
    </div>
  );
}

function GameGridSkeleton() {
  return (
    <div className="mt-10 grid gap-4 md:grid-cols-2">
      {Array.from({ length: 2 }, (_, index) => (
        <Skeleton key={index} className="h-40 rounded-2xl" />
      ))}
    </div>
  );
}
