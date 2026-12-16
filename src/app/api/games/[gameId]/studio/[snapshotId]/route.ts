import { getSnapshot } from "@/server/art";
import { handler, parseId } from "@/server/http";

export const GET = handler(async (_request: Request, ctx: RouteContext<"/api/games/[gameId]/studio/[snapshotId]">) => {
  const { gameId, snapshotId } = await ctx.params;
  return Response.json(await getSnapshot(parseId(gameId), parseId(snapshotId)));
});
