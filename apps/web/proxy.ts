import { NextRequest, NextResponse } from "next/server";
import { ACCESS_TOKEN_COOKIE } from "./lib/auth/cookies";
import { paymentsPaused } from "./lib/env";

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Only payment endpoints are included in the API matchers below.
  if (pathname.startsWith("/api/")) {
    return paymentsPaused()
      ? NextResponse.json({ error: "PAYMENTS_PAUSED", message: "Payments are temporarily paused." },
          { status: 503, headers: { "Cache-Control": "no-store" } })
      : NextResponse.next();
  }

  if (pathname === "/admin/login") {
    return NextResponse.next();
  }

  const token = request.cookies.get(ACCESS_TOKEN_COOKIE)?.value;
  if (!token) {
    return redirectToLogin(request);
  }

  // Keep async database dependencies out of the proxy's module initialization.
  const { readSession } = await import("./lib/auth/store");
  const session = await readSession(token);
  if (!session || session.scope === "device") return redirectToLogin(request);

  // Customer and staff sign-ins share a cookie. Only staff sign-in verifies the email code.
  if (pathname.startsWith("/admin") && session.scope !== "staff") {
    return redirectToLogin(request);
  }

  if (pathname.startsWith("/admin/platform") && session.role !== "owner") {
    return NextResponse.redirect(new URL("/forbidden", request.url));
  }

  if (
    pathname.startsWith("/admin") &&
    session.role !== "admin" &&
    session.role !== "owner"
  ) {
    return NextResponse.redirect(new URL("/forbidden", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*", "/admin/:path*", "/api/paymob/create-order",
    "/api/auth/purchase-session",
  ],
};

function redirectToLogin(request: NextRequest): NextResponse {
  const { pathname, search } = request.nextUrl;
  const loginPath = pathname.startsWith("/admin") ? "/admin/login" : "/login";
  const url = new URL(loginPath, request.url);
  url.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(url);
}
