import { arcCreateSchema } from "@/lib/validators";
import { createArc } from "@/server/arcs";
import { handler, parseId, readJson } from "@/server/http";

export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/arcs">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const input = arcCreateSchema.parse(await readJson(request));
  return Response.json(await createArc(gameId, input), { status: 201 });
});
