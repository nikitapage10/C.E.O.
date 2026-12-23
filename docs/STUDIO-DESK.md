# Studio Desk stations: how they are built

Moved out of the Builder's rule set (docs/subminds/builder.md) by the weekly rule-set pass, 2026-12-14. Read it before any Studio Desk build (stations, monitors, the phone layout). Code: `rooms/studio/web/` (`Studio.tsx`, `soundstage.ts`, `StudioStage.tsx`), `api/_studio/`.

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
  The monitors' nav sits at the bottom centre (moved there by #1376: never two menus stacked at the top) and Talk / Ask Skippy over the bottom right, so the focus fit in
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
- **The schedule, the glances and the one menu (#1376):** the session GET of `/api/studio-desk` also answers `schedule`,
  the posting slots (`api/_studio/slots.ts`, `outgoing`), read only. `withSchedule` in `rooms/studio/data/desk.ts` lays it
  over the kept episodes, so every chapter and ad with a slot shows with its cut and cover even when no thread saved it
  (`bare`: nothing to retitle or approve). A chapter's number comes from the slot, never its id: slot `ep27` is Chapter
  26. A `held` slot is still scheduled; the page says "Scheduled", never "held". The Desk opens on the next chapter out.
- **A monitor is a glance until he steps up to it (#1376):** from the stage each one shows a few large words and a cover
  (`Glance.tsx`); its real page mounts on the first visit and is hidden, not painted, when he leaves. A new station needs a
  glance as well as a screen. The stage's frame shows the cut's cover until it plays (`api.setPoster`), and the reference
  player runs only while its monitor is the one he's at, so its sound never covers the program's.
- **The phone's Studio is one screen (Nikita, 2026-12-23, #1376):** on a phone he reviews cuts and comments, quickly.
  `/studio` opens on the cut (`PhoneReview.tsx`): video, scrub bar, one comment box, at most one big button. No 3D is
  loaded there. Other cuts and comments are sheets; the full tools (`PhoneEdit.tsx`), schedule, Writer's desk and Mix
  board sit behind the dots. New phone features go behind the dots, never on that screen. The phone menu's Cuts tile
  goes to this page; `tests/e2e/phone-quick.spec.ts` covers it. A sheet is drawn on `.desk` itself, or the phone's bars
  cover its bottom.
- **Class names carry the Studio's prefix** (`st-`, `sx-`, `px-`): a room's styles stay loaded on every page, and a bare
  `.gl` here once covered Home on his phone.
