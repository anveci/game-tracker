import "server-only";

import { createHmac, timingSafeEqual, createHash } from "node:crypto";

import { sql } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { redirect } from "next/navigation";

import { db } from "@/db";
import { players } from "@/db/schema";
import { type Player, USERNAME_PATTERN } from "@/lib/model";
import { supabaseUrl } from "@/lib/supabase/env";
import { adminSupabase, serverSupabase } from "@/lib/supabase/server";

import { HttpError } from "./http";

/*
 * Sign-in: everyone picks their own username and types the one shared password (APP_PASSWORD).
 *
 * Underneath, each username is a Supabase Auth account, so Realtime knows who's connected and its
 * policies can require a sign-in. The account's email is made up from the username and never gets
 * mail; its Supabase password is derived from the username and AUTH_SECRET, so it can't be guessed
 * from the shared password, and nobody can sign in straight against Supabase. Public sign-ups are
 * off in the Supabase dashboard: accounts are only made here, after the shared password checks out.
 */

/** Usernames are matched without regard to case. */
export const usernameKey = (username: string) => username.trim().toLowerCase();

function emailDomain(): string {
  // Supabase refuses example and test domains. The project's own host is real and never gets mail.
  return process.env.AUTH_EMAIL_DOMAIN?.trim() || `players.${new URL(supabaseUrl()).hostname}`;
}

const accountEmail = (key: string) => `${key}@${emailDomain()}`;

function accountPassword(key: string): string {
  const secret = process.env.AUTH_SECRET?.trim();
  if (!secret || secret.length < 32) {
    throw new HttpError(503, "AUTH_SECRET isn't set (or is shorter than 32 characters). Add it to .env.");
  }
  return createHmac("sha256", secret).update(`game-tracker:player:${key}`).digest("hex");
}

function sharedPasswordMatches(typed: string): boolean {
  const password = process.env.APP_PASSWORD;
  if (!password) throw new HttpError(503, "APP_PASSWORD isn't set, so nobody can sign in yet. Add it to .env.");
  // Hash both so the comparison takes the same time whatever the lengths.
  const a = createHash("sha256").update(typed).digest();
  const b = createHash("sha256").update(password).digest();
  return timingSafeEqual(a, b);
}

/** Checks the shared password, makes the account on a username's first sign-in, and sets the session cookies. */
export async function signIn(rawUsername: string, password: string): Promise<Player> {
  const username = rawUsername.trim();
  if (!USERNAME_PATTERN.test(username)) {
    throw new HttpError(400, "Usernames are 2 to 32 letters, digits, dots, dashes or underscores.");
  }
  if (!sharedPasswordMatches(password)) {
    // A pause makes guessing the shared password slow.
    await new Promise((resolve) => setTimeout(resolve, 800));
    throw new HttpError(401, "That password isn't right.");
  }

  const key = usernameKey(username);
  const email = accountEmail(key);
  const secret = accountPassword(key);
  const supabase = await serverSupabase();

  let attempt = await supabase.auth.signInWithPassword({ email, password: secret });
  if (attempt.error) {
    // First sign-in for this username, or AUTH_SECRET changed since its last one.
    await ensureAccount(key, username, email, secret);
    attempt = await supabase.auth.signInWithPassword({ email, password: secret });
    if (attempt.error) throw new HttpError(502, `Supabase refused the sign-in: ${attempt.error.message}`);
  }

  const id = attempt.data.user.id;
  // Keep the first spelling as the display name; just note the visit.
  await db
    .insert(players)
    .values({ id, username, usernameKey: key })
    .onConflictDoUpdate({ target: players.id, set: { lastSeenAt: sql`now()` } });
  return { id, username: displayName(attempt.data.user.user_metadata, username) };
}

async function ensureAccount(key: string, username: string, email: string, secret: string): Promise<void> {
  const admin = adminSupabase();
  const created = await admin.auth.admin.createUser({
    email,
    password: secret,
    email_confirm: true,
    user_metadata: { username },
  });
  if (!created.error) return;
  if (created.error.code !== "email_exists") {
    throw new HttpError(502, `Couldn't create the account for “${username}”: ${created.error.message}`);
  }
  // The account exists but its password is from an older AUTH_SECRET: reset it.
  const [player] = await db.select({ id: players.id }).from(players).where(sql`${players.usernameKey} = ${key}`);
  if (!player) throw new HttpError(409, `The account for “${username}” exists in Supabase but not here. Delete it in the Supabase dashboard and sign in again.`);
  const updated = await admin.auth.admin.updateUserById(player.id, { password: secret });
  if (updated.error) throw new HttpError(502, `Couldn't update the account for “${username}”: ${updated.error.message}`);
}

function displayName(metadata: Record<string, unknown> | undefined, fallback: string): string {
  const name = metadata?.username;
  return typeof name === "string" && name ? name : fallback;
}

export async function signOut(): Promise<void> {
  const supabase = await serverSupabase();
  await supabase.auth.signOut({ scope: "local" });
}

/**
 * Who's signed in, checked against the session's signed JWT (`getClaims` verifies it with the
 * project's public signing key, refreshing the session first if it has expired). Null if nobody.
 */
export async function currentPlayer(): Promise<Player | null> {
  const supabase = await serverSupabase();
  const { data, error } = await supabase.auth.getClaims();
  if (error || !data?.claims?.sub) return null;
  const claims = data.claims as { sub: string; user_metadata?: Record<string, unknown>; email?: string };
  return { id: claims.sub, username: displayName(claims.user_metadata, claims.email?.split("@")[0] ?? "someone") };
}

/** For API routes: the player, or a 401. */
export async function requirePlayer(): Promise<Player> {
  const player = await currentPlayer();
  if (!player) throw new HttpError(401, "You're signed out. Reload the page and sign in again.");
  return player;
}

/**
 * The player for page renders. Supabase's auth client compares `Date.now()` with the token's expiry,
 * which Cache Components refuses outside a cache scope while prerendering (partial prefetching renders
 * pages with the session's cookies). A private cache is the documented home for such a helper: it stays
 * per-session and is never stored on the server. `stale: Infinity` only dedupes; signing in or out calls
 * `router.refresh()`, which drops the browser's copy.
 */
async function pagePlayer(): Promise<Player | null> {
  "use cache: private";
  cacheLife({ stale: Infinity });
  return currentPlayer();
}

/** For pages: the player, or off to the sign-in page. API routes use `requirePlayer`. */
export async function requirePlayerPage(): Promise<Player> {
  const player = await pagePlayer();
  if (!player) redirect("/login");
  return player;
}
