import { designUpload } from "@/lib/validators";
import { addDesign } from "@/server/designs";
import { handler, parseId } from "@/server/http";
import { readImage } from "@/server/images";

export const PUT = handler(async (request: Request, ctx: RouteContext<"/api/games/[gameId]/designs">) => {
  const gameId = parseId((await ctx.params).gameId, "That game");
  const { name, status } = designUpload.parse(Object.fromEntries(new URL(request.url).searchParams));
  return Response.json(await addDesign(gameId, name, status, await readImage(request), new URL(request.url).searchParams.get("requireDrive") === "1"), { status: 201 });
});
