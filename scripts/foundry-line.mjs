#!/usr/bin/env node
/**
 * Puts this thread on the Foundry's belt (#1372): sends its checklist, so the job is built in the hall as far as its
 * steps are really done. Run it with the same text as the checklist each time that changes:
 *
 *   node scripts/foundry-line.mjs --title "Redesign the Foundry" --issue 1372 <<'EOF'
 *   ✓ Read the code
 *   ✱ Build the hall
 *   ○ Ship it
 *   EOF
 *
 * --title   the thread's title in the project (it also joins the job to its issue's **Thread:** line)
 * --issue   the job's issue, when it has one
 * --waiting it waits for Nikita; --done it has finished (it leaves the belt unless its issue shipped)
 * --model claude-opus-5-6 --usd 12.34   optional: `get_session` with no id gives this thread's own external_metadata.usage
 * --id      another thread's session id (default: this one)
 * --dry     print it, send nothing
 *
 * The site's key is added by the environment's proxy, so none is needed here. No secret or message content in a step.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const MARK = { "✓": "done", "✱": "now", "○": "todo" };

/** The checklist's marked lines as steps; its header and blank lines are left out. */
export function steps(text) {
  return text.split("\n").flatMap((raw) => {
    const m = /^\s*([✓✱○])\s*(.+?)\s*$/u.exec(raw);
    return m ? [{ s: MARK[m[1]], t: m[2].slice(0, 240) }] : [];
  });
}

/** The entry as the feed takes it. */
export function entry(args, text, env) {
  const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : undefined);
  const id = (arg("--id") ?? env.CLAUDE_CODE_REMOTE_SESSION_ID ?? "").replace(/^(?:cse|session)_/, "");
  const title = arg("--title");
  if (!id || !title) throw new Error("needs --title, and a thread to send for");
  const issue = arg("--issue"), usd = arg("--usd"), model = arg("--model");
  return {
    id,
    title,
    state: args.includes("--done") ? "done" : args.includes("--waiting") ? "waiting" : "working",
    steps: steps(text).slice(0, 24),
    ...(issue && { issue: Number(issue) }),
    ...(model && { model: model.replace(/\[.*\]$/, "") }),
    ...(usd && { usd: Number(usd) }),
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const body = JSON.stringify({ line: [entry(args, readFileSync(0, "utf8"), process.env)] });
  if (args.includes("--dry")) console.log(body);
  else {
    const out = execFileSync("curl", ["-sS", "--max-time", "60", "-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@-", "-w", "\n%{http_code}", "https://ceo.nikita.page/api/usage-feed"], { input: body, encoding: "utf8" });
    console.log(out.trim());
    if (!out.trimEnd().endsWith("200")) process.exitCode = 1;
  }
}
