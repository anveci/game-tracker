import type { NextRequest } from "next/server";

import { handler, notFound, parseId } from "@/server/http";
import { getMapThumbnail } from "@/server/maps";

type Context = RouteContext<"/api/maps/[mapId]/thumbnail">;

/** The map's preview image. Links add `?v=<revision>`, so a versioned URL can be cached for good. */
export const GET = handler(async (request: NextRequest, context: Context) => {
  const thumbnail = await getMapThumbnail(parseId((await context.params).mapId, "That map"));
  if (!thumbnail) throw notFound("That map's preview");
  const versioned = request.nextUrl.searchParams.has("v");
  return new Response(new Uint8Array(thumbnail.bytes), {
    headers: {
      "Content-Type": thumbnail.contentType,
      "Cache-Control": versioned ? "private, max-age=31536000, immutable" : "no-store",
    },
  });
});
