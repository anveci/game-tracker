import { docUpdateSchema } from "@/lib/validators";
import { deleteDoc, renameDoc } from "@/server/docs";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/docs/[docId]">;

export const PATCH = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).docId, "That doc");
  const { title } = docUpdateSchema.parse(await readJson(request));
  return Response.json(await renameDoc(id, title));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteDoc(parseId((await ctx.params).docId, "That doc"));
  return new Response(null, { status: 204 });
});
