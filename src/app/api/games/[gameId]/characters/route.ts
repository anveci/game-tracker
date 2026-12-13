import { characterCreateSchema } from "@/lib/validators";
import { createCharacter } from "@/server/characters";
import { handler, parseId, readJson } from "@/server/http";

export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/characters">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const input = characterCreateSchema.parse(await readJson(request));
  return Response.json(await createCharacter(gameId, input), { status: 201 });
});
