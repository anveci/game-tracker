import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";

import type { Player } from "@/lib/model";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    /** Extra fields for the JSON error body, such as the current revision on a conflict. */
    public details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

export const notFound = (what = "That item") => new HttpError(404, `${what} doesn't exist or was deleted.`);

/** Postgres error code from a pg error, including one wrapped by Drizzle. */
export function pgErrorCode(error: unknown): string | undefined {
  let current: unknown = error;
  for (let depth = 0; current && depth < 3; depth++) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string") return code;
    current = (current as { cause?: unknown }).cause;
  }
  return undefined;
}

export function describeDatabaseError(error: unknown): string | null {
  switch (pgErrorCode(error)) {
    case "ECONNREFUSED":
    case "ENOTFOUND":
    case "ETIMEDOUT":
      return "Can't reach the database. Check DATABASE_URL, and that the Supabase project isn't paused.";
    case "42P01":
      return "The database tables are missing. Run `npm run db:migrate`.";
    case "28P01":
    case "28000":
      return "The database rejected the login in DATABASE_URL.";
    default:
      return null;
  }
}

function errorResponse(error: unknown): Response {
  if (error instanceof HttpError) {
    return Response.json({ ...error.details, error: error.message }, { status: error.status });
  }
  if (error instanceof ZodError) {
    const message = error.issues
      .map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
      .join("; ");
    return Response.json({ error: message }, { status: 400 });
  }
  const dbMessage = describeDatabaseError(error);
  if (dbMessage) return Response.json({ error: dbMessage }, { status: 503 });
  if (pgErrorCode(error) === "23503") {
    return Response.json(
      { error: "Something this refers to was just deleted. Reload the page and try again." },
      { status: 409 },
    );
  }

  console.error(error);
  return Response.json(
    { error: "The server hit an unexpected error. Check the server logs." },
    { status: 500 },
  );
}

const playerStore = new AsyncLocalStorage<Player>();

/**
 * Who is making this API request. Only inside a `handler` (which has already checked the sign-in);
 * data functions use it for `updated_by`.
 */
export function actor(): Player {
  const player = playerStore.getStore();
  if (!player) throw new Error("actor() called outside a signed-in API request.");
  return player;
}

/** The username to record in `updated_by`, or "" outside an API request (scripts, migrations). */
export const actorName = () => playerStore.getStore()?.username ?? "";

/**
 * Wraps a route handler: requires a signed-in player (unless `public`), makes them available through
 * `actor()`, and turns thrown errors into JSON responses with sensible status codes.
 */
export function handler<Args extends unknown[]>(
  fn: (...args: Args) => Promise<Response>,
  options: { public?: boolean } = {},
) {
  return async (...args: Args): Promise<Response> => {
    try {
      if (options.public) return await fn(...args);
      // Imported here: auth reads cookies and the database, which plain helpers above don't need.
      const { requirePlayer } = await import("./auth");
      const player = await requirePlayer();
      return await playerStore.run(player, () => fn(...args));
    } catch (error) {
      // Next.js signals control flow with errors too (e.g. `connection()` ending a build-time
      // prerender); those must reach the framework rather than become a 500.
      unstable_rethrow(error);
      return errorResponse(error);
    }
  };
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "The request body must be valid JSON.");
  }
}

export function parseId(raw: string, what?: string): number {
  const id = Number(raw);
  if (!Number.isSafeInteger(id) || id <= 0 || id > 2_147_483_647) throw notFound(what);
  return id;
}

/** Same as parseId but returns null, for pages that call notFound() themselves. */
export function toId(raw: string): number | null {
  const id = Number(raw);
  return Number.isSafeInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null;
}

/** Sanitises a filename for Content-Disposition, sent both plainly and RFC 5987-encoded. */
function disposition(filename: string, extension: string): string {
  const safe =
    filename
      .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 150) || "game";
  const ascii = safe.replace(/[^\x20-\x7e]/g, "_");
  return `attachment; filename="${ascii}.${extension}"; filename*=UTF-8''${encodeURIComponent(safe)}.${extension}`;
}

/** A file download of text: Markdown, plain text or JSON. */
export function textDownload(body: string, filename: string, extension: "md" | "txt" | "json"): Response {
  const type = { md: "text/markdown", txt: "text/plain", json: "application/json" }[extension];
  return new Response(body, {
    headers: {
      "Content-Type": `${type}; charset=utf-8`,
      "Content-Disposition": disposition(filename, extension),
      "Cache-Control": "no-store",
    },
  });
}
