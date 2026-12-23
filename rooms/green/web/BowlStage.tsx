import { useEffect, useRef, useState, type ReactNode } from "react";
import { reducedMotion } from "@ceo/engine/sigils/wvCanvas.ts";
import { useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { onBye, pts } from "../data/league.ts";
import type { Bowl, BowlShot } from "./bowl.ts";
import { fpPts, manId, surname, type BowlView, type Man } from "./bowlView.ts";

/**
 * The Green's stage (#824): the bowl in 3D (bowl.ts, lazy loaded with three.js) filling the screen under the bar, and
 * over it what the page lays there (this week's game, or the open view) as children. Each of your starters carries his
 * points and his name, in the game and lineup views; theirs show when pointed at, so the field stays quiet. Any helmet
 * opens that starter's row. Until the 3D is up, and on a device without WebGL, a flat drawing of the bowl stands in, so
 * the room is whole and usable at once.
 */

type GL = "idle" | "loading" | "on" | "off";
const PHONE_Q = "(max-width: 760px)";
const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_Q).matches;
const INJ: Record<string, string> = { Q: "Questionable", D: "Doubtful", O: "Out", IR: "On IR", SUS: "Suspended", PUP: "PUP", NA: "Not active" };
const MARK: Record<string, string> = { sit: "FantasyPros sits him", bye: "on bye", out: "out", empty: "empty" };

export interface StageProps {
  view: BowlView;
  ups: { mine: Man[]; theirs: Man[] };
  week: number;
  label: string;
  /** The view on screen: where the stadium is watched from. */
  shot: BowlShot;
  /** A starter was picked on the field. */
  onMan: (id: string) => void;
  children: ReactNode;
}

export function BowlStage({ view, ups, week, label, shot, onMan, children }: StageProps) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Bowl | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const at = useRef(new Map<string, [number, number, boolean]>());
  const [gl, setGl] = useState<GL>("idle");
  useSceneReady(gl === "on" || gl === "off");
  const live = useRef(view);
  live.current = view;
  const from = useRef(shot);
  from.current = shot;
  const [hot, setHot] = useState<string | null>(null);
  const hotNow = useRef<string | null>(null);
  const settle = useRef(0);
  // The tags ride their pillars but never cover one another: yours first, then theirs; one that
  // would cover a tag already placed is lifted above it, and dropped if it still can't fit.
  const spread = () => {
    settle.current = 0;
    const words = from.current === "game" && !isPhone() ? host.current?.parentElement?.querySelector<HTMLElement>(".gd-hud") : null;
    const clear = words ? words.offsetLeft + words.offsetWidth + 6 : -Infinity;
    // The nearest to the camera first: he keeps his place, and the man behind him is the one who gives way.
    const low = (id: string) => at.current.get(id)?.[1] ?? 0;
    const order = [...els.current.keys()].sort((a, b) => rankOf(a) - rankOf(b) || low(b) - low(a));
    const boxes: { l: number; r: number; t: number; b: number }[] = [];
    for (const id of order) {
      const el = els.current.get(id)!;
      const p = at.current.get(id);
      // Theirs shows only when pointed at; one not shown takes no room.
      if (!p || !p[2] || (id.startsWith("t:") && id !== hotNow.current)) {
        el.classList.add("is-away");
        continue;
      }
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      const x = p[0];
      // Nothing of the field sits over the words in the corner.
      if (x - w / 2 < clear) {
        el.classList.add("is-away");
        continue;
      }
      let y = p[1];
      let ok = false;
      for (let k = 0; k < 5; k++) {
        const box = { l: x - w / 2 - 2, r: x + w / 2 + 2, t: y - h - 2, b: y + 2 };
        const hit = boxes.find((o) => o.l < box.r && box.l < o.r && o.t < box.b && box.t < o.b);
        if (!hit) {
          boxes.push(box);
          ok = true;
          break;
        }
        y = hit.t - 2;
      }
      el.classList.toggle("is-away", !ok || y - h < 0);
      el.style.setProperty("--gx", `${Math.round(x)}px`);
      el.style.setProperty("--gy", `${Math.round(y)}px`);
      // A lifted tag keeps a hairline down to its helmet.
      el.style.setProperty("--gl", `${Math.max(0, Math.round(p[1] - y))}px`);
    }
  };
  const respread = useRef(() => {});
  respread.current = () => {
    if (!settle.current) settle.current = requestAnimationFrame(spread);
  };

  useEffect(() => {
    const cv = canvas.current;
    const el = host.current;
    if (!cv || !el) return;
    let dead = false;
    const start = () => {
      if (dead) return;
      setGl("loading");
      void import("./bowl.ts")
        .then((m) => {
          if (!m.canDraw3D()) throw new Error("no WebGL");
          return m.createBowl(el, cv, {
            phone: isPhone(),
            reduce: reducedMotion(),
            view: live.current,
            shot: from.current,
            shift: slideFor(from.current),
            onPlace: (id, x, y, on) => {
              at.current.set(id, [x, y, on]);
              respread.current();
            },
          });
        })
        .then((s) => {
          if (dead) return s.dispose();
          scene.current = s;
          setGl("on");
        })
        .catch(() => !dead && setGl("off"));
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const viaIdle = typeof w.requestIdleCallback === "function";
    const idle = viaIdle ? w.requestIdleCallback!(start, { timeout: 600 }) : window.setTimeout(start, 120);
    return () => {
      dead = true;
      cancelAnimationFrame(settle.current);
      if (viaIdle) w.cancelIdleCallback?.(idle);
      else window.clearTimeout(idle);
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);

  const sig = JSON.stringify(view);
  useEffect(() => {
    scene.current?.set(live.current);
  }, [sig, gl]);

  useEffect(() => {
    scene.current?.shot(shot, slideFor(shot));
  }, [shot, gl]);

  // Pointing at a helmet lifts it and shows its tag; pressing it opens that starter. The nearest one within reach.
  const near = (e: { clientX: number; clientY: number }, reach: number): string | null => {
    const box = host.current?.getBoundingClientRect();
    if (!box) return null;
    let best: string | null = null;
    let d = reach;
    for (const [id, [x, y, on]] of at.current) {
      if (!on || id === "ball") continue;
      const q = Math.hypot(e.clientX - box.left - x, e.clientY - box.top - y - 22);
      if (q < d) {
        d = q;
        best = id;
      }
    }
    return best;
  };
  const point = (id: string | null) => {
    if (hotNow.current === id) return;
    hotNow.current = id;
    setHot(id);
    scene.current?.hover(id);
  };
  const press = useRef<[number, number] | null>(null);
  useEffect(() => {
    if (at.current.size) respread.current();
  }, [hot, shot]);

  const ref = (id: string) => (el: HTMLElement | null) => {
    if (!el) {
      els.current.delete(id);
      return;
    }
    els.current.set(id, el);
    if (at.current.size) respread.current();
  };

  return (
    <section className="gd-bowl" data-gl={gl} data-shot={shot} aria-label={`The bowl: this week's matchup. ${label}`}>
      <div className="gd-bowl-flat" aria-hidden="true">
        <i className="gd-bowl-sky" />
        <i className="gd-bowl-stands" />
        <i className="gd-bowl-field" />
      </div>
      <div
        ref={host}
        className="gd-bowl-host"
        data-hot={hot ? "" : undefined}
        onPointerMove={(e) => e.pointerType !== "touch" && point(near(e, 34))}
        onPointerLeave={() => point(null)}
        onPointerDown={(e) => (press.current = [e.clientX, e.clientY])}
        onPointerUp={(e) => {
          const p = press.current;
          press.current = null;
          // A drag turns the stadium; only a press that stayed put picks somebody.
          if (!p || Math.hypot(e.clientX - p[0], e.clientY - p[1]) > 6) return;
          const id = near(e, e.pointerType === "touch" ? 44 : 34);
          if (id) onMan(id);
        }}
      >
        <canvas ref={canvas} className="gd-bowl-gl" aria-hidden="true" />
      </div>
      <ul className="gd-bowl-tags" aria-label="Both lineups on the field">
        {[...ups.mine, ...ups.theirs].map((x) => {
          const id = manId(x);
          const { p, tok } = x;
          const shown = view.live ? x.pts : tok.proj;
          const what = p ? `${x.mine ? "Yours" : "Theirs"}: ${tok.slot} ${p.name}${tok.state ? `, ${tok.state === "out" && p.inj ? INJ[p.inj] : MARK[tok.state]}` : ""}. ${view.live ? `${pts(x.pts)} scored, ` : ""}FantasyPros ${pts(fpPts(p))}${x.risk ? ", late-game risk" : ""}` : `${tok.slot}: empty`;
          return (
            <li key={id}>
              <button type="button" ref={ref(id)} className={`gd-pin${x.mine ? "" : " is-theirs"}${hot === id ? " is-hot" : ""}`} data-mark={tok.state || (p && onBye(p, week) ? "bye" : undefined)} onClick={() => onMan(id)} onFocus={() => point(id)} onBlur={() => point(null)} aria-label={what}>
                <b>{p ? pts(shown) : "–"}</b>
                <small>{p ? surname(p.name) : `${tok.slot} empty`}</small>
                {tok.state === "sit" && <em>Sit</em>}
                {tok.state === "out" && p?.inj && <em>{INJ[p.inj]}</em>}
                {tok.state === "bye" && <em>Bye</em>}
              </button>
            </li>
          );
        })}
      </ul>
      {children}
    </section>
  );
}

const rankOf = (id: string) => (id.startsWith("t:") ? 1 : 0);

/** How far the picture slides to stay clear of what is laid over it: right for the game's corner, left for an open view. */
const slideFor = (shot: BowlShot) => (isPhone() ? 0 : shot === "game" ? -0.16 : 0.19);
