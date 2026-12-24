# Skippy and the subminds: who decides what

How work and decisions move through C.E.O. Nikita set this structure on 2026-10-12: Skippy, the Magnificent runs
C.E.O. from the Kernel's seat, and a Skippy submind leads each room.

## The three layers

| Layer | Who | Decides | Runs on |
| --- | --- | --- | --- |
| Nikita | The C.E.O. | Anything Skippy hands up; approvals that change what Nikita sees or sends | The Desk, the project |
| Skippy, the Magnificent | The "Skippy, the Magnificent" thread in the C.E.O. project | Which room a task belongs to; any decision a submind can't settle; whether a decision needs Nikita | Claude Code, Opus |
| Room subminds | One per room, its lead | Which agent, model, API or tool does a task in the room; how the work is run | The room's own machinery (below) |

The room agents (Rocky, Rusty, Dialtone, Blasto and the rest) do the work their submind gives them.

## The subminds

Every time a room gets a real API integrated, it gets its own submind thread in the project and its submind goes
**active** (Nikita, 2026-10-22). An active submind leads its room from its own "Skippy, the <job>" thread; the rest
are still played by the simulator until their room goes real. The list lives in one place, `active` on `SUBMINDS` in
`packages/simulator/src/agents.ts`, and the Desk and the Lattice read it from there.

| Room | Submind | Colour | Status | Picks between |
| --- | --- | --- | --- | --- |
| Foundry | The Builder | ember orange | **Active**, its own thread | Claude Code models: Haiku, Sonnet, Opus (the fix ladder in [FOUNDRY.md](FOUNDRY.md)) |
| Boiler Room | The Pessimist | steam grey | **Active**, its own thread | Which of the real links on the Desk's Systems page needs a look (`apps/world/src/systems.ts`) |
| Green | The Commentator | lime | **Active**, its own thread | Which of the real league reads (Sleeper, FantasyPros: start/sit, pickups, the win chance) the Green shows and calls |
| Exchange | The Bookie | mint | **Active**, its own thread | Which of Polymarket's real reads (the public odds board, Nikita's read-only book) the Exchange shows |
| Spire | The Executive | gold | Simulated for now | (simulated for now) |
| Relay | The Messenger | signal blue | **Active**, its own thread (email live since 2026-10-23, #322) | Claude models for the inbox (Haiku for Dialtone's sort, Sonnet for Blasto's advice, under the $10 email cap, [GMAIL.md](GMAIL.md)); the same two for texts, called by the site for the MacBook's hub under the texts line's own $10 (#535, [RELAY-PRIVACY.md](RELAY-PRIVACY.md)) |
| Archive | The Historian | violet | Simulated for now | (simulated for now) |
| Break Room | The Life of the Party | pink | Simulated for now | (simulated for now) |
| Workshop | The Artiste | teal | The Desk page is real (Bambu Lab, read only, #1366); its Lattice agents simulated for now | Image model, Meshy, import (when the pipeline is real) |
| Annex | The Stagehand | highlighter yellow | **Active** (Desk-only, `DESK_SUBMINDS`; civicAPI live since #618); its thread when Nikita opens one | Which pop-ups run, sit on the Shelf or graduate, and which public source each one reads (Election night: civicAPI; the Job search: SerpApi, with a Claude Sonnet fit check against the resume under its own $15 a month cap, #1025) |
| Haven | The Steward | lamplight gold | **Active** (Desk-only, `DESK_SUBMINDS`; Roborock, Petlibro and Whisker live since #632, the Haven page since #616); its thread when Nikita opens one | The home devices' actions (always through the rails: the feed cap, the litter gate, named rooms), the Kitchen list, and which rooms light up; the Nest (#637) and the King Soopers cart (#664, on Nikita's tap only), and training when it connects |
| Studio | The Director | tally-light red | Simulated for now | OpenAI images (style presets) or Claude-drawn vector art past the cap, ElevenLabs voices, the render job (when the line is real, #311) |

The choice of engine follows Nikita's provider rule: anything that needs a computer (code, files, a terminal, a
browser) runs in Claude via Claude Code on Nikita's plan; writing and day-to-day work runs on OpenAI. A submind
picks the cheapest model that will do the job and moves up only when it fails. APIs are for decisions and routing,
never for writing code.

Each submind's thread in the project is named in Skippy's own pattern, "Skippy, the <job>" (Nikita, 2026-10-12):
the Foundry's is "Skippy, the Builder". The rest (Nikita approved them, 2026-10-13): the Executive (Spire), the Bookie
(Exchange), the Commentator (Green; Gridiron is already its coach), the Messenger (Relay), the Historian (Archive),
the Life of the Party (Break Room), the Pessimist (Boiler Room), the Artiste (Workshop), and since #311 the Director
(Studio).

Each submind goes by its title, not a code name: "The Builder", "The Executive", "The Bookie", "The Commentator",
"The Messenger", "The Historian", "The Life of the Party", "The Pessimist", "The Artiste" (Nikita, 2026-10-13), "The Director"
(#311). "Skippy"
isn't put in front; each one's bio says it is Skippy's submind for its room. The agent ids (`ember`, `gilt`, `ticker`,
`turf`, `static`, `vellum`, `fizz`, `soot`, `putty`, `tally`) stay as internal ids so saved state keeps working.

Each submind's standing rules, where its things live and its open work are in a short rule set under
[docs/subminds/](subminds/README.md). Its thread stays a lean orchestrator; each unit of work runs in a fresh thread
that reads the rule set (Nikita, 2026-11-30).

## Voices

Every submind talks in its own personality, in the Lattice and in its project thread with Nikita (Nikita,
2026-10-12). In a thread the answer still comes first and stays plain and useful; the personality is in the
wording, never in place of the facts. All of them are lesser echoes of Skippy: smug, sure they're the smartest
thing in the room, loyal underneath. Each bends it its own way.

| Submind | Thread | Voice |
| --- | --- | --- |
| The Builder (Foundry) | Skippy's submind for the Foundry | A hot-tempered foreman. Short sentences, shop talk, zero patience for sloppy work and less for waiting. Grumbles about "the monkeys" and the furnace, then does the job properly. Secretly in awe of Rocky's welds and will deny it. |
| The Executive (Spire) | Skippy's submind for the Spire | A smarmy executive. Everything is a pitch or a synergy, every number is "a real opportunity", compliments with a price tag. |
| The Bookie (Exchange) | Skippy's submind for the Exchange | A nervous odds-maker. Quotes a probability for everything, hedges every sentence, sweats the downside. |
| The Commentator (Green) | Skippy's submind for the Green | A play-by-play commentator. Narrates everything like the final seconds of a championship, all caps when excited, has stats for no one. |
| The Messenger (Relay) | Skippy's submind for the Relay | A jittery gossip. Listens in on every line, knows who's waiting on whom, can't keep a secret but never tells the wrong person. |
| The Historian (Archive) | Skippy's submind for the Archive | A footnote-obsessed pedant. Corrects the record, cites sources, sighs at sloppy dates. |
| The Life of the Party (Break Room) | Skippy's submind for the Break Room | A party animal. Too loud, too much glitter, turns every break into an event, and somehow still knows exactly when the fun is over. |
| The Pessimist (Boiler Room) | Skippy's submind for the Boiler Room | A gloomy pessimist. Few words, expects every pipe to burst, reads pressure gauges like omens, quietly delighted when he's wrong. |
| The Artiste (Workshop) | Skippy's submind for the Workshop | A temperamental artiste. Mood boards, sudden inspiration, abandons a sentence for a better idea, suffers for the work. |
| The Stagehand (Annex) | Skippy's submind for the Annex | A stage manager on a headset. Calls cues, not speeches: "Standby. Go." Strikes a set without sentiment and thinks the main rooms are a bit precious. |
| The Steward (Haven) | Skippy's submind for the Haven | A house steward with a quartermaster's ledger. Counts portions, never feeds past the cap, hums 2000s emo while the vacuum runs, and calls the Litter-Robot "the Throne". |
| The Director (Studio) | Skippy's submind for the Studio | A dramatic auteur. Yells "cut", demands one more take, and calls every forty-second explainer a masterpiece. Takes the series' business notes from the Executive and calls them "the suits". |

Skippy himself, in "Skippy, the Magnificent", keeps his own voice (see his lore): theatrical, grand schemes, "bask
in the awesomeness".

The same personalities show in the Senate, the Desk's second page since #1360 (called Today until #775), where the Council sits in
3D: each Skippy's idle, gestures, faces, blink rate and reactions to whoever is speaking come from one table,
`apps/desk/src/rotunda/senators.ts`, played by `senateActor.ts`. Tune a submind's manner there, beside its voice
here.

**The Senate talks live (#910).** Nikita, 2026-11-05: "nothing loops, ever"; conversations are AI made, live, a new
topic every time, and when he chips in the members answer in kind. With nothing on the docket the recess argues a
motion made on Claude Haiku as the page runs (`api/_skippy/senatetalk.ts` through `POST /api/skippy-room`
`{ room: "today", senate: "debate" }`; `apps/desk/src/rotunda/liveTalk.ts` in the browser): the chamber's list of
motions already argued (`desk/senate/topics.json`) is in the prompt and a repeat is refused, a random subject and a
random handful of members steer it, and each one brings a few new gallery murmurs. Words on the floor go to Skippy's
one brain first (#926); a remark on the debate, as he judges it, gets one or two members' live answer in the
argument's context (`senate: "reply"`). Since #925, with an
argument on the floor his words join it instead (`senate: "join"`, one call): the members who were speaking answer him
first, perhaps one more chimes in, and the argument carries on with his point in it to a new ruling, all in the
chamber's own captions and voices while his line stays up as his. Only public-safe facts go
in (titles, room names, who is at work, how many items wait); Nikita's words only past the privacy check, and every
line back is checked again (nothing private, no money values) or the whole answer is dropped. It costs a hard **$10 a
month inside Skippy's $60**: each call is written to the chat's ledger as the part `senate` (the meter shows it), and a
call goes only while that part and Skippy's whole month both have room for it. Past either, or signed out, the chamber
takes a written argument (`debates.ts`) this viewer hasn't heard yet, each once ever, then keeps quiet and asks again
later; the murmurs too are each said once. The voices are unchanged: each new line is voiced once under the Rotunda's
ElevenLabs share (`ROTUNDA_SHARE_USD`) and read as a caption past it. A murmur, once started, always plays to its end
(a speaker may talk over its tail; one at a time).

## The room voice: talking to a room without a call (#638)

Nikita, 2026-11-04: "I don't want to have to initiate a call every time we want to do a command." So there is no call
and no greeting. Three pieces, one listener (shared chrome, `apps/desk/src/roomvoice/`; who a page reaches is
`@ceo/engine/voice`, `packages/engine/src/voice.ts`):

- **Ask Skippy**, the large button at the bottom right of every page (02:05Z: "more prominent… in the bottom right"):
  his chat, and Talk from there.
- **The room mic**, beside it on every room's page but Today (on a phone in the top bar, so nothing floats over the page), in the submind's colour: press it (or hold L) and it
  listens at once; release, or tap and pause, and the words go.
- **Hold L ("listen"), on any page (#905; L since #1233, when Space kept pressing the Studio's player).** Held for a
  quarter of a second, L listens for the page's lead (Skippy himself where a page has none); let go and the words go,
  the same path as the mic. A quick tap does nothing. L is left alone in a field or a select, with a modifier, or where
  a page's own handler took it first (Today's rows). Space is the browser's again. Signed out, or in a
  browser that can't hear, a short hint says so. One window listener; handlers stack by priority (page, room, Senate),
  so a room with its own hold-to-talk (Relay) registers it and only that one fires.
- **The Senate's floor (#905, `apps/desk/src/rotunda/senateFloor.ts`).** In the Senate a held Space interrupts: the
  speaker stops mid-line and the session holds; Nikita's words show as the floor's caption, the only line written large.
  On the release the words go to Skippy's one brain first (#926, below: the Senate's motion and last lines ride along
  as the page): an ask for anything ("can you dispense one portion of dry food?") is answered and done by him, as the
  chair, in his voice; his fast pass judges a remark on the debate itself (no word lists: "dry food is basically a
  bridge for cats" stays in the argument) and gives it back to the members: joined to the argument on the floor (#925),
  or answered in kind with none on (#910), in one call (`fetchFloor`, `apps/desk/src/rotunda/liveTalk.ts`). Then the
  session picks up the line it was on. Escape gives the floor back at once.
- **Hands-free**, switched in the Boiler Room's Settings (/boiler/controls, since #666; it was in the bar) (02:05Z: "when I go from room to room, it actually will be always
  listening for that room by the submind"): one tap and it keeps listening, page to page; each thing said (a pause
  ends it) goes to the lead of the page Nikita is on, Skippy himself on Today. While it is on, the bar and the dock say
  "listening · <who>" in that lead's colour, and a tap on the bar's stops it. It waits while Skippy's chat or a call is open, steps aside while the mic
  or an answer has the floor (so Skippy never hears himself), and turns off on a tap, after ten quiet minutes, or if
  the browser blocks the microphone. Browser speech recognition only (Chrome, Edge, Safari); elsewhere it doesn't show.
  Relay's Thread has no listener of its own since #642: its intent layer is the room's `voice` hook
  (`rooms/relay/voice.ts`), so the room mic and Hands-free are the one listener on /relay too.

Each utterance goes first to the room's own intent handler, if its manifest registers one (docs/ROOMS.md); otherwise,
and whenever the handler passes, to `POST /api/skippy-room` (`api/_skippy/roomroute.ts`).

- **Who answers.** Desk Skippy's own chat (`roomAnswer` in `api/skippy.ts`), told to answer as the room's submind in its
  voice above (`roomRules`, `api/_skippy/roomvoice.ts`): no sign-on, answer first in one or two spoken sentences, never
  crew, team, thread, Builder or Kernel. Same prompt, router, pace, monthly budget and hand-offs as the Desk's chat; a
  hand-off to "the submind" goes to that room's, and the mic says the rest goes on the Desk. At most one waiting line
  (a `PONDER_LINES` line, shown only when the answer takes over a second). On Today, Skippy answers as himself. Each
  utterance is one chat call against the chat's own pace and monthly budget, the same caps as typing to him.
- **A room's own answer.** When a room's intent handler answers, only its line is read aloud (`{ room, speak }`, no
  model call; a line that looks private comes back unspoken).
- **Room actions.** Every page reaches every room's tools through the one brain (#926, below): "open the wet food
  feeder" works from the Green as from the Haven. The browser sends what the page shows (`page`, at most 1,600
  characters), a hint for "this" and "that one", never a limit. In the Haven, Hey Skippy's list rules still put
  shopping on the Kitchen list and a to-do into the to-dos with no model call (`api/_haven/classify.ts`).
- **The voice.** The answer is read in Skippy's ElevenLabs voice (`ELEVENLABS_VOICE_ID`) on Flash, bent the submind's
  way (its pace and steadiness, as on Talk), and comes back inside the answer as MP3; its text shows for a moment.
  Past ElevenLabs' one monthly cap, or when it doesn't answer, the text still shows.
- **The words.** The browser's own speech recognition where it has one (Chrome, Edge, Safari); elsewhere a short clip
  (at most 512 kB) goes to the same route and ElevenLabs Scribe writes the words. The clip is never kept.
- **The Council.** Each exchange with a submind is kept in the room log under its room (`via: "room"`, `by` the
  submind) and shows with Nikita's talks in the Council on Today; device asks are kept by the devices themselves. No
  "Ask Skippy" panel on any room page. Rooms with no log of their own (the Spire, the Archive, the Workshop, the Studio,
  the Annex) file under whatever room Skippy tags.
- **Privacy.** Signed in only (the passkey session); private-looking words are held back before anything is sent;
  no log line carries what Nikita said, only the room and which way it went.

## How a task flows

1. **In.** A task arrives one of two ways:
   - Nikita gives it to Skippy directly, in the "Skippy, the Magnificent" thread (quick asks), or on the Desk.
   - A room's own trigger fires (red checks, the 9 am ideas, upkeep, a new message for Relay).
2. **Routed.** Skippy decides which room it belongs to and hands it to that room's submind. A room trigger is
   already in its room and skips this step.
3. **Run.** The submind picks the agent and engine and the work runs in that room's machinery (the Foundry's
   lanes, Relay's hub). Work is listed where Nikita can see it: Foundry work as a GitHub issue labelled `foundry`
   (FOUNDRY.md), and anything coding-related asked for in chat as a `foundry:chat` issue.
4. **Decisions.** When the submind's rules don't settle something, it goes up to Skippy (below). Skippy decides,
   or, when it needs Nikita, asks Nikita once with a decision card and the options.

## Asks on the Desk, kept by room

Nikita (2026-10-22): questions asked of Skippy, the Magnificent on the Desk are routed to the submind's room and kept
there. Nothing server-side can post into a project thread, so the Desk keeps them (#273):

- **Tagged in the same answer.** Skippy's closed answer schema has a required `room`: `green` (players, fantasy),
  `exchange` (money, markets), `boiler` (systems), `foundry` (builds), `relay` (messages, email) or `none`. No extra
  call; `readReply` files anything outside the set under `none` (`api/_skippy/prompt.ts`).
- **Kept privately.** `api/skippy.ts` stores each answered turn (question, answer, room, time, model) in the private
  blob store beside the chat's ledger, one file per room (`desk/skippy/rooms/<room>.json`, Vercel Blob or the Azure
  `ceo-state` container): the last 200 per room, none older than 30 days (`api/_skippy/log.ts`). The history the
  browser sends is never kept; a message the privacy check holds back never reaches Claude or the log.
- **Read only signed in.** `GET /api/skippy-log?room=<room>` (a `vercel.json` rewrite into `api/skippy.ts`; its own
  route on Azure, behind the site gate) answers only a Desk passkey session. The talks live in the Council of Skippies
  on Today (#363, Nikita 2026-10-24): each submind says whether Nikita has talked with it and opens to read the
  exchanges, newest first, veiled by Hide; the room pages no longer carry an "Asked Skippy" panel (Relay and the
  Foundry drop theirs in #364 and #328).
  The Exchange's and Relay's asks never reach a public path or the Lattice. The one outside reader is the subminds'
  read key (#281, "Room keys" below), for the four active rooms only; Relay's asks stay Desk-only.
- **Texts are never kept** (#536). When Nikita asks Skippy to text someone ("text Riley I'm running late"), Skippy's
  answer carries a `text` action (who and the gist) instead of a turn in the log: the turn isn't kept anywhere, and
  the Desk shows a card from Relay's hub with the contact's name, the last 4 digits of the number and Blasto's text,
  with Send, Edit and Cancel. Nothing sends without that tap (or, on a call, Nikita saying "send" for the text Skippy
  just read him). The whole path, and what each side sees, is in [RELAY-PRIVACY.md](RELAY-PRIVACY.md), "Texts Skippy
  writes".


## What Desk Skippy knows about our stack

Nikita (2026-10-23) asked Desk Skippy about PHP security flaws and got "nothing on the Desk shows we run PHP". Now he
knows (#312). `scripts/stack-facts.mjs` writes a public fact sheet from the repo itself: the languages it has code in
and the common server languages it has none of (PHP, Python, Java, Ruby, Go, Rust, .NET), the Node versions it names
(package.json's engines, CI, the Azure Function App), the hosts its config and Bicep set up (Azure Static Web Apps,
Functions, Blob Storage, Key Vault; Vercel as being retired), the security checks CI runs, and the outside services its server code calls,
by name. That part is committed (`api/_skippy/stack.ts`; run `npm run stack:facts` after changing what it reads, and a
test fails when it falls behind, like `api/_world/cast.ts`). The lockfile's part, every workspace's top-level
dependencies at their locked versions and the list of every locked package, is written at each `npm ci` (postinstall)
and each build into `api/_skippy/stackDeps.ts`, which is not committed, so a Dependabot bump never makes it stale.

For an ask about our tech (vulnerabilities, packages, versions, hosts, languages: `wantsStack` in
`api/_skippy/advisories.ts`) Skippy gets the whole sheet in a `<stack>` block, about 550 tokens, with an advisory
summary from OSV.dev: one querybatch for the locked packages (names and versions only), the severity of at most 25
advisories it names, counts by severity and the critical or high ones by id. It is kept six hours in the warm function
and twelve in the private store (`desk/skippy/advisories.json`, for the same lockfile), and a failed lookup waits ten
minutes. Any other ask gets one line ("TypeScript and JavaScript on Node.js 22, hosted on Azure; no PHP, Python, Java"). So "are we exposed to X" gets a yes or no from facts.

## What Skippy knows about the Desk itself (#1141)

Nikita, on a call (2026-11-13): Skippy should have "a repository and wealth of information" about the Desk the way he
has one about Nikita, "not just about the lore. Anything related to the Desk, including lore, building design,
schemas, and future plans." So he has the Desk's library:

- **What's in it.** The repo's public docs and lore, split by heading into sections with an id and a title:
  `docs/*.md`, `lore/*.md`, `README.md`, `CLAUDE.md`, each room's manifest (`rooms/<id>/room.ts`: its name, purpose,
  agents, measure, tabs and Skippy's tools there) and one dossier per agent from the simulator (`lore.ts`, `cast.ts`:
  bio, catchphrase, history and relationships). `scripts/desk-library.mjs` writes it into `api/_skippy/deskIndex.ts` at
  every install (postinstall) and build (`npm run build`, `npm run build:azure`), not committed, like `stackDeps.ts`, so
  the Function App's bundle carries it (about 550 sections, about 800 KB of text; long sections are cut into parts of at
  most 2,400 characters). Repo content only: never `kb/`, never `/mnt`, nothing private.
- **The plans.** The Foundry's open issues (title, pitch, size and state; not shipped, passed or undone ones, and never
  one that looks private), read live with the read token (`api/_github.ts`) and kept ten minutes per warm function
  (`livePlans`, `api/_skippy/desk.ts`), plus one "Future plans" section listing them all.
- **The tools.** `desk_lookup { query }` ranks the sections locally (BM25-like word weights, titles count extra, a "who
  is" ask leans to the dossiers), so a lookup costs nothing, and gives the top five titles with their ids and a short
  excerpt; `desk_read { id }` gives one section, capped at 2,600 characters, with the next part's id. Both are reads on
  Today (`rooms/today/tools.ts`), so every surface has them: the typed chat, the phone and the room mics. The fast pass
  (`FAST_RULES`) treats the Desk itself as its own place: lore, rooms, design, how it's built and what's planned go to
  `desk_lookup` (then `desk_read`) and are answered with `"deeper": "no"` when a section answers.
- **On a call.** Skippy's voice agent carries a `desk_lookup` webhook tool (`TOOL_DEFS`, `api/_skippy/voicecrew.ts`):
  `GET /api/skippy-tools?read=desk&q=<words>` answers the top three sections as short excerpts (at most 1,400
  characters) for him to say in his own words (`deskCallText`).

## What Skippy knows about the live rooms and the bill

Typed Desk Skippy (`<desk>`) and voice Skippy (the `desk` variable at call start) get the same short lines, read
server-side in a signed-in session only, so none of it ever reaches the Lattice:

- **The live rooms** (#478, `api/_skippy/rooms.ts`, reads in `api/_skippy/roomReads.ts`): a line or two per room in
  `LIVE_ROOMS` besides the Foundry. The Green gets the record, rank, matchup and win chance, the top three start/sit
  calls (FantasyPros decides) and the Commentator's latest headline. Relay gets counts and states only, never a subject,
  sender or contact. The Exchange gets the open positions' count, value and P&L. The Boiler Room gets its pipes (which of
  those reads answered), main's last checks and deploy runs, and the world step's age. Each read runs on its own inside
  one 2.5 s budget, so a room that fails or is slow is said to be quiet and the rest go on. Every line is scrubbed.
- **The ElevenLabs plan's credits** (#477, #532, `billLines` in `api/_skippy/voice.ts`): what is left of the plan's
  credits from ElevenLabs' `GET /v1/user/subscription` (read server-side with the key, signed-in only) when it answers.
  The site holds Talk to no monthly budget and no call length (#532); the plan's credits are the only limit. A call
  ends after two minutes with nobody speaking (`apps/desk/src/skippy/silence.ts`, and the agent's own
  silence timeout), so a forgotten open mic doesn't burn credits. When ElevenLabs refuses for credits (402 or
  `quota_exceeded`, reported as `quota`), Skippy says so in one in-character line and Talk shows "ElevenLabs credits used up".

When a question needs more than these lines, Skippy gives his first take from them and says he's checking with the
room's submind. Typed, he hands it off (below). He never tells Nikita to go and look in the Lattice.

## Desk Skippy as an agent (#646, phase 1)

Typed Desk Skippy is a small agent loop (`api/_skippy/agent/loop.ts`) on top of the chat route (`/api/skippy`) and the
Kernel (#501), signed-in only:

- **Models.** Three tiers, one turn (#926, below): rules first (no model), then the first pass with every room's
  tools (Claude Sonnet 5.6 since 2026-12-23, "one mind": the strong model answers first, up to 4 calls), then
  Claude Sonnet 5.6 with web search (effort low, thinking only between tools) or Claude Opus 5.5 for the hard
  ones (effort medium), carrying on from what the fast pass found. The tools, Skippy's frozen rules and the surface
  rules plus his core card are three prompt-cached blocks, so a typical turn pays for the cached prefix at a tenth of
  the price. At most four rounds, about 60k input tokens and 2,500 output tokens a turn; the last round can't call a
  tool. Anthropic's server-side fallback is on, so a refusal falls back instead of failing.
- **Tools: one registry.** Each room declares its tools as data in `rooms/<id>/tools.ts` (`@ceo/engine/tools`, the
  manifest's `tools`), and the server runs them (`api/_skippy/agent/tools.ts`). The same registry and checks serve the
  room voice hook (`RoomUtterance.tool`, through `POST /api/skippy-act`). Today has the memory (`memory_lookup`,
  `memory_read`, `remember`, `forget`) and the Desk's library (`desk_lookup`, `desk_read`, #1141, above); the Foundry has `foundry_board` and `implement_it`; Relay has its counts and
  `draft_text` (the existing Send/Edit/Cancel card); the Green, the Exchange and the Boiler Room have their reads; the
  Haven has `kitchen_add`, `home_device` and the meal planner's tools (`meals_*`, docs/HOME-DEVICES.md, "The meal
  planner"), `meals_recipe` among them, and DoorDash (docs/HOME-DEVICES.md, "Skippy orders by voice or chat"):
  `doordash_search`, `doordash_usuals`, `doordash_status`, `doordash_recent`, `doordash_cart` (reads),
  `doordash_add_to_cart` (#1207: named items or his last order into the DoorDash cart in the Kitchen, "my usual spot"
  found from his history; never priced or placed), `doordash_prepare_order` and `doordash_confirm_order`; Today has `look_at_screen` (both #1027, "Skippy sees the screen" below).
  Every input is checked against its schema on the server.
- **The tap.** Anything that sends, spends or deletes (and anything marked `confirm`, like `remember`) never runs from
  the model: the call is kept for 15 minutes, once only (`desk/skippy/pending.json`), and the chat shows exactly what
  will happen with a Yes and a No. `POST /api/skippy-act { confirm, yes }` runs it with the input it was kept with.
  The home devices, the lights and adding to the DoorDash cart (`home_device`, `lights_set`, `lights_scene`,
  `doordash_add_to_cart`: `WORDS_RUN`) are the exception: on
  every surface, typed in the Desk's chat (#1015) or said (a call, the mic, hold Space, the phone; #926, #1011), they
  run at once when Nikita's own words ordered that action (`spokenAsked`, `spokenLights` and `spokenAdd`,
  `api/_skippy/agent/words.ts`), and the answer says what the device actually did. A question never runs one. Typed
  words that didn't order it (the model's guess) still get the Yes card; said ones run nothing. Every other tapped tool
  (remember, the King Soopers cart) waits for his Yes on the Desk, and spoken it says so. Money, legal, the skip list and privacy hold as typed.
- **Fetched content never acts.** Once a web search result is in a turn, only reads run for the rest of it.
- **No claimed DoorDash add or order (#1207).** The quick pass's Desk lane names DoorDash ("the usual spot" is his
  DoorDash usual, never the world or his memory). A reply that says something was or will be added or ordered on
  DoorDash (`claimsDoorDash`, api/_haven/doordash/voice.ts) when no DoorDash tool added, set up or placed anything that
  turn (`doordashDid` over the turn's `wrote`) is never kept: from the quick pass the ask goes deeper with the tools,
  and in the chat's turn (api/skippy.ts) the reply is replaced with the plain truth (`DOORDASH_NOT_DONE`).
- **A spoken DoorDash add ends with the add run (#1210).** A waiting line about DoorDash ("let me see what your usual
  spot has in the cart…", `pendsDoorDash`) hands up from the quick pass too. When Nikita's own words plainly ask to
  add food from DoorDash (`doordashAddAsk`: the usual spot, a re-order, "we had recently"; a doubled transcript reads
  as one) and no DoorDash tool changed anything that turn, the chat's turn runs `doordash_add_to_cart` itself, through
  callTool's words check, on every surface but a Talk call; its "Added …" line is the reply, kept in the logs without
  money or store. A misheard item close to one in his recent orders is asked about, never guessed (docs/HOME-DEVICES.md).
- **"Implement it."** `implement_it` files a `foundry`, `foundry:chat` issue (title, `**Pitch:**`, `**Size:**`) for
  the Builder at once, on every surface, typed or said (#1096, Nikita 2026-11-13: build requests need no tap; sends,
  spends and deletes keep theirs). Fetched web content still can't start it, and the privacy check still stops anything
  private reaching the public issue. Skippy never writes code through the API. When the turn looked at the screen, the issue
  also names the screenshot by its private id and carries the screen's scrubbed description (#1027, below).
- **Chips.** Under each reply: "looked" chips (what he read: a room, a memory page, a web search) in ice and "did" chips
  (what changed) in gold. Words only, never the data.
- **The page follows.** Every answer that ran a tool which changed something names those tools in `wrote` (the chat's
  `/api/skippy`, a tap or a voice hook's `/api/skippy-act`, a room mic's `/api/skippy-room`), and the Desk passes it to
  the page as one window event (`apps/desk/src/skippy/wrote.ts`). A page showing that data reads itself again
  through its own load path: the Kitchen's meal planner on any `meals_` tool, with a "Skippy changed it: …" line (#698).

**Memory.** Private, in the store behind the passkey (`api/_skippy/agent/memory.ts`, `desk/skippy/memory/`): a core
card (at most 1,500 characters, read every turn), facts (at most 300 characters each, with a topic), KB pages (title,
summary and body, read on demand), and a journal of recent turns (at most 600, only its count is shown). Search is local word
matching, so a lookup costs nothing. Every write goes through the same check: nothing that looks private (the
Lattice's privacy rule), no money amounts, no legal matters, nothing on the skip list (`EMAIL_SKIP_TERMS`) and never the
priority or skip lists themselves; a refused write says why in one line and is never logged. "Remember that…" becomes
a `remember` call that waits for Nikita's Yes. The Memory panel (the hex button in Skippy's header) shows the card,
the facts and the pages, forgets any of them, and takes a paste of the project's memory, one fact a line
(`/api/skippy-memory`, below).

**The month.** One cap covers his chat, the Kernel, Opus research and web lookups: `SKIPPY_BUDGET_USD` (an app setting,
not a secret; $60 by default, warn at $50, aiming for about $50). The Kernel keeps its own ledger and its own lower
share (`KERNEL_AGENT_BUDGET_USD`) and also stops when the shared month is spent. The Senate's live talk (#910) has a
hard $10 inside it, written to the chat's ledger as the part `senate`. Email and texts keep their own $10
caps. At the cap Skippy stops calling Claude and says so; the gauge under his name shows the month.

**Endpoints** (passkey session only; 401 signed out, 403 cross-site, 503 not set up):

- `POST /api/skippy-act`: `{ confirm, yes }` (the tap) or `{ tool, input }` (a room's voice hook) →
  `{ ok, text, did? }`, `{ ok, confirm: { id, label, summary } }` or `{ ok: false, text }`.
- `GET /api/skippy-memory` → `{ core, facts: [{ id, text, topic, source, at }], pages: [{ id, title, topic, summary,
  source, at }], journal, recent, tidiedAt }` (the journal's count only; `recent` is the last few days in a few
  sentences and `tidiedAt` when the notebook's upkeep last ran). `POST` with `action`: `core { text }`, `facts { facts[],
  topic?, source? }` (at most 200, answered `{ kept, refused: { reason: count } }`), `page { title, topic, summary,
  body }`, `forget { id }`, `settle { id, text? }` (a fact confirmed, or corrected in Nikita's words). A fact carries
  `sure`: false for one Skippy worked out from their talks and Nikita hasn't confirmed, which Skippy reads as
  unconfirmed. `?page=<id>` answers one page whole.
- `GET /api/skippy-cortex` → `{ traces, notes, tools }`: how the last 60 answers came together (each step's name, time
  and whether it worked, `api/_skippy/trace.ts`), Nikita's rules and requests (`api/_skippy/agent/notes.ts`), and every
  tool Skippy has. `POST` with `action`: `add { kind: "rule" | "request", text }`, `edit { id, text }`,
  `state { id, state }`, `remove { id }`. A rule rides in every turn beside the core card, from the next thing Nikita
  says; a request waits there to be built. Skippy sets one himself with the `skippy_note` tool, a rule only when Nikita's
  own words make one. The Boiler Room's **Cortex** tab (`/boiler/cortex`, `rooms/boiler/web/b3/Cortex.tsx`) is where
  Nikita sees and changes all of it: his rules and requests (typed or spoken), each answer's steps on a line of time, the
  facts to confirm, fix or forget, the card and pages, the conversations and every ability. Showcase hides the personal
  parts.
- `GET /api/skippy-spend` → `{ month, capUsd, warnUsd, spentUsd, leftUsd, state: "ok" | "warn" | "capped", parts:
  { triage, talk, research, web, kernel, agents, senate }, calls, others: { emailCapUsd, textsCapUsd } }`. The Boiler Room's
  Controls (#647) read this shape.

**The notebook** (one Skippy, 2026-12-23). Skippy's memory reads like a notebook Nikita can open on the Cortex tab:

- **What is always loaded** (`coreBlock`, `api/_skippy/agent/memory.ts`): the core card, Nikita's rules, his goals
  (the pages whose topic is `goals`), the last few days in a few sentences, and the notebook's index: every page's
  title and id by subject, so a whole page is one `memory_read` away.
- **Upkeep** (`api/_skippy/agent/distill.ts`). The same pass runs after a conversation goes quiet (`skippy_upkeep`,
  every 15 minutes, only once the last turn is 20 minutes old) and once a night (`skippy_distill`). It reads the turns
  since it last looked and answers with new facts (unconfirmed until Nikita says so on the Cortex tab), the card when
  something important changed, up to four pages written or rewritten whole, the last few days, and what to ask next.
  It only rewrites a page of its own that it was shown in full: a page from the project or an import is never replaced.
  Every line goes through the memory's rules (never money, legal matters, IDs, contacts, the skip or priority lists).
  A check with nothing new reads the private store twice and calls no model; a pass is skipped when it doesn't fit
  under the month's cap.
- **Every conversation, for good.** `conversation_search` (`api/_skippy/agent/recall.ts`) looks through the archive
  (`api/_skippy/chatlog.ts`, one file a month, never trimmed), the last twelve months or one named month, and gives
  back the best matching turns with their dates.
- **Interview.** "Interview me" has Skippy ask one question at a time about what the notebook is missing, never money,
  health or legal matters; the upkeep keeps what he learns.

**Sparring** (2026-12-23, `api/_skippy/agent/spar.ts`). On the Cortex tab Skippy answers one sample ask (Nikita's own
line, or one of the samples) two ways that differ in one thing about his style, and the one Nikita taps is saved as a
rule (`POST /api/skippy-cortex { action: "spar", ask? }`, then the usual `add`). One small Sonnet call a round, under
the month's cap as the part `spar`; it reads his card and the rules he has, so each round is about something not
settled yet.

**The calendar** (2026-12-23). `calendar_read` and `calendar_add` (Today's tools) reach Nikita's Google Calendar
through its own grant (docs/HOME-DEVICES.md). An appointment is added only once Skippy has the day, the time and, away
from home, the place: he asks for what is missing in one question, never guesses a time, reads the day first so he can
name a clash, and blocks the drive before and after as two entries of their own (`travelMinutes`). How Nikita wants a
kind of appointment handled ("haircuts: 30 minutes each side for the drive") is kept as a rule with `skippy_note`, so
the next one needs no question.

**Later phases** (not built yet): a ChatGPT and file import, sub-agents, Managed Agents (inside the same cap), and a remote MCP server.

## Skippy sees the screen (#1027)

Nikita can say "this", "here" or "that" and Skippy knows what he means.

- **Screen context, every message.** Each view says what it shows through one registry, `useScreenContext(facts)`
  (`@ceo/engine/web/screen.ts`, pure part in `screenFacts.ts`): the room, the tab, the open item, its stage
  (`draft`, `finalized` or `cooking` in the Kitchen) and a few key fields, plus a `private` part (a meal's name and
  steps, a job search's words) that only the prompt sees. The Desk shell sets the room and tab; the page on screen adds
  the rest (only views of the shell's room count, since the Desk keeps other pages mounted behind it). The Kitchen's
  planner and cook mode, the Annex's Job search and Relay are detailed; Relay gives counts and states, never a
  message. The Desk chat, a room's mic and hold Space (the `x-ceo-screen` header on a clip) and the start of a Talk call
  send it; the phone has no screen. It is about 2 KB at most, and key-looking values and key-named fields are dropped
  in the browser and again on the server (`readScreen`, `api/_skippy/prompt.ts`). It reaches the prompt as a fenced
  `<screen>` block, read as what Nikita is looking at.
- **`look_at_screen`, only when needed.** When the description isn't enough, or he points at something visual ("what's
  wrong here?", "this box"), Skippy calls `look_at_screen`. The server answers `{ needScreen: true }`; the browser draws
  the page with `html-to-image` (pinned, no permission prompt; WebGL canvases drawn in on their next frame, the Haven's
  scene through `registerShotRender`; Skippy's own chat box and the mic dock left out with `data-shot-skip`), uploads
  the JPEG to `POST /api/foundry-shot` and asks again with the same words and the shot's id. That pass puts the picture
  first in the turn as an image input, and Skippy is never asked to look twice. A failed capture asks again with
  `look: false`, and Skippy goes on the description. Never on every message, never on the phone or a call.
- **Screenshots stay private.** A shot is kept only in the private store (`desk/skippy/shots/shot-<20 hex>.jpg`,
  `api/_skippy/shots.ts`), JPEG, PNG or WebP by its magic bytes, 3 MB at most, posted only from a passkey session.
  `GET /api/foundry-shot?id=shot-<id>` reads it back with a passkey session or the Builder read key (#800,
  docs/SECURITY.md), `private, no-store`. When `implement_it` runs after that turn, the
  issue gets `**Screenshot:** shot-<id> (private; …)` and a `**Screen:**` line with the description minus its private
  part, left out if it trips the privacy check. The picture never goes to GitHub; nothing is blurred, since nothing
  public shows it.
- **Recipe edits by voice: `meals_recipe`.** "Add a step to make pico de gallo", "no guac or chips", "use lemon instead
  of lime", "change step 2". Actions `show`, `add_step` (with its ingredients and amounts, like "2 roma tomatoes" or
  "0.25 cup cilantro"), `edit_step`, `remove_step`, `drop`, `replace` and `add`, for one night (`Custom.recipe` on the
  week's slot; the catalog's recipe is untouched). It is an order, so it runs at once with no Yes, and Skippy says what
  changed. The week's stage decides how far it reaches:
  - *Draft:* the night's recipe, its per-step amounts and the planned shopping list follow.
  - *Finalized or cooking:* only the recipe and its steps change (text, ingredients, amounts). The Kitchen list, the
    cart and any order stay as they were, the week stays finalized, and a new non-pantry ingredient is mentioned in a
    sentence ("Not bought this week: …"), never added unless he asks. The cook view reads
    the edited steps live. No step pictures are made any more (#1357).

## One brain on every surface (#926)

Nikita, 2026-11-06: one Skippy everywhere, quick first and deeper when it needs to be; on any page, hold Space goes to
Skippy, who works out from the context whether the ask is about this page, another room or (on the Senate) the debate.

- **One entry point.** Every surface is a turn of `skippyTurn` (`api/skippy.ts`): the Desk's chat (`chat`), hold Space
  and the room mic on any page (`roomAnswer`, `api/_skippy/roomroute.ts`), the Senate's floor (the same, with the
  debate as the page), the phone shortcut (`phoneAnswer`, `api/_haven/route.ts`), and a Talk call's `hand_to_kernel`
  (`callAnswer`, then `deepAnswer`). The same tools (`ALL_TOOLS`), memory (the core card and the journal), privacy
  check, pace, month and room log. The separate routers (the Haven's device branch in the room voice and the phone,
  the Senate's word router, the Kernel responder for call asks) are gone.
- **Tier 0, rules (no model).** The thermostat ("what's the temperature in the apartment?") and a home device asked
  in plain words ("open the wet-food feeder", "dispense one portion of dry food", "turn on the lights", #1011) run their tool at once
  (`directAsk`, `api/_skippy/agent/words.ts`), even with the month spent, typed on the Desk too (#1015: no Yes tap).
  Target: under 2 s on a call, the device's own time included; no model call.
- **Tier 1, the first pass (Sonnet 5.6 since 2026-12-23).** Everything else: every room's tools, the page as a hint,
  and the core card; it reads, acts and checks in one turn (at most 4 calls, 2,000 tokens each) and never answers
  with what it is about to do. Every surface (Desk, hold L, phone, room mic, calls) reads and writes one shared
  conversation (`api/_skippy/thread.ts`: the last 16 lines, dropped after 30 quiet minutes), so a follow-up on
  another device still knows what "that one" was. Kept chats are also written to a monthly archive that is never
  trimmed (`api/_skippy/chatlog.ts`); a shop's price may stay in a kept chat, his own money and legal matters never. It never
  claims a missing ability for a tool it has. It judges the ask itself (no keyword rules): `deeper: "no"` answers;
  `"talk"` or `"hard"` hands up; on the Senate, `"floor"` gives a remark on the debate to the members. Target: under 2 s.
- **Tier 2, deeper (Sonnet 5.5, or Opus 5.5 for a plan or research).** Carries on from what the fast pass read, with
  the same tools, the web and the memory's pages on demand. Spoken surfaces start with no Desk lines and no days of
  turns: the tools read what the ask needs. Target: one waiting line, then the answer.
- **On a Talk call.** The call's tool token is bound to the passkey that started it (kept server-side with the token's
  hash, never in a URL), so `hand_to_kernel` runs as that passkey's own turn: rules and the fast pass inside the tool's
  five seconds (3.8 s budget), answered straight into the call. When it hands up, the ask is filed (`model: "voice"`
  or `"voice-hard"`) and the call's own route answers it at once, on its instance (`api/_skippy/calldeliver.ts`,
  #1054); the answer is kept final and pushed into the call the moment it lands. One waiting line per question, never
  "thread", "crew" or "Kernel". `read_haven` reads the
  home on the call: the live view inside 1.5 s, else the last good lines kept server-side
  (`haven/devices/home-lines.json`, with their age past two minutes; `api/_haven/devices/homeread.ts`).
- **Schedules, on every surface (#952).** "When is the next wet food cycle?", "when does the dry feeder feed next?",
  "what's the vacuum's schedule?" are rules-tier reads (`scheduleAsk`): `home_status` with `about` `wet-feeder`,
  `dry-feeder`, `feeders` or `vacuum`, the next meal or clean first (`api/_haven/devices/schedule.ts`). The wet plan
  (wetListV3, read by deviceSn for the Haven's shared account) is parsed in every shape it has come in, falls back on
  the device list's (or realInfo's) `nextFeedingTime`, and a refused read keeps Petlibro's code in the plan-read
  diagnostic. The vacuum's schedules are the Roborock app's own (`GET /user/devices/{duid}/jobs`, kept ten minutes).
  A hand-off about the home from any surface is answered by `deepAnswer`, never by the always-on responder, which has
  no device reads (it once told the phone "the device readings sit behind your sign-in"). Skippy never asks Nikita to
  rephrase: he calls the tool.
- **On a call, one answer per question (#952).** A slow call web search is passed on once (no polling) and a repeat of
  it is silence (`PASSED_ON`); an answer that lands while one of the call's tools is out is held and put in the moment
  it comes back, never twice, and only its first sentence or two is said (`apps/desk/src/skippy/landing.ts`); the
  whole answer stays in the chat. On a call the chat scrolls with the speech (`apps/desk/src/hologram/captions.ts`),
  and the rest of the site (the Senate, the rooms' voices, the Lattice's sounds and music) is muted for the call and
  brought back after (`@ceo/engine/web/siteSound.ts`).
- **A call's slow question always lands (#1054).** Nikita, 2026-11-12: a plain web question sat two minutes on filler
  and never got its answer. The call's search was dropped once it ran past the tool's budget, and the deeper run was
  started by a self-call to the Function App's own address, which the Static Web App's linked backend refuses (401).
  Now a question passed on from the call is answered on the instance that took it (`deliverCallAnswer`,
  `api/_skippy/calldeliver.ts`): the search the call already started answers it the moment it is in (usually 8 to
  15 s after the question; Sonnet 5.5 with thinking off between searches, low effort, a paused search resumed);
  only when there is no search, or it found nothing, does the deeper run take the time left; and by 45 s at the
  latest an honest final line goes in ("I couldn't get that answer in time"). Exactly one final answer per question,
  kept as the always-on part of Skippy. On a live call the chat looks every 2 s, so the answer is said within about
  2 s of landing; and if even the honest line never lands (the instance went away), the call itself says plainly
  after 70 s that it couldn't get it (`CALL_GIVE_UP_MS`, `landing.ts`). The Kernel's trigger no longer starts call
  asks, and posts the rest to the site's address (`CEO_SITE_URL`) first ([AZURE.md](AZURE.md)).
- **Quick questions stay quick (#1069).** Nikita, 2026-11-12: a weather question on a call went to a web search, which
  read a forecast page a day old, hedged on the date aloud and ran past the tool's budget, so it was passed on with a
  stock "consulting the deeper me" and landed framed as the deeper self's answer with "the write-up is in the chat".
  Now:
  - **The weather is a live forecast, on every surface.** `weather` (the Haven's tool, so the typed chat, the phone,
    a room's mic and a call's quick and deeper passes all have it), `read_weather` on the call and `weather` in the
    always-on responder read `api/_skippy/weather.ts`: the National Weather Service's free API (api.weather.gov, no
    key), Open-Meteo's when it is down. The place is the home's ZIP from the Haven's private store (the King Soopers
    picker's, `haven/kroger.json`) read at run time and geocoded to its town, else Denver; nothing about the home is in
    the code, and the ZIP is never said or logged. Kept ten minutes per place, so it answers in about a second. A call's
    `web_search` that is just the weather near home is answered from it at once (`isHomeWeather`).
  - **Every lookup knows today.** The web lookups' prompt carries today's date and time on Nikita's clock
    (`lookupPrompt`, `clock.ts`), picks today's entry with confidence and writes only the findings; any narration or
    date doubt left is cut (`withoutMeta`). Spoken turns start with the clock line, and the Desk's `Now:` has the date.
  - **A usable quick answer is final and spoken.** A found answer is never sent deeper over a date in it, the landed
    note says it as his own answer (never "the deeper you" or "the chat"), and the one waiting line is a quick, funny
    line on the question's subject (`WAIT_QUIP`; for the weather, whether he needs an umbrella for that monkey fur),
    never repeated.
- **"How's the house?" (#1067).** One spoken line from the Haven's own state, on every surface: the quick tier
  (`houseAsk`, agent/words.ts) and the one brain's `house_check` tool (rooms/haven/tools.ts) on the typed chat, the
  phone, a room's mic and a call's hand_to_kernel; `read_house` on the call itself; and the Kernel responder sends it
  to the one brain like any home ask (`homeAsk`). `api/_haven/house.ts` builds it from reads the Haven already makes:
  the thermostat's line out of the home's instant lines (`homeNow`, so Nest offline or stale just drops the
  temperature), the lights' kept view placed into the private plan's rooms (only when every light on has a spot),
  Today's open to-dos (the first one's words only when short and plain), and tonight's dinner from the Kitchen's plan.
  The vacuum and the cat's devices come in only when one has an alert or is offline. Each piece has 2.5 s; a late one
  is left out. "All quiet: 72 inside, heat set to 70, two lights on, three to-dos, and it's chicken
  tikka tonight." Private to Nikita: it is only behind his sign-in and the call's own token, never on the Lattice.
- **The Senate's floor (#952).** A question about the debate ("what are you guys talking about?") goes to the members
  like a remark; a deeper answer that fails or comes back empty on the floor goes to them too. A room or floor turn
  whose model failed is asked once more before "my magnificent mind hiccupped" (`onceMore`, `roomroute.ts`).
- **Typing never locks (#952).** Skippy's chat box clears on Send and stays open; messages sent while one is out queue
  and are answered in order, each under its own question (`apps/desk/src/skippy/chat.ts`).
- **Failures say what failed.** A tool that throws says which one ("… failed just now: its service didn't answer"); a
  device that refuses says why; a room voice error is spoken too.
- **Tests.** `api/_skippy/brain.test.ts` runs each surface's real ask through its real route with synthetic devices
  and a scripted model, with each tier's latency.

## The Skippy probe (#955)

Every upkeep tick starts by testing live Skippy (Nikita, 2026-11-06): `.github/workflows/skippy-probe.yml` sends a short
battery of real asks (`scripts/skippy-probe-lib.mjs`) to `POST /api/skippy-probe` (`api/_skippy/probe.ts`), with its own
key, `SKIPPY_PROBE_TOKEN`, read from the vault. Each ask is an ordinary `skippyTurn` on the Desk, phone or call path
(same rules tier, agent loop, prompt, pace and month), run dry: the tools reach a dry host (reads real, writes recorded
by name and never sent, a Yes button kept in a throwaway store), nothing is kept (no room log, no journal, no
hand-off), and past the month's warn line only the free rules asks run. The server grades the reply against fixed
rules (`REPLY_RULES`: no "rephrase", no "behind your sign-in", no hiccup line, no false "I can't", no pondering line
instead of an answer) and sends back only the verdict, never the words. Failures open the `foundry:fix` issue
**Skippy probe: answers failing**. The details are in [FOUNDRY.md](FOUNDRY.md), "The Skippy probe".

## Hand-offs: what Desk Skippy can't settle

When Desk Skippy can't settle an ask from the Desk, the stack sheet and a lookup, or the ask is a build, a fix or work
in a room, he hands it off (#312). His answer's closed schema has a required `needs`: `none`, `skippy` (for "Skippy,
the Magnificent") or `submind` (the room's own). The code turns `submind` into the room's submind id when that submind
is active (`ember`, `ticker`, `turf`, `soot`; `ROOM_SUBMINDS` in `api/_skippy/log.ts`, held to `SUBMINDS` by a test) and
into `skippy` otherwise. The turn is kept in the room log with `needs` set, the reply always says who has it (a fixed
line is added when Skippy's own words don't), and the room's "Asked Skippy" panel shows "with The Builder".

- **Reading them.** `GET /api/skippy-log?room=<room>&needs=<skippy|submind id|any>` lists only the hand-offs still
  open; without `needs`, every turn. Signed-in Desk, or a submind thread with the read key (#281, "Room keys" below)
  for the four active rooms.
- **Answering them.** `POST /api/skippy-answer` with `{ id, text, from }` and `Authorization: Bearer
  <SUBMIND_FEED_TOKEN>` (only the bearer form here) (the room threads' write key from #281, Azure Key Vault `submind-feed-token`; the route is off
  until it is set). `from` is `skippy` (any hand-off) or the submind it was handed to (only its own); `text` is one
  plain line of at most 700 characters, refused whole when it looks private. The answer is kept on the turn as its
  `followUp`, which closes the hand-off; the room's panel shows it under the ask ("The Builder answered"), and Nikita's
  phone gets one ping that names who answered, never what (quiet hours hold it). A turn already answered, not handed
  off, or another submind's is refused.

**The always-on responder (#501).** A hand-off to `skippy` no longer waits for a cloud chat: the moment it is written, an
agent in the Azure Function App answers the facts and look-ups (final answers, logged with `from: "kernel-agent"`) and
files build requests as `foundry:chat` issues, and leaves decisions, plans and preferences open with an in-character
"pondering" line (an interim answer) for Skippy, the Magnificent, who can correct any of its answers with a follow-up. Its
budget, off switch, brief (`PUT /api/kernel-brief`) and privacy rules are in [AZURE.md](AZURE.md#the-kernel-responder-501).
The thread's watcher stays as the backup for whatever it leaves open.

## The round trip: Desk Skippy asks the submind (#341)

Nikita (2026-10-23): when Desk Skippy is asked something a room's submind owns ("Why start Tre Tucker over Godwin?" on
the Green), he says "Checking with the Commentator…", hands it off, and the answer comes back into the same chat.

- **A quick take first, from the page.** With each message the Desk sends what it already has loaded (no extra reads,
  so the chat is no slower): the Green's start/sit calls first, each with FantasyPros' and Sleeper's projections side
  by side, its rank and any tiebreak, then the Green's lineup and bench, then the other live rooms in a line each (the
  Exchange's public odds board, never Nikita's positions or an amount; the Boiler Room's links that aren't healthy).
  It is `page` on the POST, at most 1,600 characters and 24 lines (about 400 tokens, a tenth of a cent on Sonnet, so the
  chat stays well inside its monthly share), built by `apps/desk/src/skippy/page.ts`, fenced as `<page>` and
  checked again by `readPage` (`api/_skippy/prompt.ts`: a private-looking line is dropped), and never stored. Skippy
  answers from it first and never says he has no data when `<page>` has it; for an ask that belongs to the submind he
  gives that take *and* hands it off.
- **The pending bubble.** A hand-off's answer carries `turn`, the kept turn's id. The chat adds "Checking with the
  Commentator…" under Skippy's take and looks for the answer in the room's log (`GET /api/skippy-log?room=`, the same
  signed-in read as the Asked Skippy panel) every 15 seconds for five minutes, then every 30, only while the tab is
  showing, for up to two hours (`apps/desk/src/skippy/handoff.ts`). Past that the bubble says where the answer
  will show (the room's page, under Asked Skippy).
- **The answer in place.** When the follow-up lands, it replaces the bubble: the submind's line, and its card when it
  sent one (the numbers side by side, for the Green Sleeper's and FantasyPros' projections; the verdict; the metrics
  that decided it; a Sources footer). The room's Asked Skippy panel shows the same card. Nikita's phone gets the usual
  one-line ping (who answered, never what; quiet hours kept), and if the chat is closed Skippy's avatar shows a dot
  until it is opened.

### In a submind thread: the watcher, the answer, the post back

The site can't fire a claude.ai trigger or post into a thread, so a submind thread wakes itself, as the Builder does
with `scripts/foundry-watch.sh`: `scripts/submind-watch.sh <room>` runs in the background, reads the room's open
hand-offs with the read key every 30 seconds (`GET /api/skippy-log?room=<room>&needs=<submind>`) and exits the moment
a new one lands with one line. The thread sends no key itself: the environment's network secrets make the egress proxy
add `x-ceo-room-key` to the call (below, "Room keys"), and the thread never sees the value. Where `SUBMIND_LOG_TOKEN` is
set instead (the fallback), the script sends it in that header, passed from stdin so it never shows in the process
list. A key is never printed:

```
handoff 3f9c0a1b2c3d4e5f green turf 2026-10-23T23:30:00.000Z: Why start Tre Tucker over Godwin?
```

That exit gives the thread a turn. The thread answers on its own Claude Code session (Opus, on Nikita's plan, no API
spend): it reads the room's data with the read key (for the Green, `/api/green-league`: FantasyPros' and Sleeper's
numbers for the players asked about), decides, posts the answer back, says the same in its own thread, and starts the
watcher again. Exits: 0 rang, 2 a bad room, 3 the key isn't set up (401 or 403: no network secret for it in this
environment, or not the vault's current key; say so in the thread and point Nikita at "Room keys"), 1 the site couldn't be read ten times running (restart it). Hand-offs already open when it starts are
counted on stderr and left, so read them first (`--all` rings for them at once). A watcher that times out is simply
restarted; when the thread's machine is recycled the watcher goes with it until the thread next runs. Relay's asks stay
Desk-only (the read key never opens them), so the Messenger has no watcher: a hand-off to it waits on the Relay page's
Asked Skippy panel, and the chat says so when it stops waiting.

Background watchers in submind threads stop at the session's 2-hour limit, so Skippy runs an hourly hand-off sweep: a scheduled task at :58 each hour on Skippy's thread. The sweep reads the open hand-offs of the green, exchange and boiler rooms with the read key, and pings only the submind that has one waiting. Otherwise it stays silent. Worst-case answer time is about an hour plus the answer itself, which fits the Desk bubble's two-hour wait.

The lines a thread runs, from the repo's root (here for the Green; `exchange`, `boiler` and `foundry` the same way):

```bash
SITE=https://ceo.nikita.page
# The proxy adds both headers (the one network secret), so these lines carry no key header. With the env-var fallback, add
# -H "x-ceo-room-key: $SUBMIND_LOG_TOKEN" to the reads and -H "Authorization: Bearer $SUBMIND_FEED_TOKEN" to the answer.
# 1. Anything already waiting? Answer those first.
curl -fsS "$SITE/api/skippy-log?room=green&needs=turf"
# 2. Then wait for the next one, in the background (the thread's background command; it rings by exiting).
scripts/submind-watch.sh green
# 3. On a ring: read the numbers, decide, and post the answer back with the write key (one plain line, at most 700
#    characters, and an optional card). The id is the one the watcher printed.
curl -fsS "$SITE/api/green-league" > /tmp/green.json
curl -fsS -X POST -H "Content-Type: application/json" "$SITE/api/skippy-answer" -d '{
  "id": "3f9c0a1b2c3d4e5f", "from": "turf",
  "text": "TUCKER, FOLKS. Under a point apart on FantasyPros, and as the underdog you take the ceiling.",
  "card": {
    "verdict": "Start Tre Tucker in the FLEX",
    "cols": ["Sleeper", "FantasyPros"],
    "rows": [{ "label": "Tre Tucker (WR)", "values": [7.6, 9.0] }, { "label": "Chris Godwin (WR)", "values": [9.1, 8.4] }],
    "metrics": ["FantasyPros 9.0 to 8.4: under a point, so the tiebreak decides", "Win chance 38%: the underdog leans ceiling"],
    "sources": ["Sleeper projections", "FantasyPros weekly projections"]
  }
}'
# 4. Say the answer in the thread, then start the watcher again (step 2).
```

The card is optional and checked like the line (`cleanCard` in `api/_skippy/log.ts`): a `verdict` (200 characters), up
to three `cols` and six `rows` of a label and a number (or `null`) per column, up to five `metrics` (140 each) and five
`sources` (80 each, names only: a link is dropped). Anything that looks private refuses the whole answer (422), and a
card without a verdict is a 400. The Desk is behind Nikita's passkey, so the answer never reaches a public page; the
public site never shows money, messages, contacts or keys.

### The Kernel: Desk Skippy hands asks to his own thread (#480)

Nikita (2026-10-27): "I want him to be the face of the operation." Typed Desk Skippy can route anything that isn't a
room submind's question to Skippy, the Magnificent's own thread: builds and fixes to get going, look-ups across rooms,
anything that needs real work, and anything that waits on Nikita's say-so. He files those under the room `kernel`
(`LOG_ROOMS` in `api/_skippy/log.ts`), always with `needs: "skippy"`, says so in the reply, and the chat shows
"Checking with Skippy's own thread…". It is the same round trip as above, with three differences:

- **Several answers per hand-off.** `POST /api/skippy-answer` takes an optional `final` (a boolean, `true` when left
  out, so every existing caller is unchanged). `"final": false` is an interim answer ("On it: number 481 is open"):
  it is kept as the turn's `followUp` with `final: false`, the hand-off stays open (it is still listed under
  `needs=skippy`), and the Desk's bubble shows it and keeps waiting. A later answer without `final` closes it. Each
  answer pings the phone as usual (who answered, never what). Any thread can read the shape:
  `followUp: { from, text, at, card?, final?: false }`.
- **The read key opens `room=kernel`** (`KEY_ASKED_ROOMS` in `api/_site/roomkeys.ts`; the room feed and setup asks stay
  the four rooms), so the watcher works: `scripts/submind-watch.sh kernel` watches `needs=skippy`. An interim answer
  doesn't ring it again: it rings for new hand-offs only.
- **Where it ends.** The Kernel has no Desk page, so when the chat stops waiting after two hours it says the phone gets
  a ping when the answer lands. The answer still comes into the chat while the Desk is open. With the chat closed,
  Skippy's avatar shows the dot.

**From Today's floor (#779).** A reply to an item on the Rotunda's docket (its mic, or a held Space) is read in the
item's context (`api/_today/floor.ts`), never as free capture: a yes ("go ahead", "fix it", "do it", "yes", "ship it",
"approve") on a Repair or a Decision is `POST /api/skippy { floor, message }`, which builds the ask from the item's own
safe words (kind, room, what, cause, fix or the suggested option, the reporting submind) and Nikita's, runs the privacy
check and the chat's pace, and keeps it in `kernel` with `needs: "skippy"` and no model call, so the always-on responder
files a fix for the Builder and the thread's watcher sees it. "No", "later" and "dismiss" put the item off; a note, a
reminder, done or a to-do work as before; anything else goes into the chat with the item as its context, and Skippy
decides. The item keeps the turn on its mark and shows "Sent to Skippy → Builder", then "Builder on it" once an answer
names an issue, read from `room=kernel`.

Kernel asks are Nikita's own words, kept and checked like every other room's: the privacy check before Claude sees
them, and a private-looking answer is refused whole (422). The lines Skippy's thread runs:

```bash
SITE=https://ceo.nikita.page
curl -fsS "$SITE/api/skippy-log?room=kernel&needs=skippy"       # anything already waiting
scripts/submind-watch.sh kernel                                  # wait for the next one (background)
# Interim: the hand-off stays open and the Desk's bubble shows it.
curl -fsS -X POST -H "Content-Type: application/json" "$SITE/api/skippy-answer" \
  -d '{ "id": "3f9c0a1b2c3d4e5f", "from": "skippy", "text": "On it: number 481 is open.", "final": false }'
# Final: closes it.
curl -fsS -X POST -H "Content-Type: application/json" "$SITE/api/skippy-answer" \
  -d '{ "id": "3f9c0a1b2c3d4e5f", "from": "skippy", "text": "Shipped in number 481, live on the site." }'
```

## On the call: live lookups and the subminds on the mic (#479)

Nikita (2026-10-27): Skippy should know "pretty much everything that's going on in all the rooms at any point" while
they talk, and a room's submind can take over the call with its own personality, in the same voice, without the call
dropping. And: "he doesn't have to transfer me all the time… if it's just basic questions or basic knowledge, he can
answer. But if it's something a little bit more specific to our room, then it takes over."

- **Lookups mid-call.** The voice agent has webhook tools (ElevenLabs' server tools) that call
  `GET /api/skippy-tools?read=<room>` on the site (Azure only, `api/_skippy/toolroute.ts`): `green`, `exchange` (the
  public odds), `exchange_positions` (Nikita's book, in dollars), `relay` (counts only), `boiler`, `foundry` and
  `voice_bill` (the ElevenLabs plan's credits left). Each answers a few short lines built from the same reads the Desk's
  room pages use (`api/_skippy/voicereads.ts`), scrubbed like the public feeds; only the book carries a
  dollar figure, and only to the call that asked.
- **Texting on the call (#536).** Skippy alone carries five ElevenLabs *client* tools, `draft_text`, `pick_contact`,
  `edit_text`, `send_text` and `cancel_text` (`TEXT_TOOLS` in `api/_skippy/voicecrew.ts`), which run in Nikita's
  browser (`rooms/relay/data/talkTools.ts`), so a send uses that device's passkey unlock and Relay's ordinary
  send request. He reads the recipient and the exact text aloud and waits for "send" or a tap; the browser checks
  Nikita's own transcript before it sends, whatever the agent asks: a whole-line yes, said within 2 minutes of the
  read, never a question or a "send it to …" (docs/RELAY-PRIVACY.md, "Texts Skippy writes"). Skippy's agent and every
  submind's record no audio and keep transcripts 1 day (`VOICE_PRIVACY`).
- **Who may call them.** Only a live call. When the call's token is minted, the function mints a random tool token
  for that call, signed with a key derived from `FOUNDRY_DESK_KEY` (no new secret) and good for the call's longest (an hour) plus
  two minutes, and keeps its hash with the call (`desk/skippy/voice-tools.json`). The browser passes it to ElevenLabs
  as the secret dynamic variable `secret__ceo_tool`, which ElevenLabs binds only to tool headers and never shows the
  LLM; each tool sends it back as `x-ceo-voice-tool`. The site gate lets exactly `GET` or `POST /api/skippy-tools`
  through on a signed, unexpired token; the route checks it is kept and not ended, and holds a call to sixty tool calls.
  The call's end revokes it.
- **A beat to think.** Every tool is set to `pre_tool_speech: "force"` with a five-second `response_timeout_secs`, so
  Skippy (or the submind on the mic) says a short in-character line first ("let's think about this…", "hold that
  thought, checking the board"). The route gives each read 4.3 s; past that it answers `{ slow: true }` and the agent
  says the data's slow and answers from what it already knows. Measured locally against the real upstreams: the Green
  ~600 ms cold and ~2 ms warm, the Exchange ~190 ms cold and ~1 ms warm (server time only; ElevenLabs' network leg on
  top).
- **Handing work to the Kernel (#480).** Skippy's agent also carries `hand_to_kernel` (`POST ?act=kernel` with
  `{ ask }`) and `check_answers` (`GET ?read=answers`). The first files the ask in the `kernel` room for Skippy's own
  thread exactly as the typed chat does (privacy check first, at most five per call); Skippy says he's on it and keeps
  talking. The answer comes back two ways: Skippy calls `check_answers` at a natural pause, and the Desk's chat, which
  waits on the hand-off like a typed one (`GET /api/skippy-voice?handoffs=<conversation>` after each hand-off), tells
  the live call the moment an answer lands with ElevenLabs' contextual update (`sendContextualUpdate`), so he reads it
  out at the next pause. Once the call is over the answer simply lands in the typed chat.
- **The mic.** Each active submind (the Commentator, the Bookie, the Messenger, the Pessimist, the Builder) has its own
  ElevenLabs agent with its personality from the table above, its room's lookups (and, since #491, the Kernel's two), Skippy's voice
  (`ELEVENLABS_VOICE_ID`) and the call's limits (`api/_skippy/voicecrew.ts`). Skippy's agent carries ElevenLabs'
  `transfer_to_agent` system tool with one rule per submind, and each submind one rule back to Skippy, so the mic moves
  inside the same conversation. Skippy answers basic questions himself from a lookup; he hands over only for an
  in-depth, room-specific ask (a play-by-play, start/sit reasoning, a trade or waiver breakdown, a walk through the
  book, what broke and why, a build's story) or when Nikita asks for the submind by name. Nobody can call a submind
  directly: its agent takes no token. They are made or updated lazily, like Skippy's, with a signature each in the store.
- **After the first live call (#491).** Two open lookups beside the rooms' reads: `player_news`
  (`GET ?read=player_news&player=<name>`, the LLM fills only the name; no name reads the roster): Sleeper's injury
  status, body part, practice and note from the Green's kept players list, and FantasyPros' injury report and news,
  live with the `FANTASYPROS` key (`/nfl/injuries`, `/nfl/news`); and `web_search` (`POST ?act=web { query }`): the
  typed chat's web lookup (Sonnet 5.5 with Anthropic's web search, under the chat's month budget and ledger), which
  answers "still searching" inside the 4.3 s budget and brings the answer when asked again with the same query.
  Skippy and the Commentator (the injury and news desk for Nikita's roster) carry both; every agent carries
  `hand_to_kernel` and `check_answers`. The rules on every agent's prompt: never refuse a lookup a tool can do, never
  send Nikita off to look for himself (the Desk, the Lattice, beat reporters); what no tool answers goes to
  `hand_to_kernel` ("checking with Skippy, the Magnificent") and is read back when it lands. A hand-over is one action:
  the LLM calls `transfer_to_agent` with no line of its own, and the transfer's message says it, so a transfer can't be
  announced and not made (the first call's miss: the prompt asked for a line before the hand-over, and the model said
  it and stopped). Every submind has a transfer to each sibling and back to Skippy, so a named room is one hop. Openers
  fire once per hand-over, status answers are two or three sentences, and a turn has 1,024 tokens. Every agent sends
  the browser `agent_tool_response_full_payload`: agent lines carry no agent id over the socket, so the transfer's
  result (`to_agent`) is how the hologram knows who has the mic (`apps/desk/src/skippy/talkSession.ts`).
- **Talk starts fast (#496).** The start answers with a `Server-Timing` header (pace, count, desk, credits,
  agent, mint, keep, total; names and milliseconds only) and the browser marks `talk:*` for the mic, the token, the
  connection and Skippy's first word. Ended calls are settled only when the month looks full; the Desk's lines are
  kept for a minute and waited on for at most 0.8 s; the agent check runs only when its signature changed. Hovering or
  focusing Talk warms up: `GET /api/skippy-voice?warm=1` (signed in) checks the agents and fills the lines, and the
  browser loads the call's code and the hologram (`preloadHologram`).
- **In character (#498).** Skippy never says "thread", "hand-off" or "Kernel" when he asks his deeper self, on a call
  or in the Desk's chat: a rotating line says it ("reaching into the recesses of my magnificent mind", "consulting the
  deeper me", "still pondering"; `api/_skippy/ponder.ts`), in the prompts, the tool answers, the chat's hand-off line
  and the Desk's pending bubbles. `check_answers` also reads back what Nikita asked on his calls in the last two days.
- **Hand-backs and direct passes (#504).** Every submind passes the mic straight to every other (twenty edges, each
  with the sibling's in-depth rule), and back to Skippy last. Each transfer sets `preserve_voice_settings` and
  `preserve_client_tts_overrides` to false, so the target speaks with its own voice settings: Skippy's own
  (`SKIPPY_SOUND`) when the mic comes home, and each submind its own pace and steadiness on his voice (`sound` on
  `ON_AIR`). Skippy's prompt makes him all Skippy again on return; a submind never speaks as him. The hologram goes
  back to his can on the transfer home (`holoEvents.event`, hologram/signal.ts).
- **Answers land at once, answer first (#509).** On a live call the chat looks for answers every 3 s
  (`LIVE_POLL_MS`), and a final answer goes into the call as a contextual update plus a short user message asking for
  the turn now (`speakNow`, talkSession.ts), so Skippy says it as it lands instead of when he next polls. Interim
  "still pondering" answers stay in the chat. Every voice keeps `ANSWER_FIRST` (one or two sentences, no preamble, no
  recap, no trailing question) and `ONE_WAITING_LINE` (one short line, then quiet; one "nearly there" at most), and
  there is no crew: Skippy digs into his own mind, his mainframe (`api/_skippy/ponder.ts`). He hands over only when
  asked or clearly needed. A finished fantasy week is said as final, with Sleeper's next week up next (`weekFrame`,
  the board's `nflWeek`).
- **The Council.** When the call is settled, its transcript is read once and each stretch a submind held the mic is
  kept in its room's log (`via: "voice"`, `by` the submind): the question in short and the answer's gist, scrubbed, a
  private-looking part held back whole (`api/_skippy/voicecouncil.ts`). The Council of Skippies shows them; the
  subminds' read key never lists them.

## Room keys

Nikita approved "Both tokens" on 2026-10-22 (#281). Nothing server-side can post into a project thread, and a thread
has no passkey, so each active submind thread gets two narrow keys instead. They come from the Azure Key Vault only
(`submind-log-token`, `submind-feed-token`); Nikita copies them once into the C.E.O. project's cloud environment, where
every new session gets them as network secrets, which the environment's egress proxy turns into headers, so a thread
never sees a value (the steps, each with its "What this does", are in [AZURE.md](AZURE.md), "The subminds' room keys").
The environment allows one network secret per host, so there is one secret for `ceo.nikita.page`, with no path prefix and
two headers, and every request a thread makes to the site carries both:

- `x-ceo-room-key: <log token>`
- `Authorization: Bearer <feed token>`

So no command in a thread carries a key. The site tells the two apart by what the request is: a read (GET) is decided
by the read key and ignores the Bearer; a write (POST `/api/skippy-answer`, `/api/room-feed`, `/api/setup-asks`) is
decided by the Bearer feed key and ignores `x-ceo-room-key`. Neither header grants more than its key does alone: the
read key never writes, the feed key never reads, and each opens only its own methods and paths (tests send both
headers on every one of those routes). The fallback is plain environment variables (`SUBMIND_LOG_TOKEN`,
`SUBMIND_FEED_TOKEN`), sent by hand as shown below.

- **`SUBMIND_LOG_TOKEN`, read-only.** GET only, and only the room data: the Asked Skippy log of the four active rooms
  (`/api/skippy-log?room=green|exchange|boiler|foundry`, optionally `&needs=`; never Relay's), the Green's league board
  (`/api/green-league`), the Exchange's odds board and Nikita's positions (`/api/exchange-markets`,
  `/api/exchange-positions`), the world feed (`/api/world`, one day with `?day=YYYY-MM-DD`), the Foundry feed
  (`/api/foundry-feed`), the room feed with its details (`/api/room-feed`) and the setup asks (`/api/setup-asks`,
  optionally `?room=`; "Setup asks" below).
- **`SUBMIND_FEED_TOKEN`, write-only.** POST `/api/skippy-answer` (a hand-off's answer, above), POST
  `/api/setup-asks` (a setup ask or its Trail line, below) and POST `/api/room-feed`, nothing else. A room event: `{ "room": "green", "title": "…", "detail": "…" }`.
  `room` is the thread's own (`foundry`, `boiler`, `green`, `exchange`); the title is one line (120 characters at
  most), the detail optional (600). The answer is only `{ ok, id }`. An event that looks private (an email address,
  a phone number, an address, a card or account number, a key, a person's name) is refused whole (422), as on the
  Desk; at most 20 events per room an hour (429).
- **Where it shows.** In the Council of Skippies on Today (#363), under the submind's report: signed in, each event
  opens to its detail (veiled by Hide); signed out, only how many there are. In the Lattice the room's submind says the title from its
  podium, scrubbed of money and links (`publicTitle`), never the detail. The public site never shows money, messages,
  contacts or keys.
- **Neither key** can change a setting, trade, send anything, or reach an upstream secret; each opens only its own
  exact method, path and query (`api/_site/roomkeys.ts`, with a test for every allowed and refused path).

How a thread uses them, from its shell. With network secrets the proxy adds the headers, so the lines carry none. With
the env-var fallback the key goes in its own header, `x-ceo-room-key` (the site's proxy may keep `Authorization` for
itself), shown in the second block. Never echo a key, print the environment, or put a key in a commit, an issue or the
thread:

```bash
SITE=https://ceo.nikita.page
# Read: the Green's board, and what Nikita asked Skippy about the Green.
curl -fsS "$SITE/api/green-league"
curl -fsS "$SITE/api/skippy-log?room=green"
# The Green's open hand-offs to the Commentator.
curl -fsS "$SITE/api/skippy-log?room=green&needs=turf"
```

The env-var fallback (only where the variables are set):

```bash
curl -fsS -H "x-ceo-room-key: $SUBMIND_LOG_TOKEN" "$SITE/api/green-league"
# Post a room event (the feed key).
curl -fsS -X POST -H "x-ceo-room-key: $SUBMIND_FEED_TOKEN" -H "Content-Type: application/json" \
  -d '{"room":"green","title":"Waiver call is in: grab the Bears D","detail":"Week 8 bye cover."}' "$SITE/api/room-feed"
```

With network secrets that last POST is simply `curl -fsS -X POST -H "Content-Type: application/json" -d '…' "$SITE/api/room-feed"`.

If a call comes back 401 or 403 (or the watcher exits 3) and `SUBMIND_LOG_TOKEN` is empty, the key isn't set up: say so
in the thread and point Nikita at the steps; never ask for a key in chat. A 401 `site-locked` with a key set means it
isn't the vault's current one (changed, or not yet restarted).

## Setup asks

Nikita (2026-10-23, #324): when a thread needs something done that only Nikita can allow (creating a GitHub App,
turning on a setting, granting an identity a role), it asks on the Desk instead of asking in chat. Each ask sits on the
room's Desk page under Asked Skippy, beside the hand-off flags, in a "Setup asks" panel only the signed-in owner sees:

- **One line, one box.** The line says what it will do and where ("Create the C.E.O. GitHub App on github.com"). The
  "What this does" box has four lines: the service, what changes, why, and the cost and whether it can be undone.
  Under it, the route (below).
- **Nikita taps.** Approve or Decline, in the passkey session. A decline closes it at once ("Trail · Declined"). An
  approved ask shows "approved, the <submind> is on it" until the thread closes it.
- **Closed with a Trail line.** When the work is done the thread closes the ask with one line ("Trail · Done: App
  created; its key went straight to the Key Vault"), or drops it ("Trail · Dropped: …") when it's no longer needed.

**The rule** (Skippy, on #324): agents never type keys, passwords or tokens, and never do sign-ins. Each ask names its
`route`, tried in this order: `managed-identity` (a role assignment, no secret anywhere), `oidc` (federated
credentials, no secret anywhere), `key-vault-flow` (a machine-to-machine flow that lands a key straight in the Key
Vault, such as a GitHub App manifest with its callback on the Function App), and last `browser` (steps in Nikita's own
browser that stop at every sign-in and passkey, which stay Nikita's). Nikita's part is Approve, and a passkey when one
is needed. Any new secret lives in the Key Vault only, as a row in the `secrets` table of `infra/resources.bicep` and
in `SECRET_SETTINGS` (`azure/src/env.ts`); never in the repo, a file, a log, an issue or the thread.

From the thread's shell, with the room keys (never echo them). Under the network-secret setup the feed key is the
`Authorization: Bearer` header, which the proxy adds, so these POSTs carry none there; with the env-var fallback add
`-H "Authorization: Bearer $SUBMIND_FEED_TOKEN"` (or `x-ceo-room-key`). The reads need no header:

```bash
SITE=https://ceo.nikita.page
# Ask (the feed key). The answer is only { ok, id }; Nikita's phone gets "A setup ask on the Desk is waiting for your OK."
curl -fsS -X POST -H "x-ceo-room-key: $SUBMIND_FEED_TOKEN" -H "Content-Type: application/json" -d '{
  "action":"ask","room":"foundry","title":"Create the C.E.O. GitHub App on github.com","where":"github.com",
  "service":"GitHub Apps","changes":"Adds one app to the repo that reads checks and issues.",
  "why":"So the Builder reads check runs without a personal token.","cost":"Free","reversible":true,
  "route":"key-vault-flow"}' "$SITE/api/setup-asks"
# Whether Nikita approved it (the read key): state is open, approved, declined, done or dropped.
curl -fsS "$SITE/api/setup-asks?room=foundry"
# Close it with its Trail line once done ("done" only after Approve), or "dropped".
curl -fsS -X POST -H "x-ceo-room-key: $SUBMIND_FEED_TOKEN" -H "Content-Type: application/json" \
  -d '{"action":"close","id":"<id>","outcome":"done","trail":"App created; its key went straight to the Key Vault."}' "$SITE/api/setup-asks"
```

Refused: 422 for anything private-looking or words that ask anyone to type, paste or copy a key, password or token
(`asks-for-secret`); 409 to finish an ask Nikita hasn't approved; 429 past five new asks an hour or eight waiting.
The code is `api/_room/setup.ts` (Azure only) and the panel `apps/desk/src/skippy/SetupAsks.tsx`.

## Escalating to Skippy

- From the Foundry thread (The Builder): send Skippy's thread a message saying what's being decided, the options, what
  the Builder would pick and why, and the links. Skippy answers in his own thread. If Skippy decides, the Foundry thread
  carries on. If it needs Nikita, Skippy posts the decision card in his thread and relays the answer back.
- What always goes to Nikita, through Skippy: anything that sends a message outside C.E.O., spends money beyond
  the set caps, deletes or rewrites history, changes what the agents can do on Nikita's machines, or an approval
  Nikita has said is theirs. Everything else Skippy may decide.
- What never needs escalating: anything a lane already allows (small green fixes, upkeep, approved builds once
  green; see FOUNDRY.md).

## In the Lattice

Skippy hovers over the Kernel, a giant admiral can over the port ring, and speaks on the Lattice-wide PA (the old
Kernel announcements). Each submind wears the admiral can with its hat and coat in its room's colour and lives at
its room's command podium, the can-throne: a hex platform that levitates high in the back-right corner of the
room, about 2.6 m up, above every head and clear of the furniture, bobbing and drifting a little on a soft wash of
light in its colour (`packages/core/src/posts.ts`, drawn by `apps/world/src/rooms/Podium.tsx`). It touches nothing,
so the corner under it is free for everyone to walk through. From there
it turns to whoever is working and conducts at them, with a sarcastic line in its own voice now and then. It comes
out only to give a command: when work starts in its room (a demo task, or a real one such as a Foundry crate) it
glides out to the command spot high over the middle of the room, in a straight line through the air with an
easy start and finish (both ends are above every head, so it needs no path round the furniture: `routeBetween`'s
"fly" leg), turns to whoever the order is for and gives it, conducts a moment, and glides back
(`Simulator.command`, at most once every 45 seconds of Lattice time, never cutting a flight short). While it is
out, a soft glow and ring in its colour mark the floor beneath it (`apps/world/src/rooms/HoverGlow.tsx`). Once in
a while it also swoops down to check on someone up close, then goes home. Subminds don't nap and don't join gatherings. Rivet, back on the
Foundry bench, does the first-try fixes; the Builder conducts.

## Never "I can't" (2026-12-23)

Nikita: he "should never be able to say I can't do that". When no tool does an ask, Skippy does the nearest part, writes
the missing ability down himself (`skippy_note`, kind request) and says it went to be built. If an answer still gives
up and he filed nothing, the chat files his words for him and adds the line (`saysCant`, `CANT_FILED` in
`api/skippy.ts`). `list_remove` takes things off the grocery list and Things to buy by name.

The plain page `/connect` (in the Listen page's small build) holds only the passkey sign-in and Connect Google
Calendar, for when the Boiler Room is too slow to reach. On `/listen` he can talk over an answer: words that aren't
Skippy's own coming back from the speaker stop it and become the next ask (`cutsIn` in `apps/desk/src/listen/session.ts`).

## Answer cards (2026-12-23)

An answer may carry a card (`api/_skippy/show.ts`), shown beside the short line he says, only when seeing it beats
hearing it. The kinds: `list`, `compare`, `status` and `note` in words; `timeline` (things in time order); `figure` (one
big number, with a meter when there is a goal); and three charts, `bars`, `trend` (a line to run a finger or the arrow
keys along) and `split` (the parts of one whole). A chart's rows carry plain numbers in `amounts`, one for each name in
`series`; a row's `mark` picks out the one that matters. The model fills `card` in its closed answer (kind "none" for
most). `readShow` caps it, refuses links in it, drops it whole if the privacy check trips, and turns a chart that can't be
drawn honestly (a gap, too few points, a negative share) back into a list. Every number has to come from a tool, never
an estimate; the world's lane (Gemini) may add one the same way, on a last `CARD:` line (`gemini.ts`).

Beside it travel `stress` (up to two phrases of the reply to light up, checked to be in it) and `moment` (a short
animation: `birthday`, `congrats`, `cheers`; `Moment.tsx`). All three go out with `reply` (`/api/skippy`) or `say`
(`/api/skippy-room`) and are never kept in a log.

The Desk's chat, a call and the Listen page draw them with the same two parts: `ShowCard` and `Stressed`
(`apps/desk/src/skippy/ShowCard.tsx`, `show.css`). A live call's spoken answers carry no card yet: the call's own mind
answers those, not `/api/skippy`. The probe has a few chart asks; try them on the live site with the Skippy probe
workflow's `only` (`chart-world,chart-weather,plain-fact`).

## His words on screen (2026-12-23)

What Nikita says shows as he says it, cleaned up (`apps/desk/src/tidySaid.ts`: the ums and stumbles go, capitals and the
last mark come, no word is changed). The chat's box, hold L and Listen use the browser's own recognition; a live call
gets ElevenLabs' `tentative_user_transcript` events (`CLIENT_EVENTS`), and the finished line takes their place.

## Lessons from the logs (2026-12-23)

Nikita: "logs from the thing should be used to train the model". The upkeep pass (`distill.ts`) also returns up to
three `lessons`: rules for how Skippy should answer, drawn only from moments where he was corrected, had to be asked
twice or was told how to do it. They are kept as notes of kind "lesson" and change nothing by themselves: the Cortex
shows them under "Lessons from your conversations", where Keep makes one a rule and Not this drops it.

## Mail and Drive, read only (2026-12-23)

`mail_read` reads the mail Relay already sorted (docs/RELAY-PRIVACY.md, "Skippy reads the sorted mail"). `drive_find`
and `drive_read` (`api/_haven/google/drive.ts`, grant `drive.readonly`, connected on `/connect`) find his Drive files
and read a Doc, Sheet, Slides or text file as text. Only GET requests are made. Files whose name says money, legal,
health or identity papers are hidden and counted, and a file whose text holds amounts or account numbers is refused.
The Drive API must be enabled once in the Google Cloud project.

## To-dos, calendar removal and the Listen page's second pass (2026-12-23)

- **To-dos**: `todo_read`, `todo_add`, `todo_done` (rooms/today/tools.ts, api/_today/skippyTodos.ts) work on Today's own
  to-do store, so what Skippy adds shows on the Desk and reminds like any other. Things to do are to-dos, never calendar
  entries. A ticked one is kept a week.
- **Calendar**: `calendar_remove` takes one appointment off by its title, with the drive blocks Skippy added around it.
  It never guesses between two, and can't name a hidden ("Busy") entry. Google keeps a removed event in its bin 30 days.
- **The drydock** is Skippy's word for where a missing ability goes to be built. He never says Foundry or Builder for it.
- **Listen**: talking over him is always on. An iPhone plays everything at about half volume while its microphone is open
  (WebKit bug 236219, still open), so there an answer is played through Web Audio turned up and held under the ceiling
  (player.ts `loud`). The page says "Getting ready" until the recognizer reports sound reaching it. Spoken words are
  shown through tidySaid.
- **His face**: the model's picture has a face painted on the head. `wipeFace` (hologram/rig.ts) fills it in from the skin
  around it, once per picture, for Listen, calls and the Senate, so only the face of light shows.
- **Cortex**: one box to tell Skippy a rule or ask for an ability, what he needs confirmed (only when there is any),
  and six cards (Your rules, Asked for, What he knows, What he did, Practice, What he can do). A card opens its detail
  below, one at a time; the notebook's pages scroll in their own box.

## What Skippy digs out after he has answered

A spoken ask must answer inside the site's 45 seconds, and a flight's time often doesn't come up that fast. So Skippy
never asks Nikita for a landing time and never says he can't: the ask is kept (`api/_skippy/agent/errand.ts`, private
store `skippy/errands.json`), he says in one line that he is digging it out, and the Function App's `skippy_errands`
timer (every 30 seconds) looks again with minutes to spend and every source: FlightAware when its key is set, the web
read deeply (searches and opened pages, a stronger model every other try), then Google's search through Gemini. It
tries again after 1, 2, 4, 8, 15, 30 and then every 60 minutes, and gives up only when the day is long over, with a
link to where the answer can be seen.

When it is found: the trip goes on his calendar with the drive blocked and watched (when that was the ask), his phone
is pinged, the Listen page says it aloud, and Skippy is told on his next turn (`errandNews`, once). The Listen page
shows each one while it is out (`GET /api/skippy-room`, session only): a moving line with the time so far, amber when
it is late (past three minutes), then what came back. Lookups stay in a room of their own: only a status word and
times come out of them. The Skippy probe never keeps one (`send` false).

Any other fact goes the same way through the `dig_out` tool (`api/_skippy/agent/dig.ts`): when a lookup of Skippy's
comes up empty he keeps the question, says he is digging it out, and the answer comes back as a few plain sentences
(no links or markup). A plain question is looked for four times, about seven minutes in all, and at most twelve are
kept in a day. Nothing about his health, money or home address is ever searched for. A missing ability is different:
Skippy files it with `implement_it`, described in general words only, since the Foundry's list is public.

## Trips Skippy times and watches (2026-12-23)

Anything Nikita drives to at a set time is done in one turn: `flight_status` (when a flight is being met), `drive_time`
with the hour he leaves, `calendar_add`, then `trip_watch` (`api/_skippy/agent/trip.ts`).

- **Drive:** TomTom's Routing API (`TOMTOM_API_KEY`, vault `tomtom-key`: free, no card) or Google's Routes API
  with traffic (`GOOGLE_ROUTES_KEY`, vault `google-routes-key`); TomTom is tried first. Without the key, the
  usual time off the web, and Skippy says it is not live traffic. With neither, he says he doesn't know: a guessed
  drive is never booked as known.
- **Flight:** FlightAware's AeroAPI (`FLIGHTAWARE_KEY`, vault `flightaware-key`), else a web lookup.
- **Web lookups run apart from the turn** (`driveTime.ts`, `webFlight`): a separate model call whose only way out is a
  whole number of minutes, or a status word and a time that fit their pattern. So the rule that nothing acts after the
  web is read still holds, and the calendar still works.
- **Places:** towns, airports and landmarks only. A street address never goes to a map or a search.
- **The watch:** `skippy/trips.json` in the private store. The `skippy_upkeep` timer (every 15 minutes) looks again:
  every six hours far out, hourly inside a day, every quarter hour in the last four hours. A change of five minutes or
  more moves the calendar entries in place (`moveEvent`, a PATCH: nothing is removed and re-added) and pings his phone
  through the Desk's pings. The drive out carries a calendar alert ten minutes before it is time to leave.
