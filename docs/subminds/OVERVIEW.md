# C.E.O. at a glance: the cross-project overview

The highest-level context across every submind, kept by Skippy, the Magnificent. Read it before a room's rule set
when a task crosses rooms. Keep it under about 6 KB: one line per room, only rules that apply everywhere. Private
details stay in project memory (the repo is public). Last pass: 2026-12-21.

## What C.E.O. is

Nikita's personal operating system: the **Desk** (the private, passkey-locked app at ceo.nikita.page on Azure, where
the real work and data live) and the **Lattice** (the public 3D world where the Syntherion, Skippy's subminds and the
crew, act out that work). Skippy, the Magnificent runs it from the Kernel; each room has a Skippy submind as its lead.

## Rules for every room

- **Real data only.** A live room shows only real data and runs no demo; a room without a real source says so.
- **Keys only in Azure Key Vault.** Never in chat, files, the repo or the cloud environment.
- **Nothing private in public:** no personal data, money, message contents, contacts, keys, the apartment or the
  job-search criteria in the repo, issues, the Lattice or lore.
- **Nikita taps for anything that sends, orders, pays or publishes his name** (the Studio's automatic posting is the
  one standing exception he set).
- **Ship first, test after** (CLAUDE.md); sign-in, keys, permissions and deletions wait for green checks. Every chat
  build has its foundry:chat issue and Trail. Never ask Nikita for ship approval.
- **Mobile:** every Desk feature is designed for the phone too.
- **Spend:** Nikita is on Claude Max ($100); its 5-hour and weekly caps are the real limit on builds. Max 4 build
  agents at once. Claude API spend has small fixed caps per room. OpenAI images: ask Nikita
  first (2026-12-23); draw mockups in code.
- **Automation is paused** (2026-11-17) except direct asks, the Studio's scheduled tasks (recreated 2026-12-09) and
  this weekly rule-set pass. The Foundry's hourly maintenance check is off until Nikita turns it back on.
- **Stay responsive** (2026-12-10): answer Nikita within about 5 minutes, no foreground step over ~10 minutes,
  checkpoint to disk, say when a restart cost work (README.md "Stay responsive").
- **Quiet by default:** reply when there's a result, a blocker or a question. Technical steps for Nikita get a 3 to 4
  line "What this does".

## The rooms, one line each

| Room | Submind | State |
| --- | --- | --- |
| Kernel | the Magnificent | Routes everything; the always-on Kernel responder answers facts on the Desk. |
| Foundry | the Builder | Dispatcher and infrastructure. Feature auto-builds off; maintenance on. |
| Studio | the Director | The zombie-guide show. Chapters paused after Ch 19 (2026-12-12) while Nikita reshapes the next phase with the Director; posting stays automatic once it resumes. |
| Boiler Room | the Pessimist | Boiler Room 2.0 live (2026-12-11): Overview network, Map, dashboards on live feeds. Texts show as turned off, not down. |
| Green | the Commentator | Fantasy football; the weekly call runs itself on the Desk. |
| Exchange | the Bookie | Polymarket US, read-only. Personal finances not started. |
| Relay | the Messenger | Email live; texts turned off for now. Strict money and legal filter. |
| Annex | the Stagehand | Pop-ups; the job search is the live one. |
| Haven | the Steward | Home devices, Kitchen, DoorDash, lights. |
| Spire | the Executive | PayPal invoicing on Azure; business ideas. |
| Archive | the Historian | The Tide war table; no live source yet. |
| Break Room | the Life of the Party | Simulated; no live source yet. |
| Workshop | the Artiste | Not live; waiting on images, Meshy and the printer. |

## Lessons that apply everywhere

Promoted here from room rule sets by the weekly pass. Dated, newest first.

- 2026-12-14: **Remote Control on Nikita's PC starts only from the quiet "Run PC renders" thread,** never from a
  thread he chats in, and never with an approval card he has to tap for routine work (Studio, 2026-12-02/08).
- 2026-12-14: **The project folder caps at 10 GB, and writes near the cap are dropped silently.** Re-read every write
  about 10 s later; when the folder nears full, move audio, video and other large files to Azure storage and delete
  them from the folder without asking (Nikita, 2026-12-09).
- 2026-12-14: **Phones run out of memory first.** iOS Safari kills a tab that runs out of memory (black, then reload;
  headless Chromium never shows it). Keep big 3D-transformed or WebGL layers off the phone build and test every
  canvas or WebGL view at deviceScaleFactor 2 and a phone width (Builder #1313, Boiler Room 2.0).
- 2026-12-14: **A redesign keeps the old working controls reachable** (switches, keys, connect buttons), and every
  number on it comes from a live feed that says so when it hasn't answered (Boiler Room 2.0, 2026-12-11).

- 2026-12-01: Thread history is not memory. Rules live in the rule sets, private details in project memory, and each
  unit of work runs in its own thread and feeds its lessons back before it closes (README.md).
