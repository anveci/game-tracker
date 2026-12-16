import { designStatus } from "@/lib/validators";
import { deleteDesign, designImage, setDesignStatus } from "@/server/designs";
import { handler, parseId, readJson } from "@/server/http";
import { imageResponse } from "@/server/images";

type Context = RouteContext<"/api/games/[gameId]/designs/[designId]">;

async function ids(ctx: Context) {
  const { gameId, designId } = await ctx.params;
  return [parseId(gameId, "That game"), parseId(designId, "That design")] as const;
}

export const GET = handler(async (_request: Request, ctx: Context) =>
  imageResponse(await designImage(...await ids(ctx)))
);

export const PATCH = handler(async (request: Request, ctx: Context) => {
  await setDesignStatus(...await ids(ctx), designStatus.parse(await readJson(request)));
  return new Response(null, { status: 204 });
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteDesign(...await ids(ctx));
  return new Response(null, { status: 204 });
});
