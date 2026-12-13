import { NextRequest, NextResponse } from "next/server";
import { verifySessionToken } from "@/lib/session-token";

const COOKIE_NAME = "tradelab_session";

const PUBLIC_PATHS = new Set([
  "/login",
  "/register",
  "/api/auth/login",
  "/api/auth/register",
  "/api/auth/logout",
]);

const DEVELOPMENT_TEST_PATHS = new Set([
  "/api/db-test",
  "/api/ai/test",
]);

function unauthorizedResponse(request: NextRequest) {
  const isApiRequest = request.nextUrl.pathname.startsWith("/api/");
  const response = isApiRequest
    ? NextResponse.json({ error: "Unauthorized." }, { status: 401 })
    : NextResponse.redirect(new URL("/login", request.url));

  response.cookies.delete(COOKIE_NAME);
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  if (
    process.env.NODE_ENV === "development" &&
    DEVELOPMENT_TEST_PATHS.has(pathname)
  ) {
    return NextResponse.next();
  }

  if (!pathname.startsWith("/api/") && /\.[^/]+$/.test(pathname)) {
    return NextResponse.next();
  }

  if (!process.env.SESSION_SECRET) {
    console.error("SESSION_SECRET is not configured.");
    return NextResponse.json(
      { error: "Authentication is not configured." },
      { status: 500 }
    );
  }

  const token = request.cookies.get(COOKIE_NAME)?.value;

  if (!token) {
    return unauthorizedResponse(request);
  }

  try {
    const session = await verifySessionToken(token);
    return session ? NextResponse.next() : unauthorizedResponse(request);
  } catch {
    return unauthorizedResponse(request);
  }
}

export const config = {
  matcher: ["/((?!_next|favicon.ico|robots.txt|sitemap.xml).*)"],
};
