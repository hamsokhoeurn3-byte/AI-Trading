import { jwtVerify } from "jose";

export async function verifySessionToken(token: string) {
  const secret = process.env.SESSION_SECRET;

  if (!secret) {
    throw new Error("SESSION_SECRET is missing from environment variables.");
  }

  const { payload } = await jwtVerify(token, new TextEncoder().encode(secret));

  if (payload.role !== "OWNER" || typeof payload.sub !== "string" || !payload.sub) {
    return null;
  }

  return payload;
}
