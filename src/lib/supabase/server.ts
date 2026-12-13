import "server-only";

import { createServerClient } from "@supabase/ssr";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";

import { supabasePublishableKey, supabaseUrl } from "./env";

/** A Supabase client for this request, reading and writing the session cookies. */
export async function serverSupabase(): Promise<SupabaseClient> {
  const store = await cookies();
  return createServerClient(supabaseUrl(), supabasePublishableKey(), {
    cookies: {
      getAll: () => store.getAll(),
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) store.set(name, value, options);
        } catch {
          // Called from a Server Component, which can't set cookies. proxy.ts refreshes the session
          // on every request, so nothing is lost.
        }
      },
    },
  });
}

/** Admin client with the secret key: creates and updates the accounts behind usernames. Server only. */
export function adminSupabase(): SupabaseClient {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set. Add it to .env (Project Settings → API Keys).");
  return createClient(supabaseUrl(), key, { auth: { autoRefreshToken: false, persistSession: false } });
}
