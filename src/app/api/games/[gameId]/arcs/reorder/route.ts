import { reorderSchema } from "@/lib/validators";
import { reorderArcs } from "@/server/arcs";
import { handler, parseId, readJson } from "@/server/http";

/** Puts them in the order of `ids`, which must name every one of them. */
export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/arcs/reorder">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const { ids } = reorderSchema.parse(await readJson(request));
  await reorderArcs(gameId, ids);
  return new Response(null, { status: 204 });
});
