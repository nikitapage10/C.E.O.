#!/usr/bin/env node
/**
 * Sends the Tokenomics tab the AI usage the Function App never sees (#1359, api/_usage/feed.ts), from a project thread:
 *
 *   node scripts/usage-sync.mjs --studio <ledger.jsonl>   the Studio's image calls, summed by day and model
 *   node scripts/usage-sync.mjs --threads <threads.tsv>   the Claude threads' running totals
 *   node scripts/usage-sync.mjs --pull                    has the site read the providers' own numbers now
 *
 * The three combine. `threads.tsv` has no header: id|title|created|last|model|in|out|cacheRead|cacheWrite|usd, a later
 * line for the same id winning. Both files stay in the project folder, never in this repo. The site's keys are added by
 * the environment's proxy, so none is needed here. Add --dry to print the sums without sending.
 */
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const URL_ = "https://ceo.nikita.page/api/usage-feed";
const args = process.argv.slice(2);
const arg = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null);

/** The Studio's ledger as one row a day and model. Rows with no time go on the day of the row before them. */
export function studioRows(text) {
  const rows = new Map();
  let day = "";
  for (const raw of text.split("\n")) {
    if (!raw.trim()) continue;
    let r;
    try {
      r = JSON.parse(raw);
    } catch {
      continue;
    }
    if (typeof r.t === "string" && /^\d{4}-\d\d-\d\d/.test(r.t)) day = r.t.slice(0, 10);
    if (!/^image/.test(r.kind ?? "") || !day || !r.model) continue;
    const key = `${day}|${r.model}`;
    const row = rows.get(key) ?? { day, model: r.model, calls: 0, uncounted: 0, tokensIn: 0, imageIn: 0, cacheRead: 0, tokensOut: 0 };
    rows.set(key, row);
    row.calls += 1;
    const u = r.usage;
    if (!u || typeof u.output_tokens !== "number") {
      row.uncounted += 1;
      continue;
    }
    const cached = u.input_tokens_details?.cached_tokens ?? 0;
    const input = Math.max(0, (u.input_tokens ?? 0) - cached);
    row.tokensIn += input;
    row.imageIn += Math.min(input, u.input_tokens_details?.image_tokens ?? 0);
    row.cacheRead += cached;
    row.tokensOut += u.output_tokens;
  }
  return [...rows.values()];
}

/** The threads file as the feed takes it, one entry an id. */
export function threadRows(text) {
  const out = new Map();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const f = line.split("|");
    if (f.length !== 10) throw new Error(`not ten fields: ${f[0]}`);
    const [id, title, created, last, model, ...n] = f;
    const [tokensIn, tokensOut, cacheRead, cacheWrite, usd] = n.map(Number);
    out.set(id, { id, title, created, last, model, tokensIn, tokensOut, cacheRead, cacheWrite, usd });
  }
  return [...out.values()];
}

/** curl, not fetch: the proxy that adds the keys is set up for it. */
function send(body) {
  const out = execFileSync("curl", ["-sS", "--max-time", "120", "-X", "POST", "-H", "Content-Type: application/json", "--data-binary", "@-", "-w", "\n%{http_code}", URL_], { input: JSON.stringify(body), encoding: "utf8" });
  const code = out.slice(out.lastIndexOf("\n") + 1);
  console.log(code, out.slice(0, out.lastIndexOf("\n")).slice(0, 400));
  if (code !== "200") process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const body = {};
  const studio = arg("--studio");
  const threads = arg("--threads");
  if (studio) body.studio = studioRows(readFileSync(studio, "utf8"));
  if (threads) body.threads = threadRows(readFileSync(threads, "utf8"));
  if (body.studio) console.log(`studio: ${body.studio.length} rows, ${body.studio.reduce((s, r) => s + r.calls, 0)} calls`);
  if (body.threads) console.log(`threads: ${body.threads.length}, $${body.threads.reduce((s, t) => s + t.usd, 0).toFixed(2)} at list price`);
  if (!args.includes("--dry")) {
    if (Object.keys(body).length) send(body);
    if (args.includes("--pull")) send({ pull: true });
  }
}
