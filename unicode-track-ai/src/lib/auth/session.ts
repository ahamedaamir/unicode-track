/**
 * Backend Authentication Session Security Utility
 * Provides cryptographic HMAC-SHA256 token generation and verification
 * for Next.js Server Middleware, API routes, and Server Components.
 * Fully compatible with Edge Runtime and Node.js Runtime.
 */

export interface SessionPayload {
  id?: string;
  email: string;
  role: "admin" | "lecturer" | "student";
  name?: string;
  adminEmail?: string;
  universityId?: string;
  universityName?: string;
  facultyId?: string;
  faculty?: string;
  departmentId?: string;
  mustChangePassword?: boolean;
  exp: number; // Expiration timestamp in milliseconds
}

export const SESSION_COOKIE_NAME = "unicodetrack_session";

export const SESSION_COOKIE_OPTIONS = {
  name: SESSION_COOKIE_NAME,
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 7 * 24 * 60 * 60, // 7 days in seconds
};

function getAuthSecret(): string {
  return (
    process.env.AUTH_SECRET ||
    process.env.NEXTAUTH_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    "unicodetrack_secure_academic_auth_secret_2026_devfest"
  );
}

/**
 * Creates an HMAC-SHA256 cryptographically signed session token.
 * Format: [Base64URL-Payload].[Base64URL-Signature]
 */
export async function createSessionToken(
  payload: Omit<SessionPayload, "exp"> & { exp?: number }
): Promise<string> {
  const enc = new TextEncoder();
  const secret = getAuthSecret();

  const finalPayload: SessionPayload = {
    ...payload,
    exp: payload.exp || Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days default
  };

  const payloadJson = JSON.stringify(finalPayload);
  const dataB64 = Buffer.from(payloadJson, "utf8").toString("base64url");

  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign("HMAC", key, enc.encode(dataB64));
  const sigB64 = Buffer.from(signature).toString("base64url");

  return `${dataB64}.${sigB64}`;
}

/**
 * Cryptographically verifies the session token signature and expiration.
 * Returns the decoded SessionPayload if valid, or null if invalid/expired.
 */
export async function verifySessionToken(
  token?: string | null
): Promise<SessionPayload | null> {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    return null;
  }

  const parts = token.split(".");
  if (parts.length !== 2) {
    return null;
  }

  const [dataB64, sigB64] = parts;
  if (!dataB64 || !sigB64) {
    return null;
  }

  try {
    const enc = new TextEncoder();
    const secret = getAuthSecret();

    const key = await crypto.subtle.importKey(
      "raw",
      enc.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const sigBuf = Buffer.from(sigB64, "base64url");
    const isSignatureValid = await crypto.subtle.verify(
      "HMAC",
      key,
      sigBuf,
      enc.encode(dataB64)
    );

    if (!isSignatureValid) {
      return null;
    }

    const payloadJson = Buffer.from(dataB64, "base64url").toString("utf8");
    const payload = JSON.parse(payloadJson) as SessionPayload;

    if (!payload.email || !payload.role) {
      return null;
    }

    // Verify token expiration
    if (payload.exp && Date.now() > payload.exp) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}
