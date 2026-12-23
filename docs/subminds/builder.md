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
- **Automation:** feature auto-builds and the morning ideas are off (2026-11-26). The hourly maintenance check is
  not running either (it was not recreated when work resumed on 2026-12-08); when Nikita turns it back on it only
  takes `foundry:fix`, `foundry:upkeep` and "Checks failing on main". Visual QA and E2E workflows stay disabled.
  Direct asks from Nikita are built as usual.
- **Never ask Nikita for ship approval.** Mobile layout is designed alongside every Desk change.
- **GitHub from a thread:** `gh api` REST only (the GitHub MCP tools are retired and GraphQL porcelain like `gh pr`
  fails). Merge with `gh api -X PUT repos/nikitapage10/C.E.O./pulls/N/merge -f merge_method=squash -f sha=<head>`;
  CI is `commits/<sha>/check-runs`. The red Vercel status ("Account is blocked") is retired, never the PR's: one
  comment per PR saying so.
- **Studio Desk builds** (the stations, the edit desk's three monitors, the phone layout; #1297-#1313): read [docs/STUDIO-DESK.md](../STUDIO-DESK.md) first. New Studio work goes in its own area, never on the main monitor; the Publish and YouTube actions must keep working, chapters post daily.

## What runs as a unit thread

Any build bigger than a quick fix gets its own feature thread (FOUNDRY.md "Dispatching"), which reads this file and
FOUNDRY.md, builds, ships, reports here and closes. This thread keeps the queue and the "Building now" view current.

## Where things live

- The queue and the crew: GitHub issues (`foundry:*` labels), and the Desk's Foundry page, a 3D factory hall (#1372,
  docs/FOUNDRY.md "The factory hall"). Its scene is `rooms/foundry/web/hall/`, its rules for where a job stands
  `rooms/foundry/data/hall.ts`. What Nikita wants of it: one deep 3D scene, nothing piled above it, real jobs only, never
  flat. He turned down the Deep Furnace, a "Building now" list on top, and a flat line (2026-12-23).
- Check 3D pages in WebKit as well as Chromium: the hall was black on Safari's engine while Chromium drew it fine
  (2026-12-23). How: `/mnt/project-files/phone-quick/audit/README.md`.
- A thread shows on the belt only when it sends its checklist (`scripts/foundry-line.mjs`, CLAUDE.md). Never read an old
  checklist or a `foundry:working` label as proof of work: on 2026-12-23 the page said "building" for hours after things
  had shipped. The hall now goes by what is on `main` and by silence (docs/FOUNDRY.md, "The belt corrects itself").
- Azure: rg-ceo-prod; docs/AZURE.md. Deploys: `deploy-azure.yml` from `main`.
- Studio plumbing (studio-kit, the Desk player, YouTube queue) is the Builder's; the Director asks for it here.

## Open work

- Foundry factory hall (#1372) live 2026-12-23, awaiting Nikita's word. Last shipped: Boiler Room 2.0 (#1341), the ink kit on every Desk page (#1343) and
  the Senate neural redesign, all 2026-12-11.

## Private side (project memory)

`builder-dispatcher-plan`, `agent-cap-four`, `foundry-crew-models`, `foundry-decision-off-2026-11-26`,
`automation-paused-2026-11-17`, `progress-in-builder-thread`, `no-ship-approvals`, `ship-first-test-after`.
