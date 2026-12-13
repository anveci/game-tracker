import { EllipsisIcon } from "lucide-react";
import Link from "next/link";

import { Monogram } from "@/components/app/monogram";
import { RelativeTime } from "@/components/app/relative-time";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import type { GameSummary } from "@/lib/model";
import { gameHref } from "@/lib/routes";

import { GameActions } from "./game-actions";

export function GameCard({ game }: { game: GameSummary }) {
  return (
    <article className="group relative flex gap-4 rounded-2xl border bg-card p-4 transition-[border-color,box-shadow] has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50 hover:border-foreground/15 hover:shadow-[0_12px_32px_-18px_rgb(0_0_0/0.25)]">
      <Monogram name={game.title} className="size-16 rounded-xl text-3xl" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h2 className="truncate font-serif text-xl leading-tight font-medium tracking-tight">
              {/* Stretched link: the whole card opens the game, while the menu stays a separate control. */}
              <Link href={gameHref(game.id)} className="outline-none after:absolute after:inset-0 after:rounded-2xl">
                {game.title}
              </Link>
            </h2>
            {game.genre && <p className="mt-0.5 truncate text-xs text-muted-foreground">{game.genre}</p>}
          </div>
          <GameActions
            game={game}
            trigger={
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${game.title}`}
                className="relative z-10 -mt-1 -mr-1.5 text-muted-foreground opacity-70 group-hover:opacity-100 aria-expanded:opacity-100"
              >
                <EllipsisIcon />
              </Button>
            }
          />
        </div>
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
          {game.description || <span className="italic opacity-70">No pitch yet.</span>}
        </p>
        <div className="mt-auto flex flex-wrap items-center gap-x-3 gap-y-1 pt-4 text-xs text-muted-foreground/80">
          <span>{plural(game.arcCount, "arc")}</span>
          <span>{plural(game.questCount, "quest")}</span>
          <span>{plural(game.characterCount, "character")}</span>
          <span className="ml-auto">
            Edited <RelativeTime date={game.updatedAt} />
            {game.updatedBy && <> by {game.updatedBy}</>}
          </span>
        </div>
      </div>
    </article>
  );
}
