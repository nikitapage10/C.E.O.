/**
 * The Haven's connections wired to the live settings (#637, docs/HOME-DEVICES.md). Azure only:
 *
 *   HAVEN_GOOGLE_CLIENT_ID, HAVEN_GOOGLE_CLIENT_SECRET   the Google OAuth client (Key Vault)
 *   HAVEN_NEST_PROJECT_ID                                 the Device Access project's id (Key Vault)
 *   HOME_TOKEN_KEY                                        seals the two Google grants in the private store
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { findText as driveFind, readText as driveRead } from "./drive.js";
import { pickBlob } from "../../_blob.js";
import { pickAuthStore } from "../../_desk/store.js";
import { HomeVault, homeKey } from "../devices/vault.js";
import { krogerLinkFromEnv } from "../kroger/live.js";
import { skipTermsFrom } from "../../_email/filter.js";
import { addText, readText, removeText, type CalendarDeps, type NewEvent } from "./calendar.js";
import { calendarGet, calendarPost } from "./calendarPage.js";
import { googleCallback, googleGet, googlePost, havenLinks, type GoogleRouteDeps } from "./route.js";
import { havenClientFrom, nestProjectFrom } from "./oauth.js";
import { syncTasks, type TasksResult } from "./tasks.js";

type Env = Record<string, string | undefined>;

export function googleDeps(env: Env = process.env): GoogleRouteDeps {
  const blob = pickBlob(env);
  const sealKey = homeKey(env.HOME_TOKEN_KEY, "seal");
  return {
    desk: { deskKey: env.FOUNDRY_DESK_KEY ?? "", store: pickAuthStore(env), now: Date.now() },
    blob,
    vault: blob && sealKey ? new HomeVault(blob, sealKey) : null,
    client: havenClientFrom(env),
    project: nestProjectFrom(env),
    fetch: (url, init) => fetch(url, init),
    now: Date.now(),
    log: (line) => console.log(line),
  };
}

/** Every Haven connection's state (Google's and King Soopers', #664), for the devices route's answers (and so Systems). */
export const linksFromEnv = async (env: Env = process.env) => {
  const [google, kroger] = await Promise.all([havenLinks(googleDeps(env)), krogerLinkFromEnv(env)]);
  return { ...google, kroger };
};

/** One run of the Google Tasks quick-add, for the Function App's timer. */
export async function runTasksTick(env: Env = process.env): Promise<TasksResult> {
  const d = googleDeps(env);
  const got = await syncTasks({ fetch: d.fetch, client: d.client, vault: d.vault, blob: d.blob, now: Date.now, log: d.log });
  return got.result;
}

/** The calendar wired to the live settings: his Google grant, sealed in the private store. */
export function calendarDeps(env: Env = process.env): CalendarDeps {
  const d = googleDeps(env);
  return { fetch: d.fetch, client: d.client, vault: d.vault, now: Date.now(), skipTerms: skipTermsFrom(env.EMAIL_SKIP_TERMS) };
}

/** Skippy's two Drive tools (api/_skippy/agent/host.ts): find and read, nothing else. */
export const driveFor = (env: Env = process.env) => {
  const d = googleDeps(env);
  const deps = { fetch: d.fetch, client: d.client, vault: d.vault, now: Date.now(), skipTerms: skipTermsFrom(env.EMAIL_SKIP_TERMS) };
  return { find: (words: string) => driveFind(deps, words), read: (id: string) => driveRead(deps, id) };
};

/** Skippy's two calendar tools (api/_skippy/agent/host.ts). */
export const calendarFor = (env: Env = process.env) => ({
  read: (from?: string, to?: string) => readText(calendarDeps(env), from, to),
  add: (ev: NewEvent) => addText(calendarDeps(env), ev),
  remove: (title: string, from?: string, to?: string) => removeText(calendarDeps(env), title, from, to),
});

/* ── The handlers Azure registers ── */

const pageDeps = (env: Env = process.env) => {
  const blob = pickBlob(env);
  return {
    ...calendarDeps(env),
    desk: googleDeps(env).desk,
    // A trip Skippy watches goes where he puts it, instead of being moved back at the next look.
    follow: async (title: string, start: string, to: { title: string; start: string; startAt: number } | null) => {
      if (blob) await (await import("../../_skippy/agent/trip.js")).followWatch(blob, title, start, to);
    },
  };
};
export const calendarRoute = { GET: (request: Request) => calendarGet(request, pageDeps()), POST: (request: Request) => calendarPost(request, pageDeps()) };

export const googleRoute = {
  GET: (request: Request) => googleGet(request, googleDeps()),
  POST: (request: Request) => googlePost(request, googleDeps()),
};
export const googleCallbackRoute = { GET: (request: Request) => googleCallback(request, googleDeps()) };
