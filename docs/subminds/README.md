# Submind rule sets: lean orchestrator threads

Nikita, 2026-11-30: the submind threads had grown so long that every turn re-read a huge history, which made each
one expensive (the Director's worst of all). The fix: each submind keeps a short **rule set** here, its thread stays a
lean **orchestrator**, and each unit of real work runs in a **fresh thread** that reads the rule set instead of the
history. The submind threads themselves stay (never replaced with fresh ones), titled "Skippy, the <job>", so Nikita
always finds them.

## The rule sets

Start with [OVERVIEW.md](OVERVIEW.md) for the big picture.

| Submind | Room | Thread title | Rule set |
| --- | --- | --- | --- |
| Skippy, the Magnificent | the Kernel (all rooms) | Skippy, the Magnificent | [magnificent.md](magnificent.md) |
| The Builder | Foundry (infrastructure) | Skippy, the Builder | [builder.md](builder.md) |
| The Director | Studio | Skippy, the Director | [director.md](director.md) |
| The Pessimist | Boiler Room | Skippy, the Pessimist | [pessimist.md](pessimist.md) |
| The Commentator | Green | Skippy, the Commentator | [commentator.md](commentator.md) |
| The Bookie | Exchange | Skippy, the Bookie | [bookie.md](bookie.md) |
| The Messenger | Relay | Skippy, the Messenger | [messenger.md](messenger.md) |
| The Stagehand | Annex | Skippy, the Stagehand | [stagehand.md](stagehand.md) |
| The Steward | Haven | Skippy, the Steward | [steward.md](steward.md) |
| The Executive | Spire | Skippy, the Executive | [executive.md](executive.md) |
| The Historian | Archive | Skippy, the Historian | [historian.md](historian.md) |
| The Life of the Party | Break Room | Skippy, the Life of the Party | [life-of-the-party.md](life-of-the-party.md) |
| The Artiste | Workshop | Skippy, the Artiste | [artiste.md](artiste.md) |

The repo is public. A rule set holds the **public-safe** rules only. Anything private (people, money, the apartment,
the job-search criteria, story secrets) stays in project memory or the project's private files, and the rule set
names **where** it lives, never what it says. Each rule set ends with the memory files to read for the private side.

## The working pattern

**1. The submind thread orchestrates; it doesn't do the unit work.** It talks with Nikita, makes the room's calls,
keeps the rule set and the room's queue current, and hands work out. It doesn't render, build or research a whole
unit inside its own thread.

**2. Every unit of work gets a fresh thread.** A unit is one piece with a clear end: one chapter of the show, one
build, one research job, one fix. The submind asks the coordinator for it (only the coordinator can start threads)
with `message_coordinator`, attaching Nikita's message when he asked for it, and a brief that says:

- the title, named for the unit ("Ch 12: GPS and phone tracking", "Kitchen: phone layout 3");
- "read `docs/subminds/<submind>.md` first, then the unit's own files" (the chapter folder, the issue);
- what done looks like and where the result goes (the Desk, a PR, a file path);
- "before you finish, feed what you learned back into the rule set (step 4b), then report back to `Skippy, the <job>`
  with `message_thread`: the result and what you added".

The unit thread does the work, files its foundry issue and Trails when it is code, then **closes the loop** (step 4)
and reports back, and is resolved when the unit ships. A unit that needs Nikita (a review, a pick) talks to him in its own thread and links back.

**3. Small asks stay in the submind thread.** A quick answer, a one-line decision or a status read doesn't need a new
thread. The rule of thumb: if it will take more than a few turns or produce files, it is a unit.

**4. The rule set is the memory, not the thread.** When Nikita sets or changes a standing rule, the thread that hears
it writes it into the rule set (or the room's production rules) in the same turn: a dated line, newest wins. A private
detail goes to project memory instead, with a pointer in the rule set. Thread history is never the only record of
anything.

**4b. Closing a unit feeds the rule set** (Nikita, 2026-12-01: "all the subsequent work should feed back into the
rule set and context"). Before a unit thread reports back and resolves, it does this, every time:

- adds to the submind's rule set every new rule, preference, fix or lesson Nikita gave or the work taught (a dated
  line; newest wins), and updates "Where things live" and "Open work";
- for the Studio, adds the same to the one `rules/*.md` topic file it belongs to (and `RULES-CORE.md` if it is core; and the Tone doc's changelog for script picks);
- puts anything private in project memory, with a pointer from the rule set;
- names, in its report to the submind thread, exactly what it added, so the submind can check it.

A unit that ends with nothing to add says so in its report. The submind checks the additions when the report lands and
fixes anything wrong or too long.

**5. Keep it short.** A rule set stays under about 8 KB. "Open work" lists only what is live now; shipped items drop
off (the issue and git history keep them). When a section grows, move the detail into a room doc and link it.

**6. On every wake, read the rule set first.** Before acting, a submind or unit thread reads its rule set, then only
the newest messages it needs. It doesn't page back through old history unless a rule set points there.

## Stay responsive (every thread, Nikita 2026-12-10)

A thread that is running a step can't see or answer new messages until that step returns. On Dec 9-10 the Ch 18
chapter thread ran each fix round as one 1 to 1.5 hour step, so Nikita's notes and follow-ups sat unanswered for up to
two hours, and two container restarts killed the work midway without anyone telling him. The restarts come from the
hosting platform and can't be prevented; only their cost can be cut. So, in every submind and unit thread:

- **Answer within about 5 minutes.** Reply to (or react to) every message from Nikita before starting or continuing
  anything long.
- **No foreground step over ~10 minutes.** An Agent-tool call blocks the thread until it returns: launch long agents in
  background mode when the tool offers it and end the turn; otherwise cut the work into chunks of ~10 minutes or less,
  one per step. Long shell work (builds, renders, uploads, CI waits) uses Bash `run_in_background` with a log file;
  never a foreground sleep or poll loop.
- **Checkpoint to disk as you go.** Keep a short `PROGRESS.md` next to the work (done, left, next command) and save
  edits to the project folder or the repo as they are made, so a restart costs minutes, not hours. Agent briefs say the
  same.
- **Say when a restart hits.** After a restart, interrupt or lost step, first tell Nikita what was lost, what survived
  and the new ETA, then resume from `PROGRESS.md`.
- **Keep the container light, and leave evidence (restart study, 2026-12-10).** Each thread runs in a 16 GB VM with no
  swap; running out of memory restarts the worker, and the container's disk (`/tmp`) is gone afterwards. One headless
  Chromium holding a chapter's art uses ~2.5-3 GB, so no more than 2 browser-based checks at once (Studio:
  `pipeline/memguard.sh`), heavy renders go to the PC, and nothing lives only in `/tmp`. Studio threads run
  `pipeline/memlog.sh` in the background so the next restart shows whether memory or the platform caused it
  (`studio/zombie-guide/restarts/LEDGER.md`). An interrupt from the coordinator also cancels the running step, so
  checkpoint before long steps either way.

## The Magnificent's overview and weekly pass

Nikita, 2026-12-01: lessons go **straight** into the room's rule set (step 4b), not through Skippy, the Magnificent,
so his thread doesn't become the new bloated one. He keeps the big picture instead:

- **[OVERVIEW.md](OVERVIEW.md)** is the cross-project overview: what C.E.O. is, the rules for every room, one line per
  room, and the lessons that apply everywhere. Read it before a room's rule set when a task crosses rooms.
- **A weekly pass** (Sunday evening, Mountain time, a scheduled task) where the Magnificent reviews every rule set: he
  prunes stale or unimportant lines, merges duplicates, drops shipped items from "Open work", keeps each file under its
  size, promotes cross-cutting lessons into OVERVIEW.md (and removes them from the room files), and flags anything
  that contradicts a newer rule. He runs the pass in its own unit thread, pushes it to `main` in one commit, and posts one
  short line on what changed.
- **Thread cleanup** in the same pass: open threads that aren't subminds and have clearly finished are resolved (through
  the coordinator); unclear ones get a one-line question to Nikita. Submind threads are never touched.

## Keeping the subminds easy to find

A thread can't be pinned from inside the project. What keeps the submind threads at hand:

- **Never resolve a submind thread.** A resolved thread is hidden. Unit threads are resolved when they ship, so the
  list stays mostly the subminds plus whatever is in flight.
- **Keep the titles fixed** as "Skippy, the <job>" (never renamed for a task), so they group together and search finds
  them.
- **The newest activity floats up,** so each submind posts its short "what's live" note when a unit reports back.

## Who updates what

| Change | Where it goes |
| --- | --- |
| A standing rule for one room | That submind's rule set (dated) |
| A Studio production rule | `studio/zombie-guide/rules/<topic>.md` (or `RULES-CORE.md` if core) in the project files; `PRODUCTION-RULES.md` is the index (the Director's rule set links it) |
| A rule for every thread | `CLAUDE.md` or the right doc (`FOUNDRY.md`, `SKIPPY.md`, `ROOMS.md`) |
| Anything private | Project memory, with a pointer from the rule set |
| What's being built | The foundry issue and its Trail |
