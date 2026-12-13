"use client";

import { MapIcon, RefreshCwIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { RelativeTime } from "@/components/app/relative-time";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { plural } from "@/lib/format";
import { sourceStatuses, type SourceStatus } from "@/lib/map/placement";
import type { CombineInfo, MapSummary } from "@/lib/map/model";
import { mapHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

const STATUS_LABEL: Record<SourceStatus["status"], string> = {
  current: "Up to date",
  changed: "Changed",
  deleted: "Part kept as it is",
};

/**
 * The combined map's Sync button: a dot when its maps changed since the last sync, and a popover listing
 * them, with "Sync now" and "Rearrange…".
 */
export function SyncButton({
  combine,
  maps,
  gameId,
  syncing,
  onOpen,
  onSync,
  onRearrange,
  onUnlink,
}: {
  combine: CombineInfo;
  /** The game's maps as last listed. */
  maps: MapSummary[];
  gameId: number;
  syncing: boolean;
  /** The popover opened: a moment to fetch the maps afresh. */
  onOpen: () => void;
  onSync: () => void;
  onRearrange: () => void;
  onUnlink: () => void;
}) {
  const [open, setOpen] = useState(false);
  const statuses = sourceStatuses(combine, maps);
  const byId = new Map(maps.map((map) => [map.id, map]));
  const changed = statuses.filter((item) => item.status === "changed").length;
  const remaining = statuses.filter((item) => item.status !== "deleted").length;

  const close = (then: () => void) => () => {
    setOpen(false);
    then();
  };

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) onOpen();
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          aria-label={changed > 0 ? `Sync: ${plural(changed, "map")} changed` : "Sync with its maps"}
          className="gap-1.5 px-2"
        >
          {syncing ? <Spinner /> : <RefreshCwIcon />}
          <span className="hidden sm:inline">Sync</span>
          {changed > 0 && !syncing && <span aria-hidden className="size-1.5 rounded-full bg-brand" />}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 gap-3 p-3">
        <PopoverHeader>
          <PopoverTitle>
            {remaining === 0
              ? "Its maps were all deleted"
              : changed > 0
                ? `${plural(changed, "map")} changed since the last sync`
                : "Up to date with its maps"}
          </PopoverTitle>
          <PopoverDescription className="text-xs leading-relaxed">
            {remaining === 0
              ? "Everything that came from them stays as it is. Unlink it to make it an ordinary map."
              : "Syncing brings in what changed on the maps it was made from. What you changed on this map stays."}
          </PopoverDescription>
        </PopoverHeader>

        <ul className="scroll-quiet grid max-h-60 gap-px overflow-y-auto">
          {statuses.map((item) => {
            const map = byId.get(item.mapId);
            return (
              <li key={item.mapId} className="flex items-center gap-2 rounded-md px-1.5 py-1 text-sm">
                <MapIcon className="size-3.5 shrink-0 text-muted-foreground" />
                {map ? (
                  <Link
                    href={mapHref(gameId, map.id)}
                    onClick={() => setOpen(false)}
                    className="min-w-0 truncate underline-offset-2 hover:underline"
                  >
                    {map.name}
                  </Link>
                ) : (
                  <span className="min-w-0 truncate text-muted-foreground italic">A deleted map</span>
                )}
                <span
                  className={cn(
                    "ml-auto flex shrink-0 items-center gap-1.5 text-xs",
                    item.status === "changed" ? "text-foreground" : "text-muted-foreground",
                  )}
                >
                  {item.status === "changed" && <span aria-hidden className="size-1.5 rounded-full bg-brand" />}
                  {item.resized ? "Resized" : STATUS_LABEL[item.status]}
                </span>
              </li>
            );
          })}
        </ul>

        <p className="text-xs text-muted-foreground">
          Last synced <RelativeTime date={combine.syncedAt} />
        </p>

        <div className="flex items-center gap-1.5">
          {remaining === 0 ? (
            <Button size="sm" className="ml-auto" onClick={close(onUnlink)}>
              Unlink
            </Button>
          ) : (
            <>
              <Button size="sm" variant="ghost" onClick={close(onRearrange)}>
                Rearrange…
              </Button>
              <Button size="sm" className="ml-auto" disabled={syncing} onClick={close(onSync)}>
                Sync now
              </Button>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
