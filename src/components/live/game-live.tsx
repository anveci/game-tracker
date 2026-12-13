"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useParams, usePathname, useRouter } from "next/navigation";
import { createContext, use, useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { Player } from "@/lib/model";
import { browserSupabase } from "@/lib/supabase/browser";

/*
 * One private Realtime channel per game, `game:<id>` (allowed by the policies in
 * drizzle/0001_realtime_policies.sql):
 *   - presence: who has the game open, and on which section
 *   - broadcast "changed": after someone saves, everyone else's page refreshes from the server
 * Data never travels over it, only hints. Whiteboards have channels of their own (`board:<id>`).
 *
 * Everything here comes from the browser (the game id from the URL, the player from the Supabase
 * session cookie), so the provider never holds up the server render of the pages inside it.
 */

export type Online = { id: string; username: string; page: string };

type GameLive = {
  /** Null until the session has been read. */
  me: Player | null;
  /** Everyone else with this game open, one entry per person. */
  others: Online[];
  /** Tell everyone else something changed, so their pages refresh. Call after a save lands. */
  announce: (what: string) => void;
};

const GameLiveContext = createContext<GameLive | null>(null);

/** Refreshes are bunched: a burst of autosaves from someone else costs one refresh. */
const REFRESH_DELAY_MS = 600;

/** Holds the live state for the pages inside it. `GameLiveConnect` (behind Suspense) does the connecting. */
export function GameLiveProvider({ children }: { children: React.ReactNode }) {
  const channelRef = useRef<RealtimeChannel | null>(null);
  const [me, setMe] = useState<Player | null>(null);
  const [others, setOthers] = useState<Online[]>([]);

  const announce = useCallback(
    (what: string) => {
      // Broadcasts don't come back to the sender, so only the others refresh.
      void channelRef.current?.send({ type: "broadcast", event: "changed", payload: { what, by: me?.username ?? "" } });
    },
    [me],
  );

  const value = useMemo(() => ({ me, others, announce }), [me, others, announce]);
  const internal = useMemo(() => ({ me, setMe, setOthers, channelRef }), [me]);
  return (
    <GameLiveContext value={value}>
      <ConnectContext value={internal}>{children}</ConnectContext>
    </GameLiveContext>
  );
}

type Connect = {
  me: Player | null;
  setMe: (player: Player | null) => void;
  setOthers: (others: Online[]) => void;
  channelRef: React.RefObject<RealtimeChannel | null>;
};

const ConnectContext = createContext<Connect | null>(null);

/**
 * Joins the game's channel. It reads the URL (game id, section), which only exists at request
 * time, so it renders nothing and sits in its own Suspense boundary inside the provider.
 */
export function GameLiveConnect() {
  const connect = use(ConnectContext);
  if (!connect) throw new Error("GameLiveConnect must be inside a GameLiveProvider.");
  const { me, setMe, setOthers, channelRef } = connect;
  const router = useRouter();
  const gameId = Number(useParams<{ gameId: string }>().gameId) || null;
  // Where this person is, shown to the others: "story", "quests", "boards/4"… or "" for the overview.
  const page = usePathname().split("/").slice(3).join("/");
  const pageRef = useRef(page);

  useEffect(() => {
    if (!gameId) return;
    const supabase = browserSupabase();
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    let cancelled = false;
    let channel: RealtimeChannel | null = null;

    (async () => {
      const { data } = await supabase.auth.getClaims();
      const claims = data?.claims as { sub?: string; user_metadata?: { username?: string } } | undefined;
      if (cancelled || !claims?.sub) return;
      const player: Player = { id: claims.sub, username: claims.user_metadata?.username ?? "someone" };
      setMe(player);

      // Private channels need the signed-in user's token on the socket before joining.
      await supabase.realtime.setAuth();
      if (cancelled) return;
      const joined = supabase.channel(`game:${gameId}`, {
        config: { private: true, presence: { key: player.id } },
      });
      channel = joined;
      channelRef.current = joined;

      joined
        .on("presence", { event: "sync" }, () => {
          const people = Object.entries(joined.presenceState<Online>())
            .filter(([key]) => key !== player.id)
            .map(([, metas]) => metas[metas.length - 1])
            .filter(Boolean);
          setOthers(people.sort((a, b) => a.username.localeCompare(b.username)));
        })
        .on("broadcast", { event: "changed" }, () => {
          clearTimeout(refreshTimer);
          refreshTimer = setTimeout(() => router.refresh(), REFRESH_DELAY_MS);
        })
        .subscribe(async (status) => {
          if (status === "SUBSCRIBED") {
            await joined.track({ id: player.id, username: player.username, page: pageRef.current });
          }
        });
    })();

    return () => {
      cancelled = true;
      clearTimeout(refreshTimer);
      channelRef.current = null;
      setOthers([]);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [gameId, router, setMe, setOthers, channelRef]);

  // Moving between sections updates presence without rejoining.
  useEffect(() => {
    pageRef.current = page;
    if (me) void channelRef.current?.track({ id: me.id, username: me.username, page });
  }, [page, me, channelRef]);

  return null;
}

export function useGameLive(): GameLive {
  const live = use(GameLiveContext);
  if (!live) throw new Error("useGameLive must be used inside a GameLiveProvider.");
  return live;
}

/** Like useGameLive, but null outside a game (the home page). */
export function useMaybeGameLive(): GameLive | null {
  return use(GameLiveContext);
}
