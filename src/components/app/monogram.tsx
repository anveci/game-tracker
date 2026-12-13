import { cn } from "@/lib/utils";

/** Stable hue per name, so each game and character keeps its colour. */
export function hueOf(name: string): number {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return hash % 360;
}

export function initialOf(name: string): string {
  const words = name.split(/\s+/).filter((word) => word && !/^(the|a|an|of)$/i.test(word));
  const first = words[0] ?? name.trim();
  return (first.match(/\p{L}|\p{N}/u)?.[0] ?? "?").toUpperCase();
}

export function Monogram({ name, className }: { name: string; className?: string }) {
  return (
    <div
      aria-hidden
      style={{ "--hue": hueOf(name) } as React.CSSProperties}
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg font-serif text-lg leading-none font-medium select-none",
        "bg-[oklch(0.92_0.045_var(--hue))] text-[oklch(0.4_0.09_var(--hue))]",
        "dark:bg-[oklch(0.3_0.05_var(--hue))] dark:text-[oklch(0.86_0.07_var(--hue))]",
        className,
      )}
    >
      {initialOf(name)}
    </div>
  );
}
