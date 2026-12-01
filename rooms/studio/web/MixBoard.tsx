import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { byKind, change, clock, curveAt, DB_BOT, DB_TOP, dbText, envPath, FLAT, gainOf, hasStems, laneOf, levelAt, loadMixes, mediaUrl, placePoint, sendState, ticks, type Lane, type MixBoard as Mix, type Track } from "../data/mixboard.ts";
import { when } from "../data/writers.ts";
import { usePlayUrl } from "./playUrl.ts";

/**
 * The Mix Board (#1298): its own corner of the Studio, across the stage from the writer's desk (Nikita, 2026-12-01:
 * "a mix board for sound… I could actually change volumes and stuff, and I could see a timeline on the volumes of the
 * sound and how it's being built"). Each chapter's mix as the Director rendered it: the voice, music, effects and room
 * tone on a timeline, with the lines and cues on each, and how loud the whole mix runs. Every track has a fader, a mute
 * and a volume curve: click a track to add a point, drag it, and the mix you send goes into the next render. When the
 * render came with each track on its own, the board plays his curves live; otherwise it plays the render as mixed.
 * On a phone each track's strip sits above its lane. Everything is the server's: a change shows once it's kept.
 */

const KIND_COLOR: Record<string, string> = { voice: "#e2c27a", music: "#8fb4ff", sfx: "#e8a77a", room: "#7fc8a9", other: "#b9a3e3" };
const CLIP_BAND = 18;
const CURVE_PAD = 6;

export function MixBoard({ phone, active }: { phone: boolean; active: boolean }) {
  const [mixes, setMixes] = useState<Mix[] | null>(null);
  const [down, setDown] = useState(false);
  const [ep, setEp] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const busy = useRef(0);

  const read = useCallback(() => {
    // A read never lands on top of a change still being saved.
    if (busy.current > 0) return;
    void loadMixes().then((l) => {
      if (l.state !== "ready") return setDown(true);
      setDown(false);
      if (busy.current === 0) setMixes(l.mixes);
    });
  }, []);
  useEffect(() => {
    read();
    const t = window.setInterval(read, 90_000);
    return () => window.clearInterval(t);
  }, [read]);
  useEffect(() => {
    if (!said) return;
    const t = window.setTimeout(() => setSaid(null), 6_000);
    return () => window.clearTimeout(t);
  }, [said]);

  const sorted = useMemo(() => [...(mixes ?? [])].sort((a, b) => chapterOf(b) - chapterOf(a) || b.at - a.at), [mixes]);
  const mix = sorted.find((m) => m.episode === ep) ?? sorted[0];
  const kept = useCallback((m: Mix) => setMixes((list) => (list ? list.map((x) => (x.episode === m.episode ? m : x)) : list)), []);

  return (
    <div className="sx mb" data-phone={phone || undefined}>
      <header className="sx-bar mb-bar">
        <b className="sx-k">Mix board</b>
        {sorted.length > 1 && (
          <div className="sx-eps" role="group" aria-label="Chapters">
            {sorted.map((x) => (
              <button key={x.episode} type="button" aria-pressed={x.episode === mix?.episode} onClick={() => setEp(x.episode)}>
                {chapterOf(x) ? `Ch ${chapterOf(x)}` : x.title}
              </button>
            ))}
          </div>
        )}
      </header>
      {said && (
        <p className="wd-said" role="status">
          {said}
        </p>
      )}
      {!mixes ? (
        <p className="sx-empty">{down ? "The mix board is out of reach right now. It'll try again shortly." : "Opening the mix board…"}</p>
      ) : mix ? (
        <Board key={mix.episode} mix={mix} phone={phone} active={active} kept={kept} say={setSaid} busy={busy} reread={read} />
      ) : (
        <p className="sx-empty">No mix on the board yet. The Director puts each chapter's tracks here with every render of its sound.</p>
      )}
    </div>
  );
}

const chapterOf = (m: Mix) => Number(/\d+/.exec(m.episode)?.[0] ?? 0);

type Sel = { track: string; i: number } | null;

function Board({ mix, phone, active, kept, say, busy, reread }: { mix: Mix; phone: boolean; active: boolean; kept: (m: Mix) => void; say: (s: string) => void; busy: { current: number }; reread: () => void }) {
  const tracks = useMemo(() => [...mix.tracks].sort(byKind), [mix.tracks]);
  // His lanes as the page has them: the server's, with any change still on its way laid over.
  const [local, setLocal] = useState<Record<string, Lane>>({});
  const lanes = useMemo(() => Object.fromEntries(tracks.map((t) => [t.id, local[t.id] ?? laneOf(mix, t.id)])), [tracks, local, mix]);
  const [sel, setSel] = useState<Sel>(null);
  const [zoom, setZoom] = useState(phone ? 2 : 1);
  const [sending, setSending] = useState(false);
  const timers = useRef(new Map<string, number>());

  const save = useCallback(
    (track: string, lane: Lane, wait = 450) => {
      setLocal((l) => ({ ...l, [track]: lane }));
      const old = timers.current.get(track);
      if (old) window.clearTimeout(old);
      else busy.current++;
      timers.current.set(
        track,
        window.setTimeout(() => {
          void change({ action: "mix-lane", episode: mix.episode, track, lane }).then((got) => {
            timers.current.delete(track);
            busy.current = Math.max(0, busy.current - 1);
            if ("why" in got) {
              say(got.why);
              setLocal((l) => {
                const { [track]: _gone, ...rest } = l;
                return rest;
              });
              reread();
              return;
            }
            // Kept: the server's copy is now his, unless he has changed it again meanwhile.
            setLocal((l) => (l[track] === lane ? (({ [track]: _k, ...rest }) => rest)(l) : l));
            kept(got.mix);
          });
        }, wait),
      );
    },
    [mix.episode, kept, say, busy, reread],
  );
  useEffect(() => {
    const t = timers.current;
    return () => {
      for (const id of t.values()) window.clearTimeout(id);
    };
  }, []);

  // ---- the player ----
  const stems = hasStems(mix);
  const player = usePlayer(mix, tracks, lanes, stems, active);

  // ---- layout: the lanes' width follows the board's, times the zoom ----
  const scroll = useRef<HTMLDivElement>(null);
  const [boxW, setBoxW] = useState(1000);
  useLayoutEffect(() => {
    const el = scroll.current;
    if (!el) return;
    const on = () => setBoxW(el.clientWidth);
    on();
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(on) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const stripW = phone ? 0 : 196;
  const laneW = Math.max(240, (boxW - stripW - 2) * zoom);
  useEffect(() => {
    const el = scroll.current;
    if (!el) return;
    el.style.setProperty("--lane-w", `${laneW}px`);
    el.style.setProperty("--box-w", `${boxW}px`);
  }, [laneW, boxW]);
  player.onTime.current = (t: number) => {
    const el = scroll.current;
    if (!el) return;
    el.style.setProperty("--ph", String(t / mix.dur));
    // Keep the playhead in view while it plays.
    if (player.playing && zoom > 1) {
      const x = stripW + (t / mix.dur) * laneW;
      if (x < el.scrollLeft + stripW + 20 || x > el.scrollLeft + el.clientWidth - 40) el.scrollLeft = Math.max(0, x - stripW - 60);
    }
  };

  const st = sendState(mix);
  const pending = Object.keys(local).length > 0;
  const send = async (on: boolean) => {
    setSending(true);
    const got = await change({ action: "mix-send", episode: mix.episode, on });
    setSending(false);
    if ("why" in got) return say(got.why);
    kept(got.mix);
  };
  const changed = tracks.filter((t) => {
    const l = lanes[t.id]!;
    return l.mute || l.gain !== 0 || l.pts.some(([, d]) => d !== 0);
  }).length;

  const selTrack = sel ? tracks.find((t) => t.id === sel.track) : undefined;
  const selPt = sel && selTrack ? lanes[selTrack.id]!.pts[sel.i] : undefined;
  const nudge = (d: number, dt = 0) => {
    if (!sel || !selPt) return;
    const l = lanes[sel.track]!;
    const got = placePoint(l.pts, sel.i, selPt[0] + dt, selPt[1] + d, mix.dur);
    save(sel.track, { ...l, pts: got.pts });
  };
  const drop = () => {
    if (!sel) return;
    const l = lanes[sel.track]!;
    save(sel.track, { ...l, pts: l.pts.filter((_, j) => j !== sel.i) }, 0);
    setSel(null);
  };

  return (
    <div className="mb-board">
      {player.audio}
      <div className="mb-head">
        <h3 className="wd-title">
          {mix.title}
          <small>
            Render {mix.render} · {when(mix.at)}
          </small>
        </h3>
        <div className="mb-send" data-state={st.s}>
          {st.s === "waiting" ? (
            <>
              <span>Sent {when(st.at)}. The next render takes it in.</span>
              <button type="button" disabled={sending} onClick={() => void send(false)}>
                Take back
              </button>
            </>
          ) : st.s === "rendered" ? (
            <span>Your curves are in render {st.render}.</span>
          ) : (
            <>
              <span>{st.s === "draft" ? `${changed} track${changed === 1 ? "" : "s"} changed${mix.sent ? " since you sent" : ""}.` : "Nothing changed yet."}</span>
              <button type="button" className="mb-sendbtn" disabled={sending || pending || st.s !== "draft"} onClick={() => void send(true)}>
                {pending ? "Saving…" : "Send to the Director"}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mb-transport">
        <button type="button" className="mb-play" disabled={!player.ready} onClick={player.toggle} aria-label={player.playing ? "Pause" : "Play"}>
          {player.playing ? "❚❚" : "▶"}
        </button>
        <span className="mb-clock">
          <b ref={player.clockEl}>{clock(0)}</b> / {clock(mix.dur)}
        </span>
        <span className="mb-hear">{!player.has ? "No sound for this render on the board yet." : stems ? "You're hearing your curves live." : `You're hearing render ${mix.render} as mixed. Your curves are heard from the next render on.`}</span>
        <span className="mb-zoom" role="group" aria-label="Zoom">
          {[1, 2, 4].map((z) => (
            <button key={z} type="button" aria-pressed={zoom === z} onClick={() => setZoom(z)}>
              {z}×
            </button>
          ))}
        </span>
      </div>

      <div ref={scroll} className="mb-scroll" data-zoom={zoom}>
        <div className="mb-row mb-rulerrow">
          <div className="mb-strip mb-strip-k">{phone ? "" : "Time"}</div>
          <Ruler dur={mix.dur} w={laneW} seek={player.seek} />
        </div>
        {mix.env && (
          <div className="mb-row mb-master">
            <div className="mb-strip">
              <b>Whole mix</b>
              <small>as rendered</small>
            </div>
            <div className="mb-lane mb-lane-master" onClick={(e) => seekAt(e, mix.dur, player.seek)}>
              <svg viewBox={`0 0 ${laneW} 56`} preserveAspectRatio="none" aria-hidden="true">
                <path d={envPath(mix.env, mix.step, mix.dur, laneW, 56)} className="mb-env" />
              </svg>
              <i className="mb-ph" />
            </div>
          </div>
        )}
        {tracks.map((t) => (
          <TrackRow key={t.id} t={t} mix={mix} lane={lanes[t.id]!} w={laneW} phone={phone} sel={sel?.track === t.id ? sel.i : null} setSel={(i) => setSel(i === null ? null : { track: t.id, i })} save={(l, wait) => save(t.id, l, wait)} seek={player.seek} />
        ))}
      </div>

      <div className="mb-foot">
        {sel && selPt && selTrack ? (
          <>
            <b style={{ color: KIND_COLOR[selTrack.kind] }}>{selTrack.label}</b>
            <span>
              point at {clock(selPt[0])} · {dbText(selPt[1])}
            </span>
            <button type="button" onClick={() => nudge(0, -0.5)} aria-label="Half a second earlier">
              ◀ 0.5s
            </button>
            <button type="button" onClick={() => nudge(0, 0.5)} aria-label="Half a second later">
              0.5s ▶
            </button>
            <button type="button" onClick={() => nudge(-1)}>
              −1 dB
            </button>
            <button type="button" onClick={() => nudge(1)}>
              +1 dB
            </button>
            <button type="button" onClick={drop}>
              Delete point
            </button>
            <button type="button" onClick={() => setSel(null)}>
              Done
            </button>
          </>
        ) : (
          <span>{phone ? "Tap a track to add a point, drag it to shape the volume." : "Click a track to add a point and drag it to shape the volume (Delete removes it). 0 dB is the track as rendered."}</span>
        )}
      </div>
    </div>
  );
}

function seekAt(e: ReactMouseEvent<HTMLElement>, dur: number, seek: (t: number) => void) {
  const el = e.currentTarget;
  seek((e.nativeEvent.offsetX / Math.max(1, el.offsetWidth)) * dur);
}

function Ruler({ dur, w, seek }: { dur: number; w: number; seek: (t: number) => void }) {
  return (
    <div className="mb-lane mb-ruler" onClick={(e) => seekAt(e, dur, seek)} role="slider" aria-label="Seek" aria-valuemin={0} aria-valuemax={Math.round(dur)} aria-valuenow={0} tabIndex={-1}>
      {ticks(dur, w).map((t) => (
        <span key={t} style={{ left: `${(t / dur) * 100}%` }}>
          {clock(t, false)}
        </span>
      ))}
      <i className="mb-ph" />
    </div>
  );
}

function TrackRow({ t, mix, lane, w, phone, sel, setSel, save, seek }: { t: Track; mix: Mix; lane: Lane; w: number; phone: boolean; sel: number | null; setSel: (i: number | null) => void; save: (l: Lane, wait?: number) => void; seek: (t: number) => void }) {
  const H = phone ? 92 : 104;
  const color = KIND_COLOR[t.kind] ?? KIND_COLOR.other!;
  const drag = useRef<{ i: number; moved: boolean } | null>(null);
  // A finger's tap waits for its lift, so a swipe still scrolls the board.
  const tap = useRef<{ x: number; y: number; W: number } | null>(null);
  const [live, setLive] = useState<Lane | null>(null);
  const l = live ?? lane;
  const yOf = (db: number) => CLIP_BAND + CURVE_PAD + ((DB_TOP - db) / (DB_TOP - DB_BOT)) * (H - CLIP_BAND - 2 * CURVE_PAD);
  const dbOf = (y: number) => DB_TOP - ((y - CLIP_BAND - CURVE_PAD) / (H - CLIP_BAND - 2 * CURVE_PAD)) * (DB_TOP - DB_BOT);
  const xOf = (s: number) => (s / mix.dur) * w;

  const down = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const el = e.currentTarget;
    const W = Math.max(1, el.offsetWidth);
    const x = e.nativeEvent.offsetX;
    const y = e.nativeEvent.offsetY;
    const s = (x / W) * mix.dur;
    const hit = hitAt(x, y, W, e.pointerType === "touch");
    if (e.pointerType === "touch" && !(hit >= 0 && hit === sel)) {
      tap.current = { x, y, W };
      return;
    }
    if (y < CLIP_BAND) return seek(s);
    el.setPointerCapture?.(e.pointerId);
    e.preventDefault();
    if (hit >= 0) {
      drag.current = { i: hit, moved: false };
      setSel(hit);
      return;
    }
    const at = dbOf(y) - lane.gain;
    const got = placePoint(lane.pts, null, s, Math.abs(at) < 1 ? 0 : at, mix.dur);
    drag.current = { i: got.i, moved: true };
    setLive({ ...lane, pts: got.pts });
    setSel(got.i);
  };
  const hitAt = (x: number, y: number, W: number, touch: boolean) => {
    const r = phone || touch ? 18 : 9;
    let hit = -1;
    let best = Infinity;
    lane.pts.forEach(([pt, pd], i) => {
      const d = Math.hypot((pt / mix.dur) * W - x, yOf(pd + lane.gain) - y);
      if (d < r && d < best) {
        best = d;
        hit = i;
      }
    });
    return hit;
  };
  const lift = (e: ReactPointerEvent<HTMLDivElement>) => {
    const p = tap.current;
    tap.current = null;
    if (!p || Math.hypot(e.nativeEvent.offsetX - p.x, e.nativeEvent.offsetY - p.y) > 10) return up();
    const s = (p.x / p.W) * mix.dur;
    if (p.y < CLIP_BAND) return seek(s);
    const hit = hitAt(p.x, p.y, p.W, true);
    if (hit >= 0) return setSel(hit);
    const got = placePoint(lane.pts, null, s, dbOf(p.y) - lane.gain, mix.dur);
    save({ ...lane, pts: got.pts }, 0);
    setSel(got.i);
  };
  const move = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const el = e.currentTarget;
    const W = Math.max(1, el.offsetWidth);
    const base = live ?? lane;
    const got = placePoint(base.pts, d.i, (e.nativeEvent.offsetX / W) * mix.dur, dbOf(e.nativeEvent.offsetY) - base.gain, mix.dur);
    d.moved = true;
    setLive({ ...base, pts: got.pts });
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    if (d?.moved && live) save(live, 0);
    setLive(null);
  };
  const key = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (sel === null) return;
    const p = lane.pts[sel];
    if (!p) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      save({ ...lane, pts: lane.pts.filter((_, j) => j !== sel) }, 0);
      setSel(null);
    } else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      save({ ...lane, pts: placePoint(lane.pts, sel, p[0], p[1] + (e.key === "ArrowUp" ? 1 : -1), mix.dur).pts });
    }
  };

  // The curve across the lane, from start to end, with the fader on top.
  const line = useMemo(() => {
    const pts: [number, number][] = [[0, curveAt(l.pts, 0)], ...l.pts, [mix.dur, curveAt(l.pts, mix.dur)]];
    return pts.map(([s, d]) => `${xOf(s).toFixed(1)},${yOf(Math.max(DB_BOT, Math.min(DB_TOP, d + l.gain))).toFixed(1)}`).join(" ");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [l, w, H, mix.dur]);

  return (
    <div className="mb-row" data-kind={t.kind} data-mute={l.mute || undefined} style={{ ["--kc" as string]: color }}>
      <Strip t={t} lane={l} save={save} />
      <div className="mb-lane mb-track" style={{ height: H, touchAction: sel !== null ? "none" : "pan-x pan-y" }} onPointerDown={down} onPointerMove={move} onPointerUp={lift} onPointerCancel={() => ((tap.current = null), up())} onKeyDown={key} tabIndex={0} aria-label={`${t.label}: volume curve. ${l.pts.length} point${l.pts.length === 1 ? "" : "s"}.`}>
        {t.clips.map((c, i) => (
          <span key={i} className="mb-clip" style={{ left: `${(c.at / mix.dur) * 100}%`, width: `max(3px, ${(c.len / mix.dur) * 100}%)` }} title={`${clock(c.at)} ${c.label}`}>
            {c.label}
          </span>
        ))}
        <svg viewBox={`0 0 ${w} ${H}`} preserveAspectRatio="none" aria-hidden="true">
          {t.env && (
            <g transform={`translate(0 ${CLIP_BAND})`}>
              <path d={envPath(t.env, mix.step, mix.dur, w, H - CLIP_BAND)} className="mb-env" />
              {(l.pts.length > 0 || l.gain !== 0 || l.mute) && <path d={envPath(t.env, mix.step, mix.dur, w, H - CLIP_BAND, l)} className="mb-env-after" />}
            </g>
          )}
          <line x1={0} x2={w} y1={yOf(0)} y2={yOf(0)} className="mb-zero" />
          <polyline points={line} className="mb-curve" />
          {l.pts.map(([s, d], i) => (
            <circle key={i} cx={xOf(s)} cy={yOf(Math.max(DB_BOT, Math.min(DB_TOP, d + l.gain)))} r={sel === i ? 6 : 4.5} className={sel === i ? "mb-pt is-sel" : "mb-pt"} />
          ))}
        </svg>
        <i className="mb-ph" />
      </div>
    </div>
  );
}

function Strip({ t, lane, save }: { t: Track; lane: Lane; save: (l: Lane, wait?: number) => void }) {
  const curved = lane.pts.some(([, d]) => d !== 0);
  return (
    <div className="mb-strip">
      <b>
        <i aria-hidden="true" />
        {t.label}
      </b>
      <label className="mb-fader">
        <span className="mb-sr">{t.label} fader</span>
        <input type="range" min={DB_BOT} max={DB_TOP} step={0.5} value={lane.gain} onChange={(e) => save({ ...lane, gain: Number(e.currentTarget.value) })} onDoubleClick={() => save({ ...lane, gain: 0 }, 0)} />
        <output>{dbText(lane.gain)}</output>
      </label>
      <span className="mb-btns">
        <button type="button" aria-pressed={lane.mute} onClick={() => save({ ...lane, mute: !lane.mute }, 0)}>
          {lane.mute ? "Muted" : "Mute"}
        </button>
        <button type="button" disabled={!curved && lane.gain === 0} onClick={() => save({ ...FLAT, mute: lane.mute }, 0)} title="Back to the render: fader at 0 dB, curve flat">
          Reset
        </button>
      </span>
    </div>
  );
}

/* ── The player: the render as mixed, or each track on its own through his curves ── */

function usePlayer(mix: Mix, tracks: Track[], lanes: Record<string, Lane>, stems: boolean, active: boolean) {
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const els = useRef(new Map<string, HTMLAudioElement>());
  const graph = useRef<{ ctx: AudioContext; gains: Map<string, GainNode> } | null>(null);
  const onTime = useRef<(t: number) => void>(() => undefined);
  const clockEl = useRef<HTMLElement | null>(null);
  const lanesRef = useRef(lanes);
  lanesRef.current = lanes;
  const ids = stems ? tracks.map((t) => t.id) : mix.audio ? ["mix"] : [];
  const has = ids.length > 0;
  const lead = () => els.current.get(ids[0] ?? "");

  const masterUrl = usePlayUrl(mix.audio && !stems ? mediaUrl(mix.audio) : undefined);

  // The clock and his curves, every frame while it plays.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const a = lead();
      if (!a) return;
      const t = a.currentTime;
      onTime.current(t);
      if (clockEl.current) clockEl.current.textContent = clock(t);
      const g = graph.current;
      if (g) {
        for (const id of ids) {
          const node = g.gains.get(id);
          if (node) node.gain.setTargetAtTime(gainOf(levelAt(lanesRef.current[id], t)), g.ctx.currentTime, 0.02);
          const el = els.current.get(id);
          if (el && el !== a && Math.abs(el.currentTime - t) > 0.08) el.currentTime = t;
        }
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, stems, mix.episode]);

  const wire = () => {
    if (!stems || graph.current || typeof AudioContext !== "function") return;
    try {
      const ctx = new AudioContext();
      const gains = new Map<string, GainNode>();
      for (const id of ids) {
        const el = els.current.get(id);
        if (!el) continue;
        const src = ctx.createMediaElementSource(el);
        const g = ctx.createGain();
        g.gain.value = gainOf(levelAt(lanesRef.current[id], el.currentTime));
        src.connect(g).connect(ctx.destination);
        gains.set(id, g);
      }
      graph.current = { ctx, gains };
    } catch {
      graph.current = null;
    }
  };
  useEffect(
    () => () => {
      void graph.current?.ctx.close().catch(() => undefined);
      graph.current = null;
    },
    [],
  );

  const toggle = useCallback(() => {
    const a = lead();
    if (!a) return;
    if (!a.paused) {
      for (const id of ids) els.current.get(id)?.pause();
      return;
    }
    wire();
    void graph.current?.ctx.resume().catch(() => undefined);
    const t = a.currentTime;
    for (const id of ids) {
      const el = els.current.get(id);
      if (!el) continue;
      if (el !== a) el.currentTime = t;
      void el.play().catch(() => undefined);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids.join(","), stems]);

  const seek = useCallback(
    (t: number) => {
      const s = Math.max(0, Math.min(mix.dur, t));
      for (const id of ids) {
        const el = els.current.get(id);
        if (el) el.currentTime = s;
      }
      onTime.current(s);
      if (clockEl.current) clockEl.current.textContent = clock(s);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ids.join(","), mix.dur],
  );

  // Space plays and pauses while the board is the screen in use (the edit desk keeps Space for its cut otherwise).
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    if (!active) return;
    const typing = (t: EventTarget | null) => !!(t as Element | null)?.closest?.("input, textarea, select, [contenteditable]:not([contenteditable='false'])");
    const down = (e: KeyboardEvent) => {
      if (!(e.code === "Space" || e.key === " ") || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey || typing(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) toggleRef.current();
    };
    window.addEventListener("keydown", down, true);
    return () => window.removeEventListener("keydown", down, true);
  }, [active]);

  // Stop when the board is left.
  useEffect(() => {
    if (active) return;
    for (const el of els.current.values()) el.pause();
  }, [active]);

  const bind = (id: string) => (el: HTMLAudioElement | null) => {
    if (el) els.current.set(id, el);
    else els.current.delete(id);
  };
  const events = {
    onPlay: () => setPlaying(true),
    onPause: () => setPlaying(false),
    onEnded: () => setPlaying(false),
    onLoadedMetadata: () => setReady(true),
  };

  const audio = stems ? (
    tracks.map((t) => <Stem key={t.id} name={t.audio!} bind={bind(t.id)} lead={t.id === ids[0]} events={events} />)
  ) : mix.audio ? (
    <audio ref={bind("mix")} src={masterUrl} preload="metadata" crossOrigin="anonymous" {...events} />
  ) : null;

  return { playing, ready: ready && has, has, toggle, seek, onTime, clockEl, audio };
}

function Stem({ name, bind, lead, events }: { name: string; bind: (el: HTMLAudioElement | null) => void; lead: boolean; events: Record<string, () => void> }) {
  const url = usePlayUrl(mediaUrl(name));
  return <audio ref={bind} src={url} preload="metadata" crossOrigin="anonymous" {...(lead ? events : {})} />;
}
