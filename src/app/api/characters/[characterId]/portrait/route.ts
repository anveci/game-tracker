import { getPortrait, setPortrait } from "@/server/characters";
import { handler, notFound, parseId } from "@/server/http";
import { imageResponse, readImage } from "@/server/images";

type Context = RouteContext<"/api/characters/[characterId]/portrait">;

export const GET = handler(async (_request: Request, ctx: Context) => {
  const image = await getPortrait(parseId((await ctx.params).characterId, "That character"));
  if (!image) throw notFound("That portrait");
  return imageResponse(image);
});

/** The image is the raw request body. Responds with the character. */
export const PUT = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).characterId, "That character");
  return Response.json(await setPortrait(id, await readImage(request)));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  return Response.json(await setPortrait(parseId((await ctx.params).characterId, "That character"), null));
});
