import { type NextRequest, NextResponse } from "next/server";
import { createServerClient } from "@supabase/ssr";

/**
 * Middleware implements two concerns:
 *
 * 1. Hostname-based domain routing
 *    - Requests arriving on an `admin.*` hostname (e.g. admin.localhost:3000
 *      or admin.multimart.com in production) are rewritten internally to the
 *      /admin/* path so the (admin) route group is served without requiring
 *      the user to type /admin in the URL.
 *    - All other hostnames serve the (public) route group unchanged.
 *
 * 2. Admin route protection
 *    - Any request whose resolved path starts with /admin is validated against
 *      the Supabase session stored in cookies.
 *    - Unauthenticated requests are redirected to /login.
 *    - The middleware also refreshes the Supabase session cookie on every
 *      request so tokens stay fresh without client-side polling.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const hostname = request.headers.get("host") ?? "";

  // Strip port for hostname comparison (admin.localhost:3000 → admin.localhost)
  const host = hostname.split(":")[0];
  const isAdminHostname = host.startsWith("admin.");

  // Rewrite admin-subdomain requests to /admin/* paths
  if (isAdminHostname && !pathname.startsWith("/admin")) {
    const rewriteUrl = request.nextUrl.clone();
    rewriteUrl.pathname =
      pathname === "/" ? "/admin/dashboard" : `/admin${pathname}`;
    return NextResponse.rewrite(rewriteUrl);
  }

  // All /admin/* paths (except /admin/login itself) require an authenticated Supabase session
  if (pathname.startsWith("/admin") && pathname !== "/admin/login") {
    let supabaseResponse = NextResponse.next({ request });

    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            // Propagate updated auth cookies to both the request and response
            cookiesToSet.forEach(({ name, value }) =>
              request.cookies.set(name, value),
            );
            supabaseResponse = NextResponse.next({ request });
            cookiesToSet.forEach(({ name, value, options }) =>
              supabaseResponse.cookies.set(name, value, options),
            );
          },
        },
      },
    );

    // getUser() validates the session on every request (do not use getSession()
    // here — it is not safe for server-side auth checks)
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      const loginUrl = request.nextUrl.clone();
      loginUrl.pathname = "/admin/login";
      loginUrl.searchParams.set("next", pathname);
      return NextResponse.redirect(loginUrl);
    }

    // Block customers from accessing admin — app_metadata is set server-side only
    const appMeta = (user.app_metadata ?? {}) as { role?: string };
    if (appMeta.role === "customer") {
      const homeUrl = request.nextUrl.clone();
      homeUrl.pathname = "/";
      homeUrl.search = "";
      return NextResponse.redirect(homeUrl);
    }

    return supabaseResponse;
  }

  return NextResponse.next({ request });
}

export const config = {
  matcher: [
    /*
     * Match all paths except:
     * - _next/static  (static assets)
     * - _next/image   (image optimisation)
     * - favicon.ico
     * - /api/*        (Next.js API routes, if any)
     */
    "/((?!_next/static|_next/image|favicon\\.ico|api/).*)",
  ],
};
