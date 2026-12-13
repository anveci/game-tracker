import { SwordsIcon } from "lucide-react";
import Link from "next/link";

import { cn } from "@/lib/utils";

export function AppMark({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <Link href="/" className={cn("group inline-flex items-center gap-2.5 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}>
      <span className="grid size-7 place-items-center rounded-lg bg-brand-soft text-brand ring-1 ring-brand/20 transition group-hover:ring-brand/40">
        <SwordsIcon className="size-4" />
      </span>
      {!compact && <span className="font-serif text-[17px] font-medium tracking-tight">Game Tracker</span>}
    </Link>
  );
}
