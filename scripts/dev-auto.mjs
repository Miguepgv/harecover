/**
 * Local helper: runs Next.js and periodically pulls main from GitHub
 * so agent/cloud pushes show up without restarting by hand.
 *
 * Usage: npm run dev:auto
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const PULL_EVERY_MS = 20_000;
const remote = existsSync(".git") ? "origin" : null;

function run(cmd, args, opts = {}) {
  return new Promise((resolve) => {
    const child = spawn(cmd, args, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: process.platform === "win32",
      ...opts,
    });
    let out = "";
    let err = "";
    child.stdout?.on("data", (d) => {
      out += d.toString();
    });
    child.stderr?.on("data", (d) => {
      err += d.toString();
    });
    child.on("close", (code) => resolve({ code, out, err }));
  });
}

async function pullIfNeeded() {
  if (!remote) return;
  const fetch = await run("git", ["fetch", "origin", "main"]);
  if (fetch.code !== 0) {
    console.warn("[dev:auto] git fetch falló:", fetch.err.trim() || fetch.out.trim());
    return;
  }
  const status = await run("git", ["status", "--porcelain"]);
  if (status.out.trim()) {
    // Don't overwrite local edits
    return;
  }
  const behind = await run("git", [
    "rev-list",
    "--count",
    "HEAD..origin/main",
  ]);
  const count = Number((behind.out || "0").trim());
  if (!Number.isFinite(count) || count <= 0) return;

  console.log(`[dev:auto] Hay ${count} commit(s) nuevos → git pull --ff-only`);
  const pull = await run("git", ["pull", "--ff-only", "origin", "main"]);
  if (pull.code !== 0) {
    console.warn(
      "[dev:auto] pull falló (¿cambios locales?):",
      pull.err.trim() || pull.out.trim(),
    );
    return;
  }
  console.log("[dev:auto] Código actualizado. Next debería recargar solo.");
}

const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const next = spawn(npmCmd, ["run", "dev"], {
  stdio: "inherit",
  shell: process.platform === "win32",
  env: process.env,
});

let stopping = false;
function stop(signal) {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  if (next.pid) {
    try {
      next.kill(signal);
    } catch {
      /* ignore */
    }
  }
  process.exit(0);
}

process.on("SIGINT", () => stop("SIGINT"));
process.on("SIGTERM", () => stop("SIGTERM"));

void pullIfNeeded();
const timer = setInterval(() => {
  void pullIfNeeded();
}, PULL_EVERY_MS);

next.on("exit", (code) => {
  clearInterval(timer);
  process.exit(code ?? 0);
});
