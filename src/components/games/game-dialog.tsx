"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { LIMITS } from "@/lib/model";

export type GameDetails = { title: string; genre: string; description: string };

/** Title, genre and pitch, used to create a game and to edit one. */
export function GameDialog({
  open,
  onOpenChange,
  title,
  description,
  initial = { title: "", genre: "", description: "" },
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  initial?: GameDetails;
  submitLabel: string;
  /** Resolve to close the dialog; throw (after showing an error) to keep it open. */
  onSubmit: (details: GameDetails) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        {/* Mounted only while open, so the form starts from `initial` every time. */}
        {open && (
          <GameForm
            title={title}
            description={description}
            initial={initial}
            submitLabel={submitLabel}
            onSubmit={onSubmit}
            onDone={() => onOpenChange(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GameForm({
  title,
  description,
  initial,
  submitLabel,
  onSubmit,
  onDone,
}: {
  title: string;
  description?: string;
  initial: GameDetails;
  submitLabel: string;
  onSubmit: (details: GameDetails) => Promise<void>;
  onDone: () => void;
}) {
  const [name, setName] = useState(initial.title);
  const [genre, setGenre] = useState(initial.genre);
  const [pitch, setPitch] = useState(initial.description);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onSubmit({ title: name.trim(), genre: genre.trim(), description: pitch });
      onDone();
    } catch {
      // The caller already reported the problem; keep the dialog open.
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="grid gap-5">
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription>{description}</DialogDescription>}
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="game-title">Title</Label>
        <Input
          id="game-title"
          autoFocus
          value={name}
          maxLength={LIMITS.name}
          placeholder="Embers of the Hollow Crown"
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="game-genre">
          Genre <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Input
          id="game-genre"
          value={genre}
          maxLength={LIMITS.name}
          placeholder="Action RPG"
          onChange={(event) => setGenre(event.target.value)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="game-description">
          Pitch <span className="font-normal text-muted-foreground">(optional)</span>
        </Label>
        <Textarea
          id="game-description"
          rows={3}
          value={pitch}
          maxLength={LIMITS.shortText}
          placeholder="A courier with a stolen map crosses a kingdom where the dead keep the roads…"
          className="max-h-64 resize-y"
          onChange={(event) => setPitch(event.target.value)}
        />
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim() || busy}>
          {busy && <Spinner />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
