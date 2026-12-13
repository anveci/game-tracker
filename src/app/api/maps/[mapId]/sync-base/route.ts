import type { NextRequest } from "next/server";

import { handler, parseId } from "@/server/http";
import { getCombineBase } from "@/server/maps";

type Context = RouteContext<"/api/maps/[mapId]/sync-base">;

/** For a combined map: what its maps produced at the last sync (`{ combineBase }`, null for other maps). */
export const GET = handler(async (_request: NextRequest, context: Context) => {
  const id = parseId((await context.params).mapId, "That map");
  return Response.json({ combineBase: await getCombineBase(id) });
});
