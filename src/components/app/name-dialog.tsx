"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { LIMITS } from "@/lib/model";

/** Asks for one name: a new whiteboard's or map's, or a new name for one. */
export function NameDialog({
  open,
  onOpenChange,
  title,
  label,
  initial = "",
  submitLabel,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  label: string;
  initial?: string;
  submitLabel: string;
  /** Resolve to close the dialog; throw (after showing an error) to keep it open. */
  onSubmit: (name: string) => Promise<void>;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <NameForm
            title={title}
            label={label}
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

function NameForm({
  title,
  label,
  initial,
  submitLabel,
  onSubmit,
  onDone,
}: {
  title: string;
  label: string;
  initial: string;
  submitLabel: string;
  onSubmit: (name: string) => Promise<void>;
  onDone: () => void;
}) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      await onSubmit(name.trim());
      onDone();
    } catch {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="grid gap-5">
      <DialogHeader>
        <DialogTitle className="font-serif text-xl font-medium">{title}</DialogTitle>
      </DialogHeader>
      <Input autoFocus aria-label={label} placeholder={label} value={name} maxLength={LIMITS.name} onChange={(event) => setName(event.target.value)} />
      <DialogFooter>
        <Button type="submit" disabled={!name.trim() || busy}>
          {busy && <Spinner />}
          {submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
