import { docCreateSchema } from "@/lib/validators";
import { createDoc, listBoardDocs } from "@/server/docs";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/boards/[boardId]/docs">;

/** The board's docs, most recently edited first. */
export const GET = handler(async (_request: Request, ctx: Context) => {
  const docs = await listBoardDocs(parseId((await ctx.params).boardId, "That whiteboard"));
  return Response.json({ docs }, { headers: { "Cache-Control": "no-store" } });
});

/** A new doc from something on the board: its title becomes the doc's heading. */
export const POST = handler(async (request: Request, ctx: Context) => {
  const boardId = parseId((await ctx.params).boardId, "That whiteboard");
  const doc = await createDoc(boardId, docCreateSchema.parse(await readJson(request)));
  return Response.json(doc, { status: 201 });
});
