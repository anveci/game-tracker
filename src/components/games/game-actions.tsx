"use client";

import { PencilIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/app/confirm-dialog";
import { useMaybeGameLive } from "@/components/live/game-live";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { api, errorMessage } from "@/lib/api-client";
import { plural } from "@/lib/format";
import type { GameSummary } from "@/lib/model";

import { GameDialog, type GameDetails } from "./game-dialog";

/** The "…" menu for a game. `trigger` is the button that opens it. */
export function GameActions({
  game,
  trigger,
  align = "end",
}: {
  game: GameSummary;
  trigger: React.ReactNode;
  align?: "start" | "end";
}) {
  const router = useRouter();
  const live = useMaybeGameLive();
  const [dialog, setDialog] = useState<"edit" | "delete" | null>(null);

  async function save(details: GameDetails) {
    try {
      await api(`/api/games/${game.id}`, { method: "PATCH", body: details });
      live?.announce("game");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  async function remove() {
    try {
      await api(`/api/games/${game.id}`, { method: "DELETE" });
      live?.announce("game");
      toast.success(`Deleted “${game.title}”`);
      router.push("/");
      router.refresh();
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  return (
    <>
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>{trigger}</DropdownMenuTrigger>
        <DropdownMenuContent align={align} className="w-56">
          <DropdownMenuItem onSelect={() => setDialog("edit")}>
            <PencilIcon />
            Edit title and pitch
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={() => setDialog("delete")}>
            <Trash2Icon />
            Delete game
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <GameDialog
        open={dialog === "edit"}
        onOpenChange={(open) => setDialog(open ? "edit" : null)}
        title="Game details"
        initial={{ title: game.title, genre: game.genre, description: game.description }}
        submitLabel="Save"
        onSubmit={save}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        onOpenChange={(open) => setDialog(open ? "delete" : null)}
        title={`Delete “${game.title}”?`}
        description={
          <>
            This permanently deletes it for everyone: {plural(game.arcCount, "arc")}, {plural(game.questCount, "quest")},{" "}
            {plural(game.characterCount, "character")}, and every map and whiteboard.
          </>
        }
        confirmLabel="Delete game"
        onConfirm={remove}
      />
    </>
  );
}
