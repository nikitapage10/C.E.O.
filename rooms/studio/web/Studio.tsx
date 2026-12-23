import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import { Keeper } from "@ceo/desk/rooms/parts.tsx";
import "@ceo/desk/rooms/rooms.css";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { act, chapterNo, dayText, epLabel, isEpisode, isExperiment, isPosted, loadDesk, onNoteKept, openOn, setFocus, short, STAGE_LINE, STATUS_TEXT, stageOn, stepsOf, versionsOf, whenText, type DeskAction, type DeskView, type Episode } from "../data/desk.ts";
import { aheadOf, folderOf, Glance } from "./Glance.tsx";
import { Schedule } from "./Schedule.tsx";
import { PhoneEdit } from "./PhoneEdit.tsx";
import { usePlayUrl } from "./playUrl.ts";
import { EditScreen, FeedScreen, PitchScreen, type Player } from "./screens.tsx";
import { Carousels, openCarousels, YoutubeQueue } from "./Carousels.tsx";
import { PublishScreen, QueueScreen, RefScreen } from "./Monitors.tsx";
import { StudioStage, type StageApi } from "./StudioStage.tsx";
import type { Mark, ScreenId, StudioView } from "./soundstage.ts";
import "./studio.css";

// The Writer's Desk loads when it's first opened, so the Studio's first load stays as it was (#1297).
const Writers = lazy(() => import("./Writers.tsx").then((m) => ({ default: m.Writers })));
// The Mix Board too (#1298).
const MixBoard = lazy(() => import("./MixBoard.tsx").then((m) => ({ default: m.MixBoard })));

/**
 * The Studio (#311; the edit suite on a sound stage, #828; live as the zombie guide's desk, #1227; a review suite,
 * #1229): "So, they're eating your neighbors.", short tall explainers on adulting at the end of the world, made by the
 * Director's thread through Nikita's four gates (pitch, script/voice/mix, render, post).
 *
 * The whole desk lives on the suite's monitors in 3D (StudioStage.tsx). The edit desk has three (#1299): Program in the
 * middle (the episodes in production, their versions, a scrub bar with his notes pinned to a moment or a stretch, Send
 * notes, Approve), Reference at its left (a second player on the same playhead: an earlier version, an experiment or
 * the script, A/B) and Publish at its right (readiness, platforms, the slot, Publish, YouTube). The Writer's Desk
 * (#1297), the mix board (#1298) and the analytics corner (#1299: the feed's numbers, what's going out next) each
 * stand in their own corner. From the stage each monitor is a glance (Glance.tsx); a click dollies in to its page, and
 * Esc or Back steps out. The posting schedule lies over the episodes, so the desk opens on the next one out (#1376). The cut under review plays on the stage's tall frame; a click on the
 * frame plays it, and Viewer docks it big beside the edit screen. On a phone, or without WebGL, the screens lay flat
 * under the stage; on a phone (PhoneEdit.tsx) the desk is its own app: the episodes as cards, Edit, Writer's desk and Feed
 * behind a tab row, the cut playing at the top of Edit, and a dock with the note box, a hold-to-say mic and the actions. A held L keeps what's said as a note at the moment on screen (../voice.ts). Everything is real
 * (GET /api/studio-desk); scheduled posts go out by themselves, and he can't change a cut here, only note it.
 */

/** The Studio's areas, each with its own monitors (Nikita, 2026-12-01): the writer's desk (the script and the pitches,
 * #1297), the edit desk (Program, Reference and Publish, #1299), the mix board (the tracks' volumes on a timeline, #1298)
 * and the analytics corner (the feed's numbers and what's going out next, #1299). */
const AREAS: { id: string; t: string; screens: { id: ScreenId; t: string }[] }[] = [
  {
    id: "writers",
    t: "Writer's desk",
    screens: [
      { id: "writers", t: "Script" },
      { id: "pitch", t: "Ideas" },
    ],
  },
  {
    id: "edit",
    t: "Edit desk",
    screens: [
      { id: "edit", t: "Program" },
      { id: "ref", t: "Reference" },
      { id: "publish", t: "Publish" },
    ],
  },
  {
    id: "mix",
    t: "Mix board",
    screens: [{ id: "mix", t: "Mix" }],
  },
  {
    id: "analytics",
    t: "Analytics",
    screens: [
      { id: "stats", t: "Feed" },
      { id: "queue", t: "Up next" },
    ],
  },
];
const SCREENS = AREAS.flatMap((a) => a.screens);
const areaOf = (id: ScreenId) => AREAS.find((a) => a.screens.some((s) => s.id === id))!;
/** Flat (a phone, or no WebGL): the pitches sit inside the writer's desk as its Ideas tab, and the analytics tab holds
 * both of its corner's screens. On a phone, Reference and Publish are swipe tabs under the cut in Edit (PhoneEdit). */
const FLAT_TABS: { id: ScreenId; t: string }[] = [
  { id: "edit", t: "Edit" },
  { id: "ref", t: "Reference" },
  { id: "publish", t: "Publish" },
  { id: "writers", t: "Writer's desk" },
  { id: "mix", t: "Mix board" },
  { id: "stats", t: "Analytics" },
];
const PHONE_TABS = FLAT_TABS.filter((s) => s.id !== "ref" && s.id !== "publish");
const isVideo = (url: string) => /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url);
const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(max-width: 760px)").matches;
/** The share of the view the docked player takes at the edit screen's left: just what a 9:16 cut needs at this height,
 * so the edit screen keeps the rest and its text stays readable (#1306). */
const refShift = () => {
  if (typeof window === "undefined") return 0.38;
  const tall = Math.max(200, window.innerHeight - 60 - 76 - 20 - 28);
  return Math.max(0.22, Math.min(0.38, ((tall * 9) / 16 + 56) / Math.max(1, window.innerWidth)));
};

export function Studio() {
  const auth = useDeskAuth((s) => s.auth.status);
  const signedIn = auth === "in";
  const [desk, setDesk] = useState<DeskView | null>(null);
  const [down, setDown] = useState(false);
  const [epId, setEpId] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const [api, setApi] = useState<StageApi | null>(null);
  const [focused, setFocused] = useState<ScreenId | null>(null);
  const focusRef = useRef<ScreenId | null>(null);
  focusRef.current = focused;
  const [phoneFolder, setPhoneFolder] = useState<"eps" | "ads" | "x">("eps");
  const [refOn, setRefOn] = useState(false);
  const [flatTab, setFlatTab] = useState<ScreenId>("edit");
  const [phone, setPhone] = useState(isPhone);
  const [clockT, setClockT] = useState({ t: 0, dur: 0, playing: false });
  const video = useRef<HTMLVideoElement | null>(null);
  // The player can move (the stage's dock on a big screen, the top of Edit on a phone), so its clock follows the element.
  const [vEl, setVEl] = useState<HTMLVideoElement | null>(null);
  const videoRef = useCallback((el: HTMLVideoElement | null) => {
    video.current = el;
    setVEl(el);
  }, []);
  const dock = useRef<HTMLDivElement>(null);
  const chose = useRef(false);
  // The reference monitor's B is heard in place of the program (#1299).
  const progMuted = useRef(false);
  const muteProgram = useCallback((m: boolean) => {
    progMuted.current = m;
    if (video.current) video.current.muted = m;
  }, []);
  useEffect(() => {
    if (vEl) vEl.muted = progMuted.current;
  }, [vEl]);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 760px)");
    const on = () => setPhone(mq.matches);
    mq.addEventListener?.("change", on);
    return () => mq.removeEventListener?.("change", on);
  }, []);

  const read = useCallback(() => {
    if (!signedIn) return;
    void loadDesk().then((l) => {
      if (l.state === "out") return useDeskAuth.getState().lost();
      if (l.state === "down") return setDown(true);
      setDown(false);
      setDesk(l.view);
      if (!chose.current) {
        const at = openOn(l.view.episodes);
        const e = l.view.episodes[at];
        if (e) {
          setEpId(e.id);
          setSel(stageOn(e));
        }
      }
    });
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn) {
      setDesk(null);
      return;
    }
    read();
    const t = window.setInterval(read, 60_000);
    const off = onNoteKept(read);
    return () => {
      window.clearInterval(t);
      off();
    };
  }, [signedIn, read]);

  const episodes = useMemo(() => desk?.episodes ?? [], [desk]);
  const ep: Episode | undefined = episodes.find((e) => e.id === epId);
  const stage = STAGE_LINE[sel]!;
  const st = ep?.stages[stage.id];
  const versions = useMemo(() => versionsOf(st), [st]);
  const cur = versions.find((v) => v.v === version) ?? versions[versions.length - 1];
  const media = cur?.media;
  const play = usePlayUrl(media);
  const steps = useMemo(() => stepsOf(ep), [ep]);
  const rolling = episodes.some((e) => Object.values(e.stages).some((s) => s?.status === "working"));
  const view = useMemo<StudioView>(() => ({ steps, sel, episodes: episodes.filter(isEpisode).slice(-6).map((e) => `${chapterNo(e)}. ${e.title}`), rolling }), [steps, sel, episodes, rolling]);
  // A stage built for a phone has no pages on its monitors (#1313), so it stays flat even if the window grows.
  const flat = phone || api === null || !api.screens.edit;

  // The newest version opens whenever the stage or episode changes.
  useEffect(() => setVersion(versions[versions.length - 1]?.v ?? 0), [ep?.id, stage.id, versions.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // A held L pins a note to this version, at this moment.
  useEffect(() => {
    setFocus(ep ? { episode: ep.id, stage: stage.id, at: () => (cur ? { version: cur.v, t: Math.round((video.current?.currentTime ?? 0) * 10) / 10 } : {}) } : {});
  }, [ep, stage.id, cur]);

  // The player's clock, for the transport and scrub bar.
  useEffect(() => {
    const v = vEl;
    if (!v) return;
    let raf = 0;
    const tick = () => {
      setClockT({ t: v.currentTime, dur: Number.isFinite(v.duration) ? v.duration : 0, playing: !v.paused });
      if (!v.paused) raf = requestAnimationFrame(tick);
    };
    const onPlay = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(tick);
    };
    const evs = ["timeupdate", "seeked", "loadedmetadata", "pause", "ended", "emptied"] as const;
    for (const e of evs) v.addEventListener(e, tick);
    v.addEventListener("play", onPlay);
    return () => {
      cancelAnimationFrame(raf);
      for (const e of evs) v.removeEventListener(e, tick);
      v.removeEventListener("play", onPlay);
    };
  }, [vEl]);

  const notes = useMemo(() => (desk?.notes ?? []).filter((n) => ep && n.episode === ep.id && n.stage === stage.id && n.t !== undefined && (n.version === undefined || n.version === cur?.v)), [desk, ep, stage.id, cur]);
  const marks = useMemo<Mark[]>(() => notes.map((n) => ({ t: n.t!, ...(n.t2 !== undefined ? { t2: n.t2 } : {}), sent: n.state !== "draft" })), [notes]);

  // The cut plays on the stage's tall frame.
  useEffect(() => {
    if (!api) return;
    api.setVideo(media && isVideo(media) ? vEl : null, marks);
  }, [api, media, marks, vEl]);

  const [shift, setShift] = useState(refShift);
  useEffect(() => {
    const on = () => setShift(refShift());
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  useEffect(() => {
    if (!api || phone) return;
    api.focus(focused, focused === "edit" && refOn ? shift : 0);
  }, [api, phone, focused, refOn, shift]);
  // The docked player belongs to the edit screen: going to another monitor puts it away (it kept covering the mix
  // board and the analytics corner, #1306). The cut keeps playing for the reference and publish monitors.
  useEffect(() => {
    if (focused && focused !== "edit") setRefOn(false);
  }, [focused]);

  // A monitor's page is made the first time he steps up to it, and stays; until then, and from across the room, the
  // monitor shows its glance (Glance.tsx). Eight live pages at once was the room's biggest cost.
  const [opened, setOpened] = useState<ReadonlySet<ScreenId>>(new Set());
  useEffect(() => {
    if (focused) setOpened((o) => (o.has(focused) ? o : new Set(o).add(focused)));
  }, [focused]);
  // The stage's frame shows the cut's cover until it plays (#1376).
  const cover = ep?.stages.post?.cover;
  useEffect(() => api?.setPoster(cover ?? null), [api, cover]);

  useEffect(() => {
    if (!focused) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.fullscreenElement) return;
      setFocused(null);
      setRefOn(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [focused]);

  const run = async (body: DeskAction, done: string, after?: () => void) => {
    setBusy(true);
    const why = await act(body);
    setBusy(false);
    setSaid(why ?? done);
    if (!why) {
      after?.();
      read();
    }
  };
  useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(null), 6_000);
    return () => window.clearTimeout(t);
  }, [said]);

  const openEp = (id: string) => {
    const e = episodes.find((x) => x.id === id);
    if (!e) return;
    chose.current = true;
    setEpId(id);
    setSel(stageOn(e));
    if (!flat) setFocused("edit");
    else setFlatTab("edit");
    // On a phone the chosen episode's cut comes up under the tab row.
    if (phone) window.setTimeout(() => document.querySelector(".px-stages")?.scrollIntoView({ block: "start", behavior: "smooth" }), 60);
  };
  const player: Player = {
    ...clockT,
    toggle: () => {
      const v = video.current;
      if (!v || !media) return;
      if (v.paused) {
        void v.play().catch(() => undefined);
        // Play brings the viewer up beside the edit screen by itself (Nikita, 2026-11-25), unless he's on the
        // reference or publish monitor, which follow the same playhead (#1299).
        if (!flat && (focusRef.current === null || focusRef.current === "edit")) {
          setRefOn(true);
          setFocused("edit");
        }
      } else v.pause();
    },
    seek: (t) => {
      const v = video.current;
      if (v && Number.isFinite(t)) v.currentTime = t;
    },
  };
  const fullscreen = () => {
    // A phone's own player goes full screen (iOS only lets a video do that itself).
    const v = video.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (phone && v) {
      if (v.requestFullscreen) void v.requestFullscreen().catch(() => v.webkitEnterFullscreen?.());
      else v.webkitEnterFullscreen?.();
      return;
    }
    const d = dock.current;
    if (d && !document.fullscreenElement) void d.requestFullscreen?.().catch(() => undefined);
  };
  // A click on the stage's tall frame plays or pauses the cut right there (Nikita, 2026-11-26); with nothing to play it
  // opens the edit screen as before.
  const mediaRef = useRef(media);
  mediaRef.current = media;
  const onFrame = useCallback(() => {
    const v = video.current;
    const m = mediaRef.current;
    if (v && m && isVideo(m)) {
      if (v.paused) void v.play().catch(() => undefined);
      else v.pause();
      return;
    }
    setFocused("edit");
    setRefOn(true);
  }, []);
  // A click on the room, off the monitors: back to the stage (Nikita, 2026-11-25).
  const onAway = useCallback(() => {
    setFocused(null);
    setRefOn(false);
  }, []);

  // Space plays and pauses the cut (#1233: talking moved to a held L), wherever focus is, except in a field. Taken on
  // the way down so a focused button is never pressed by it as well.
  const toggleRef = useRef(player.toggle);
  toggleRef.current = player.toggle;
  // On the mix board, Space plays the mix instead (#1298).
  const onMixRef = useRef(false);
  onMixRef.current = (flat ? flatTab : focused) === "mix";
  useEffect(() => {
    if (!media) return;
    const typing = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])");
    const isSpace = (e: KeyboardEvent) => (e.code === "Space" || e.key === " ") && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && !typing(e.target) && !onMixRef.current;
    const down = (e: KeyboardEvent) => {
      if (!isSpace(e)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) toggleRef.current();
    };
    const up = (e: KeyboardEvent) => {
      if (!isSpace(e)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", down, true);
    window.addEventListener("keyup", up, true);
    return () => {
      window.removeEventListener("keydown", down, true);
      window.removeEventListener("keyup", up, true);
    };
  }, [media]);

  const social = desk?.social ?? null;
  const followers = social?.profiles.reduce((n, p) => n + p.followers, 0) ?? 0;
  const posted = episodes.filter((e) => isEpisode(e) && isPosted(e)).length;
  const ahead = useMemo(() => (desk ? aheadOf(desk) : []), [desk]);

  const screenOf = (id: ScreenId) => {
    if (!signedIn) return <p className="sx-gate">{auth === "checking" ? "Opening the desk…" : "Sign in with your passkey to open the desk."}</p>;
    if (!desk) return <p className="sx-gate">{down ? "The desk is out of reach right now. It'll try again in a minute." : "Opening the desk…"}</p>;
    if (id === "pitch") return <PitchScreen desk={desk} episodes={episodes} openEp={openEp} run={run} busy={busy} />;
    if (id === "writers")
      return (
        <Suspense fallback={<p className="sx-gate">Opening the writer's desk…</p>}>
          <Writers phone={phone} ideas={flat ? <PitchScreen desk={desk} episodes={episodes} openEp={openEp} run={run} busy={busy} /> : undefined} />
        </Suspense>
      );
    if (id === "mix")
      return (
        <Suspense fallback={<p className="sx-gate">Opening the mix board…</p>}>
          <MixBoard phone={phone} active={flat ? flatTab === "mix" : focused === "mix"} />
        </Suspense>
      );
    if (id === "ref") return <RefScreen desk={desk} ep={ep} stage={stage.id} version={cur?.v ?? 0} program={media} player={player} muteProgram={muteProgram} live={(flat ? flatTab : focused) === "ref"} />;
    if (id === "publish") return <PublishScreen desk={desk} ep={ep} run={run} busy={busy} />;
    if (id === "queue") return <QueueScreen desk={desk} run={run} busy={busy} openEp={openEp} />;
    if (id === "stats")
      return flat ? (
        <>
          <YoutubeQueue list={desk.youtube ?? []} episodes={episodes} />
          <Schedule desk={desk} openEp={openEp} />
          <Carousels list={openCarousels(desk)} run={run} busy={busy} />
          <FeedScreen social={social} />
        </>
      ) : (
        <FeedScreen social={social} />
      );
    return <EditScreen {...editProps(desk)} />;
  };
  const editProps = (d: DeskView) => ({
    desk: d,
    ep,
    openEp,
    sel,
    setSel,
    version: cur?.v ?? 0,
    setVersion,
    player,
    refOn,
    toggleRef: () => {
      setRefOn((r) => !r);
      if (!flat) setFocused("edit");
    },
    fullscreen,
    run,
    busy,
    openPublish: () => (flat ? setFlatTab("publish") : setFocused("publish")),
  });

  return (
    <div className="wv-page rm rm-studio st-page" data-room="studio" data-phone={phone || undefined} data-focus={focused ?? undefined} data-ref={refOn && !flat ? "on" : undefined}>
      <StudioStage view={view} onStage={ep ? `${epLabel(ep)} on stage${media && isVideo(media) ? " · click to play" : ""}` : "The stage · 9:16"} onReady={setApi} onFrame={onFrame} onAway={onAway}>
        <header className="st-head">
          <p className="st-eyb">
            The Studio <i /> edit suite and sound stage
          </p>
          <h1 className="st-h1 desk__title">
            So, they're eating <em>your neighbors.</em>
          </h1>
          <p className="st-sub">
            {phone
              ? "Adulting at the end of the world, for TikTok and Reels. Watch a cut, pin notes to a moment, send them when you're done."
              : "Click the stage to play the cut, or a monitor to work on it. Hold L to leave a note at that moment. Space plays and pauses."}
          </p>
          <p className={`st-tally${rolling ? " is-on" : ""}`} aria-label={rolling ? "Rolling" : "Not rolling"}>
            <i aria-hidden="true" />
            {rolling ? "Rolling" : "Not rolling"}
          </p>
          <Keeper page="studio" className="st-keeper" />
        </header>
        <dl className="st-stats">
          <div>
            <dt>Next out</dt>
            <dd>
              {ahead[0] ? dayText(ahead[0].at) : "—"}
              {ahead[0] && <small>{new Date(ahead[0].at).toLocaleString("en-US", { timeZone: "America/Denver", hour: "numeric", minute: "2-digit" })}</small>}
            </dd>
          </div>
          <div className="st-lined">
            <dt>Lined up</dt>
            <dd>{ahead.length}</dd>
          </div>
          <div>
            <dt>Followers</dt>
            <dd>{social ? short(followers) : "—"}</dd>
          </div>
          <div>
            <dt>Chapters out</dt>
            <dd>{posted}</dd>
          </div>
        </dl>

        {!flat && (
          <nav className="st-jump" aria-label="The monitors">
            {focused && (
              <button
                type="button"
                className="st-back"
                onClick={() => {
                  setFocused(null);
                  setRefOn(false);
                }}
              >
                ← The stage <kbd>Esc</kbd>
              </button>
            )}
            {AREAS.map((a) =>
              // The area he's in shows its own monitors; the others stay one button each, always in the same order.
              focused && areaOf(focused) === a && a.screens.length > 1 ? (
                <span key={a.id} className="st-here" role="group" aria-label={a.t}>
                  {a.screens.map((s) => (
                    <button key={s.id} type="button" aria-current={s.id === focused || undefined} onClick={() => setFocused(s.id)}>
                      {s.t}
                    </button>
                  ))}
                </span>
              ) : (
                <button key={a.id} type="button" className="st-area" aria-current={(focused && areaOf(focused) === a) || undefined} onClick={() => setFocused(a.screens[0]!.id)}>
                  {a.t}
                </button>
              ),
            )}
          </nav>
        )}

        <div ref={dock} className="st-ref" data-on={(refOn && !flat) || undefined} aria-hidden={!refOn || undefined} style={{ "--st-ref-w": `${(shift * 100).toFixed(1)}%` } as CSSProperties}>
          {!phone && <video ref={videoRef} className="st-ref-v" src={play} crossOrigin="anonymous" playsInline preload="metadata" onClick={player.toggle} />}
          {refOn && !flat && <p className="st-ref-k">Program · v{cur?.v ?? "–"}</p>}
        </div>

        {said && (
          <p className="st-said" role="status">
            {said}
            <button type="button" onClick={() => setSaid(null)} aria-label="Dismiss">
              ×
            </button>
          </p>
        )}
      </StudioStage>

      {!flat &&
        api &&
        SCREENS.map(({ id, t }) => {
          const into = api.screens[id];
          return into
            ? createPortal(
            <>
              {(opened.has(id) || focused === id) && (
                <div className="st-live" data-on={focused === id || undefined}>
                  {screenOf(id)}
                </div>
              )}
              {focused !== id && <Glance id={id} name={t} desk={signedIn ? desk : null} ep={ep} onOpen={() => setFocused(id)} />}
            </>,
                into,
                id,
              )
            : null;
        })}

      {phone && (
        <section className="px" aria-label="The Studio desk">
          <div className="px-tabs" role="tablist" aria-label="Screens">
            {PHONE_TABS.map((s) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={flatTab === s.id}
                onClick={(ev) => {
                  setFlatTab(s.id);
                  // A new tab opens at its top, under the tab row.
                  const px = (ev.currentTarget as HTMLElement).closest(".px");
                  if (px && px.getBoundingClientRect().top < 0) px.scrollIntoView({ block: "start" });
                }}
              >
                {s.t}
                {s.id === "edit" && rolling && <i className="px-live" aria-label="Rolling" />}
              </button>
            ))}
          </div>
          {flatTab === "edit" && episodes.length > 0 && (
            <div className="px-eps" aria-label={phoneFolder === "ads" ? "Ads" : phoneFolder === "x" ? "Experiments" : "Episodes"}>
              {phoneFolder !== "eps" ? (
                <button type="button" className="px-folder" aria-pressed="true" onClick={() => setPhoneFolder("eps")}>
                  <small>▤</small>
                  <b>Back to episodes</b>
                  <em />
                </button>
              ) : (
                <>
                  {episodes.some((e) => folderOf(e) === "ads") && (
                    <button type="button" className="px-folder" aria-pressed="false" onClick={() => setPhoneFolder("ads")}>
                      <small>▤</small>
                      <b>Ads</b>
                      <em>{`${episodes.filter((e) => folderOf(e) === "ads").length} cuts`}</em>
                    </button>
                  )}
                  {episodes.some(isExperiment) && (
                    <button type="button" className="px-folder" aria-pressed="false" onClick={() => setPhoneFolder("x")}>
                      <small>⚗</small>
                      <b>Experiments</b>
                      <em>{`${episodes.filter(isExperiment).length} tests`}</em>
                    </button>
                  )}
                </>
              )}
              {[...episodes]
                .filter((e) => folderOf(e) === (phoneFolder === "x" ? "experiments" : phoneFolder === "ads" ? "ads" : "chapters"))
                .sort((a, b) => (phoneFolder === "x" ? (a.group ?? "").localeCompare(b.group ?? "") || a.id.localeCompare(b.id) : Number(isPosted(a)) - Number(isPosted(b)) || (isPosted(a) ? chapterNo(b) - chapterNo(a) : (a.out?.at ?? "9").localeCompare(b.out?.at ?? "9") || chapterNo(a) - chapterNo(b))))
                .map((e) => {
                  const on = STAGE_LINE[stageOn(e)]!;
                  const status = e.stages[on.id]?.status ?? "waiting";
                  return (
                    <button key={e.id} type="button" aria-pressed={e.id === ep?.id} data-status={isPosted(e) ? "posted" : status} onClick={() => openEp(e.id)}>
                      <small>{isExperiment(e) ? (e.group ?? "Test") : isEpisode(e) ? chapterNo(e) : epLabel(e)}</small>
                      <b>{e.title}</b>
                      <em>{isPosted(e) ? "Posted" : e.out ? whenText(e.out.at) : `${on.t} · ${STATUS_TEXT[status]}`}</em>
                    </button>
                  );
                })}
            </div>
          )}
          <div className="px-body" data-screen={flatTab}>
            {!desk ? (
              <p className="sx-gate">{down ? "The desk is out of reach right now. It'll try again in a minute." : "Opening the desk…"}</p>
            ) : flatTab === "edit" ? (
              <PhoneEdit {...editProps(desk)} program={media} muteProgram={muteProgram} video={<video ref={videoRef} className="px-video" src={play} crossOrigin="anonymous" playsInline preload="metadata" />} />
            ) : (
              <div className="st-screen is-flat" data-screen={flatTab}>
                {screenOf(flatTab)}
              </div>
            )}
          </div>
        </section>
      )}

      {flat && !phone && (
        <section className="st-flatdesk" aria-label="The edit suite">
          <div className="st-flattabs" role="tablist" aria-label="Screens">
            {FLAT_TABS.map((s) => (
              <button key={s.id} type="button" role="tab" aria-selected={flatTab === s.id} onClick={() => setFlatTab(s.id)}>
                {s.t}
              </button>
            ))}
          </div>
          {flatTab === "edit" && media && isVideo(media) && (
            <button type="button" className="st-flatwatch" onClick={fullscreen}>
              ▶ Watch v{cur?.v} full screen
            </button>
          )}
          <div className="st-screen is-flat" data-screen={flatTab}>
            {screenOf(flatTab)}
          </div>
        </section>
      )}
    </div>
  );
}
