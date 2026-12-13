import { docContentSchema } from "@/lib/validators";
import { getDocState, saveDocUpdate } from "@/server/docs";
import { handler, parseId, readJson } from "@/server/http";

type Context = RouteContext<"/api/docs/[docId]/content">;

/** The doc's saved Yjs state (base64), for an editor catching up after joining. */
export const GET = handler(async (_request: Request, ctx: Context) => {
  const state = await getDocState(parseId((await ctx.params).docId, "That doc"));
  return Response.json({ state }, { headers: { "Cache-Control": "no-store" } });
});

/** Merges an editor's changes (a Yjs update, base64) into the saved doc. */
export const POST = handler(async (request: Request, ctx: Context) => {
  const id = parseId((await ctx.params).docId, "That doc");
  const { update } = docContentSchema.parse(await readJson(request));
  await saveDocUpdate(id, Buffer.from(update, "base64"));
  return new Response(null, { status: 204 });
});
