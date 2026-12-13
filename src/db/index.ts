import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

import * as schema from "./schema";

// Reuse one pool across hot reloads in development so connections don't pile up.
const globalForDb = globalThis as unknown as { gameTrackerPool?: Pool };

function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  const local = !connectionString || /@(localhost|127\.0\.0\.1)[:/]/.test(connectionString);
  return new Pool({
    connectionString,
    // On Vercel each function instance gets its own pool; Supabase's transaction pooler (port 6543)
    // multiplexes them, so a few connections each is plenty.
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: 10_000,
    // Supabase signs its certificates with its own CA; encrypt without verifying the chain.
    ssl: local ? undefined : { rejectUnauthorized: false },
  });
}

// The pool connects lazily, so a missing or wrong DATABASE_URL surfaces on the first query (with a
// readable error page) rather than crashing at import time.
const pool = globalForDb.gameTrackerPool ?? createPool();

if (process.env.NODE_ENV !== "production") globalForDb.gameTrackerPool = pool;

export const db = drizzle(pool, { schema });
export type Db = typeof db;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
