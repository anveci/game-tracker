import { boardUpdateSchema } from "@/lib/validators";
import { deleteBoard, updateBoard } from "@/server/boards";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/boards/[boardId]">;

export const PATCH = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).boardId, "That whiteboard");
  return Response.json(await updateBoard(id, boardUpdateSchema.parse(await readJson(request))));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteBoard(parseId((await ctx.params).boardId, "That whiteboard"));
  return new Response(null, { status: 204 });
});
