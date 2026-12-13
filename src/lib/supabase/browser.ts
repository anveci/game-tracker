"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";

import { supabasePublishableKey, supabaseUrl } from "./env";

let client: SupabaseClient | null = null;

/**
 * The browser's Supabase client, one per tab. It reads the session from the cookies the server set
 * at sign-in and keeps it fresh. The app only uses it for Realtime (live whiteboards, refresh
 * hints): data goes through the app's own API routes.
 */
export function browserSupabase(): SupabaseClient {
  client ??= createBrowserClient(supabaseUrl(), supabasePublishableKey());
  return client;
}
