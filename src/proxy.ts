import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Reachable without signing in. */
const PUBLIC = new Set(["/login", "/api/auth/login", "/icon.svg", "/robots.txt"]);

/**
 * Runs before every page and API route: refreshes the Supabase session cookies when the access
 * token is about to expire, and sends anyone not signed in to /login (API routes get a 401). API
 * routes check the sign-in again themselves (`handler` in src/server/http.ts); this is the first gate,
 * not the only one.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    return new NextResponse("Not set up yet: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY are missing.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8" },
    });
  }

  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(cookiesToSet, headers) {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options);
        for (const [header, value] of Object.entries(headers)) response.headers.set(header, value);
      },
    },
  });

  // Don't run code between creating the client and this call: it's what refreshes the session.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);

  const { pathname, search } = request.nextUrl;
  if (signedIn || PUBLIC.has(pathname)) {
    if (signedIn && pathname === "/login") return NextResponse.redirect(new URL("/", request.url));
    return response;
  }

  if (pathname.startsWith("/api/")) {
    return Response.json({ error: "You're signed out. Reload the page and sign in again." }, { status: 401 });
  }
  const login = new URL("/login", request.url);
  if (pathname !== "/") login.searchParams.set("next", pathname + search);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: ["/((?!_next/static/|_next/image|favicon.ico).*)"],
};
