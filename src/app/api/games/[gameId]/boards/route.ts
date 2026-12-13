import { boardSchema } from "@/lib/validators";
import { createBoard } from "@/server/boards";
import { handler, parseId, readJson } from "@/server/http";

export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/boards">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const { name } = boardSchema.parse(await readJson(request));
  return Response.json(await createBoard(gameId, name), { status: 201 });
});
