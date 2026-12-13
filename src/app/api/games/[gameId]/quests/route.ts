import { questCreateSchema } from "@/lib/validators";
import { createQuest } from "@/server/quests";
import { handler, parseId, readJson } from "@/server/http";

export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/quests">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const input = questCreateSchema.parse(await readJson(request));
  return Response.json(await createQuest(gameId, input), { status: 201 });
});
