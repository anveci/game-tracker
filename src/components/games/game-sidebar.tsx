"use client";

import {
  ChevronLeftIcon,
  LayoutGridIcon,
  BrushIcon,
  ImagesIcon,
  MapIcon,
  MenuIcon,
  PresentationIcon,
  RouteIcon,
  ScrollTextIcon,
  UsersRoundIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

import { Monogram } from "@/components/app/monogram";
import { ThemeToggle } from "@/components/app/theme-toggle";
import { PlayerMenu } from "@/components/auth/player-menu";
import { type Online, useGameLive } from "@/components/live/game-live";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Game } from "@/lib/model";
import { boardsHref, studioHref, designsHref, charactersHref, gameHref, mapsHref, questsHref, storyHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** The section a presence `page` belongs to: docs are made from whiteboards, so they count there. */
const sectionOf = (page: string) => {
  const first = page.split("/")[0];
  return first === "docs" ? "boards" : first;
};

/** The sections of a game, in sidebar order. `page` is the URL segment presence reports. */
const SECTIONS = [
  { page: "story", label: "Story", icon: RouteIcon, href: storyHref, count: (game: Game) => game.arcCount },
  { page: "quests", label: "Quests", icon: ScrollTextIcon, href: questsHref, count: (game: Game) => game.questCount },
  { page: "characters", label: "Characters", icon: UsersRoundIcon, href: charactersHref, count: (game: Game) => game.characterCount },
  { page: "maps", label: "Maps", icon: MapIcon, href: mapsHref, count: (game: Game) => game.mapCount },
  { page: "boards", label: "Whiteboards", icon: PresentationIcon, href: boardsHref, count: (game: Game) => game.boardCount },
  { page: "designs", label: "Designs", icon: ImagesIcon, href: designsHref, count: (game: Game) => game.designCount },
  { page: "studio", label: "Art Studio", icon: BrushIcon, href: studioHref, count: () => undefined },
] as const;

export function GameSidebar({ game }: { game: Game }) {
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <>
      <aside className="hidden w-60 shrink-0 flex-col border-r bg-sidebar md:flex">
        <SidebarContent game={game} />
      </aside>

      <div className="flex h-12 shrink-0 items-center gap-2 border-b bg-sidebar px-2 md:hidden">
        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Open navigation">
              <MenuIcon />
            </Button>
          </SheetTrigger>
          <SheetContent side="left" className="w-72 gap-0 bg-sidebar p-0" showCloseButton={false}>
            <SheetHeader className="sr-only">
              <SheetTitle>{game.title}</SheetTitle>
              <SheetDescription>Sections of this game</SheetDescription>
            </SheetHeader>
            <SidebarContent game={game} onNavigate={() => setSheetOpen(false)} />
          </SheetContent>
        </Sheet>
        <span className="truncate font-serif text-[15px] font-medium">{game.title}</span>
      </div>
    </>
  );
}

function SidebarContent({ game, onNavigate }: { game: Game; onNavigate?: () => void }) {
  const pathname = usePathname();
  const { me, others } = useGameLive();
  const overview = gameHref(game.id);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex h-12 shrink-0 items-center justify-between pr-2 pl-3">
        <Link
          href="/"
          onClick={onNavigate}
          className="inline-flex items-center gap-1 rounded-md px-1 py-0.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeftIcon className="size-3.5" />
          All games
        </Link>
        <ThemeToggle />
      </div>

      <Link
        href={overview}
        onClick={onNavigate}
        className="mx-2 flex items-center gap-3 rounded-xl p-2 transition-colors hover:bg-sidebar-accent"
      >
        <Monogram name={game.title} className="size-9" />
        <div className="min-w-0">
          <div className="truncate font-serif text-[15px] leading-tight font-medium">{game.title}</div>
          {game.genre && <div className="mt-0.5 truncate text-xs text-muted-foreground">{game.genre}</div>}
        </div>
      </Link>

      <nav className="mt-3 grid gap-0.5 px-2">
        <SidebarLink href={overview} active={pathname === overview} onNavigate={onNavigate}>
          <LayoutGridIcon />
          Overview
        </SidebarLink>
        {SECTIONS.map((section) => {
          const href = section.href(game.id);
          const here = others.filter((person) => sectionOf(person.page) === section.page);
          return (
            <SidebarLink
              key={section.page}
              href={href}
              active={pathname.startsWith(href)}
              onNavigate={onNavigate}
              count={section.count(game)}
              people={here}
            >
              <section.icon />
              {section.label}
            </SidebarLink>
          );
        })}
      </nav>

      <div className="mt-auto grid gap-2 border-t p-2">
        {others.length > 0 && (
          <div className="px-2 pt-1">
            <div className="text-xs text-muted-foreground">Here now</div>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {others.map((person) => (
                <Tooltip key={person.id}>
                  <TooltipTrigger asChild>
                    <span>
                      <Monogram name={person.username} className="size-6 rounded-md text-xs ring-2 ring-sidebar" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {person.username}
                    {person.page ? ` · ${person.page.split("/")[0]}` : " · overview"}
                  </TooltipContent>
                </Tooltip>
              ))}
            </div>
          </div>
        )}
        {me ? <PlayerMenu player={me} className="w-full" /> : <Skeleton className="h-8" />}
      </div>
    </div>
  );
}

function SidebarLink({
  href,
  active,
  onNavigate,
  count,
  people = [],
  children,
}: {
  href: string;
  active: boolean;
  onNavigate?: () => void;
  count?: number;
  /** Others on this section right now. */
  people?: Online[];
  children: React.ReactNode;
}) {
  return (
    <Link
      href={href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-8 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors [&_svg]:size-4 [&_svg]:shrink-0",
        active
          ? "bg-sidebar-accent font-medium text-foreground"
          : "text-muted-foreground hover:bg-sidebar-accent/60 hover:text-foreground",
      )}
    >
      {children}
      <span className="ml-auto flex items-center gap-1.5">
        {people.length > 0 && (
          <span
            className="size-1.5 rounded-full bg-brand"
            title={people.map((person) => person.username).join(", ")}
            aria-label={`${people.length} here now`}
          />
        )}
        {count !== undefined && count > 0 && (
          <span className="text-xs font-normal text-muted-foreground tabular-nums">{count}</span>
        )}
      </span>
    </Link>
  );
}

export function GameSidebarSkeleton() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col gap-3 border-r bg-sidebar p-3 md:flex">
      <Skeleton className="h-5 w-24" />
      <div className="flex items-center gap-3 p-1">
        <Skeleton className="size-9 rounded-lg" />
        <div className="grid flex-1 gap-1.5">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-3 w-20" />
        </div>
      </div>
      <div className="mt-2 grid gap-1.5">
        {Array.from({ length: 6 }, (_, index) => (
          <Skeleton key={index} className="h-7" />
        ))}
      </div>
    </aside>
  );
}
