import type { NextRequest } from "next/server";

import { mapCreateSchema } from "@/lib/validators";
import { requireGame } from "@/server/games";
import { handler, parseId, readJson } from "@/server/http";
import { createMap, listMaps } from "@/server/maps";

type Context = RouteContext<"/api/games/[gameId]/maps">;

export const GET = handler(async (_request: NextRequest, context: Context) => {
  const gameId = parseId((await context.params).gameId, "That game");
  await requireGame(gameId);
  return Response.json(await listMaps(gameId));
});

/** A generated map: the editor generates the terrain, encodes it and sends it with a thumbnail. */
export const POST = handler(async (request: NextRequest, context: Context) => {
  const gameId = parseId((await context.params).gameId, "That game");
  const input = mapCreateSchema.parse(await readJson(request));
  return Response.json(await createMap(gameId, input), { status: 201 });
});
