import { handler, readJson } from "@/server/http";
import { signIn } from "@/server/auth";
import { loginSchema } from "@/lib/validators";

export const POST = handler(
  async (request: Request) => {
    const { username, password } = loginSchema.parse(await readJson(request));
    const player = await signIn(username, password);
    return Response.json(player);
  },
  { public: true },
);
