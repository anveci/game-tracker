import { maxCloudBytes } from "@/lib/art";
import { saveSnapshot } from "@/server/art";
import { handler, HttpError, parseId, readJson } from "@/server/http";

export const POST = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/studio">) => {
  const gameId = parseId((await ctx.params).gameId);
  const project = await readJson(request);
  if (Buffer.byteLength(JSON.stringify(project)) > maxCloudBytes) {
    throw new HttpError(413, "This drawing exceeds the 4 MB cloud limit. Download an editable backup.");
  }
  return Response.json(await saveSnapshot(gameId, project), { status: 201 });
});
