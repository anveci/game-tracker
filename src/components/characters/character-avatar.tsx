import { hueOf, initialOf } from "@/components/app/monogram";
import { portraitUrl } from "@/lib/routes";
import { cn } from "@/lib/utils";

/** A character's portrait, or their initial on their own colour. Round, because they're people. */
export function CharacterAvatar({
  character,
  className,
}: {
  character: { id: number; name: string; portraitVersion: number };
  className?: string;
}) {
  if (character.portraitVersion > 0) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- served from our own API, already sized on upload
      <img
        src={portraitUrl(character.id, character.portraitVersion)}
        alt=""
        draggable={false}
        className={cn("size-8 shrink-0 rounded-full bg-muted object-cover", className)}
      />
    );
  }
  return (
    <span
      aria-hidden
      style={{ "--hue": hueOf(character.name) } as React.CSSProperties}
      className={cn(
        "grid size-8 shrink-0 place-items-center rounded-full font-serif text-sm leading-none font-medium select-none",
        "bg-[oklch(0.92_0.045_var(--hue))] text-[oklch(0.4_0.09_var(--hue))]",
        "dark:bg-[oklch(0.3_0.05_var(--hue))] dark:text-[oklch(0.86_0.07_var(--hue))]",
        className,
      )}
    >
      {initialOf(character.name)}
    </span>
  );
}
