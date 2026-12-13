"use client";

import { ImageUpIcon } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Spinner } from "@/components/ui/spinner";
import { errorMessage, upload } from "@/lib/api-client";
import { imageFrom, prepareImage } from "@/lib/image-client";
import type { Character } from "@/lib/model";
import { cn } from "@/lib/utils";

import { CharacterAvatar } from "./character-avatar";

/** The portrait on a character sheet: click or drop an image on it to change it. */
export function PortraitPicker({
  character,
  onChanged,
}: {
  character: Character;
  onChanged: (character: Character) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);

  async function use(file: Blob | null) {
    if (!file || busy) return;
    setBusy(true);
    try {
      const image = await prepareImage(file, 640);
      onChanged(await upload<Character>(`/api/characters/${character.id}/portrait`, image));
    } catch (error) {
      toast.error(`Couldn't use that image. ${errorMessage(error)}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={character.portraitVersion > 0 ? "Change portrait" : "Add a portrait"}
        title={character.portraitVersion > 0 ? "Change portrait" : "Add a portrait"}
        onClick={() => inputRef.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void use(imageFrom(event.dataTransfer));
        }}
        className={cn(
          "group relative shrink-0 rounded-full outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
          dragging && "ring-3 ring-brand",
        )}
      >
        <CharacterAvatar character={character} className="size-20 text-3xl sm:size-24 sm:text-4xl" />
        <span
          className={cn(
            "absolute inset-0 grid place-items-center rounded-full bg-black/45 text-white opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100",
            busy && "opacity-100",
          )}
        >
          {busy ? <Spinner className="size-5" /> : <ImageUpIcon className="size-5" />}
        </span>
      </button>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          void use(event.target.files?.[0] ?? null);
          event.target.value = "";
        }}
      />
    </>
  );
}
