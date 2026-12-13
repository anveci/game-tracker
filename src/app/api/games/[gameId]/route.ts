import { gameUpdateSchema } from "@/lib/validators";
import { deleteGame, updateGame } from "@/server/games";
import { handler, parseId, readJson } from "@/server/http";

export const PATCH = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]">) => {
  const id = parseId((await ctx.params).gameId, "That game");
  const patch = gameUpdateSchema.parse(await readJson(request));
  return Response.json(await updateGame(id, patch));
});

export const DELETE = handler(async (_request: Request, ctx: RouteContext<"/api/games/[gameId]">) => {
  await deleteGame(parseId((await ctx.params).gameId, "That game"));
  return new Response(null, { status: 204 });
});
