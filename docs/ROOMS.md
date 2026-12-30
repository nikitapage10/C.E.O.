# Rooms and the engine

How the Desk's rooms are built (#617). One engine, `@ceo/engine` (`packages/engine`), holds the rules every room
follows: sign-in and the passkey lock, keys, Skippy and voice, the feed and the Council, privacy, security and
compliance, the sigil particle layer, lore, and how features get built. Each room lives in its own `rooms/<id>/`
folder and is free to work however it needs inside it. The room contract below writes the engine's rules down, and
tests and lint enforce it. The site keeps one address and one deploy.

The rooms are moving in over 14 steps (the plan is on #617). Step 1 added the engine's skeleton, a manifest for each of
the ten rooms, the contract test and the lint boundaries. Step 2 moved the shared
kits into the engine (below). Step 3 turned the backwards imports round: the shared kits no longer import rooms, and
the rooms plug into them instead (below, "Rooms plug in"); and the Desk's bar names and page loaders now come from
the rooms: each room's `rooms/<id>/nav.ts` holds its `name` and `page`, its `room.ts` takes them in, and the Desk's
shell loads only those small files (`desk/roomPages.ts`; the full manifests would add about 40 kB to the first load).
The bar's order stays route.ts `NAV_ORDER`. A room's sub-menu comes from its `nav.ts` too (`sections`, below), drawn by
the engine's `<RoomSections>`. The Desk's own code (its shell, bar, council, Skippy, room voice, the Rotunda and the
kits) lives in its package, `@ceo/desk` in `apps/desk/src` (below, "The Desk's package"); `desk/<file>` in this doc
means `apps/desk/src/<file>`.

## What the engine holds

| Subpath | What | Moved from (step 2) |
| --- | --- | --- |
| `@ceo/engine/manifest` | `defineRoom()` and the manifest schema | |
| `@ceo/engine/lore` | The lore a room reaches (re-exports only) | |
| `@ceo/engine/testing` | Test helpers | |
| `@ceo/engine/voice` | The room voice's contract (#638): who a page's mic and hands-free reach (`roomMicOf`, `voiceTargetOf`) and a room's intent handler (`RoomIntent`, `RoomUtterance`, `RoomIntentReply`). Its UI (the dock, the bar's Hands-free) is in `desk/roomvoice/` until Skippy's chat moves in | |
| `@ceo/engine/tools` | The rooms' tools (#646): `RoomTool` (a name, a title, a description, a strict input schema and an effect: `read`, `write`, `send`, `spend` or `delete`), `needsConfirm`, `checkInput` and `ToolOutcome`. One registry for Desk Skippy's agent and the room voice | |
| `@ceo/engine/sigils/*` | The particle layer: `wvCanvas.ts` (the Desk's one shared loop and canvas helpers), `motion.tsx`, the flow kit's core (`field.ts`, `draw.ts`, `path.ts`, `rise.ts`, `motes.ts`, `tempo.ts`, `flow.css`) and the glyph engine (`sigils.ts`, `sigils.css`, #615) | `desk/wvCanvas.ts`, `desk/motion.tsx`, `desk/flow/`, `desk/relay/sigils.ts` |
| `@ceo/engine/sigils/undone.ts` | The Senate's edges in three.js (#829): `comeUndone()` lays the veil, the gold wire grid, the code nanites and the sigils peeling off the wires over a scene, weighted toward the frame's edges; `sigilAtlas()` and `glyphMaterial()` draw the glyph nanites. Only for a lazily loaded scene module. The Glasshouse (the Annex), Relay's mast, and the Boiler Room's Map (#936) use it; the Senate and the Deep Furnace still carry the same layers inline | |
| `@ceo/engine/sigils/UndoneField.tsx` | The same edges in 2D for what sits under a hero (#936): `<UndoneField className>` draws a gold wire grid that breaks into dashes toward the sides and sigil nanites rising out of it on a plain canvas (no three.js), drawn by the deck loop, with an `under` hook for a room's own motif (the Foundry's chains, rings and embers, #932) and a `tone` for rooms that aren't gold (Relay's blue wire and white nanites, the Archive's silver, #977), behind the Foundry's console, every Boiler Room page (the Systems deck with its pipe runs), the Green's deck under the bowl, the Exchange's deck under the trade floor, the Senate's floor under the chamber, Relay's codex, a Haven room's sheet and the Archive's places on a phone | `rooms/foundry/web/ConsoleSigils.tsx` |
| `@ceo/engine/sigils/vault.ts` | The gold vault behind a scene (#932): `goldVault()` puts a sky sphere that rides with the camera (a dark gradient with a gold latitude-longitude grid, brightest round the horizon and breaking into dashes toward the poles) and a shell of drifting sigil nanites that dim with distance round a room's 3D, so it stands in Ilyr's code instead of on flat black. Lazily loaded scene modules only. The Deep Furnace uses it | |
| `@ceo/engine/sigils/deckCanvas.ts` | The loop under a room's console (#932): `useDeckCanvas(ref, draw)` sizes a 2D canvas, draws the room's own look behind what sits under its 3D hero at 30 fps while on screen, and holds it still under reduced motion. Plain canvas, no three.js. The Studio's edit bay draws on it | |
| `@ceo/engine/web/plate.ts` | A room that is a real place (#1370): a finished picture rendered once in Blender (`scripts/room-art`, how in its README), laid over a coarse relief so it moves with the camera, with the room's live objects standing in the same metres. The sky is drawn live behind a mask from the Desk's own weather and hour ("The sky" below, `plateAir.ts`), rain, snow and lightning included, and a second picture tints the place with the live thing's own light. `plateEye()` is the drag, WASD and mouse lean. The mask can also mark a city, whose walls take the sky's colour, and screens the page draws (`ON_PICTURE`). Lazily loaded scene modules only. The Green's stadium and the Exchange's trading floor use it | |
| `@ceo/engine/web/*` | The sign-in shell: `signin.ts`, `SignIn.tsx`, `SitePassword.tsx`, the Hide veil (`hide.ts`, `Private.tsx`) and the device pings (`pings.ts`, `PingSwitch.tsx`) | the same names in `desk/` |
| `@ceo/engine/web/RoomParts.tsx`, `web/roomParts.css` | The pieces room pages share (step 5): `Waits` (what a room waits on), `KeeperLine` (the keeper's portrait, line and name, handed in by the room; `desk/rooms/parts.tsx` `Keeper` reads them from the room's banner, so the engine reaches no lore), and the shared rules for them and the room head (`rm-head`, `rm-h2`, `rm-guard`) | `desk/rooms/parts.tsx`, `desk/rooms/rooms.css` |
| `@ceo/engine/web/sections.ts`, `web/RoomSections.tsx` | A room's sub-menu: which section a path opens, the tab's title, and the links (see `sections` under "The manifest") | `rooms/boiler/web/SystemsNav.tsx` |
| `@ceo/engine/web/RoomPart.tsx`, `web/roomPart.ts` | **A room that is one page** (Nikita, 2026-12-23: "I don't like how you split up the Green and Exchange into multiple rooms"). The scene on top, everything else under it on the same page as named parts, each opening with one line on how it stands: two open columns on a computer, rows that open in place on a phone. No bar and no `sections`. `useRoomParts()` also answers old addresses (`/green/lineup` opens the page at its lineup). Don't split a room into views unless he asks | The Green, the Exchange |
| `@ceo/engine/web/roomViews.ts` | **One menu bar on a phone, the Desk's own** (Nikita, 2026-12-23). A room's button in it opens the room's views as a grid of icons (`desk/TabFan.tsx`), with Rooms as the last one. A room with `sections` gets this for free; one whose views are only a state on the page, or have their own icons or counts, hands them in with `useRoomViews()` (and says `handsViews: true` in its `nav.ts`, so a tap before it has loaded opens the same grid) and draws its own bar only when that returns false. Never fix a row of views above the Desk's bar: `tests/e2e/phone-bars.spec.ts` fails | The Workshop |
| `@ceo/engine/web/phone.ts`, `web/phone.css` | The phone layout (#1045): `PHONE_QUERY` (`(max-width: 760px)`, the one width every room uses), `useIsPhone()`, `isPhone()` and `sceneDpr()` (a scene's pixel ratio: at most 1.25x on a phone, 1.75x elsewhere); the CSS gives `--ph-top` and `--ph-bot` (the heights of the phone's fixed bars, 0 on a desktop), keeps a canvas from taking the page's scroll, and `.ph-scene` lays a room's scene behind its controls, still to the touch until the room sets `data-ph-live`. The Desk's phone frame itself is `desk/PhoneNav.tsx`. On a phone every tap target is at least 44px, by its box or a hit area round a smaller face (#1049, checked in `tests/e2e/phone.spec.ts`) | |
| `@ceo/engine/web/RoomLoader.tsx`, `web/roomReady.ts`, `sigils/roomSigils.ts` | The room loader (#752): see "The room loader" below | |

### The room loader

Every Desk page is covered from the moment it is opened until it is ready, so nothing pops in piece by piece: motes
gather into the room's own sigil (`roomSigils.ts`, drawn on the C.E.O. mark's 48 grid) in its accent colour, the
room's name sits between two gold hairlines, and then it fades. The Desk wraps each page in `<RoomLoader>` with
`<RoomMounted />` after it inside its Suspense, so the chunk is counted for free. A room holds the cover with one line:

```ts
useRoomReady(status !== "idle"); // ready once its first data is in
const ready = useRoomReady(false); // or by hand, e.g. a scene's first frame: ready()
```

A page that opens no gate is ready once its code has mounted, and one ready in the same commit is never covered at
all; a room opened before shows its sigil only on a longer wait; nothing is covered for more than 4 s (`CAP_MS`); with
reduced motion the sigil is a still and the cover just fades. The cover sits under the bar and Ask Skippy and takes no
clicks.

A room with a 3D scene holds the cover until that scene's first real frame (Today's gate is in `rotunda/Rotunda.tsx`,
not its flat stand-in), up to 7 s. Switching is kept warm (#759):

- **Prefetched:** in idle time after first paint, every page's chunk, then the scenes and the shared three.js chunk. A phone fetches only the pages on its bar and Skippy; any other room starts at the touch on its button.
- **Quick views (phone only, `desk/quick/`):** opened on a phone, the Desk is for something quick (Nikita, 2026-12-23). `<QuickRow>`
  is one row of tiles with live counts (Packages, Groceries, Lights, Cuts), at the top of the phone's menu; Groceries and Cuts go to their page, the others open a sheet over
  whatever page he is on, kept in `history.state.quick`, so a swipe back shuts it. A sheet shows only what is pending and its few
  actions, loads no three.js, and links to the full page. A new one is an id in `quick.ts`, a count in `counts.ts` and a lazy part
  in `QuickSheet.tsx`; its room owns the part. Checked in `tests/e2e/phone-quick.spec.ts`.
- **Kept:** each page has the machine to itself (`desk/keptRooms.ts`). On a phone, or a machine short of memory, only
  the page on screen is mounted. On a computer the last of the Senate (Today), the Haven and Relay to be left also stays
  mounted, hidden, inert and stopped, so going back is instant and shows no cover. Nothing is mounted or built for a
  room nobody has opened. A kept room's window-wide keys and hold-to-talk check `useRoomShown()`
  (`@ceo/engine/web/roomReady.ts`) and stay quiet out of sight. A room's own scene stops drawing wherever something
  covers it, as the Haven's house does behind an open tab.
- **First frame:** the chamber compiles its programs before its first frame (`compileAsync`).

Import a file by its subpath and name, e.g. `@ceo/engine/sigils/wvCanvas.ts`: the files carry their own CSS and fonts,
so there is no barrel that would pull them all in. Everything imports them from the engine; the old Desk paths that
re-exported them while the rooms moved are gone (step 14). `desk/flow/index.ts` (with `useFlow`) and
`desk/flow/useTempo.ts` stay in the Desk until the route moves into the engine, since the tempo reads the page's
route. The engine imports no Desk routes: the Desk hands its router to the pings with `setPingOpener` (in
`desk/pings.ts`, which the Desk imports the pings through for that reason).

### Rooms plug in

A shared kit never imports a room or reads its data (step 3). A room offers its part, and the Desk plugs it in once,
as it starts, in `desk/roomHooks.ts` (Desk.tsx imports it first). Anything a kit needs only sometimes loads lazily, so
plugging in adds nothing to the first load.

| Kit | What a room offers | Plugged in with |
| --- | --- | --- |
| Flow (`desk/flow`) | Its pulse, for the tempo of its page's lines (`useRoomPulse`, from the stores the Desk keeps) | `setPulseReader` (`desk/flow/pulse.ts`) |
| Skippy's page block (`desk/skippy/page.ts`) | Its lines for his quick take: the Green's start/sit calls (`rooms/green/skippy.ts`, leading every block) and the Exchange's odds (`rooms/exchange/skippy.ts`) | `addPageSource` (`desk/skippy/rooms.ts`) |
| Skippy's texting (#536) | The Relay's compose card and call tools (`rooms/relay/data/`) | `setTexting` (`desk/skippy/rooms.ts`) |
| Skippy's tools (#847) | Its `tools.ts`, loaded lazily, for the Boiler Room's "Skippy's tools" circuit on Controls (in the server registry's order; a test keeps them the same) | `setToolbelt` (`@ceo/engine/tools`) |

As a room moves into `rooms/<id>/`, its part moves with it (its `skippy.ts`) and is offered through its manifest.

## The contract

| Rule | What it means | Enforced by |
| --- | --- | --- |
| Sign-in and passkey | Rooms never read cookies or sessions. Every endpoint declares how a caller gets in (`public`, `site`, `passkey` or `token`) and is wrapped by the engine. | The contract test: every Azure endpoint belongs to exactly one room or the engine. Later: lint bans raw fetch in room web and data (use `roomFetch`). |
| Keys only through the engine | `readKey(name)` for names in the manifest's `keys`. Shared keys (Claude, ElevenLabs, the Desk key, the room keys) are the engine's. | Lint bans `process.env` in `rooms/*/api`. The contract test: every secret setting belongs to exactly one room or the engine. |
| Privacy and security | Typed text goes through `privacyCheck`. Public feeds use allowlisted readers. | Later: a no-free-strings test on public fixtures, and injection fixtures for every room with `usesClaude`. |
| Compliance | The manifest names its threat-model ids. The Compliance page reads the manifests (later). | The contract test: each id is in [THREAT-MODEL.md](THREAT-MODEL.md), a room with keys or endpoints has one, and every integration is named there. |
| Skippy and voice | The room exports `skippy.ts`. The engine never imports a room. | Lint: the engine imports no rooms, and no room imports another. |
| Feed and Council | Events go only through the engine's feed. The submind comes from the manifest. | The contract test: the submind is in `SUBMINDS`, leads this room, and is active exactly when the room is live (`LIVE_ROOMS`). |
| Particle layer | Canvas visuals use `@ceo/engine/sigils` and respect reduced motion. | Later: a lint warning on raw canvas in rooms, and visual QA. |
| Purpose | `purpose.goal`, `purpose.agents` (its real integrations) and `purpose.measure` (a real count from its feed). | The schema requires all three; the contract test checks a live room lists at least one integration, and a room with one is live. |
| Lore hook | Submind, agents, houses, a lore section and an optional pool of flavour lines, all reached through `@ceo/engine/lore`. Rooms never copy lore text. | The contract test: each agent has a dossier, a bio, a catchphrase, a relationship and 3+ quips; the section heading exists and is the room's own; the houses are real. Lint: room web reaches lore only through `@ceo/engine/lore`. |
| Lore stays subtle | See below. | Later: a `<LoreLine>` unit test; the screenshot review in each PR. |
| Manifest | `room.ts` passes the schema. | The contract test: unique ids, paths, nav keys, keys and endpoints; paths match `PATHS`, keys follow the Desk's key order, names match the bar, and the accent token exists. |
| Tests | Unit tests and one e2e smoke test per room. | Later: a vitest project per room, the boot-check opening every room, and a per-room JS budget (`budgetKb`) beside the Desk's 1 MB. |
| CSS | Every rule in a room sheet starts with `[data-room="<id>"]`. | Later: a scoping test. |
| Design | Form follows the room's function; the engine supplies particles plus shared chrome (see "Design" below). | Review: the screenshot review in each PR. Guidance, not a test. |

The contract test is `packages/engine/src/contract.test.ts`. Gaps that are real today are listed in its `KNOWN_GAPS`
and show as todos; a room's migration PR closes its own. When a gap starts passing, the test fails until it is taken
off the list, so the list only shrinks.

## Design

**Form follows the room's function; the engine supplies particles plus shared chrome** (Nikita, 2026-11-03, 23:12Z).
This replaces the older rule that every page comes back to Today's language.

- Design every new room or feature as its own app. Start from what it does, pick the form that serves it best (a
  dashboard, a map, an image, a 3D model, a tool, or something else), then design the look to match.
- Don't default to the house theme, and don't make rooms look alike.
- Only the engine layer is shared: the sigil and nanite particle threads; the shared chrome (the menu, sign-in and the
  lock, Skippy and Talk, the room voice, the feed and the Council); and a lean toward dark, which is a default, not a rule.
- The room voice (#638, `@ceo/engine/voice`): Ask Skippy is the large button at the bottom right of every page, the middle of the bar on a phone (his
  chat and Talk); every room page but Today gets a one-tap mic beside it to its submind, from its manifest's `submind`
  (`roomMicOf`; the contract test holds them together); and Hands-free (switched in the Boiler Room's Settings, shown in the bar while on) keeps listening page to page, each
  thing said going to the page's lead (`voiceTargetOf`: Skippy on Today). A room adds nothing for any of it; how it
  works is in [SKIPPY.md](SKIPPY.md), "The room voice".
- **A room's intent handler (optional).** A room that wants to act on what's said itself (Relay's replies, rules,
  dispositions and questions, say) adds `voice` to its manifest: a lazy loader of a module that exports `intent`, a
  `RoomIntent` from `@ceo/engine/voice`:

  ```ts
  // rooms/relay/room.ts
  voice: () => import("./voice.ts"), // exports `intent`
  // rooms/relay/voice.ts
  export const intent: RoomIntent = async ({ text, room, via, history }) =>
    /^mute\b/i.test(text) ? { say: "Muted.", actions: [{ label: "Undo", run: undo }] } : null;
  ```

  It sees each utterance first, in the browser, and returns `{ say, actions? }` (`say` is read aloud in Skippy's voice
  bent the submind's way, `actions` show as up to three buttons under it), or `null` to let the submind answer (the
  default: Desk Skippy's chat as the submind, `POST /api/skippy-room`). It does its work through its own room's
  endpoints, under their auth and caps, and loads only when the room is first spoken to. Relay is the first (#642):
  its handler hands the words to the Thread on screen (`rooms/relay/data/bridge.ts`), which reads them as a
  command or through the intent layer (one Haiku call, `api/_email/intent.ts`) and answers in the Messenger's voice.
  To run one of the rooms' tools a handler calls `tool(name, input)` from the utterance (the same registry and server
  checks as Desk Skippy's agent, `POST /api/skippy-act`); a tool that sends, spends or deletes comes back as
  `{ confirm }`, so offer a Yes action that calls `confirmTool(id, true)`.

Review enforces this, not a test.

## A room's shape

```
rooms/green/
  room.ts        the manifest (data only)
  api/           its endpoints (from api/_green)
  data/          headless stores; the Lattice may import these
  web/           GreenPage.tsx, lazy loaded; green.css, scoped
  skippy.ts      page context and look-ups for Skippy
  tests/         unit tests and an e2e smoke test
```

The Spire's page is one tower (#1374): `web/Spire.tsx` (page and lift), `web/panels.tsx` and `web/InvoicesSection.tsx`
(a floor's words), `web/stage.ts` (the picture you travel through), `web/live.ts` (the real ideas, posts, invoices and
costs standing in it), `web/flow.ts` (its faint nanites and neural threads), `web/mood.ts` (day, dusk or night in Denver), and `data/floors.ts`, which reads the ideas, the
Studio's numbers and Tokenomics and draws up the boardroom's agenda. The rooms themselves are finished pictures, rendered
once in Blender (`art/README.md`), so a slow computer shows the same quality as a fast one. The three.js
helpers it shares with the Workshop (`Kit`, `Ease`) are `@ceo/engine/web/kit3d.ts`.

The Workshop and the Studio were the first in this shape (step 4): `web/Workshop.tsx` and `workshop.css`,
`web/Studio.tsx` and `studio.css`, each sheet holding only its own room's rules (moved out of `desk/rooms/rooms.css`
unchanged). The Spire followed (step 5): `web/Spire.tsx` and `spire.css`, its invoices section (`web/InvoicesSection.tsx`,
`invoices.css`) and its invoices store in `data/invoices.ts` (the Desk's Systems, pulses and Controls, and the
Lattice's Spire, read it through the old `desk/spire/invoices.ts`, which re-exports it until step 14). The Green
followed (step 6): `web/Green.tsx`, `web/stadium.ts` and `web/green.css` (its rules from `rooms.css` at the top, unchanged),
the league store and the analysis in `data/`, and its lines for Skippy in `skippy.ts` (the old `desk/green/league.ts`
and `desk/green/skippy.ts` re-export them). The Haven followed (step 7): its whole page, `web/HavenPage.tsx` with its
parts, sheets and tests (moved from `desk/haven` unchanged); the Boiler Room's house setup reads its grocery list through
the old `desk/haven/groceries.ts`, which re-exports it. The Exchange followed (step 8): `web/Exchange.tsx` with its
floor, boards and `exchange.css`, the odds and positions stores and their helpers in `data/` (the Lattice's boards and
the Desk's Systems read them through the old `desk/exchange/*.ts`, which re-export them), and its odds lines for Skippy
in `skippy.ts`. The Relay followed (step 9): the Thread and its queue, the email and texts sections and the compose card in
`web/`, with their sheets; the email and texts stores, the Thread's logic, the compose store and Skippy's call tools in
`data/`, with their tests (moved unchanged; the Desk's Today, Systems and pulses, the Boiler Room's controls and the
Lattice's Relay read them through the old `desk/email/*` and `desk/texts/*`, which re-export them). The Foundry followed (step 10): `web/FoundryPage.tsx` with its factory hall (`web/hall/`, #1372), its panels, `foundry.css` and its test, and the
forge and progress helpers with their tests in `data/` (moved unchanged; nothing else imported them, so no re-exports; the
Foundry's store, graph and crew runs stay in `apps/world/src` because the Desk, Today and Systems share them). The Archive
followed (step 11): `web/` holds the page, the Chronicle with its hours, tide and weave folios, Today in Ilyr's `DayStory`, the
ship weeks folio and `archive.css`; `data/` holds the thread maths with its test (moved unchanged; `desk/DayStory.tsx`
re-exports for Today, and `chronicle.css` stays in the Desk because the Desk's other pages share it). Today followed
(step 12): `web/` holds the page and its acts, docket (`TodayNow`), rail, weave and more folios, the icons and `today.css`;
`data/` holds the schedule maths with its test (moved unchanged; `desk/Today.tsx`, `TodayNow.tsx`, `TodayRail.tsx`,
`todayIcons.tsx` and `todaySchedule.ts` re-export for the Desk shell, the Rotunda, the Boiler Room's settings, the to-do
bits and the council). The Boiler Room followed (step 13): `web/` holds the Map, Controls, Security and Compliance pages
(`Systems*`, `ControlsPage`, `SecurityPage`, `CompliancePage`) with their panels, parts and stylesheets; `data/` holds the pipes, rack, pressure,
wind, schematic, connections, controls and pages logic, the security model, keys, checks and feed, and `evals.json`, with
their tests (moved unchanged apart from import paths and the two path constants that read `docs/` and write `evals.json`;
security, compliance and connections behave exactly as before; `desk/SystemsNav.tsx` re-exports for two Desk tests). The
Annex followed: `web/` holds the page, Election night (`ElectionNight.tsx`) and their sheets; `data/` holds the pop-up store
(`annex.ts`) and the election feed and model, with its test (moved unchanged apart from import paths; the Desk's council
pulses read the pop-up store from `rooms/annex/data/annex.ts` directly, so no re-export). Every room now lives in its folder.

Frontier (#1381) sits beside the Haven at `/frontier`: the whole world as the Lattice draws a city, with his places,
quests, trips and memories in it. `web/engine/` is the map: `world.js` (the camera, the ground and the names, on
MapLibre with OpenFreeMap's tiles), `city.js` (three.js: buildings, streets, water and nanites round where he looks),
`builder.js` and `paths.js` (two workers: a square's shapes, and a drive's route), `flow.js` (live traffic: only slow
streets, through `/api/frontier-traffic`; when it can't answer, nothing says "live"). `web/places.ts` is what his items mean
and how his calendar and to-dos become quests. His places come only from him: the survey (`web/survey.tsx`, questions in
`web/intake.ts`) opens on the map once, and nothing found in his email or calendar is offered as a place of his; it
becomes a moment or a trip in the journal (`web/journal.tsx`), with his words and photos. A to-do is a quest only when it
is out in the world. A quest's route goes to his phone (`/api/frontier-phone`) or its camera (`web/qr.ts`). His photo library
comes in as dates and places only (`scripts/photo-dates.py`, then `web/album.ts` groups them and `web/album.tsx` asks keep or skip).
`web/outside.ts` is every request that isn't a map square. The light version draws less here, but the lights keep moving
(`asksStill()`, not `prefers-reduced-motion`, which the light version sets for every page). His items live with Home's (`api/_home`), and the Desk hands them over in
`apps/desk/src/frontier/feed.ts`. Map credits stay on screen. Rules from Nikita: black and gold like the first network
view, nothing invented, and his home only in the private store. Once a day it writes what was in his calendar and is over into the journal (`web/past.ts`: only outings with a hall of their own); Skippy writes a memory he tells (`frontier_remember`).

Home (#1360) came later and is the Desk's first page, at `/` and `/home`; the Senate moved to `/senate`. `web/HomePage.tsx`
is the day as one current of light with his to-dos under it (`web/current/`, below), then the panels. `web/layout.ts` decides which panels stand there: by the hour, by what he uses at that hour and what he
puts off (counts only, halved every three weeks), by what he pinned, or exactly as he arranged them. A snoozed panel comes
back by itself. Its items live in one private file through `/api/home`, merged item by item so two devices agree; to-dos
stay in the Desk's own list and lists stay the Haven's (`web/lists.ts`), never copied. What it shows of other rooms (food,
gym, plants, lights, mail) the Desk gathers for it in `apps/desk/src/home/`, since a room never imports another.

The current (picked by Nikita on 2026-12-30, after he turned down the Tide and the wall) is his day from left to right:
fine gold threads, loose where he is free and drawn tight where something is booked, dimmed behind now. `shape.ts` turns the plans into
that shape and finds each name a place where it covers nothing (what must stay clear marks itself `data-keep`);
`day.ts` says what the headline is; both are pure and tested alone. `stream.ts` draws the light: it lays the threads down once into a floating-point picture
and from then on only bends and lights that picture (slow swells travel along it, small where something is booked or marked, so
a pull still reads as his), so a slow Mac can keep it moving; a machine that draws in software
gets fewer threads that stand still. A tenth or so of the threads run far out as a faint veil, and nanites wind along it
in a few strands (never scattered). A mark pulls the line up or down at its hour, live, with `liftAt` as the one
curve for the light and the words. A browser without WebGL2 gets a plain line. `Stage.tsx` puts words, now and the
carried to-do on it, for a computer and (as `near`) for a phone, where `phone.tsx` follows with the to-dos and the quick
views. What the top already shows (`ON_TOP`) is left out of the panels below it. Its look: no boxes, no pictures of
things, one gold, Geist, near-black. There is no left rail: Home's pages are in the Desk's top bar.

The check-in (#1394, `web/pull/`) is that line: level until he pulls it, up at something that gave him energy, down at
something that took it, with a word if he likes. `pull.ts` (pure) says what can be pulled (what has begun today, and now)
and how far, `liftAt` in `current/shape.ts` how the line bends, `usePull.ts` keeps it, `Pull.tsx` is the hand on it. A mark is one entry in field `m` of that day's
item (`api/_home/marks.ts`), merged mark by mark. Skippy makes the same marks from what he says and reads them back
(`tools.ts`, `api/_home/feel.ts`). It never asks, reminds, scores or reorders anything, and marks stay behind the passkey.

The calendar (#1395, `/home/calendar`) reads and changes his Google Calendar: `web/google.ts` keeps what was read and lays
his changes over it until Google answers, `web/EventCard.tsx` is the card and its form, `api/_haven/google/calendarPage.ts`
the server's side. A plan he adds goes to Google when it is connected, so his phone and Skippy have it; a time he gives a
to-do stays on the Desk (to-dos never go on the calendar). An entry with other people on it is never changed from here
and nobody is ever written to. The drives Skippy blocked move with their entry at the length they had, never a new guess.
A removal reaches Google only once its Undo is past.

Step 14 removed the one-line re-exports the moves left in `apps/world/src/desk` (the engine's old paths from step 2 and
the rooms' from steps 5 to 13): every importer, in the Desk, the Lattice, the rooms and the tests, now imports the file
where it lives, in `rooms/<id>/` or `@ceo/engine`. `desk/pings.ts` stays, since it hands the engine the Desk's router.
The stubs had hidden the reads one room makes of another (the Boiler Room's Map and Controls reading the other rooms'
stores, Today reading the Relay's email and the Archive's `DayStory`, the Exchange's asides reading the Green's league);
they are listed in `KNOWN_CROSSINGS` (below, "Lint") until each room plugs in through the Desk instead.

### The Desk's package

The Desk becomes a workspace package, `@ceo/desk` in `apps/desk` (decided on #617, 2026-11-05), in three steps: the
empty package and its lint boundary, then the move of `apps/world/src/desk` into `apps/desk/src`, then the swap of
`apps/world/src/main.tsx` to mount it from there. It keeps the site's one build and one deploy: `@ceo/world`'s Vite
build bundles it like `@ceo/engine`, `boot-check` opens that one `dist`, and Deploy to Azure ships the same artifact,
with no new Azure resources. The Desk may import `@ceo/engine`, the rooms, the other packages and `api/`; it reaches
into another app only for the files it shares with the Lattice, listed in `WORLD_SHARED` (below, "Lint").

The move (step two of three) took every file of `apps/world/src/desk` to the same place under `apps/desk/src` with
`git mv`, and a codemod rewrote each relative path that crossed the move (imports, `import.meta.glob` patterns and
test fixture paths), in the Desk, the rooms, the Lattice and the tests; nothing else in them changed. The files the
Desk shares with the Lattice stay in `apps/world/src`, read by their relative paths and listed in `WORLD_SHARED`:
`route.ts`, `systems.ts`, `foundry.ts`, `chronicle.ts`, `worldClock.ts`, `boot.ts`, `latticeWarm.ts`, `modelUrl.ts` and
`agents/bodies/recolor.ts`. They don't move yet because each is a change of shape, not a move: `route.ts` lazy-loads the
Lattice's `App.tsx`, `foundry.ts` reads the Desk's `crewRuns.ts` and `jobs.ts` (a package between them would import
the Desk back), and `recolor.ts` is three.js. Each can go to a package of its own once that is turned round, and the
list shrinks. The build's Lattice prefetch (`apps/world/vite.config.ts`) now finds the Lattice by
`apps/world/src/App.tsx` and fails the build if it can't, and the flow kit's browser harness
(`desk/flow/harness.html`) is served by the dev server from its file path (`/@fs/…`, `tests/e2e/flow.spec.ts`).

The swap (step three) made it a package from both sides: `apps/world/src/main.tsx` mounts `{ Desk }` from `@ceo/desk`
(its entry, `apps/desk/src/index.ts`), `@ceo/world` depends on `@ceo/desk`, and every other reader outside the package
(the Lattice's Foundry store, map and room feed, the rooms, an `api/` test) imports `@ceo/desk/<file>` instead of a
relative path into `apps/desk`; lint holds that (below). The Lattice stays lazy and the first load is unchanged.

### The manifest

`defineRoom()` from `@ceo/engine/manifest` parses it on load:

| Field | What it is |
| --- | --- |
| `id`, `name`, `path`, `navKey` | The room's id, its label in the Desk's bar, its address, and the number key that opens it (1 to 9, then 0; a page past the tenth, like the Foundry, has none). |
| `accent` | The colour token from `desk.css`, e.g. `--room-green`. |
| `submind`, `live` | Its lead (a `SUBMINDS` id, `skippy` for Today, or a `DESK_SUBMINDS` id for a Desk-only room such as the Annex, #618) and whether its agents are real work, not the demo. |
| `auth` | Each of its endpoints (an `azure/src/index.ts` name) and the ways in: `public`, `site`, `passkey`, `token`. |
| `keys`, `usesClaude` | The secret settings only it reads, and whether any endpoint calls Claude. |
| `threat` | Its THREAT-MODEL.md ids (`TB1`, `R5`). |
| `budgetKb` | Its lazy-loaded JS budget, in raw KB. |
| `name`, `page` (from `nav.ts`) | `page` is the lazy page loader, resolving to `{ default: Page }`; the Desk renders and prefetches it and hands it `{ data, now, connected, awaySince }`. Every room but Today has one (Today is in the first load). |
| `sections` (from `nav.ts`) | Optional: the room's sub-menu, `{ id, label, path, hint }[]` (`@ceo/engine/web/sections.ts`). The first is the room's front page at its own path, the rest at `<path>/<id>`, each linkable and reloadable (the contract test holds the addresses). The Desk names the tab from them (`Controls · Boiler Room · C.E.O.`) and the page draws them with `<RoomSections>` (`@ceo/engine/web/RoomSections.tsx`) in its own look. The Desk's bar gives each room with sections a drop-down of them (#871, `desk/DeskNav.tsx`): opened by pointing with a mouse, or by the caret beside the room's name (a tap, Enter, or the down arrow); Vercel's `vercel.json` lists each address, and Azure's navigation fallback already serves them. The Boiler Room was the first; the Haven's are the house and its Kitchen, Hall, Pets and Gym (`rooms/haven/sections.ts`). |
| `purpose` | `goal` (one sentence, at most 200 characters), `agents` (its real integrations: `{ name, use }`, named as THREAT-MODEL.md names them) and `measure`. |
| `tools` | Optional (#646): the room's tools for Skippy, data only, from `rooms/<id>/tools.ts` (`RoomTool[]`, `@ceo/engine/tools`). Names are unique across rooms and each has a server executor in `api/_skippy/agent/tools.ts`; anything that sends, spends or deletes needs Nikita's tap (a contract test holds both). |
| `lore` | `submind`, `agents`, `house`, `section` (a heading in `lore/syntherion.md`) and `lines` (the flavour pool: a `ROOM_QUIPS` room, or `skippy`). |

### Purpose

Each room says, in one plain sentence, how it moves Nikita's AI and agent-integration goals (Nikita, 2026-11-03). The
goal is about the agents and what they do for Nikita, not about the room's look. `agents` lists only real services
the room's agents use today, so a room that isn't live lists none. `measure` names the count from its feed that shows
it working.

### Lore

A room's lore is a hook into the world's lore, never a copy of it. The text lives where CLAUDE.md's lore rule puts it
(`lore/syntherion.md`, the dossiers in `packages/simulator/src/lore.ts`, bios and relationships in `cast.ts`, lines
in `quips.ts`), and a room reaches it only through `@ceo/engine/lore`.

**Lore stays subtle.** Function comes first. A room page shows at most one flavour line, through the engine's
`<LoreLine>`, under the functional content: never above the fold on a phone, never in an empty room, and never with
room data in it.

## Lint

`scripts/eslint-rooms.mjs`, wired in `eslint.config.mjs`:

- **Errors** in `rooms/**` and `packages/engine/**`: no room imports another room; the engine imports no rooms (the
  contract test is the one exception, to load the manifests); room web code reaches lore only through
  `@ceo/engine/lore`; no `process.env` in `rooms/*/api`. The one allowance is `KNOWN_CROSSINGS`: the reads one room
  still makes of another, listed file by file (19 at step 14, in the Boiler Room, Today and the Exchange). The list
  only shrinks: `scripts/eslint-rooms.test.mjs` fails on an entry whose import is gone, and a new crossing is an error.
- **Errors** in `apps/desk/src/**` (`apps/world/src/desk/**` before the move): a shared kit (flow, skippy, confluence, hologram, hero) importing a room.
  This was a warning while the rooms moved out (15 at step 1, 18 by step 3, 0 by step 13) and became an error at
  step 14, once every room had left the Desk.
- **Errors** in `apps/desk/**` (the Desk's package): an import that lands in another app (`apps/world`, `apps/hub`),
  or goes through `@ceo/world`, unless it is a file in `WORLD_SHARED`: the files the Desk shares with the Lattice,
  which stay in `apps/world/src` until each moves into a package. Like `KNOWN_CROSSINGS` the list only shrinks:
  `scripts/eslint-rooms.test.mjs` fails on an entry no Desk file imports, and checks the rule on a few imports.
- **Errors** everywhere outside `apps/desk`: a relative path into `apps/desk`. The Desk is reached through `@ceo/desk`
  (its entry, which exports `Desk`) or `@ceo/desk/<file>`.

## The light version

On a machine that can't keep up, every page has a lighter version (Nikita, 2026-12-23, on a 2019 MacBook Pro: "removes
some of the heavy animations that focus mostly on functionality"). `packages/engine/src/web/lite.ts` decides it: by itself
on an Intel Mac, or on a Mac or iPhone where a page has struggled; never by itself on Windows, whose show stays whole;
and by choice in Boiler Room > Controls > Settings, or `?lite=on|off|auto` in any address. What a room does for it:

- Honour `prefers-reduced-motion`, in CSS and with `matchMedia`. It reads true in the light version, so that is most of it.
- Size every canvas with `sceneDpr` or `canvasDpr` (`phone.ts`), never `devicePixelRatio` itself.
- In a scene's animation frame, wait `liteStep()` between two frames (0 as usual). A still scene that draws 60 times a
  second costs as much as a moving one.
- Don't lean on `backdrop-filter` to make words readable: the light version drops it.
- Slowing a scene down was not enough on the real Mac: the Senate and the Boiler Room stayed slow (2026-12-23). A scene
  that is only a backdrop is a picture of itself there, and its three.js is never loaded: `apps/world/public/desk/senate-still.webp`
  with `STILL_SEATS` (Rotunda.tsx), and `boiler-still.webp` with `STILL_AT` (B3.tsx). Buttons, names and numbers stay live
  over it, placed as a share of the picture. When the scene changes, take the picture again with `?lite=off` and reduced
  motion, in a frame with nobody speaking and no two seats overlapping, and read the seats' places in that same frame.
  Real state never goes in the picture: take it all at rest, and light it in CSS. The phone keeps its own live chamber.
- An SVG that animates itself (`<animate>`, `<animateMotion>`), even as a CSS background, never stops on its own and shows in
  no animation list: the Ask Skippy orb kept every page repainting 60 times a second. Give it a still under
  `prefers-reduced-motion`. `tests/e2e/lite.spec.ts` counts the frames a page at rest draws; it should be almost none.

### The first open after an update

A shader program is built before its first use, and a scene drawn with one that isn't built holds the whole page. Measured
on Nikita's PC (RTX 3090, Chrome, 2026-12-30): a plain one takes about 6 ms, one of 150 lines with loops and noise 3 to 4
seconds in Windows' own compiler, several at once about three times faster than in turn, and 5 ms after a reload.

- Every 3D scene goes through `@ceo/engine/web/readyFirst.ts`: it builds them off to the side and leaves out what isn't
  ready. Wait for `first(cam)` before the first frame, and draw again when `more` is called. `compileAsync` alone doesn't
  help once a time limit draws anyway.
- A scene drawn through a composer needs other programs than one drawn straight to the screen: pass the frame,
  `first(cam, 4000, () => composer.render(0))`, and hold the bloom back with `glow`. An environment map comes from `bake`.
- Keep every light in the scene and dim it to 0. A light that comes or goes gives every lit material a new program.
- Few loops and little noise in a shader; bake noise into a texture.
- "This machine is too slow" must not count the frames while `busy`: the Annex gave up its glow for that and then built
  everything again.
- Software graphics has no `KHR_parallel_shader_compile`, so the tests never show the wait. `scripts/slow-driver.mjs`
  imitates it: it lists each program the page stood still for, and why.

Shaders are only half of it: a page's own building holds the page just as long. The Senate froze for 1.9 s on every open
on Nikita's PC, cached shaders and all, laying its web of 25,000 neurons in one go (2026-12-30). A build over about 50 ms
is laid in slices that give the page back (`yieldNow`, `breathe` in `rotunda/neural.ts`), neighbours are found in a grid
keyed by number, never by a text key, and big textures go up one at a time (`renderer.initTexture`).

### Safari speckles canvas textures

Safari protects against fingerprinting by adding coloured noise to what a page reads back from a canvas, and a WebGL
texture made from a canvas counts: the Haven's wood floor was sprinkled with green, pink and blue on an iPhone and clean
in Chrome (2026-12-23). A finely grained texture there comes from a picture file (`finishReady` and `SHEETS` in
`rooms/haven/web/finish.ts`, drawn by `scripts/haven-surfaces.mjs`); an `<img>` is never touched. Smooth see-through
glows show it worst: a light's pool on the floor, made from a gradient, kept the dots after the wood itself was clean. Make
those from numbers (`softSheet`, `softDisc` in the same file), never from a canvas. To look for one, upload the page's
canvases with random colours one size at a time (wrap `texSubImage2D`) and see which matches the dots. The city's roofs,
brick and panels come as files too (`CITY` in `surroundings.ts`, listed in `CITY_SHEETS`).

### A pinch on a 3D scene

`touch-action: none` on the canvas is not enough: a finger on a label or button over it zooms the whole page, and the canvas
then refuses the pinch back out. Use `holdPageZoom` (`rooms/haven/web/pageZoom.ts`) on the scene's whole box.

## The sky

Every page has one sky (#1386, Nikita, 2026-12-24): the weather, the hour and the sun **where he is now**
(the Haven: his home), from
`@ceo/engine/web/home/outside.ts`. A page that paints a sky, a window or a time of day reads it there and nowhere else.

- `useOutside()` in a component, `outsideNow()` in a draw loop, `onOutside(f)` outside React. One request for the whole
  Desk every ten minutes, whoever asks.
- `look` is what to paint: `cloud`, `rain`, `snow`, `fog`, `lying`, `sun` and `gloom` from 0 to 1, `storm` true or false.
  `kind` says it in a word. `skyTones()` gives the colours overhead, at the horizon and of the cloud, 0 to 255.
- A storm is rain, dark cloud (`gloom`) and `flashAt(Date.now() / 1000)`, one soft far flash now and then, on every page
  at the same moment. Never a strobe, and none with reduced motion.
- `sunAt()` and `moonAt()` (`daylight.ts`) follow him. A scene lit once, as it is built, takes `place` as its React `key`.
- **The Haven is the exception** (Nikita, 2026-12-24: "The Haven should only reflect the current weather in Denver, specifically
  my home"): every page under `/haven`, with the bar and the backdrop over it, reads `useHomeSky()`, and its hour is
  `HOME.zone`. Its scenes pass `DENVER` to `sunAt()` and `moonAt()`.
- What belongs to a place keeps that place: plant care, the home's climate, a trip's own forecast, a far spot on Frontier.
- A page with no window shows it in the Desk's bar (`SkyNote`).
- His place is private: passkey session only, a town and never a street, only the latest. Never log it, never write it in
  an issue or in code.

## Class names

A room's styles stay loaded after he leaves it, so every room keeps its class names to itself: a prefix of its own
(`fr-` is Frontier's), its page's root element too, or everything inside its `[data-room="…"]`.
`apps/desk/src/roomCss.test.ts` fails when a rule in one room can reach another room's page.
