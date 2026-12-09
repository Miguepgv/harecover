/**
 * Starts Next.js and pulls from GitHub every few seconds.
 * Usage: npm run dev   (or npm run dev:auto)
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";

const PULL_EVERY_MS = 8_000;
const isWin = process.platform === "win32";

function run(command) {
  return new Promise((resolve) => {
    const child = spawn(command, {
      stdio: ["ignore", "pipe", "pipe"],
      shell: true,
      windowsHide: true,
    });
    let out = "";
    let err = "";
    child.stdout?.on("data", (d) => {
      out += d.toString();
    });
    child.stderr?.on("data", (d) => {
      err += d.toString();
    });
    child.on("close", (code) => resolve({ code: code ?? 1, out, err }));
  });
}

async function resolveRemote() {
  if (!existsSync(".git")) return null;
  const remotes = await run("git remote -v");
  const lines = remotes.out.split(/\r?\n/);
  for (const line of lines) {
    if (/github\.com[:/].*harecover/i.test(line) && /\(fetch\)/.test(line)) {
      return line.split(/\s+/)[0];
    }
  }
  const hasOrigin = lines.some((l) => l.startsWith("origin\t") || l.startsWith("origin "));
  return hasOrigin ? "origin" : null;
}

let remoteName = null;
let lastMsg = "";

function say(msg) {
  if (msg === lastMsg) return;
  lastMsg = msg;
  const stamp = new Date().toLocaleTimeString("es-ES", { hour12: false });
  console.log(`[dev:auto ${stamp}] ${msg}`);
}

async function pullIfNeeded() {
  if (!remoteName) {
    remoteName = await resolveRemote();
    if (!remoteName) {
      say("No hay remoto git. Usa solo el servidor local.");
      return;
    }
    say(`Mirando ${remoteName}/main cada ${PULL_EVERY_MS / 1000}s`);
  }

  const fetch = await run(`git fetch ${remoteName} main`);
  if (fetch.code !== 0) {
    say(`git fetch falló: ${(fetch.err || fetch.out).trim()}`);
    return;
  }

  const status = await run("git status --porcelain");
  const dirty = status.out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    // ignore noise that shouldn't block updates
    .filter((l) => !l.endsWith(".env.local"));

  const behind = await run(`git rev-list --count HEAD..${remoteName}/main`);
  const count = Number((behind.out || "0").trim());
  if (!Number.isFinite(count) || count <= 0) {
    return;
  }

  if (dirty.length > 0) {
    say(
      `Hay ${count} commit(s) en GitHub, pero tienes cambios locales sin commit (${dirty.slice(0, 3).join(", ")}). No hago pull para no pisarlos.`,
    );
    return;
  }

  say(`Descargando ${count} commit(s)...`);
  const pull = await run(`git pull --ff-only ${remoteName} main`);
  if (pull.code !== 0) {
    say(`git pull falló: ${(pull.err || pull.out).trim()}`);
    return;
  }
  say("Código actualizado. Si la UI no cambia en 2s, pulsa F5 en el navegador.");
}

say("Arrancando Next + auto-update desde GitHub...");

const next = spawn(isWin ? "npm.cmd run dev:plain" : "npm run dev:plain", {
  stdio: "inherit",
  shell: true,
  env: process.env,
  windowsHide: true,
});

let stopping = false;
function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(timer);
  if (next.pid) {
    try {
      if (isWin) {
        spawn("taskkill", ["/pid", String(next.pid), "/T", "/F"], {
          shell: true,
          stdio: "ignore",
          windowsHide: true,
        });
      } else {
        next.kill("SIGTERM");
      }
    } catch {
      /* ignore */
    }
  }
  process.exit(0);
}

process.on("SIGINT", stop);
process.on("SIGTERM", stop);

void pullIfNeeded();
const timer = setInterval(() => {
  void pullIfNeeded();
}, PULL_EVERY_MS);

next.on("exit", (code) => {
  clearInterval(timer);
  process.exit(code ?? 0);
});
