import { EllipsisIcon, MapIcon } from "lucide-react";
import Link from "next/link";

import { RelativeTime } from "@/components/app/relative-time";
import { MapActions } from "@/components/maps/map-dialogs";
import { Button } from "@/components/ui/button";
import { plural } from "@/lib/format";
import { changedSources } from "@/lib/map/placement";
import type { MapSummary } from "@/lib/map/model";
import { mapHref, mapThumbnailUrl } from "@/lib/routes";

export function MapCard({ map, game }: { map: MapSummary; game: { name: string; maps: MapSummary[] } }) {
  const changed = changedSources(map, game.maps);
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border bg-card transition-[border-color,box-shadow] has-[a:focus-visible]:ring-3 has-[a:focus-visible]:ring-ring/50 hover:border-foreground/15 hover:shadow-[0_12px_32px_-18px_rgb(0_0_0/0.25)]">
      <div className="relative aspect-[3/2] overflow-hidden border-b bg-muted">
        {map.hasThumbnail ? (
          // A small preview from the app's own API; next/image would only re-encode it.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={mapThumbnailUrl(map.id, map.revision)}
            alt=""
            loading="lazy"
            className="size-full object-cover transition-transform duration-500 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="grid size-full place-items-center text-muted-foreground/60">
            <MapIcon className="size-7" />
          </div>
        )}
        {changed > 0 && (
          <span className="absolute top-2 left-2 flex items-center gap-1.5 rounded-full bg-background/90 px-2 py-0.5 text-[11px] font-medium shadow-sm">
            <span aria-hidden className="size-1.5 rounded-full bg-brand" />
            {plural(changed, "map")} changed · sync to update
          </span>
        )}
      </div>
      <div className="flex items-start gap-3 p-4">
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-serif text-lg leading-tight font-medium">
            <Link href={mapHref(map.gameId, map.id)} className="outline-none after:absolute after:inset-0 after:rounded-xl">
              {map.name}
            </Link>
          </h3>
          <p className="mt-1 truncate text-xs text-muted-foreground">
            {plural(map.locationCount, "location")} · Edited <RelativeTime date={map.updatedAt} />
          </p>
        </div>
        <MapActions
          map={map}
          game={game}
          trigger={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={`Actions for ${map.name}`}
              className="relative z-10 -mt-1 -mr-1.5 text-muted-foreground opacity-70 group-hover:opacity-100 aria-expanded:opacity-100"
            >
              <EllipsisIcon />
            </Button>
          }
        />
      </div>
    </article>
  );
}
