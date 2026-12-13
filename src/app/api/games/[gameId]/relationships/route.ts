import { relationshipCreateSchema } from "@/lib/validators";
import { createRelationship } from "@/server/relationships";
import { handler, parseId, readJson } from "@/server/http";

export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/relationships">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const input = relationshipCreateSchema.parse(await readJson(request));
  return Response.json(await createRelationship(gameId, input), { status: 201 });
});
