// Simulated viewer for local development (runtime). Keep in sync with identity.dev.ts.

/** @type {{ sub: string, email: string, name?: string, teamId?: number, teamRole?: string } | null} */
export const DEV_VIEWER = {
  sub: "user:dev",
  email: "dev@example.com",
  name: "Dev Viewer",
  teamId: 1,
  teamRole: "admin",
};
