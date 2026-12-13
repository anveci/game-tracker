import { arcRoleUpdateSchema } from "@/lib/validators";
import { deleteArcRole, upsertArcRole } from "@/server/arcs";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/arcs/[arcId]/roles/[characterId]">;

async function ids(ctx: Context) {
  const params = await ctx.params;
  return [parseId(params.arcId, "That arc"), parseId(params.characterId, "That character")] as const;
}

/** Saves the fields sent; the first save puts the character in the arc. */
export const PATCH = handler(async (request: Request, ctx: Context) => {
  const [arcId, characterId] = await ids(ctx);
  return Response.json(await upsertArcRole(arcId, characterId, arcRoleUpdateSchema.parse(await readJson(request))));
});

/** Takes the character out of the arc. */
export const DELETE = handler(async (_request: Request, ctx: Context) => {
  const [arcId, characterId] = await ids(ctx);
  await deleteArcRole(arcId, characterId);
  return new Response(null, { status: 204 });
});
