/**
 * C.E.O.'s API as Azure Functions (Node, v4 programming model), beside Vercel (docs/AZURE.md). Every api/*.ts
 * endpoint is registered at the same route it has on Vercel, /api/<name>, and runs the very same handler through
 * the adapter (./adapter.ts). Vercel doesn't read this folder; nothing here changes the live site.
 */

// First: unresolved Key Vault references count as unset before any handler module reads a setting.
import "./env.js";

import { app, type HttpMethod, type TimerFunctionOptions } from "@azure/functions";
import { pickBlob, registerAzureBlob } from "../../api/_blob.js";
import * as annex from "../../api/_annex/route.js";
import { FIT_SCHEDULE, JOBS_SCHEDULE } from "../../api/_annex/jobs.js";
import * as frontierphone from "../../api/_frontier/phone.js";
import * as frontierphotos from "../../api/_frontier/photos.js";
import * as frontiertraffic from "../../api/_frontier/traffic.js";
import * as home from "../../api/_home/route.js";
import * as daystory from "../../api/day-story.js";
import * as deskauth from "../../api/desk-auth.js";
import * as deskpings from "../../api/desk-pings.js";
import * as email from "../../api/_email/route.js";
import { livePing, runEmailTick } from "../../api/_email/live.js";
import * as foundryfeed from "../../api/foundry-feed.js";
import * as foundryimage from "../../api/foundry-image.js";
import * as foundryshot from "../../api/foundry-shot.js";
import * as foundryusage from "../../api/foundry-usage.js";
import { foundryLineRoute } from "../../api/_foundry/line.js";
import * as foundry from "../../api/foundry.js";
import * as exchangemarkets from "../../api/_exchange/route.js";
import * as exchangepositions from "../../api/_exchange/positions.js";
import * as greenleague from "../../api/_green/route.js";
import * as invoices from "../../api/_paypal/route.js";
import * as latticetiming from "../../api/_boot/timing.js";
import * as talktiming from "../../api/_boot/talkTiming.js";
import * as desktiming from "../../api/_boot/deskTiming.js";
import * as haven from "../../api/_haven/route.js";
import * as havenphotos from "../../api/_haven/photos.js";
import * as havencloset from "../../api/_haven/closet.js";
import * as haventrain from "../../api/_haven/train.js";
import * as plantcam from "../../api/_haven/plantCam.js";
import * as havenlibrary from "../../api/_haven/library.js";
import * as havenpackages from "../../api/_haven/packages.js";
import * as spireideas from "../../api/_spire/ideas.js";
import * as workshop from "../../api/_workshop/workshop.js";
import * as havensky from "../../api/_haven/sky.js";
import * as homedevices from "../../api/_haven/devices/live.js";
import * as havenlights from "../../api/_haven/lights/live.js";
import * as havengoogle from "../../api/_haven/google/live.js";
import * as havenkroger from "../../api/_haven/kroger/live.js";
import * as havendoordash from "../../api/_haven/doordash/live.js";
import * as havenplan from "../../api/_haven/plan.js";
import * as havenmeals from "../../api/_haven/meals.js";
import * as keys from "../../api/_keys/route.js";
import { registerKeyWriter } from "../../api/_keys/vault.js";
import * as greenanalysis from "../../api/_green/analysis.js";
import * as relay from "../../api/_relay/route.js";
import * as roomfeed from "../../api/_room/feed.js";
import * as setupasks from "../../api/_room/setup.js";
import * as securityfeed from "../../api/security-feed.js";
import * as studioaudio from "../../api/_studio/audio.js";
import * as studioimage from "../../api/_studio/image.js";
import * as studiodesk from "../../api/_studio/desk.js";
import { SLOTS_SCHEDULE } from "../../api/_studio/slots.js";
import * as studiosocial from "../../api/_studio/social.js";
import * as studiokit from "../../api/_studio/kit.js";
import * as senaterecord from "../../api/senate-record.js";
import * as sitelogin from "../../api/_site/login.js";
import * as sitepassword from "../../api/_site/control.js";
import * as skippy from "../../api/skippy.js";
import { DISTILL_SCHEDULE, UPKEEP_SCHEDULE, runDistill, runUpkeep } from "../../api/_skippy/agent/distill.js";
import * as todaytodos from "../../api/_today/route.js";
import * as skippyvoice from "../../api/skippy-voice.js";
import * as skippyroom from "../../api/_skippy/roomroute.js";
import * as skippytools from "../../api/_skippy/toolroute.js";
import * as kernelroute from "../../api/_skippy/kernelroute.js";
import * as skippyagent from "../../api/_skippy/agent/routes.js";
import * as skippycortex from "../../api/_skippy/agent/cortex.js";
import * as visualqafeed from "../../api/visual-qa-feed.js";
import * as worldstep from "../../api/world-step.js";
import * as boilerusage from "../../api/_usage/route.js";
import { usageFeedRoute } from "../../api/_usage/feed.js";
import { runElevenPull } from "../../api/_usage/eleven.js";
import { flushUsage } from "../../api/_usage/meter.js";
import { PULL_SCHEDULE, runUsagePull } from "../../api/_usage/admin.js";
import * as world from "../../api/world.js";
import { withGate } from "../../api/_site/gate.js";
import { pickSiteStore } from "../../api/_site/state.js";
import { adapt, type AdaptOptions, type WebHandler } from "./adapter.js";
import { azureBlobFromEnv } from "./blob.js";
import { KeyRefresh } from "./keys.js";
import { keyWriter, readSecret, secretDates, vaultFromEnv } from "./vault.js";
import { tick, TICK_SCHEDULE } from "./tick.js";

// WORLD_STORE=azureblob: the world, stories, Desk sign-ins and pictures in the `ceo-state` container.
registerAzureBlob(azureBlobFromEnv);

// A hand-off to Skippy that is kept starts the always-on responder (#501, api/_skippy/kernelroute.ts). Off with
// KERNEL_AGENT_ENABLED=off; over its own $10 a month it does nothing and the thread's watcher takes the hand-off.
kernelroute.registerKernelAgent();

// The Key Vault (#330): the Keys form's write-only face, and the refresh that brings keys set from the Desk into this
// instance without a restart (./keys.ts). Both off until the template has set KEY_VAULT_URI.
const vault = vaultFromEnv(process.env);
const keyRefresh = vault ? new KeyRefresh({ dates: () => secretDates(vault), read: (name) => readSecret(vault, name) }, process.env, (line) => console.log(line)) : null;
registerKeyWriter(() => (vault ? keyWriter(vault, (name, value, updated) => keyRefresh?.noteSet(name, value, updated)) : null));
const keysFresh = () => (keyRefresh ? keyRefresh.fresh() : Promise.resolve());

const gateDeps = () => ({ env: process.env, store: pickSiteStore(), now: Date.now() });

type Module = Partial<Record<"GET" | "POST" | "PUT", WebHandler>>;

/** Each endpoint, by its Vercel name (the file name in api/), with how long its waitUntil work may hold the answer. */
export const ENDPOINTS: Array<[name: string, module: Module, opts?: AdaptOptions]> = [
  // The Annex (#618): the pop-ups' statuses and follows, and Election night's results from civicAPI, read on request
  // and shared by every viewer (api/_annex/route.ts). annex-elections GET is public, like the results themselves.
  ["annex", annex],
  ["annex-elections", annex],
  // The Job search (#1000, api/_annex/jobs.ts): a Desk session only; Google Jobs through SerpApi.
  ["annex-jobs", annex],
  // The Desk's Home (#1360, api/_home/route.ts): habits, goals, trips and the page's own arrangement in one private file,
  // a passkey session only; the feed key may PUT items to start with, only where there are none.
  ["home", home.homeRoute],
  // Frontier's live traffic (#1381, api/_frontier/traffic.ts): one square of TomTom's flow tiles at a time, a passkey
  // session only, the key kept here, our own monthly cap well under the free amount.
  ["frontier-traffic", frontiertraffic.trafficRoute],
  // The photos on Frontier's moments (api/_frontier/photos.ts), in the private `haven-meals` container under frontier/,
  // and a route sent to his own phone as a ping (api/_frontier/phone.ts). A passkey session only, both.
  ["frontier-photos", frontierphotos.photosRoute],
  ["frontier-phone", frontierphone.phoneRoute],
  // Hey Skippy from the iPhone (#627, docs/HEY-SKIPPY.md): POST with a phone key (hashed in the private store, paced
  // 30 an hour), and GET a signed, single-use link to the spoken answer. The Desk's Phones panel and Kitchen list read
  // and write through /api/haven (passkey session; ?view=status is counts only); /api/hey-skippy is the greeting clips.
  ["capture", haven.captureRoute, { settleMs: 2_500 }],
  ["haven", haven.havenRoute],
  ["hey-skippy", haven.greetRoute],
  // The Kitchen's meal photo library (#687, docs/HOME-DEVICES.md): photos in the private `haven-meals` container, served
  // and made only for a passkey session (confirm-week queues the customized meals' photos, made after the answer on
  // OpenAI under the $10 a month images cap); the feed key may PUT one upload, answered with counts only.
  ["haven-photos", havenphotos.photosRoute, { settleMs: 2_500 }],
  // The Haven's closet (#1348, api/_haven/closet.ts): phone photos of each piece in the private `haven-meals` container
  // under closet/, tagged and redrawn as a clean flat-lay on OpenAI (the same $10 a month images cap), a passkey
  // session only. An upload waits for its flat-lay (about 30 s) up to the usual limit, so a batch goes up at a steady
  // pace and the answer beats the proxy's cut; a slower one finishes on the warm instance.
  ["haven-closet", havencloset.closetRoute],
  // The package shelf (#1353, api/_haven/packages.ts): what waits in the building's lockers, with the pickup codes. A
  // passkey session only; signing in to the parcel account waits for the account's answer and its first read.
  ["haven-packages", havenpackages.packagesRoute],
  // The bookcase (#1393, api/_haven/library.ts): his Audible library, read once a day. A passkey session only; the last
  // step of the sign-in waits for Amazon's answer and the first read.
  ["haven-library", havenlibrary.libraryRoute],
  // Monkey Bars, the workout app at /train (#1379, api/_haven/train.ts): his state, his guests and the workout two phones
  // share, a passkey session only (the feed key may PUT a figure file). train-guest is a guest's side: their signed
  // link's token, and only the shared workout's moves, sets and timer.
  ["haven-train", haventrain.trainRoute],
  ["train-guest", haventrain.trainGuestRoute],
  // The Workshop's bench (#1366, api/_workshop/workshop.ts): the 3D printer, read only, with the filament, the things
  // to print and the prints made. A passkey session only. A stale read answers at once and finishes on the instance.
  ["workshop", workshop.workshopRoute, { settleMs: 300 }],
  // Nikita's home devices (#632, docs/HOME-DEVICES.md): the Roborock vacuum, the Petlibro feeders and fountain and the
  // Litter-Robot, read and run from here with their logins in this Key Vault (or sealed in the private store). A
  // passkey session or a phone key; ?view=status is the public counts and states; connect is Connect Roborock, Desk only.
  ["haven/devices", homedevices.devicesRoute],
  ["haven/devices/action", homedevices.actionRoute, { settleMs: 2_500 }],
  ["haven/devices/connect", homedevices.connectRoute],
  // The vacuum's live run on the Hall's map (#814): the home's floor plan, passkey session only, never stored.
  ["haven/devices/map", homedevices.mapRoute],
  // The weather where Nikita is, for every page's sky (api/_haven/sky.ts, #1386): the nearest weather station's latest
  // reading, keyless, passkey session only (it says what town he is in). A POST is his own device telling where that is.
  ["haven/sky", havensky.skyRoute],
  // The Haven's lights (#931): SwitchBot and Govee's cloud APIs, read and switched with their keys from this Key Vault.
  // A passkey session only, for the list and every switch.
  ["haven/lights", havenlights.lightsRoute, { settleMs: 2_500 }],
  // The Haven's connections (#637, docs/HOME-DEVICES.md): Connect Nest and Connect Google Tasks (passkey session
  // only; ?view=status is the public states), and where Google sends the browser back. The thermostat itself reads and
  // acts through haven/devices.
  ["haven/google", havengoogle.googleRoute],
  ["haven/google-callback", havengoogle.googleCallbackRoute],
  ["haven/calendar", havengoogle.calendarRoute],
  // Send to King Soopers (#664, docs/HOME-DEVICES.md): the Kitchen list matched at the home store through Kroger's
  // public API and the confirmed picks added to the cart (passkey session only; ?view=status is the public state and a
  // count), and where Kroger sends the browser back after Connect King Soopers. Checkout stays in the King Soopers app.
  ["haven/kroger", havenkroger.krogerRoute],
  ["haven/kroger-callback", havenkroger.krogerCallbackRoute],
  // DoorDash, phase 0 (#1195, docs/HOME-DEVICES.md): DoorDash's own CLI in this app, Sign in to DoorDash from the
  // Kitchen (passkey session only; ?view=status is the public state alone) and its token sealed in the private store.
  ["haven/doordash", havendoordash.doordashRoute],
  // DoorDash, phase 1 (#1195): the Kitchen's Order tab. Search, menus, the cart, the priced preview and Place order,
  // passkey session only, through the same CLI (api/_haven/doordash/order.ts). Nothing about orders is public.
  ["haven/doordash/order", havendoordash.doordashOrderRoute],
  // The Haven's floor plan (#616): the home's shape for the Desk's 3D house, kept only in the private store and served
  // only to a passkey session (api/_haven/plan.ts). Signed out, the Haven shows counts and states, never a map.
  ["haven-plan", havenplan.planRoute],
  // The Kitchen's meal planner (#678): profile, catalog and week, read and changed only by a passkey session;
  // the feed key may PUT a seed (api/_haven/meals.ts). Signed out, /api/haven?view=status has its counts. Finalize
  // queues the week's cook-step pictures (#1016) and makes them after the answer, so it answers within 2.5 s.
  ["haven-meals", havenmeals.mealsRoute, { settleMs: 2_500 }],
  ["day-story", daystory],
  ["desk-auth", deskauth],
  ["desk-pings", deskpings],
  // The email agent (#263): Gmail, read-only, sorted by Claude. Azure only: its keys live only in this Function App.
  // GET ?view=status is the public counts; the rest needs the Desk's passkey session (api/_email/route.ts).
  ["email", email],
  // Where Google sends the browser back after Connect Gmail (the OAuth client's redirect URI).
  ["gmail-callback", email],
  // The Exchange's Polymarket board (#240): its own endpoint here; on Vercel a rewrite into api/world.ts.
  ["exchange-markets", exchangemarkets],
  // Nikita's Polymarket US positions (#253): Desk session only; the key lives only in this Function App's settings.
  ["exchange-positions", exchangepositions],
  ["foundry-feed", foundryfeed],
  // The Green's Sleeper board (#252): its own endpoint here, where the FANTASYPROS key is set; on Vercel a rewrite into api/world.ts.
  ["green-league", greenleague],
  // The Commentator's call (#276): the Green's weekly analysis, Desk session only. GET the latest, POST { action: "refresh" }.
  ["green-analysis", greenanalysis],
  ["foundry-image", foundryimage],
  // Screenshots Skippy took of the page for a Foundry issue (#1027, api/_skippy/shots.ts): POST from a passkey session
  // when he asks to look at the screen; GET for a passkey session or the Builder read key. Private store only.
  ["foundry-shot", foundryshot],
  // The Spire's invoices (#279, docs/PAYPAL.md): PayPal drafts made from the Desk, sent only on Nikita's confirmed tap.
  // Azure only (the PayPal keys live only here). ?view=status is the public counts; the rest needs the passkey session.
  ["invoices", invoices],
  // The Spire's business ideas (#1374, api/_spire/ideas.ts): Nikita's own list, a passkey session only.
  ["spire-ideas", spireideas.ideasRoute, { settleMs: 300 }],
  // The Desk's Keys form (#330): sets an allowlisted key in the Key Vault, behind the passkey and a fresh step-up.
  // Write-only: GET shows names and dates, POST sets one. Azure only (the vault is only here).
  ["keys", keys],
  // The Lattice's boot-timing beacon (#373): timings and counts from the browser, shown in the Boiler Room.
  ["lattice-timing", latticetiming],
  // The Talk calls' start timings (#512): stage names and milliseconds from the browser, shown in the Boiler Room.
  ["talk-timing", talktiming],
  // The Desk's load timings (#561): first paint and live data ready, in milliseconds, shown in the Boiler Room.
  ["desk-timing", desktiming],
  // The Boiler Room's Tokenomics tab (#1142, api/_usage): the AI usage ledger's report and the providers' own daily
  // totals. Passkey session only; dollars, tokens, models and feature ids, never a prompt or a key.
  ["boiler-usage", boilerusage.usageRoute],
  // AI usage from outside the Function App (#1359, api/_usage/feed.ts): the feed key posts counts, nothing reads back.
  ["usage-feed", usageFeedRoute],
  ["foundry-usage", foundryusage],
  // The threads on the Foundry's belt (#1372, api/_foundry/line.ts): their steps, models and usage, passkey session only.
  ["foundry-line", foundryLineRoute],
  ["foundry", foundry],
  // The subminds' room events (#281, docs/SKIPPY.md "Room keys"): POST with the feed key only; GET full for a Desk
  // session or the read key, scrubbed titles for the Lattice. Azure only: both keys live only in this Key Vault.
  // Relay's texts line (#535, docs/RELAY-PRIVACY.md): relay ?view=status is the public counts; the rest of relay is
  // the Desk's Texts panel (passkey session: the sealed list, send requests with the device's unlock). relay-pair is
  // the installer's one-time code trade. relay-hub is the Mac hub's own calls on its paired token: its counts, its
  // sealed list, its model snippets (Claude with this Key Vault's key), its poll for requests, and the wipe's unpair.
  // The hub only calls out; nothing here calls the Mac.
  ["relay", relay],
  ["relay-pair", relay],
  ["relay-hub", relay],
  ["room-feed", roomfeed],
  ["security-feed", securityfeed],
  // The Senate Record (#1181): the motions the Senate argued and the chair's rulings, read-only and public like the chamber.
  ["senate-record", senaterecord],
  // Setup asks (#324, docs/SKIPPY.md "Setup asks"): a thread posts one with the feed key; Nikita approves or declines it
  // in the Desk's passkey session; the thread reads the answer with the read key and closes it with a Trail line.
  ["setup-asks", setupasks],
  ["site-login", sitelogin],
  // The Studio's audio line (#311, api/_studio/audio.ts): Skippy's voice, music and sound effects from ElevenLabs for the
  // Director's thread. SUBMIND_FEED_TOKEN only, a daily cap; a long piece carries on after the answer and is fetched.
  ["studio-audio", studioaudio, { settleMs: 30_000 }],
  // The Studio's Gemini pictures (#311, api/_studio/image.ts): the same feed-key job and fetch, Gemini's key only here.
  ["studio-image", studioimage, { settleMs: 30_000 }],
  // The Studio desk (#1227, api/_studio/desk.ts): pitches, stages, approvals, notes and Publish for a passkey session;
  // the read key reads the working state and the feed key PUTs a stage. Both profiles come from Zernio, 5 minutes cached.
  ["studio-desk", studiodesk],
  // The Studio's posting line (#1225, api/_studio/social.ts): Zernio drafts and comments, feed key only, Zernio's key only here.
  ["studio-social", studiosocial],
  // The Studio's render kit (#1235, api/_studio/kit.ts): the engine and art for a render on Nikita's PC, signed links only there.
  ["studio-kit", studiokit, { settleMs: 120_000 }],
  ["site-password", sitepassword],
  // A new hand-off to Skippy starts the always-on responder (#501) through a request the chat doesn't wait for, so
  // its answer is held for a moment at most.
  ["skippy", skippy, { settleMs: 2_500 }],
  // What Nikita asked Skippy, by room (#273): Desk session only; on Vercel a rewrite into api/skippy.ts.
  ["skippy-log", skippy],
  // A hand-off's answer coming back from Skippy's or a submind's thread (#312): SUBMIND_FEED_TOKEN only.
  ["skippy-answer", skippy],
  // The upkeep run's Skippy probe (#955, api/_skippy/probe.ts): SKIPPY_PROBE_TOKEN only, a dry run (no device moves,
  // nothing kept), answering with verdicts only.
  ["skippy-probe", skippy],
  // The mic on each Desk room's page (#638): Nikita's words to the room's submind, the answer in Skippy's voice.
  // Passkey session only; the chat's own pace and caps, and ElevenLabs' one cap (api/_skippy/roomroute.ts).
  ["skippy-room", skippyroom.route, { settleMs: 2_500 }],
  // Talk to Skippy (#434): a live voice call on ElevenLabs Agents. Desk session only; mints one-session tokens under
  // the talk's share of ElevenLabs' $10 cap (api/_skippy/voice.ts). The key never leaves this Function App.
  ["skippy-voice", skippyvoice],
  // A Talk call's live lookups (#479): ElevenLabs calls them mid-call with the call's own tool token only (signed,
  // unexpired, kept with the call; api/_skippy/voicetoken.ts). Azure only; money leaves only to that call.
  ["skippy-tools", skippytools, { settleMs: 2_500 }],
  // Desk Skippy's agent (#646, api/_skippy/agent): Nikita's Yes tap on a tool call that waits for it (and a room's voice
  // hook running one of the rooms' tools), his private memory of Nikita, and the month's spend meter. Passkey session only.
  ["skippy-act", skippyagent.actRoute],
  ["skippy-memory", skippyagent.memoryRoute],
  ["skippy-spend", skippyagent.spendRoute],
  // Desk chats kept whole (#1097, api/_skippy/chatlog.ts): SUBMIND_LOG_TOKEN (Skippy, the Magnificent's thread) or a passkey session.
  ["skippy-journal", skippyagent.chatRoute],
  // Call history in Skippy's chat (#1160, api/_skippy/chatlog.ts historyGet): the passkey session only, never a key.
  ["skippy-history", skippyagent.historyRoute],
  // The Boiler Room's Cortex (2026-12-23): how answers came together, his rules and requests; the passkey session only.
  ["skippy-cortex", skippycortex.cortexRoute],
  ["skippy-requests", skippycortex.requestsRoute],
  // The always-on Kernel responder (#501, docs/AZURE.md, "The Kernel responder"): the private brief it reads, and the
  // run itself, called by the Function App on its own address when a hand-off is kept. SUBMIND_FEED_TOKEN only.
  ["kernel-brief", kernelroute.brief],
  ["kernel-agent", kernelroute.agent],
  // Today's own to-dos and talk-back (#622): ?view=status is three public counts; the rest is the passkey session.
  ["today-todos", todaytodos],
  ["visual-qa-feed", visualqafeed],
  // Called on the Function App's own URL (no proxy cut), so the step waits for its day and week stories.
  ["world-step", worldstep, { settleMs: Infinity }],
  ["world", world],
];

for (const [name, mod, opts] of ENDPOINTS) {
  const methods = (["GET", "POST", "PUT"] as const).filter((m) => typeof mod[m] === "function");
  app.http(name.replace(/[-/]/g, "_"), {
    route: name,
    methods: methods as HttpMethod[],
    authLevel: "anonymous",
    handler: (req, context) => {
      const handler = mod[req.method.toUpperCase() as "GET" | "POST" | "PUT"];
      if (!handler) return Promise.resolve({ status: 405, headers: { Allow: methods.join(", ") } });
      // The site lock (#236, #238): the same gate as Vercel's middleware, in front of every function. The Static Web
      // App's own files aren't behind it (docs/AZURE.md, "The site lock on Azure"). Keys set from the Desk first (#330).
      return keysFresh().then(() => adapt(withGate(handler, gateDeps), opts)(req, context));
    },
  });
}

// Every timer waits for the AI usage ledger's queued lines (#1142, api/_usage/meter.ts) before it ends.
function timer(name: string, options: TimerFunctionOptions): void {
  app.timer(name, {
    ...options,
    handler: async (t, context) => {
      try {
        return await options.handler(t, context);
      } finally {
        await flushUsage();
      }
    },
  });
}

// The world's steady clock (#271, ./tick.ts): steps the world in-process at :05 and :35 (the Vercel knock is off, #313),
// so the world no longer waits on GitHub's best-effort hourly schedule.
timer("world_tick", {
  schedule: TICK_SCHEDULE,
  handler: async (_timer, context) => {
    await keysFresh();
    await tick({ step: () => worldstep.POST(), fetch, env: process.env, log: { log: (m: string) => context.log(m), error: (m: string) => context.error(m) } });
  },
});

// The email agent's minute (#263, docs/GMAIL.md): Gmail's history every minute, Claude only for new inbox mail.
// Logs only what happened, by kind ("checked", "busy", "waiting"…), never anything from a mail.
timer("email_tick", {
  schedule: "0 * * * * *",
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const result = await runEmailTick().catch(() => "error" as const);
    if (result === "error") context.warn("email tick: error");
  },
});

// Google Tasks quick-add (#637, docs/HOME-DEVICES.md): every five minutes, the chosen Tasks list's open items onto
// the Kitchen list, then marked completed in Tasks. Does nothing until Connect Google Tasks; logs counts only.
// The same beat closes the wet food tray two hours after an opening from here (#713): one private-store read when
// nothing is due, and the close times are rounded to this beat so the time the Desk shows is the time it shuts.
timer("haven_tasks", {
  schedule: "0 */5 * * * *",
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const closed = await homedevices.runWetClose().catch(() => "failed");
    if (closed === "closed") context.log("haven wet tray: closed");
    else if (closed === "failed" || closed === "retry") context.warn(`haven wet tray: ${closed}`);
    // The plants' reminders (#1352): one ticked off on Today becomes the fill, and the next one is set.
    const plants = await haven.runPlantsTick().catch(() => "failed" as const);
    if (plants === "failed") context.warn("haven plants: failed");
    // Their camera's one still a day, once it has a key (api/_haven/plantCam.ts).
    const look = await plantcam.runCamTick().catch(() => "failed" as const);
    if (look === "failed" || look === "none") context.warn(`haven plants' camera: ${look}`);
    // What the pet machines and the vacuum need, on Today and ticked off by itself (api/_haven/devices/upkeep.ts).
    const upkeep = await homedevices.runUpkeep().catch(() => "failed");
    if (upkeep === "failed") context.warn("haven upkeep: failed");
    const result = await havengoogle.runTasksTick().catch(() => "failed" as const);
    if (result === "failed" || result === "refused") context.warn(`haven tasks: ${result}`);
    // The package shelf (#1353): the parcel account while anything waits, then the one question due.
    const shelf = await havenpackages.runShelfTick(livePing()).catch(() => "failed" as const);
    if (shelf === "failed" || shelf === "failing" || shelf === "refused") context.warn(`haven packages: ${shelf}`);
    // The bookcase (#1393): the Audible library once a day.
    const books = await havenlibrary.runLibraryTick().catch(() => "failed" as const);
    if (books === "failed" || books === "failing" || books === "refused") context.warn(`haven library: ${books}`);
    // The Workshop's printer (#1366): every turn while something prints, every half hour otherwise. No pings: his printer's app sends them.
    const bench = await workshop.runBenchTick().catch(() => "failed" as const);
    if (bench === "failed" || bench === "failing" || bench === "expired") context.warn(`workshop: ${bench}`);
  },
});

// The meal photo library's generator (#687), named apart from the haven-photos route (a shared name stops the host
// registering any function): every ten minutes, a run when a photo waits (a confirm's own run may have
// been cut short). One blob read when nothing waits; one run at a time under the catalog's lease; logs counts only.
timer("haven_photos_tick", {
  schedule: "0 */10 * * * *",
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const result = await havenphotos.drainPhotos().catch(() => "failed" as const);
    if (result === "failed") context.warn("haven photos: failed");
  },
});

// Skippy learns from talking to Nikita (#1126, api/_skippy/agent/distill.ts): once a night at 11:00 UTC, the turns his
// journal kept since the last pass become facts, a refreshed core card and a few things to ask. Counts only.
timer("skippy_distill", {
  schedule: DISTILL_SCHEDULE,
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const got = await runDistill().catch(() => ({ state: "failed" as const }));
    if (got === "not-set-up") return;
    if (got.state === "failed") context.warn("skippy distill: failed");
    else if (got.state === "learned") context.log(`skippy distill: ${got.facts} facts kept, ${got.pages} pages written, ${got.refused} refused, core ${got.core ? "updated" : "kept"}, ${got.curious} to ask`);
  },
});

// What Skippy is still digging out after he answered (api/_skippy/agent/errand.ts): every 30 seconds, one small
// private-store read when nothing is out. A found flight puts the trip on his calendar and pings his phone. Counts only.
timer("skippy_errands", {
  schedule: "*/30 * * * * *",
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const got = await (await import("../../api/_skippy/agent/tripLive.js")).runErrandsLive().catch(() => "failed" as const);
    if (got === "failed") context.warn("skippy errands: failed");
    else if (got !== "not-set-up" && got.looked) context.log(`skippy errands: ${got.looked} looked for, ${got.back} back, ${got.out} still out`);
  },
});

// Skippy's notebook, kept up after each conversation (one Skippy, 2026-12-23): every 15 minutes, and only once his
// last turn is 20 minutes old, the same pass reads what was said since it last looked. Nothing new: two private-store
// reads and no model. Counts only.
timer("skippy_upkeep", {
  schedule: UPKEEP_SCHEDULE,
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    // The trips he asked to have watched (api/_skippy/agent/trip.ts): the drive and the flight looked at again.
    const trips = await (await import("../../api/_skippy/agent/tripLive.js")).runTripWatch().catch(() => "failed" as const);
    if (trips === "failed") context.warn("skippy trips: failed");
    else if (trips !== "not-set-up" && trips.looked) context.log(`skippy trips: ${trips.looked} looked at, ${trips.moved} moved, ${trips.open} open`);
    const got = await runUpkeep().catch(() => ({ state: "failed" as const }));
    if (got === "not-set-up") return;
    if (got.state === "failed") context.warn("skippy upkeep: failed");
    else if (got.state === "learned") context.log(`skippy upkeep: ${got.facts} facts kept, ${got.pages} pages written, ${got.refused} refused`);
  },
});

// The Annex's Job search (#1000, api/_annex/jobs.ts): once a day at 13:00 UTC, the saved searches on SerpApi, inside
// the month's search budget (JOBS_MONTHLY_SEARCHES). Nothing while it is shelved or SERPAPI_KEY isn't set. Counts only.
timer("annex_jobs_daily", {
  schedule: JOBS_SCHEDULE,
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const result = await annex.runJobsDaily().catch(() => "failed");
    if (result === "failed") context.warn("annex jobs: failed");
    else context.log(`annex jobs: ${result}`);
  },
});

// The Job search's AI fit check (#1025, api/_annex/fit.ts): every 20 minutes, a finished Message Batch is read back and
// the jobs still due a check go out in a new one (Claude Sonnet, under its own $15 a month cap). One private-store read
// when nothing is due; the first tick after it shipped backfilled the stored jobs. Counts only, never job or resume text.
timer("annex_jobs_fit", {
  schedule: FIT_SCHEDULE,
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const tick = await annex.runJobsFit().catch(() => "failed" as const);
    if (tick === "failed") context.warn("annex jobs fit: failed");
    else if (tick !== "shelved" && (tick.checked || tick.sent)) context.log(`annex jobs fit: ${tick.checked} checked, ${tick.sent} sent`);
  },
});

// The Studio's backup poster (api/_studio/slots.ts): every five minutes, a finished post whose slot passed 20 minutes ago
// with nobody sending it goes out from its kept files. No model runs. One private-store read when nothing is due.
timer("studio_slots", {
  schedule: SLOTS_SCHEDULE,
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const did = await studiodesk.runPostBackup().catch(() => null);
    if (!did) context.warn("studio slots: failed");
    else for (const line of did) context.log(`studio slots: ${line}`);
  },
});

// The providers' own AI spend (#1142, api/_usage/admin.ts): once a night, Anthropic's and OpenAI's daily cost and
// tokens by model for the last 31 days, when ANTHROPIC_ADMIN_KEY or OPENAI_ADMIN_KEY is set, and ElevenLabs' credits
// by day (#1359, api/_usage/eleven.ts). Counts only.
timer("usage_pull", {
  schedule: PULL_SCHEDULE,
  runOnStartup: false,
  useMonitor: false,
  handler: async (_timer, context) => {
    await keysFresh();
    const got = await runUsagePull({ env: process.env, fetcher: (url, init) => fetch(url, init), blob: pickBlob(process.env), now: Date.now() }).catch(() => "failed" as const);
    if (got === "failed") context.warn("usage pull: failed");
    else if (got !== "not-set-up") context.log(`usage pull: ${Object.entries(got).map(([p, v]) => `${p} ${v}`).join(", ")}`);
    const eleven = await runElevenPull({ env: process.env, fetcher: (url, init) => fetch(url, init), blob: pickBlob(process.env), now: Date.now() }).catch(() => "failed" as const);
    if (eleven === "failed") context.warn("usage pull: elevenlabs failed");
  },
});
