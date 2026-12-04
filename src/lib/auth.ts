import { requireIdentity } from "../../cursor/identity";

export type AuthOk = { ok: true; mode: "cursor" | "open" };

/**
 * Auth is temporarily open so the team can use the app without a PIN.
 * Later we can re-enable STAFF_ACCESS_CODE or proper login.
 */
export async function requireViewer(
  request: Request,
): Promise<AuthOk | Response> {
  // Cursor Apps: keep platform identity when hosted there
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

export function authStatus(_request: Request): {
  authenticated: boolean;
  mode: "cursor" | "open";
  staffRequired: boolean;
} {
  return {
    authenticated: true,
    mode: process.env.CURSOR_APP_ID?.trim() ? "cursor" : "open",
    staffRequired: false,
  };
}

// Kept for /api/auth/login|logout routes (no-ops while auth is open)
export function signStaffToken(_code: string): string {
  return "open";
}

export function staffSessionCookie(_token: string): string {
  return "harecover_staff=; Path=/; Max-Age=0";
}

export function clearStaffSessionCookie(): string {
  return "harecover_staff=; Path=/; Max-Age=0";
}
