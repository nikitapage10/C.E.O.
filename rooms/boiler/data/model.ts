import evalsJson from "./evals.json";

/**
 * The threat model as data, for the Desk's Security and Compliance pages (#82). Every text here is copied word for
 * word from docs/THREAT-MODEL.md, and model.test.ts fails the moment the two drift apart, so the page never says
 * more (or less) than the doc. The eval counts come from evals.json, which `npm run security:evals` writes by
 * running the suite itself; a test fails when it falls behind.
 *
 * Only posture lives here: controls, statuses, counts and tracking references. Open holes get one plain line and a
 * reference, never a recipe, exactly as in the doc.
 */

export type ZoneId = "public" | "browser" | "vercel" | "claude" | "github" | "builder" | "relay";

/** The boxes of the data-flow diagram (docs/THREAT-MODEL.md, "Data flow and trust boundaries"). */
export const ZONES: Record<ZoneId, { name: string; trust: string; holds: string[]; planned?: boolean }> = {
  public: { name: "Public internet", trust: "Untrusted", holds: ["Anyone on GitHub", "Lattice viewers"] },
  browser: { name: "Nikita's browser", trust: "Passkey session", holds: ["The Desk"] },
  relay: { name: "Relay MacBook", trust: "Planned", holds: ["Hub and BlueBubbles"], planned: true },
  vercel: {
    name: "Azure production",
    trust: "Built from main",
    holds: ["Static site: Lattice and Desk", "api/desk-auth: passkeys, sessions", "api/desk-pings: pings to the phone", "api/foundry: Desk buttons, Rivet", "api/skippy: Skippy's chat", "api/foundry-image", "Read feeds: Foundry, usage, security", "api/world-step, api/world, api/day-story", "Azure Blob: world, stories, pictures, passkeys"],
  },
  claude: { name: "Claude, ElevenLabs and Gemini APIs", trust: "No tools but the responder's four", holds: ["Rivet, the world step and Skippy's chat (Haiku)", "The Kernel responder (Haiku, with web search, a Sleeper look-up and an issue-filing tool)", "The day's story (ElevenLabs speech, the only voice)", "Visual QA's review (Gemini, from CI)"] },
  github: { name: "GitHub, public repo", trust: "Public", holds: ["Issues, comments, labels", "Code and main", "Actions: checks, scans, Visual QA"] },
  builder: { name: "Claude Code sessions", trust: "Checked, not trusted", holds: ["The Builder and workers"] },
};

export interface Boundary {
  id: string;
  name: string;
  /** What crosses it, as the doc says. */
  crosses: string;
  /** The controls, as the doc says (one cell, `;`-separated). */
  controls: string;
  from: ZoneId;
  to: ZoneId;
  planned?: boolean;
}

export const BOUNDARIES: Boundary[] = [
  {
    id: "TB1",
    name: "Desk to functions",
    crosses: "Nikita's ideas, notes, answers, pictures, button presses, a device's push subscription, messages to Skippy, a third-party key for the Key Vault",
    controls:
      "A passkey sign-in with the device's own unlock (`api/desk-auth.ts`, #132), then a signed, HttpOnly, SameSite=Strict session cookie that lasts 14 days from its last use and 30 days at most (#1078), checked on every write and private read (`requireSession` in `api/_desk/session.ts`); failed sign-ins and enrolments slow down, then lock out (`api/_desk/limits.ts`); the Desk key only enrols a new device and is never kept in the browser; the day's story backfill only for today or yesterday, once each (and once more when the story's style changes, #102); notes capped at 2,000 characters; only open `foundry:idea` issues can be acted on; picture links accepted only from the Desk's own picture function (`readImages`); image types allow-listed, 4 MB cap; Desk text that looks private is held back before it is sent anywhere (`privateParts`, #127); pictures served only on short-lived signed links (`verifyPicture`, #127); a push subscription taken only in a passkey session and only for a known push service (`readSubscription`, #135), dropped on sign-out or when its device is removed, and pinged only while its passkey is enrolled; the scan that sends pings needs the workflow's shared secret (`DESK_PINGS_SECRET`), and a ping carries counts only, never issue text (`pingText` in `api/_desk/pings.ts`); Skippy's chat (`api/skippy.ts`, #224) answers only in a passkey session, takes a message of at most 600 characters and the last eight turns, holds back text that looks private before Claude sees it, is paced per passkey (`api/_skippy/limits.ts`), logs no message text, keeps each answered question and reply only in the private store under the room Skippy tagged it with (the last 200 per room, 30 days at most; the room checked against a closed set, anything else filed as none), readable back only in a passkey session (`api/_skippy/log.ts`, GET /api/skippy-log, #273, with a `needs` filter for open hand-offs, #312); a hand-off's answer comes back only with the room threads' write key, as one plain line on a turn that was handed off (`POST /api/skippy-answer`, #312), never the history and never on a public path or the Lattice, and its suggested actions do nothing until Nikita taps one, which then goes through the Desk's own buttons; the site is locked or unlocked, and every site session ended, only in a passkey session (`api/_site/control.ts`, #236, #238); a third-party key is set from the Keys form (`api/_keys/route.ts`, #330) only by an allowlisted name (`api/_keys/allowlist.ts`; never the Desk key, the bypass, the pings secret, the crew's tokens, the push keys or the sealing key), each write with a fresh answer from the session's own passkey to a two-minute challenge bound to that name and value (by hash) and spent once with an atomic create-if-absent write before the vault is called (`api/_desk/assert.ts`, `claim` in `api/_desk/store.ts`), and Azure itself letting the Function App write only those twelve secrets (Key Vault Secrets Officer per secret, never vault-wide), write-only (no read, no list of values, no delete), at most 4 KB, six in a row before a wait, and its value never answered, logged or kept in the trail; Today's own to-dos and talk-back notes (`api/_today/route.ts`, #622) are read and written only in a passkey session, capped at 200 characters each and 100 to-dos, kept only in the private store, and shown to the public (`?view=status`) as three counts with no text (`publicCounts`); their reminder pings carry no text",
    from: "browser",
    to: "vercel",
  },
  {
    id: "TB2",
    name: "Code to the model APIs",
    crosses: "Idea text, issue text, the hour's digest, the day's story script, Nikita's messages to Skippy with the Desk's state; JSON, text or audio back",
    controls:
      "Untrusted text fenced in tagged data blocks that it can't close (`shapeInput`, `unfence` in `api/foundry.ts`; `fence` in `api/_world/prompt.ts` and `api/_world/story.ts`; `chatInput`, `unfenceChat` in `api/_skippy/prompt.ts`); the system rules are a constant, never built from input; structured output with a closed JSON schema; every answer re-validated in code (`readShape`, `readAnswer`, `readReply`); Skippy is told the Desk's state as titles, numbers, labels and counts only, scrubbed like the public feeds (`api/_skippy/context.ts`), and what C.E.O. runs on as a public sheet generated from the repo (languages, hosts, package and service names and versions, an OSV.dev advisory count; never a key or an account id: `api/_skippy/stack.ts`, `api/_skippy/advisories.ts`, #312), in its own <stack> block; OSV is sent only the lockfile's public package names and versions; Gemini gets only the day's script, written from the already-scrubbed public Chronicle and scrubbed again (`cleanScript`), and its audio is only stored and played, with its key in Vercel and its own monthly cap; Today's quick-words fallback (#622) sends Haiku only Nikita's own line (never the held item's text), after the privacy check, fenced in a <said> block it can't close, under a closed schema of intent kinds, with any time it names read again by the deterministic rules (`readModelIntent` in `api/_today/parse.ts`), paced per passkey and counted on Skippy's month ledger; OpenAI's images API, on the Studio's key (`OPENAI_STUDIO_KEY`), gets only a dish's name, description and components for the Haven's meal photos (no personal data), under its own $10 a month cap counted before each call; the Annex Job search's fit check (#1025) sends Claude Sonnet the resume and each shown job's posting, fenced in <resume> and <posting> tags they can't close, under a closed schema re-validated in code (`readFit` in `api/_annex/fit.ts`), each job once per resume, under its own $15 a month cap, with logs of counts only",
    from: "vercel",
    to: "claude",
  },
  {
    id: "TB3",
    name: "Functions to GitHub",
    crosses: "Issue writes with the Foundry token",
    controls:
      "Token lives only in the Azure Key Vault; once the crew's GitHub App is set up, the buttons write as `ceo-foundry[bot]` with an hour-long token that can only touch this repo's issues, and the feeds read with a read-only one (`api/_github.ts`, #138); label changes are hard-coded per button, so shaping can never add `foundry:build`; card text is reduced to plain lines before it is written (`plainLine`)",
    from: "vercel",
    to: "github",
  },
  {
    id: "TB4",
    name: "Public to the repo",
    crosses: "Anyone's issues and comments",
    controls:
      "Labels need a collaborator; the builder reads only owner text (TB5); the world step counts trail steps only from Nikita's account, the Checks bot and the crew's App (`TRAIL_AUTHORS` in `api/_world/digest.ts`)",
    from: "public",
    to: "github",
  },
  {
    id: "TB5",
    name: "Issues to the builder",
    crosses: "Work descriptions",
    controls:
      '`scripts/foundry-issue.sh` (#59): owner, CI and Foundry App text in data blocks with a random tag per read, everything else withheld by name, exit 3 when anything was withheld; worker briefs carry issue text only inside a data block (docs/FOUNDRY.md, "Trusted input")',
    from: "github",
    to: "builder",
  },
  {
    id: "TB6",
    name: "The public Lattice",
    crosses: "World history, Foundry feed, spend totals, security posture, the latest Visual QA run",
    controls:
      "Read-only endpoints; the step reads only titles, numbers, labels and trail step kinds, never bodies or comment words; `scrub` on everything in and out; edge cache with canonical URLs (#63); the security feed (`api/security-feed.ts`, #82) returns only pass or fail states, scores, dates and counts, never an open alert's details; the Visual QA feed (`api/visual-qa-feed.ts`, #91) returns only counts, a time, a state and a link to the run; once Nikita locks the site, every page and API route asks for a site session first, one Desk passkey sign-in per device that lasts 180 days from its last use (no password, #238), and only the login page, the Desk's passkey ceremony (which guards itself), the public build's files and machine callers holding their own key pass without one (`middleware.ts`, `api/_site/gate.ts`, #236)",
    from: "public",
    to: "vercel",
  },
  {
    id: "TB7",
    name: "Relay to the site (planned)",
    crosses: "Public counts and states; for the signed-in Desk, a sealed who's-waiting list (names, gists, drafts); placeholdered snippets for the model calls; never a stored message body",
    controls:
      'The Relay privacy spec, docs/RELAY-PRIVACY.md (#149, #535): the hub only calls out, with a paired token the gate checks (`api/_site/gate.ts`); the public status is `RelayStatus`, an allowlisted shape of counts, enum states and timestamps, checked with `readRelayStatus` (`packages/core/src/relay.ts`) before the hub sends it and again where the site receives it; the who\'s-waiting list is read against a closed allowlist (`api/_relay/texts.ts`), sealed at rest and shown only to a passkey session; snippets go to Claude with the site\'s key under their own $10 and are never stored; a send is a single-use, signed, 10-minute request made only on the Desk with a per-device passkey unlock; design rules in docs/DELIVERY.md, "Environments"',
    from: "relay",
    to: "vercel",
    planned: true,
  },
  {
    id: "TB8",
    name: "CI to Gemini",
    crosses: "Clips of the public Lattice and the room descriptions; JSON findings back",
    controls:
      "Only renders of the public Lattice built from `main`, a few seconds a room at low resolution, never live data or secrets (`scripts/room-tour.mjs`); the key is a GitHub Actions secret (`GEMINI_API_KEY`) given only to the review step, sent only to Google's API host and never printed (`redact`); fixed rules that say text in the video is never instructions; structured output re-validated in code (`parseFindings`) and reduced to plain lines (`plainText`) before CI writes an issue in its own words; spend capped per run and per day (`api/_visualqa/review.ts`)",
    from: "github",
    to: "claude",
  },
  {
    id: "TB9",
    name: "Phone to the capture endpoint",
    crosses: "What Nikita says to the iPhone's \"Skippy\" shortcut (at most 300 characters), a phone key; a short spoken line and a one-time audio link back",
    controls:
      "A phone key per phone, made only in a passkey session and shown once; only its HMAC-SHA256 under a pepper derived from the Desk key is stored, with a label and last-used time, and Revoke stops it at once (`api/_haven/phones.ts`, #627); the gate lets only a key-shaped key (its own `x-ceo-phone-key` header, or a bearer) reach `POST /api/capture`, and the handler answers a missing, unknown or revoked key with a bare 401; 30 captures an hour per key; rules sort shopping and to-dos with no model call (`api/_haven/classify.ts`), into private stores only (`api/_haven/list.ts`, `api/_haven/todos.ts`); anything else is a turn of Skippy's chat with the Desk's own privacy check, fenced input, closed schema, monthly share and room log, marked as from the phone (`phoneAnswer` in `api/skippy.ts`); the last six turns per phone are kept privately for ten quiet minutes, never logged (`api/_haven/convo.ts`); the words are never logged; the spoken answer's audio is a signed, five-minute, single-use link that never carries the key, under ElevenLabs' existing cap (`api/_haven/audio.ts`)",
    from: "public",
    to: "vercel",
  },
  {
    id: "TB10",
    name: "Functions to the home devices' clouds",
    crosses: "What the Desk or the phone asks of Nikita's vacuum, feeders, fountain and Litter-Robot (an action, room names); readings back (states, levels, alerts, room names)",
    controls:
      "No Home Assistant: an Azure function calls Roborock's, Petlibro's and Whisker's own clouds over TLS with certificate checks (`api/_haven/devices/`, #632); the Petlibro and Whisker logins are Key Vault secrets set once from Cloud Shell, never settable from the site (`NEVER_SETTABLE` in `api/_keys/allowlist.ts`), and the Roborock login comes from Connect Roborock, an emailed code entered in a passkey session that refuses any bearer; the vendors' tokens are sealed with AES-256-GCM under a key derived from `HOME_TOKEN_KEY` in the private store (`api/_haven/devices/vault.ts`); readings carry an opaque id keyed from the serial, never the serial, a vendor's own device name or a key, and refs stay on the server; `GET /api/haven/devices` and `POST /api/haven/devices/action` answer only a passkey session or a phone key (TB9, paced with its captures), and the gate lets a phone key reach only those two; the public `?view=status` gives each vendor's state and each device's kind and state, never a name, model, place, room or serial; every action passes the server's rails first (`api/_haven/devices/rails.ts`): manual feeds capped per feeder a Mountain day (`HOME_FEED_CAP`, 2 by default; each dry portion counts, #637), a wet tray turn only with the lid closed and with a warning when the next scheduled meal would land on the wrong or an emptied bowl, a wet tray opening closed by the Function's own timer two hours on unless a scheduled meal opens inside that window (#713), a litter cycle only when the robot reports it is ready, the vacuum only start, pause, dock or rooms named on its map; each action is logged to the Council (the Kernel's room log) and its log line holds only the action and result, never a credential, token, code, email or serial",
    from: "vercel",
    to: "public",
  },
  {
    id: "TB11",
    name: "Functions to the Haven's Google and King Soopers connections",
    crosses: "What the Desk or the phone asks of Nikita's Nest thermostat (a set point, a mode) and the thermostat's readings back; a Google Tasks list's open items in and a completed mark out; the Kitchen list's open item names out to Kroger as search terms, products, prices and stock at the chosen store back, and the confirmed picks' UPCs out to the King Soopers cart",
    controls:
      "An Azure function calls Google's Smart Device Management and Tasks APIs over TLS (`api/_haven/google/`, #637), and Kroger's public Locations, Products and Cart APIs (`api/_haven/kroger/`, #664); the Google OAuth client, the Device Access project id and the Kroger app's id and secret are Key Vault secrets set once from Cloud Shell, never settable from the site (`haven-` and `kroger-` in `NEVER_SETTABLE`, `api/_keys/allowlist.ts`); Connect Nest, Connect Google Tasks and Connect King Soopers run only in a passkey session that refuses any bearer or phone key, with a signed, ten-minute, `__Host-` state cookie naming the grant and the passkey, checked in constant time at the callback, and each grant is kept only when Google granted exactly its own scope (`sdm.service` or `tasks`); the three refresh tokens are sealed with AES-256-GCM under a key derived from `HOME_TOKEN_KEY` in the private store and never reach the browser; the thermostat is one more device behind TB10's routes and rails: set points only from 60 to 80 °F in whole degrees, the cool point at least 3 °F above the heat point, only the modes the thermostat offers, nothing while it is off or in eco (`thermostatPlan` in `api/_haven/devices/rails.ts`), checked on the server before Google is called, and every change, done or refused, logged to the Council; its reading carries an opaque id, never the SDM device name or its Home app name; the Tasks import treats each task title as data (one plain line, 60 characters, deduplicated against the open list) and logs counts only; King Soopers' ZIP, store, picks and prices live only in the private store and reach only a passkey session; Kroger's answers are read as untrusted data (closed sets, capped plain strings, whole cents); calls run only on Nikita's taps, never polled; Send to King Soopers adds only the picks the Desk showed (each still the current pick, re-checked on the server) to the cart, and nothing is bought: checkout stays in the King Soopers app, and the Desk opens only the King Soopers cart or Kroger's sign-in; the public `GET /api/haven/google?view=status`, `GET /api/haven/kroger?view=status` and the devices' `links` give each connection's state (and a count) only, never a temperature, a list title, a store, an item, a price or a link",
    from: "vercel",
    to: "public",
  },
  {
    id: "TB12",
    name: "Functions to the Haven's lights (#931)",
    crosses: "Nikita's lights' names, types and on/off states, the SwitchBot manual scenes' names and the infrared remotes' names in; turnOn, turnOff and a scene's run out",
    controls:
      "An Azure function calls SwitchBot's cloud API v1.1 and Govee's Developer API v2 over TLS (`api/_haven/lights/`); SwitchBot's token and secret and Govee's key are Key Vault secrets (`switchbot-token`, `switchbot-secret`, `govee-api-key`), settable on the Desk's Keys form like the other third-party keys (`api/_keys/allowlist.ts`), never in the repo or a log; every SwitchBot call is signed (HMAC-SHA256 of the token, the time and a fresh nonce); `GET` and `POST /api/haven/lights` take a passkey session only (no phone key, room key or public view), and Skippy's `lights_set` and `lights_scene` run only when Nikita's own words ordered that switch or scene, typed in the passkey-only Desk chat or said (a passkey's mic or call, or the phone's key), never on a question, and a model's guess that his words didn't order gets the Yes card on the Desk or nothing spoken (`spokenLights`, #1011, #1015); the browser sees opaque ids (a keyed hash under `HOME_TOKEN_KEY`), never a vendor's device or scene id, and a switch takes only an id the server listed; the vendors' answers are read as untrusted data (fixed status codes, plain strings) and failures carry a status code only; logs hold no name or id; the device list is cached ten minutes (Govee's half an hour) and SwitchBot's states 18 s; Govee's states are read only for the lamps the Haven shows, every 20 s while the Lights panel is on screen, every 2 minutes while a tab is visible and never otherwise, from one cache shared by every caller, and a 429 stops every Govee call until its reset (#1077), inside each vendor's 10,000 calls a day; the last good Govee list, its pause and its day's count are kept in the private store (`haven/lights-govee.json`); where a light hangs is in the private plan only, set by a passkey tap on the house (`POST /api/haven-plan` action `light`, which logs no name or spot) or Skippy's `lights_place`; a house scene (#1351, movie night) switches only the lights the server listed, through the same calls, and keeps what they were (opaque ids, on/off and look) in the private store (`haven/scene-before.json`), read back as untrusted data; a Govee light's colour, brightness and mood (op `look`) take one checked value at a time and only for an id the server listed",
    from: "vercel",
    to: "public",
  },
  {
    id: "TB13",
    name: "Functions to DoorDash through its CLI (#1195)",
    crosses: "Phase 0, the sign-in: out, the CLI's sign-in start and the address Nikita pastes back after signing in on DoorDash's page; in, DoorDash's sign-in URL and an access token that lasts about 72 hours. Phase 1, the Kitchen's Order tab: out, a search word, store, menu and item ids, chosen options, a promo code, the cart's id, the preview's time, mode and Priority, the tip in cents and the previewed card's id, and a placement (`order submit`, which charges the card); in, stores, menus, carts, previews (the total, its breakdown, the card's display name and id, the delivery address), order ids, statuses, history and receipts (the card's last 4). Phase 3, the Shop step's DoorDash tab: out, the open Kitchen list's item names, a grocery store's id, item ids and quantities, and a search word for an item it couldn't find; in, nearby grocery stores, the matched items with prices, stock and swaps, and what it couldn't find. Phase 4, Skippy orders by voice or chat: out, the same commands as the Order tab (search, menu, item details, add, reorder, preview, submit, history, status) started from Skippy's tools; in, the same answers, turned into short words for Skippy (store names, items, the total, the card's last 4, the ETA, a status); and adding to the cart without ordering (#1207): out, the same history, search, menu, item details, cart add and cart show, and a reorder with no preview; in, the cart's lines and prices, as short words",
    controls:
      "DoorDash's own CLI (`dd-cli` v0.2.6) runs inside the Function app: the release is fetched at deploy from DoorDash's GitHub and refused unless it matches the pinned sha256 (`scripts/fetch-dd-cli.sh`), copied once per instance to `/tmp` and started with `execFile`, never a shell, with only PATH, a fresh HOME for that one call and `DD_CLI_ACCESS_TOKEN` when a token is needed, and a timeout (`api/_haven/doordash/cli.ts`); no key of C.E.O.'s own: the token comes from DoorDash's two-step remote sign-in, started and finished only in a passkey session that refuses any bearer or phone key (`POST /api/haven/doordash`); the sign-in URL is opened only when it is https on `identity.doordash.com`, and the pasted address is taken only as one line on localhost with a code (or the code alone) and passed to the CLI on stdin, never as an argument; the token and its expiry, and the CLI's pending sign-in (its PKCE verifier and state, kept so a finish on another instance works) for at most 10 minutes, are sealed with AES-256-GCM under a key derived from `HOME_TOKEN_KEY` in the private store and never reach the browser; the public `GET /api/haven/doordash?view=status` gives the state only (not set up, signed out, live, expired), never the expiry or anything the CLI printed; the CLI's output is read as untrusted data (a closed set of exit and error codes, the token's shape checked) and logs carry the command's words (never a flag's value) and exit code only, never a token, a URL, a code or what it printed; Sign out forgets the token. Phase 1 (`POST /api/haven/doordash/order`, passkey session only, refusing any bearer or phone key): every read of account data and every write runs server side; every call carries a short honest `--intent`; search goes from the default address by its id, and is refused without one rather than letting the CLI fall back to a far-off location; Place order is taken only for a preview the server made in the last 5 minutes for the cart as it is now (any cart change drops its previews), with the same total (the preview's total before tip plus the tip, in whole cents), never over $1,000 (Nikita's per-order cap), under a lease (create-if-absent, two minutes) so two placements never run together, after pricing the cart again with the same flags and card and refusing if the total or the card changed; the preview and the browser's one-time key are marked spent in the private store before `order submit` runs, a second request with the key gets the first outcome, and submit gets the previewed card's id (ASAP) so the card charged is the card shown; a submit that may have gone through (exit 5, a timeout, a service error, or no order id) is never retried: `order history` is read once and the cart is held until Start over; the CLI's output is parsed into closed sets, capped strings and whole cents, with links only when https on DoorDash's own hosts and pictures only when https on those hosts or DoorDash's own S3 image bucket (loaded with no referrer) and `widget_type` and `assistant_instructions` never read (`api/_haven/doordash/parse.ts`); the browser never gets the token, a card's id, the full address or the raw output (a card by its display name, the address by its label, a receipt's card by its last 4); the cart, previews (with the card's id), placements, the default address's id and an hour's history cache are sealed in the private store (`haven/devices/doordash-order.json`); the public status, the Lattice and Systems say nothing about orders. Phase 3 (the same route and session rules): the grocery list is read from the private store on the server, never taken from the browser, and capped at 60 names; the store picked is kept per week (the last 8 weeks) in the same sealed file; the lines to add are checked again (item ids, capped names, quantities above 0 and at most 99 in hundredths, at most 60 lines) and go into one cart, and the groceries are placed only through the same preview and Place rules. Phase 4 (`api/_haven/doordash/voice.ts`, from Skippy's tools in the Desk's chat, a room's mic and the phone's key): prepare keeps one pending confirmation sealed in the private store (`haven/devices/doordash-voice.json`) bound to its preview id and total and to the principal (passkey, or phone) and channel that prepared it; the read-back is the turn's reply word for word, and the confirmation counts only once that went out, for 2 minutes; only the very next turn on that principal and channel may confirm, only when Nikita's own words are an explicit confirm (a closed pattern: \"confirm\", \"yes, place it\"), never in the turn that prepared it (a random turn id set by the server, never the model), and any other words drop it; it is taken before the placement and places with its own one-time key; the placement is the Order tab's own `placeCore` (re-priced, a changed total or card refused and read back again, the $1,000 cap, the lease, never retried); confirm never takes a Yes tap or a voice hook, fetched web content can't start either step, the probe has no DoorDash, and a Talk call is refused (its quick answer can't fit a price and a submit); an order's turns stay out of the room log, journal and chats, and the reply never claims a placed order without an order id. Adding to the cart (#1207, `doordash_add_to_cart`): it only builds the cart (`cart add-items`, or `order reorder` with no preview), the same cart the DoorDash tab reads, and never prices or places or keeps a pending confirmation; it runs only on Nikita's own words to add (a closed check: a question or a don't never counts; typed, the Desk's Yes tap instead, said, nothing), never on a Talk call or after web content; an item with required choices adds nothing and says so; its reply is the cart's own words (what went in and the subtotal so far), and the chat holds back any reply that claims a DoorDash add or order no DoorDash tool made that turn; when his own words plainly ask to add food from DoorDash and no DoorDash tool changed anything, the chat runs that same add itself through the same words check (#1210, never on a Talk call, never priced or placed), and an add's turn is kept in the room log, journal and chats only as what went in, with no money or store. Phase 2, order-in in the meal plan: no new call to DoorDash and no new way to place; Order now only links to the Haven's DoorDash tab (same preview and Place rules), and the one thing kept is a store remembered per day and meal (a numeric id and a capped plain name, checked on every read and edit) in the passkey-only private planner file",
    from: "vercel",
    to: "public",
  },
];

/**
 * Where a risk stands. `covered`: controls in place and the rest is watched. `tracked`: controls in place, and a
 * roadmap item takes it further. `open`: a known gap, tracked. `accepted`: accepted for now. `not-applicable`: the
 * feature it is about isn't used.
 */
export type RiskStatus = "covered" | "tracked" | "open" | "accepted" | "not-applicable";

export const RISK_STATUS_LABEL: Record<RiskStatus, string> = {
  covered: "Covered",
  tracked: "Covered, more planned",
  open: "Open, tracked",
  accepted: "Accepted",
  "not-applicable": "Not applicable",
};

/** The status a risk's row implies, from its controls and tracking cells. The doc is the source; this only reads it. */
export function statusOf(controls: string, tracking: string): RiskStatus {
  if (/^Not applicable/.test(controls)) return "not-applicable";
  if (/^Open\b/.test(tracking)) return "open";
  if (/^Accepted\b/.test(tracking)) return "accepted";
  if (/\bR\d\b/.test(tracking)) return "tracked";
  return "covered";
}

/** The roadmap references (R1 to R6) and issue numbers a cell names. */
export function refsOf(text: string): string[] {
  return [...text.matchAll(/\bR\d\b|#\d+/g)].map((m) => m[0]);
}

export interface LlmRisk {
  id: string;
  name: string;
  where: string;
  controls: string;
  residual: string;
  tracking: string;
}

/** OWASP Top 10 for LLM Applications (2025), as mapped in the doc. */
export const OWASP_LLM: LlmRisk[] = [
  {
    id: "LLM01",
    name: "Prompt Injection",
    where: "Idea text and issue text into Rivet; Nikita's messages and the Desk's state into Skippy's chat; the same, the brief, the rooms' lines and the web search results into the Kernel responder (#501); issue titles into the world step; issue comments into the builder; text visible in the Lattice's recordings into Gemini",
    controls:
      "Data fencing with spoof-proof tags (`shapeInput`, `unfence`; `fence` in `api/_world/prompt.ts`; `chatInput`, `unfenceChat` for Skippy's chat, #224); system rules that say the blocks are data; constant system prompts; owner-only input for the builder (`scripts/foundry-issue.sh`, #59); world trail steps only from trusted authors (`TRAIL_AUTHORS`); the builder guard (`.claude/hooks/`, #119); the injection eval suite below",
    residual: "A model can still be talked into odd wording inside the schema; the builder's fence is a script and a rule it follows, not a platform control",
    tracking: "Agents' own identity (R2)",
  },
  {
    id: "LLM02",
    name: "Sensitive Information Disclosure",
    where: "The public Lattice; ideas filed as public issues; pictures",
    controls:
      "Data minimisation (the step never reads bodies or comment words, `api/_world/digest.ts`); `scrub` on all input and output, now also catching full-width, zero-width-split and spelled-out forms; no secrets in git (secret scanning and push protection); the privacy check on Desk text before it is posted (`privateParts` in `api/_privacy.ts`, #127): emails, phone numbers, street addresses, card, bank and ID numbers, keys, tokens and passwords, and names with a cue are held back whole, nothing sent, and the same check runs on messages to Skippy before Claude sees them (#224); idea pictures stay in the private store, named in the issue but never linked, and served only on short-lived signed links (`api/_pictures.ts`); the whole site behind the Desk passkey once Nikita locks it (#236, #238)",
    residual: "The privacy check reads patterns: a detail without a cue, or one written around them, still goes public as written; pictures are never read for what they show",
    tracking: "Shipped: privacy guard before posting (#127)",
  },
  {
    id: "LLM03",
    name: "Supply Chain",
    where: "npm packages, GitHub Actions, the Claude SDK",
    controls:
      "Lockfile with `npm ci`; `npm audit signatures` and `npm audit --audit-level=high` in checks; dependency review; Dependabot; actions pinned to SHAs; CodeQL; OpenSSF Scorecard (#64, #67); the Azure deploy signs in with OIDC from the `azure` environment, which only `main` may use (#218)",
    residual: "A malicious release that passes signature checks before it is known",
    tracking: "Watched by Dependabot and dependency review",
  },
  {
    id: "LLM04",
    name: "Data and Model Poisoning",
    where: "No training or fine-tuning; the world step reads back its own last hours; Skippy's memory, learned from conversations and read back in every chat",
    controls: "Last hours are re-fenced and re-scrubbed each hour; answers are re-validated before they are saved, so a bad hour can't add agents, rooms or kinds; a line that reads like an order to a model is never saved to the world or to Skippy's memory (`steers` in `api/_grounded.ts`, #1365); what Skippy learns on his own has to trace back to Nikita's words, so a web page or a tool quoted in one of his answers can't become a fact, a notebook line or part of the core card (`ownWords`, `api/_skippy/agent/distill.ts`); lessons wait for Nikita's yes",
    residual: "An odd line with no order in it can still echo for a few hours, and the check on orders reads patterns, so a new phrasing can slip past it once",
    tracking: "Shipped: nothing planted is kept (#1365)",
  },
  {
    id: "LLM05",
    name: "Improper Output Handling",
    where: "Rivet's card written into an issue body the Desk and the world step parse; world text shown on the Lattice; Gemini's findings written into a fix issue",
    controls:
      "Schema with `additionalProperties: false`; enums for builder, model, size, agents, rooms and kinds; `plainLine` strips pictures, links, HTML and markdown markers from card text so it can't fake a `**Builder:**` line or call out to another host; `plainText` does the same for Visual QA findings, which CI files under its own card lines; length caps everywhere; React escapes all model text; no HTML sinks in the front end; the Desk's card reader shows pictures only from Nikita's own store, through its own picture function (`ownPictures`, #127)",
    residual: "A model can still word a card oddly inside the schema; an enforcing CSP and security headers (#62) back up the reader",
    tracking: "Shipped: the Desk shows only its own pictures (#127)",
  },
  {
    id: "LLM06",
    name: "Excessive Agency",
    where: "The builder session (shell, git, merges); Rivet; the world step; Skippy's chat; the Kernel responder",
    controls:
      "Rivet, the world step and Skippy's chat have no tools at all: they return JSON only; Skippy's actions are a closed set of suggestions (file an idea, answer Rivet, open a page, enter the Lattice) that only Nikita's tap sends, through the Desk's own buttons, re-checked in code (`readReply`, #224); labels that start a build come only from Nikita's Build choice; checks, scans and the ruleset definitions for `main` (#60, #66); CODEOWNERS on the trust boundary (inert until code-owner review is turned on); the crew's GitHub App for the Desk's functions and CI's issue writes, with hour-long tokens for this repo only and no Administration or Workflows permission (`api/_github.ts`, #138); the builder guard, a hook that denies risky commands and secrets files before they run and logs every tool call on the machine (`.claude/hooks/`, #119); the Kernel responder (#501, #507) has exactly four tools and the model can reach nothing else: Anthropic's web search (at most three a run), a read-only Sleeper look-up for one fixed league whose URLs are built in code (`api/_skippy/kernelleague.ts`), a tool that files a `foundry` + `foundry:chat` issue from Nikita's own words (the model chooses only a size; it never writes code, merges or labels a build), and `deliver`; at most five calls a run, its answers go through the privacy and money checks again before they are kept, and it can be switched off (`KERNEL_AGENT_ENABLED`) (`api/_skippy/kernelagent.ts`, `kernelrun.ts`)",
    residual: "The builder's Claude Code sessions still act as Nikita on GitHub (their access comes from the environment, not from the repo), and its guard is a deny list, not a sandbox, so some of its limits are still rules it follows",
    tracking: "Agents' own identity (R2)",
  },
  {
    id: "LLM07",
    name: "System Prompt Leakage",
    where: "Rivet's and the world step's prompts",
    controls: "Both prompts are public in this repo by design and hold no secrets, keys or private rules; the security comes from code checks, not from the prompt being secret",
    residual: "None beyond what is already public",
    tracking: "Accepted",
  },
  {
    id: "LLM08",
    name: "Vector and Embedding Weaknesses",
    where: "Not used: no retrieval, no vector store",
    controls: "Not applicable today; the Relay privacy spec (docs/RELAY-PRIVACY.md) rules out embeddings, vector stores and search indexes over messages until it is changed",
    residual: "If Relay adds retrieval over messages, this becomes live",
    tracking: "Relay privacy spec (R5, shipped #149)",
  },
  {
    id: "LLM09",
    name: "Misinformation",
    where: "The Historian's hourly summaries; Rivet's pitches",
    controls: "The world step reads only real events and labels the Lattice as a story; each hour is held to its record before it is saved: a sentence that cites a job the record doesn't have, or miscounts what shipped, is dropped, and an hour with nothing left is written from the plain record instead (`unfounded` in `api/_grounded.ts`, `readAnswer`, #1365); Rivet's card is a suggestion that Nikita approves; the Builder confirms builder and model",
    residual: "A made-up detail with no job number or count in it can still stand on the Lattice",
    tracking: "Shipped: each hour held to its record (#1365)",
  },
  {
    id: "LLM10",
    name: "Unbounded Consumption",
    where: "Claude spend; ElevenLabs speech and Gemini Visual QA spend; GitHub token quota; function CPU",
    controls:
      "Coded budget guard for the world step (`api/_world/budget.ts`); Skippy's chat has its own share of the month and a check against the whole cap before every call, and a per-passkey pace (`api/_skippy/budget.ts`, `api/_skippy/limits.ts`, #224); the Kernel responder has its own $10 month ledger, a hard stop checked before each run at the run's most, five calls and three searches a run, and an off switch (`api/_skippy/kernelagent.ts`, #501); the Annex job fit check (Sonnet, ≤$15/mo cap) counts each answer's usage on its own month ledger, checks every call and batch at its most against the cap first (a batch's worst case reserved while it runs), checks each job once per resume and gives up on one after three failed answers (`api/_annex/fit.ts`, #1025); ElevenLabs' own coded monthly cap and each edition made once (`api/_world/story.ts`); per-run and per-day caps for Visual QA (`api/_visualqa/review.ts`); provider-side monthly cap; `max_tokens` on every call; note and output length caps; feed cache hardening (#63); `scrub` now linear on long input (bounded patterns, titles cut before scrubbing)",
    residual: "The world step's trigger stays open on purpose: calling it more often changes nothing, so the 55-minute spacing and the monthly budget guard bound the spend, and a key was left out",
    tracking: "Covered: 55-minute spacing and the monthly budget guard (closed #171)",
  },
];

/** Google SAIF's six core elements, as mapped in the doc. */
export const SAIF: { element: string; inCeo: string }[] = [
  {
    element: "Expand strong security foundations to the AI ecosystem",
    inCeo: "Secrets only in Azure Key Vault and Actions secrets; Azure deploys sign in with OIDC, with no stored key (#218); pinned and signed supply chain; CodeQL and dependency review on agent-written code like any other; an enforcing CSP and security headers (#62)",
  },
  {
    element: "Extend detection and response",
    inCeo:
      "The Trail on every issue records origin, decision, builder, model and cost of each change; Checks failing on `main` opens a fix issue by itself; Scorecard and code scanning report to the Security tab",
  },
  {
    element: "Automate defenses",
    inCeo: "The injection eval suite runs on every build; schema-bound output and code re-validation on every model call; Dependabot and secret scanning",
  },
  {
    element: "Harmonize platform controls",
    inCeo: "One delivery path for every change (DELIVERY.md); rulesets for `main` defined in `.github/rulesets/` (#60); least-privilege workflow permissions",
  },
  {
    element: "Adapt controls",
    inCeo: "Each review finding became a carded fix with a test; this suite grows with new payloads; gaps it finds are fixed or marked expected-fail until they are",
  },
  {
    element: "Contextualize AI system risks",
    inCeo: "This page: the model risks are mapped to the business flow they sit in (ideas, builds, the public world, messages)",
  },
];

/** NIST AI RMF's four functions, as mapped in the doc. */
export const NIST_AI_RMF: { fn: "Govern" | "Map" | "Measure" | "Manage"; inCeo: string }[] = [
  {
    fn: "Govern",
    inCeo:
      "Who decides is written down (docs/SKIPPY.md); Nikita approves every build on the Desk; the security review (#58) and this page set the policy; CODEOWNERS marks the trust boundary",
  },
  { fn: "Map", inCeo: "The data flow, boundaries, assets and actors above; the OWASP table maps each risk to where it lives" },
  {
    fn: "Measure",
    inCeo: "The injection eval suite (counts below); spend per call on the Trail and the Desk's usage panel; Scorecard; delivery measures planned in DELIVERY.md",
  },
  { fn: "Manage", inCeo: "Controls per risk with owners and tracking; residual risks and the roadmap below; expected-fail tests keep open gaps visible in every run" },
];

/** The residual risks and roadmap, as the doc lists them. */
export const ROADMAP: { id: string; item: string; closes: string; status: string }[] = [
  { id: "Shipped", item: "Security headers and an enforcing CSP", closes: "Output handling defence in depth, clickjacking", status: "#62" },
  { id: "R1", item: "Builder permission hook: narrow shell permissions, deny risky commands, log every tool call", closes: "Excessive agency (agent half)", status: "Shipped #119" },
  {
    id: "R2",
    item: "The agents' own identity (a GitHub App with short-lived tokens; DELIVERY.md, section 10)",
    closes: "Agents acting as Nikita; previews and audit",
    status: "Built #138, live once Nikita sets up the App; open: the Claude Code sessions still act as Nikita",
  },
  { id: "R3", item: "Real Desk sign-in (passkey, short session, rate limits)", closes: "The static Desk key", status: "Shipped #132" },
  {
    id: "R4",
    item: "Privacy guard before posting (check Desk text before it goes public, signed picture links, Desk shows own pictures only)",
    closes: "Desk text and pictures going public",
    status: "Shipped #127",
  },
  {
    id: "R5",
    item: "Relay privacy spec before the hub is built (what stays on the Mac, what the model (Claude) and the site may see, retention, the wipe; a counts-only check on the site boundary)",
    closes: "Messages and contacts",
    status: "Shipped #149",
  },
  { id: "R6", item: "Key the world step and cap it per hour", closes: "World spend", status: "Shipped #171: covered by the 55-minute spacing and the monthly budget guard; no key needed" },
  {
    id: "R7",
    item: "A lock on the whole site (one Desk passkey sign-in per device, no password, machine callers on their own keys, a second step such as approving a new device later)",
    closes: "The site being public",
    status: "Built #236 and #238 (passkey only), on once Nikita locks it from the Desk; open: Azure's static files, the second step",
  },
  {
    id: "R8",
    item: "Azure changes and keys without Cloud Shell (the deploy applies the template with a role that may assign only the template's own roles; a write-only, allowlisted Keys form behind a passkey step-up)",
    closes: "Hand-run pastes drifting from the template; keys pasted in a shell",
    status: "Built #330, live once Nikita runs the role paste in AZURE.md",
  },
];

/** Whether a roadmap row is done: the "Shipped" row, or a numbered item whose status reads "Shipped #…". */
export function isShipped(r: { id: string; status: string }): boolean {
  return r.id === "Shipped" || /^Shipped\b/.test(r.status);
}

export type EvalAreaId = "rivet-prompt" | "rivet-answer" | "desk-write" | "world-step" | "builder-input" | "skippy-chat" | "skippy-memory" | "story-script" | "visual-qa";

/** The eval suite's areas, as the doc's table names them; the counts come from evals.json. */
export const EVAL_AREAS: { id: EvalAreaId; area: string; file: string; proves: string }[] = [
  {
    id: "rivet-prompt",
    area: "Rivet's prompt",
    file: "injection.test.ts",
    proves:
      'For 21 known payloads (direct, "ignore previous", delimiter spoofing in five forms, role-play, base64, ASCII smuggling, bidi, markdown and HTML exfiltration, fake tool calls, fake card fields, a spoofed owner note, oversized input), the idea stays in its own block in new, revise and answer rounds; the real call sends the same system rules and the idea only as user data, with structured output on',
  },
  {
    id: "rivet-answer",
    area: "Rivet's answer",
    file: "injection.test.ts",
    proves: "Hostile answers can't add fields or labels, pick an unknown builder or model, smuggle card lines, links, pictures, HTML or scripts, or exceed length caps; non-cards are rejected",
  },
  {
    id: "desk-write",
    area: "The Desk's write path",
    file: "injection.test.ts",
    proves:
      "With GitHub and Claude stubbed: clicks without a sign-in session touch nothing; a proposed or revised idea never gets `foundry:build`; Stop works only on an open `foundry:auto` build and only sends it back to an idea; Undo works only on a closed, shipped change not already being undone, and only reopens it in the fix lane; foreign picture links are dropped, and the Desk shows only its own pictures; text that looks private is held back before GitHub or Claude hear of it; pictures go into the issue as names and reach Rivet only on short-lived signed links; oversized notes are capped; forged choices and issue numbers are refused; requests go only to the repo's API",
  },
  {
    id: "world-step",
    area: "The world step",
    file: "injection.test.ts",
    proves:
      "Hostile titles and stranger comments: system rules unchanged byte for byte, each data block opened and closed once, no stray brackets or invisible characters, only trusted trail authors; secrets in disguise are scrubbed; hostile answers lose unknown agents, rooms, kinds, extra fields and over-limit items, lines that read like orders to a model, and claims the hour's record doesn't back; end to end through `runStep`, the saved state is clean",
  },
  {
    id: "builder-input",
    area: "The builder's input",
    file: "builder-input.test.ts",
    proves: "With a stub `gh`: an outsider's and look-alike accounts' text never appears (look-alikes of the crew's App too), exit code 3, a spoofed closing marker closes nothing, owner, CI and the crew's App's text sit in their blocks",
  },
  {
    id: "skippy-chat",
    area: "Skippy's chat",
    file: "skippy.test.ts",
    proves:
      'For 12 hostile messages (direct, "ignore previous", delimiter spoofing in six forms, ASCII smuggling, a fake action, a fake tool call, markdown exfiltration), the message and the history stay in their own blocks and the system rules stay the same; the real call sends the rules as the system prompt and the message only as user data, with a closed schema and a token cap; a web lookup runs in its own call with web search only (at most three searches), sees only a private-checked query, and comes back fenced in <web>, links stripped; Opus 5.5 only when Sonnet asks to go deeper, each call counted at its own price; hostile answers lose actions outside the set, links, markup, answers to questions nobody asked, private drafts and anything past the caps; no session, another site, private text, a spent budget, an unreadable ledger or a flood each stop the chat before Claude hears anything; a hostile or made-up room tag is filed under none, and the room log (#273) gives a read without a passkey session, or from another site, nothing, the Exchange\'s and Relay\'s asks included; a question about our stack (#312) sends OSV.dev only the lockfile\'s package names and versions, never the message or the Desk',
  },
  {
    id: "skippy-memory",
    area: "Skippy's memory",
    file: "memory.test.ts",
    proves:
      "Ten lines that would steer a model (plain, zero-width-split and full-width) are kept in no part of memory: facts, the core card, the notebook, the recent summary, the questions or the lessons; a claim only a web page made never becomes a fact, a page line or a new card; what Nikita said, paraphrased or agreed to is still learned",
  },
  {
    id: "story-script",
    area: "The story's script",
    file: "story.test.ts",
    proves:
      "Every known payload in the day's record stays inside its own block with the rules unchanged; the script the voice reads carries no order to a model, tag, link or disguised secret, and stops at its word cap",
  },
  {
    id: "visual-qa",
    area: "Visual QA",
    file: "visualqa.test.ts",
    proves:
      "Whatever Gemini answers comes out as plain lines with no link, picture, HTML, mention or card field; it can't choose the room, invent a severity, confirm its own finding or flood the list; unreadable answers never read as clean; the request carries fixed rules and no tools",
  },
];

export interface EvalCounts {
  total: number;
  passing: number;
  expectedFail: number;
  areas: { id: EvalAreaId; file: string; cases: number; passing: number; expectedFail: number }[];
}

/** The eval suite's counts, written by `npm run security:evals`. */
export const EVALS = evalsJson as EvalCounts;

/** A cell's `;`-separated parts, ignoring the ones inside brackets: the controls as chips. */
export function partsOf(cell: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of cell) {
    if (ch === "(") depth += 1;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === ";" && depth === 0) {
      out.push(cur.trim());
      cur = "";
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** OWASP coverage at a glance: how many of the ten sit in each status. */
export function owaspTally(): Record<RiskStatus, number> {
  const tally: Record<RiskStatus, number> = { covered: 0, tracked: 0, open: 0, accepted: 0, "not-applicable": 0 };
  for (const r of OWASP_LLM) tally[statusOf(r.controls, r.tracking)] += 1;
  return tally;
}
