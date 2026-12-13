"use client";

import Link from "next/link";

import { selectIn } from "@/hooks/use-preference";

/** A link to another section that opens there on one character, arc or quest. */
export function SelectLink({
  href,
  scope,
  gameId,
  id,
  className,
  children,
}: {
  href: string;
  scope: "character" | "arc" | "quest";
  gameId: number;
  id: number;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} onClick={() => selectIn(scope, gameId, id)} className={className}>
      {children}
    </Link>
  );
}
