import { SignJWT } from "jose";
import { cookies } from "next/headers";
import { verifySessionToken } from "@/lib/session-token";

const COOKIE_NAME = "tradelab_session";

function getSecret() {
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    throw new Error("SESSION_SECRET is missing from .env");
  }

  return new TextEncoder().encode(secret);
}

// Create a secure Owner session
export async function createSession(userId: number, email: string) {
  const token = await new SignJWT({
    email,
    role: "OWNER",
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(String(userId))
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());

  const cookieStore = await cookies();

  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

// Read and verify the current session
export async function getSession() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(COOKIE_NAME)?.value;

    if (!token) return null;

    return await verifySessionToken(token);
  } catch {
    return null;
  }
}

// Delete the current session
export async function deleteSession() {
  const cookieStore = await cookies();
  cookieStore.delete(COOKIE_NAME);
}
