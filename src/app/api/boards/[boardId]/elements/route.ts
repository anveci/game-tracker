import type { BoardElement } from "@/lib/model";
import { boardElementsSchema } from "@/lib/validators";
import { listElements, saveElements } from "@/server/boards";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/boards/[boardId]/elements">;

/** The whole board, deleted elements included. */
export const GET = handler(async (_request: Request, ctx: Context) => {
  const elements = await listElements(parseId((await ctx.params).boardId, "That whiteboard"));
  return Response.json({ elements }, { headers: { "Cache-Control": "no-store" } });
});

/** Merges changed elements in (newer versions win). */
export const POST = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).boardId, "That whiteboard");
  const { elements } = boardElementsSchema.parse(await readJson(request));
  await saveElements(id, elements as BoardElement[]);
  return new Response(null, { status: 204 });
});
