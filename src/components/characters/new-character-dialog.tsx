"use client";

import { useState } from "react";

import { SimpleSelect } from "@/components/app/simple-select";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { LIMITS, ROLES, type CharacterRole } from "@/lib/model";

export type NewCharacter = { name: string; role: CharacterRole; playable: boolean };

/** Name, role and whether they're playable. The rest is filled in on their sheet. */
export function NewCharacterDialog({
  open,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Resolve to close the dialog; throw (after showing an error) to keep it open. */
  onSubmit: (input: NewCharacter) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && <NewCharacterForm onSubmit={onSubmit} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function NewCharacterForm({ onSubmit, onDone }: { onSubmit: (input: NewCharacter) => Promise<void>; onDone: () => void }) {
  const [name, setName] = useState("");
  const [role, setRole] = useState<CharacterRole>("supporting");
  const [playable, setPlayable] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), role, playable });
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
        <DialogTitle>New character</DialogTitle>
        <DialogDescription>Everyone in the game sees them straight away.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-2">
        <Label htmlFor="character-name">Name</Label>
        <Input
          id="character-name"
          autoFocus
          value={name}
          maxLength={LIMITS.name}
          placeholder="Kael Varro"
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div className="flex flex-wrap items-end gap-6">
        <div className="grid gap-2">
          <Label>Role</Label>
          <SimpleSelect label="Role" size="default" value={role} options={ROLES} onChange={(value) => value && setRole(value)} className="w-44" />
        </div>
        <label className="flex h-9 items-center gap-2 text-sm">
          <Switch checked={playable} onCheckedChange={setPlayable} />
          Playable
        </label>
      </div>
      <DialogFooter>
        <Button type="button" variant="ghost" onClick={onDone} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={!name.trim() || busy}>
          {busy && <Spinner />}
          Create character
        </Button>
      </DialogFooter>
    </form>
  );
}
