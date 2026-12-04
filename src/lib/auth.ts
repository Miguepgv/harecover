import { createHmac, timingSafeEqual } from "node:crypto";
import { requireIdentity } from "../../cursor/identity";

const COOKIE_NAME = "harecover_staff";
const COOKIE_MAX_AGE = 60 * 60 * 24 * 30; // 30 days

export type AuthOk = { ok: true; mode: "cursor" | "staff" | "dev" };

function staffCode(): string {
  return process.env.STAFF_ACCESS_CODE?.trim() ?? "";
}

function cookieSecret(): string {
  return (
    process.env.AUTH_COOKIE_SECRET?.trim() ||
    staffCode() ||
    "harecover-dev-secret"
  );
}

export function signStaffToken(code: string): string {
  const body = Buffer.from("staff:v1", "utf8").toString("base64url");
  const sig = createHmac("sha256", cookieSecret())
    .update(`${body}:${code}`)
    .digest("base64url");
  return `${body}.${sig}`;
}

function tokenMatches(token: string, code: string): boolean {
  const expected = signStaffToken(code);
  const a = Buffer.from(token);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function readCookie(
  request: Request,
  name: string,
): string | undefined {
  const raw = request.headers.get("cookie");
  if (!raw) return undefined;
  for (const part of raw.split(";")) {
    const [k, ...rest] = part.trim().split("=");
    if (k === name) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

export function staffSessionCookie(token: string): string {
  const secure =
    process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=${encodeURIComponent(token)}`,
    "Path=/",
    `Max-Age=${COOKIE_MAX_AGE}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearStaffSessionCookie(): string {
  const secure =
    process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const parts = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "Max-Age=0",
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function verifyStaffAccess(request: Request): boolean {
  const code = staffCode();
  if (!code) return false;

  const header = request.headers.get("x-staff-access")?.trim();
  if (header && header === code) return true;

  const cookie = readCookie(request, COOKIE_NAME);
  if (cookie && tokenMatches(cookie, code)) return true;

  return false;
}

export async function requireViewer(
  request: Request,
): Promise<AuthOk | Response> {
  // Cursor Apps: signed viewer from the platform gate
  if (process.env.CURSOR_APP_ID?.trim()) {
    const identity = await requireIdentity(request);
    if (identity instanceof Response) return identity;
    return { ok: true, mode: "cursor" };
  }

  const code = staffCode();

  // Vercel / self-host with staff code
  if (code) {
    if (verifyStaffAccess(request)) {
      return { ok: true, mode: "staff" };
    }
    return privateJson(
      { error: "unauthorized", reason: "staff_login_required" },
      { status: 401 },
    );
  }

  // Local/dev without STAFF_ACCESS_CODE
  if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
    return { ok: true, mode: "dev" };
  }

  return privateJson(
    {
      error: "unauthorized",
      reason: "staff_code_unset",
      message:
        "Configura STAFF_ACCESS_CODE en Vercel para proteger la aplicación.",
    },
    { status: 401 },
  );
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

export function authStatus(request: Request): {
  authenticated: boolean;
  mode: "cursor" | "staff" | "dev" | "none";
  staffRequired: boolean;
} {
  if (process.env.CURSOR_APP_ID?.trim()) {
    return {
      authenticated: true,
      mode: "cursor",
      staffRequired: false,
    };
  }

  const code = staffCode();
  if (!code) {
    const openDev =
      process.env.NODE_ENV !== "production" && !process.env.VERCEL;
    return {
      authenticated: openDev,
      mode: openDev ? "dev" : "none",
      staffRequired: !openDev,
    };
  }

  const ok = verifyStaffAccess(request);
  return {
    authenticated: ok,
    mode: ok ? "staff" : "none",
    staffRequired: true,
  };
}
