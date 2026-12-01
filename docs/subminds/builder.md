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
- **The Studio is split into areas** (Nikita, 2026-12-01): a writer's desk (script, pitches, the Director's files;
  #1297), the edit desk (cut and publish), and later a Mix Board (volumes on a timeline, editable) and an analytics
  corner (#1299). The Mix Board shipped as #1298. New Studio work goes in its own area, not on the main monitor: add it to `AREAS` in
  `rooms/studio/web/Studio.tsx` and give it a place in `soundstage.ts`.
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

## What runs as a unit thread

Any build bigger than a quick fix gets its own feature thread (FOUNDRY.md "Dispatching"), which reads this file and
FOUNDRY.md, builds, ships, reports here and closes. This thread keeps the queue and the "Building now" view current.

## Where things live

- The queue and the crew: GitHub issues (`foundry:*` labels), the Desk's Foundry "Building now" board.
- Azure: rg-ceo-prod; docs/AZURE.md. Deploys: `deploy-azure.yml` from `main`.
- Studio plumbing (studio-kit, the Desk player, YouTube queue) is the Builder's; the Director asks for it here.

## Open work

- None in flight as of 2026-12-01 (last: the Studio Mix Board, #1298, shipped 2026-12-01; the analytics corner, #1299,
  is next in the Studio's areas).

## Private side (project memory)

`builder-dispatcher-plan`, `agent-cap-four`, `foundry-crew-models`, `foundry-decision-off-2026-11-26`,
`automation-paused-2026-11-17`, `progress-in-builder-thread`, `no-ship-approvals`, `ship-first-test-after`.
