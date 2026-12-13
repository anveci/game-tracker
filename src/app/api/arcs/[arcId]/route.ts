import { arcUpdateSchema } from "@/lib/validators";
import { updateArc, deleteArc } from "@/server/arcs";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/arcs/[arcId]">;

/** Partial update: send only the fields that changed. */
export const PATCH = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).arcId, "That arc");
  const patch = arcUpdateSchema.parse(await readJson(request));
  return Response.json(await updateArc(id, patch));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteArc(parseId((await ctx.params).arcId, "That arc"));
  return new Response(null, { status: 204 });
});
