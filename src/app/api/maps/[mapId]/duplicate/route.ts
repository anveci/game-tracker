import type { NextRequest } from "next/server";

import { handler, parseId } from "@/server/http";
import { duplicateMap } from "@/server/maps";

type Context = RouteContext<"/api/maps/[mapId]/duplicate">;

export const POST = handler(async (_request: NextRequest, context: Context) => {
  return Response.json(await duplicateMap(parseId((await context.params).mapId, "That map")), { status: 201 });
});
