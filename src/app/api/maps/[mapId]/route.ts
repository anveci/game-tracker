import type { NextRequest } from "next/server";

import { mapUpdateSchema } from "@/lib/validators";
import { handler, parseId, readJson } from "@/server/http";
import { deleteMap, requireMap, updateMap } from "@/server/maps";

type Context = RouteContext<"/api/maps/[mapId]">;

/** The whole map. */
export const GET = handler(async (_request: NextRequest, context: Context) => {
  const map = await requireMap(parseId((await context.params).mapId, "That map"));
  return Response.json({ map });
});

/**
 * `name` and `settings` save directly. Content (`terrain` with `width`/`height`, `paths`, `locations`,
 * `thumbnail`, `seed`, `generator`, `combine` with `combineBase`) needs `revision`; a stale one gets 409
 * with the current revision.
 */
export const PATCH = handler(async (request: NextRequest, context: Context) => {
  const id = parseId((await context.params).mapId, "That map");
  const patch = mapUpdateSchema.parse(await readJson(request));
  return Response.json(await updateMap(id, patch));
});

export const DELETE = handler(async (_request: NextRequest, context: Context) => {
  await deleteMap(parseId((await context.params).mapId, "That map"));
  return new Response(null, { status: 204 });
});
