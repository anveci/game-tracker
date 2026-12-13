import { relationshipUpdateSchema } from "@/lib/validators";
import { updateRelationship, deleteRelationship } from "@/server/relationships";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/relationships/[relationshipId]">;

/** Partial update: send only the fields that changed. */
export const PATCH = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).relationshipId, "That relationship");
  const patch = relationshipUpdateSchema.parse(await readJson(request));
  return Response.json(await updateRelationship(id, patch));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteRelationship(parseId((await ctx.params).relationshipId, "That relationship"));
  return new Response(null, { status: 204 });
});
