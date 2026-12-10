import { createHmac, timingSafeEqual } from "node:crypto";
import { requireIdentity } from "../../cursor/identity";

export type AuthOk = { ok: true; mode: "cursor" | "open" };

const COOKIE = "harecover_bar";
const MAX_AGE = 60 * 60 * 24 * 30;
const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Platform identity when hosted as a Cursor app.
 * Each bar still needs its own password session.
 */
export async function requireViewer(
  request: Request,
): Promise<AuthOk | Response> {
  if (process.env.CURSOR_APP_ID?.trim()) {
    const identity = await requireIdentity(request);
    if (identity instanceof Response) return identity;
    return { ok: true, mode: "cursor" };
  }

  return { ok: true, mode: "open" };
}

export function privateJson(data: unknown, init?: ResponseInit) {
  const headers = new Headers(init?.headers);
  headers.set("cache-control", "private, no-store");
  if (!headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  return new Response(JSON.stringify(data), {
    ...init,
    headers,
  });
}

function sessionSecret(): string {
  return (
    process.env.VENUE_SESSION_SECRET?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    "harecover-local-session"
  );
}

function sign(payload: string): string {
  return createHmac("sha256", sessionSecret()).update(payload).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function readCookie(request: Request, name: string): string | null {
  const header = request.headers.get("cookie");
  if (!header) return null;
  for (const part of header.split(";")) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export function signVenueSession(venueId: string): string {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const payload = `${venueId}.${exp}`;
  return `${payload}.${sign(payload)}`;
}

export function readVenueSession(request: Request): string | null {
  const raw = readCookie(request, COOKIE);
  if (!raw) return null;
  const parts = raw.split(".");
  if (parts.length !== 3) return null;
  const [venueId, exp, sig] = parts;
  if (!UUID.test(venueId) || !/^\d+$/.test(exp)) return null;
  if (Number(exp) < Math.floor(Date.now() / 1000)) return null;
  if (!safeEqual(sig, sign(`${venueId}.${exp}`))) return null;
  return venueId;
}

export async function requireBar(
  request: Request,
): Promise<{ ok: true; venueId: string } | Response> {
  const viewer = await requireViewer(request);
  if (viewer instanceof Response) return viewer;
  const venueId = readVenueSession(request);
  if (!venueId) {
    return privateJson(
      { error: "Entra con la contraseña del bar" },
      { status: 401 },
    );
  }
  return { ok: true, venueId };
}

function cookieSuffix(): string {
  return process.env.NODE_ENV === "production" ? "; Secure" : "";
}

export function venueSessionCookie(token: string): string {
  return `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${cookieSuffix()}`;
}

export function clearVenueSessionCookie(): string {
  return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${cookieSuffix()}`;
}
