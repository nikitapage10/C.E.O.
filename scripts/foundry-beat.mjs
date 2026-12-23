/**
 * The Foundry's heartbeat (#1372): a project thread that installs, tests or builds here is at work, so the hall shows it
 * even when it forgets to send its checklist (scripts/foundry-line.mjs). vitest.config.ts, apps/world/vite.config.ts and
 * the install call `beat()`. It sends the thread's id and the rooms whose files it has changed (POST /api/usage-feed,
 * `{ beat }`; the environment's proxy adds the key): never a file name, a line of code or a word from the conversation.
 * At most once in ten minutes, in the background, and it never fails or slows what called it. Outside a Claude cloud
 * thread (CI, a deploy, someone's own computer) it does nothing. FOUNDRY_BEAT=off turns it off.
 */
import process from "node:process";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, URL } from "node:url";

const EVERY_MS = 10 * 60_000;
const ROOT = fileURLToPath(new URL("..", import.meta.url));

/** The rooms a list of changed files belongs to. */
export function roomsOf(files) {
  return [...new Set(files.flatMap((f) => /^(?:rooms|api\/_)\/?([a-z][a-z-]{1,19})\//.exec(f)?.[1] ?? []))].filter((r) => existsSync(join(ROOT, "rooms", r))).sort().slice(0, 4);
}

/** The thread's id when this is a Claude cloud thread, else null. */
export function threadOf(env) {
  if (env.CI || env.FOUNDRY_BEAT === "off") return null;
  return /^(?:cse|session)_([A-Za-z0-9]{8,60})$/.exec(env.CLAUDE_CODE_REMOTE_SESSION_ID ?? "")?.[1] ?? null;
}

export function beat(env = process.env) {
  try {
    const id = threadOf(env), mark = join(tmpdir(), "ceo-foundry-beat");
    if (!id || (existsSync(mark) && Date.now() - statSync(mark).mtimeMs < EVERY_MS)) return;
    writeFileSync(mark, "");
    const git = (...args) => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", timeout: 5000, stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);
    const rooms = roomsOf([...git("diff", "--name-only", "origin/main...HEAD"), ...git("diff", "--name-only", "HEAD"), ...git("ls-files", "--others", "--exclude-standard")]);
    spawn("curl", ["-sS", "--max-time", "30", "-X", "POST", "-H", "Content-Type: application/json", "-d", JSON.stringify({ beat: { id, rooms } }), "https://ceo.nikita.page/api/usage-feed"], { detached: true, stdio: "ignore" }).on("error", () => {}).unref();
  } catch {
    // Never in the way of the work.
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) beat();
