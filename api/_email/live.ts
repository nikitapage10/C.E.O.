/**
 * The email agent's minute as the Azure timer runs it (azure/src/index.ts, `email_tick`): everything `tick` needs,
 * from the Function App's settings. Azure only; Vercel never imports it.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { deliver, webPushSend } from "../desk-pings.js";
import { liveSubs, type PingText } from "../_desk/pings.js";
import { pickAuthStore } from "../_desk/store.js";
import { pickBlob } from "../_blob.js";
import { graphicShelf } from "../_haven/graphic.js";
import { liveMailShelf } from "../_haven/packages.js";
import { emailBudget } from "./budget.js";
import { clientFrom } from "./route.js";
import { priorityFrom, skipTermsFrom } from "./filter.js";
import { claudeCall } from "./sort.js";
import { fetchLogo } from "./logos.js";
import { photoEmailKey } from "../_relay/photos.js";
import { pickEmailStore } from "./store.js";
import { tick, type TickDeps, type TickResult } from "./tick.js";

type Env = Record<string, string | undefined>;

/** One ping to every device that turned pings on; how many took it. */
export function livePing(env: Env = process.env): (text: PingText) => Promise<number> {
  const auth = pickAuthStore(env);
  return async (text) => {
    if (!env.DESK_VAPID_PUBLIC_KEY || !env.DESK_VAPID_PRIVATE_KEY || !auth) return 0;
    const [state, passkeys] = await Promise.all([auth.pings(), auth.passkeys()]);
    const subs = liveSubs(state.subs, passkeys);
    return subs.length ? deliver(auth, subs, text, webPushSend) : 0;
  };
}

export function liveTickDeps(env: Env = process.env): TickDeps | null {
  const store = pickEmailStore(env);
  if (!store) return null;
  const ping = livePing(env);
  const blob = pickBlob(env);
  return {
    store,
    fetcher: (url, init) => fetch(url, init),
    client: clientFrom(env),
    claude: claudeCall(env.CLAUDE_API_KEY || env.ANTHROPIC_API_KEY || ""),
    budget: emailBudget(env.EMAIL_BUDGET_USD),
    skipTerms: skipTermsFrom(env.EMAIL_SKIP_TERMS),
    priority: priorityFrom(env.EMAIL_PRIORITY),
    senderSecret: env.GMAIL_TOKEN_KEY ?? "",
    now: Date.now(),
    // Sender logos (#642): fetched with plain fetch and every guard in ./logos.ts, never with Gmail's token.
    logoFetch: (domain) => fetchLogo(domain, { fetcher: (url, init) => fetch(url, init) }, skipTermsFrom(env.EMAIL_SKIP_TERMS)),
    photoKey: photoEmailKey(env.GMAIL_TOKEN_KEY),
    ping,
    packages: liveMailShelf(ping, env),
    graphic: blob ? graphicShelf(blob) : null,
  };
}

/** One minute's check, or "waiting" when the store or GMAIL_TOKEN_KEY isn't there yet. */
export async function runEmailTick(env: Env = process.env): Promise<TickResult> {
  const deps = liveTickDeps(env);
  return deps ? tick(deps) : "waiting";
}
