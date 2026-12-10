import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

/**
 * Pure cryptographic helpers for the Shared Batch Exam Login system:
 *  - scrypt salted password hashing & constant-time verification
 *  - SHA-256 session token hashing
 *  - HMAC-SHA256 signed short-lived step token (Step 1 login -> Step 2 student identify)
 */

const STEP_TTL_MS = 15 * 60 * 1000;

export function hashSharedPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

export function verifySharedPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  try {
    const expected = Buffer.from(hex, "hex");
    const actual = scryptSync(password, salt, 64);
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(rawToken: string): string {
  return createHash("sha256").update(rawToken).digest("hex");
}

function hmacFor(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function signStepToken(accessId: string, secret: string, nowMs = Date.now()): string {
  const exp = nowMs + STEP_TTL_MS;
  const payload = `${accessId}.${exp}`;
  const sig = hmacFor(payload, secret);
  return `${payload}.${sig}`;
}

export function verifyStepToken(token: string, secret: string, nowMs = Date.now()): { accessId: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [accessId, expStr, sig] = parts;
  if (!accessId || !expStr || !sig) return null;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || nowMs > exp) return null;
  const expectedSig = hmacFor(`${accessId}.${expStr}`, secret);
  const a = Buffer.from(sig);
  const b = Buffer.from(expectedSig);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return { accessId };
}
