import { gameCreateSchema } from "@/lib/validators";
import { createGame } from "@/server/games";
import { handler, readJson } from "@/server/http";

export const POST = handler(async (request: Request) => {
  const input = gameCreateSchema.parse(await readJson(request));
  return Response.json(await createGame(input), { status: 201 });
});
