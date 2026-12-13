import { voiceLineCreateSchema } from "@/lib/validators";
import { createVoiceLine } from "@/server/voice-lines";
import { handler, parseId, readJson } from "@/server/http";

export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/voice-lines">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const input = voiceLineCreateSchema.parse(await readJson(request));
  return Response.json(await createVoiceLine(gameId, input), { status: 201 });
});
