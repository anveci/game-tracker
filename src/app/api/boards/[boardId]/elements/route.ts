import type { BoardElement } from "@/lib/model";
import { boardElementsSchema } from "@/lib/validators";
import { getBoard, listElements, saveElements } from "@/server/boards";
import { handler, notFound, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/boards/[boardId]/elements">;

/** The whole board, deleted elements included, and its canvas colour. */
export const GET = handler(async (_request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).boardId, "That whiteboard");
  const [board, elements] = await Promise.all([getBoard(id), listElements(id)]);
  if (!board) throw notFound("That whiteboard");
  return Response.json({ elements, background: board.background }, { headers: { "Cache-Control": "no-store" } });
});

/** Merges changed elements in (newer versions win). */
export const POST = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).boardId, "That whiteboard");
  const { elements } = boardElementsSchema.parse(await readJson(request));
  await saveElements(id, elements as BoardElement[]);
  return new Response(null, { status: 204 });
});
