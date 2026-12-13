"use client";

import { PlusIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api-client";
import { gameHref } from "@/lib/routes";

import { GameDialog, type GameDetails } from "./game-dialog";

export function NewGameButton() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function create(details: GameDetails) {
    try {
      const game = await api<{ id: number }>("/api/games", { method: "POST", body: details });
      router.push(gameHref(game.id));
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    }
  }

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <PlusIcon />
        New game
      </Button>
      <GameDialog
        open={open}
        onOpenChange={setOpen}
        title="New game"
        description="Everyone who signs in can see and edit it."
        submitLabel="Create game"
        onSubmit={create}
      />
    </>
  );
}
