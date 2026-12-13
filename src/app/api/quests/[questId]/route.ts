import { questUpdateSchema } from "@/lib/validators";
import { updateQuest, deleteQuest } from "@/server/quests";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/quests/[questId]">;

/** Partial update: send only the fields that changed. */
export const PATCH = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).questId, "That quest");
  const patch = questUpdateSchema.parse(await readJson(request));
  return Response.json(await updateQuest(id, patch));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteQuest(parseId((await ctx.params).questId, "That quest"));
  return new Response(null, { status: 204 });
});
