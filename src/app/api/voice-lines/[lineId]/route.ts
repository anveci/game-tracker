import { voiceLineUpdateSchema } from "@/lib/validators";
import { updateVoiceLine, deleteVoiceLine } from "@/server/voice-lines";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/voice-lines/[lineId]">;

/** Partial update: send only the fields that changed. */
export const PATCH = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).lineId, "That line");
  const patch = voiceLineUpdateSchema.parse(await readJson(request));
  return Response.json(await updateVoiceLine(id, patch));
});

export const DELETE = handler(async (_request: Request, ctx: Context) => {
  await deleteVoiceLine(parseId((await ctx.params).lineId, "That line"));
  return new Response(null, { status: 204 });
});
