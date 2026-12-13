import { boardFileSchema } from "@/lib/validators";
import { listFiles, saveFile } from "@/server/boards";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/boards/[boardId]/files">;

/** `?ids=a,b,c`: those images as data URLs. Ids are content hashes, so responses never go stale. */
export const GET = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).boardId, "That whiteboard");
  const ids = (new URL(request.url).searchParams.get("ids") ?? "").split(",").filter(Boolean).slice(0, 3);
  return Response.json({ files: await listFiles(id, ids) }, { headers: { "Cache-Control": "private, max-age=86400" } });
});

export const PUT = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).boardId, "That whiteboard");
  await saveFile(id, boardFileSchema.parse(await readJson(request)));
  return new Response(null, { status: 204 });
});
