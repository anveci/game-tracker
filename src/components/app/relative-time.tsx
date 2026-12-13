"use client";

import { useSyncExternalStore } from "react";

import { isoDay, relativeTime } from "@/lib/format";

// One shared clock for every timestamp on the page, ticking each half minute.
let now = 0;
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribe(listener: () => void) {
  listeners.add(listener);
  timer ??= setInterval(() => {
    now = Date.now();
    for (const notify of listeners) notify();
  }, 30_000);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

function getNow() {
  if (!now) now = Date.now();
  return now;
}

export function RelativeTime({ date, className }: { date: string; className?: string }) {
  const current = useSyncExternalStore(subscribe, getNow, () => 0);
  return (
    <time dateTime={date} title={new Date(date).toLocaleString()} className={className} suppressHydrationWarning>
      {current ? relativeTime(date, current) : isoDay(date)}
    </time>
  );
}
