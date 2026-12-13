import { signOut } from "@/server/auth";
import { handler } from "@/server/http";

export const POST = handler(
  async () => {
    await signOut();
    return new Response(null, { status: 204 });
  },
  // Signing out works even with an expired session.
  { public: true },
);
