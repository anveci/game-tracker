import { characterUpdateSchema } from "@/lib/validators";
import { updateCharacter, deleteCharacter } from "@/server/characters";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/characters/[characterId]">;

/** Partial update: send only the fields that changed. */
export const PATCH = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).characterId, "That character");
  const patch = characterUpdateSchema.parse(await readJson(request));
  return Response.json(await updateCharacter(id, patch));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteCharacter(parseId((await ctx.params).characterId, "That character"));
  return new Response(null, { status: 204 });
});
