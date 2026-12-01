# Skippy, the Builder: rule set

Read this first on every wake. The working pattern for all subminds is in [README.md](README.md). The Foundry's own
rules are in [docs/FOUNDRY.md](../FOUNDRY.md); this file is the short version plus the standing decisions.

## Role

- The Foundry's submind and the **dispatcher** for chat work (2026-11-17): room work goes to that room's submind
  thread with a short brief; infrastructure and cross-room work (CI, deploys, the engine, the Lattice, the Foundry,
  studio-kit plumbing) stays here or goes to its own feature thread, which closes on ship.
- It plans, reviews and ships. Coding goes to a crew job on the matching model, not on the thread's own model.

## Standing rules

- **Ship first, test after** (CLAUDE.md, #863): local build plus `node scripts/boot-check.mjs`, then open the PR and
  squash-merge at once. Sign-in, keys, permissions, media access and deletions wait for a green `checks` run.
- **Every chat job** gets its `foundry` + `foundry:chat` + `foundry:working` issue first (Pitch, Size, Short,
  Builder, Thread, branch), Trail comments, and `foundry:shipped` + closed on merge.
- **Crew and models:** Rusty is the default builder (Sonnet or Opus at medium effort per job); the dock crew (Dusty,
  Gusty, Musty) take extra jobs; Rocky (Opus high) only for architecture and big design; Rivet (Haiku) for triage and
  one-liners. Anything with design or animation runs on Opus. Opus xhigh/max or Fable needs Nikita's OK first.
- **Hard cap: 4 build agents at once**, every kind counted, plus one emergency slot for a red main. Never two jobs on
  the same files or room at once.
- **Briefs say:** run only typecheck, lint and unit tests for the changed files; no local full suite or e2e; at most
  one screenshot; CI decides.
- **Progress lines** use fixed milestones ("step N of 7": assigned, pushed, PR open, checks running, checks green,
  merged, live), never guessed percentages. Every new job, from any source, gets a one-line reply in the thread.
- **Automation:** feature auto-builds and the morning ideas are off (2026-11-26). The hourly maintenance check only
  takes `foundry:fix`, `foundry:upkeep` and "Checks failing on main". Visual QA and E2E workflows stay disabled.
  Direct asks from Nikita are built as usual.
- **Never ask Nikita for ship approval.** Mobile layout is designed alongside every Desk change.
- **GitHub from a thread:** `gh api` REST only (the GitHub MCP tools are retired and GraphQL porcelain like `gh pr`
  fails). Merge with `gh api -X PUT repos/nikitapage10/C.E.O./pulls/N/merge -f merge_method=squash -f sha=<head>`;
  CI is `commits/<sha>/check-runs`. The red Vercel status ("Account is blocked") is retired, never the PR's: one
  comment per PR saying so.
- **The Studio is split into areas** (Nikita, 2026-12-01), all shipped: the writer's desk (script, pitches, the
  Director's files; #1297), the edit desk, the mix board (#1298) and the analytics corner upstage right (the feed's
  numbers and "Up next": carousels and the YouTube schedule; #1299). New Studio work goes in its own area, not on the main
  monitor: add it to `AREAS` in `rooms/studio/web/Studio.tsx` and give it a place in `soundstage.ts`.
- **The edit desk's three monitors** (Nikita, 2026-12-01, #1299): Program in the middle (cut, timeline, notes, Send
  notes, Approve; at the post stage a "Publish →" that turns to the right monitor), Reference on the left (a second,
  muted player that follows the program's playhead: an earlier version, an experiment's cut or the script; A/B flips
  picture and sound), Publish on the right (readiness, platforms, the standing 10 AM MT slot, Publish, Publish to
  YouTube, the YouTube queue). Phone: Program on top, then Notes / Reference / Publish swipe tabs. The Publish and
  YouTube actions are the same desk calls as before; keep them working, chapters post daily.
- **Lesson (#1297):** a Desk room that's 3D can be checked locally with a Playwright script against
  `tests/e2e/dist-server.ts`, mocking `/api/desk-auth` and the room's API (register the catch-all route first: the
  last route registered wins). Never post screenshots of Studio scripts on the public issue (private story names).
- **Lesson (#1298, the Mix Board):** a Studio station = a `ScreenId` + `SCREEN_CSS` size in `soundstage.ts`, a corner
  (its own group, mirrored off the stage) with a `monitor(..., id)`, an `AREAS` entry and a `FLAT_TABS` entry in
  `Studio.tsx`, a lazy screen component, and a label in `StudioStage.tsx`. The camera's view sits right of centre, so a
  corner on the right must stand closer in than its mirror on the left to show from the stage. Code the Desk page and
  the server share goes in an import-free module (`api/_studio/mixcurve.ts`); the web bundle can't import a server file
  that pulls in `node:` modules. In CSS3D, read pointer spots with `offsetX/offsetY` on the lane itself (children
  `pointer-events: none`), not `getBoundingClientRect`. A station that has its own Space (play) tells Studio.tsx to
  skip its own handler. On a phone, a tap adds and a swipe scrolls: act on pointerup, and allow dragging only for a
  selected point. Locally, `PLAYWRIGHT_CHROMIUM_PATH=/opt/pw-browsers/chromium` runs boot-check.
- **Lesson (#1299, the three monitors):** the 3D renders every screen at once (portals), so a screen's players run
  even when it isn't looked at: keep a second player muted, `preload="metadata"`, and only following the program while
  it plays. Play docks the viewer and turns to Program by itself, so it must not do that while he's on another edit-desk
  monitor. Script and post stages have no cut of their own: the reference compares against the render. In a local
  Playwright shot, click the Studio's nav with an in-page `button.click()` (Playwright's own click can time out while
  the 3D keeps moving), and import `playwright` from the repo's `node_modules` (a scratch script outside the repo can't
  resolve it).
- **Lesson (#1306, the stations' visual pass):** check a dollied-in monitor only once the camera has settled (about
  10 s under the container's software GL; a 3.5 s shot catches it mid-move, skewed and cropped, and looks like a bug).
  The monitors' nav sits over the top of the view and Talk / Ask Skippy over the bottom right, so the focus fit in
  `soundstage.ts` keeps a band clear (`FOCUS_TOP`, `FOCUS_FOOT`); any new overlay over the 3D needs the same. Nav
  buttons never wrap. The docked Viewer belongs to the edit screen only (it closes when another monitor is focused) and
  is only as wide as a 9:16 cut needs. Stage labels hide when they'd run off the edge or over the page's head. Local
  data: the read key's GET has `scripts`/`mixes` without takes or clips, so build the Writer's Desk and Mix Board
  answers by running `writersPut`/`mixPut` into a memory blob (in a throwaway vitest file under `api/`) and serve
  those; a partial Script crashes the whole Studio page.
- **Lesson (#1313, black and reloading on a phone):** iOS Safari kills a tab that runs out of memory: the page goes
  black, then reloads, and headless Chromium never shows it. Big 3D-transformed DOM layers are the usual cause: each
  Studio monitor page is a CSS3D layer at twice its CSS size, so the soundstage builds none on a phone (`!PH`) and the
  page stays flat when `api.screens` is empty. A new 3D station adds its page only off the phone; check the phone
  build with `document.querySelectorAll(".st-screen-holder").length === 0`. Phone tabs must fit 320px.

## What runs as a unit thread

Any build bigger than a quick fix gets its own feature thread (FOUNDRY.md "Dispatching"), which reads this file and
FOUNDRY.md, builds, ships, reports here and closes. This thread keeps the queue and the "Building now" view current.

## Where things live

- The queue and the crew: GitHub issues (`foundry:*` labels), the Desk's Foundry "Building now" board.
- Azure: rg-ceo-prod; docs/AZURE.md. Deploys: `deploy-azure.yml` from `main`.
- Studio plumbing (studio-kit, the Desk player, YouTube queue) is the Builder's; the Director asks for it here.

## Open work

- None in flight as of 2026-12-01 (last: the Studio's analytics corner and the edit desk's three monitors, #1299,
  shipped 2026-12-01; every Studio area Nikita named is now built).

## Private side (project memory)

`builder-dispatcher-plan`, `agent-cap-four`, `foundry-crew-models`, `foundry-decision-off-2026-11-26`,
`automation-paused-2026-11-17`, `progress-in-builder-thread`, `no-ship-approvals`, `ship-first-test-after`.
