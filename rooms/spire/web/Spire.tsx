import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { answered } from "../../../api/_spire/shape.ts";
import { useHide } from "@ceo/engine/web/hide.ts";
import { useRoomViews } from "@ceo/engine/web/roomViews.ts";
import { useRoomShown, useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { FLOORS, followersOf, gaugesOf, latest, lineOf, postKey, postTitle, useFloors, type Floor, type Told } from "../data/floors.ts";
import { startInvoices, useInvoices } from "../data/invoices.ts";
import { InvoicesSection } from "./InvoicesSection.tsx";
import { CostsPanel, IdeasPanel, inOrder, ShowPanel, TowerPanel } from "./panels.tsx";
import type { TowerFacts } from "./towerFloors.ts";
import type { Insets, Tip, TowerScene } from "./towerScene.ts";
import "./spire.css";

/** Drawn on a 24-unit square, for the phone's bar. */
const FLOOR_ICON: Record<Floor, ReactNode> = {
  tower: <path d="M12 3v3M10 6h4v4h-4zM8.5 10h7v5h-7zM7 15h10v5H7zM11 20v-2.5h2V20" />,
  ideas: <path d="M9 17.5h6M10 20.2h4M8.8 14.6A5.8 5.8 0 1 1 15.2 14.6c-.7.6-.9 1.3-.9 2.9H9.7c0-1.6-.2-2.3-.9-2.9z" />,
  show: <path d="M7.5 4h9v16h-9zM10.5 9l3.8 3-3.8 3z" />,
  invoices: <path d="M7 4h10v16l-2.5-1.7L12 20l-2.5-1.7L7 20zM10 9h4M10 13h4" />,
  costs: <path d="M5 19h14M7.5 19v-5M12 19V9M16.5 19V5" />,
};

/**
 * The Spire (#1374): the business as a tower above the clouds, its front cut away over four floors (towerScene.ts):
 * the ideas, the show, the invoices and what the AI costs. The strip at the foot is the lift, or a tap on a floor; the
 * words for the floor in view stand beside it. Everything on it is read live and nothing is made up. The invoices'
 * counts are public (docs/PAYPAL.md); the rest is behind his passkey. The Lattice only ever sees those counts.
 */

const REREAD_MS = 5 * 60_000;
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function Spire() {
  const auth = useDeskAuth((s) => s.auth.status);
  const hide = useHide((s) => s.on);
  const shown = useRoomShown();
  const [at, setAt] = useState<Floor>("tower");
  const [pick, setPick] = useState<string | null>(null);
  const [point, setPoint] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const { ideas, show, costs, refresh, forget } = useFloors();
  const load = useInvoices((s) => s.load);
  const status = useInvoices((s) => s.status);
  const told = useMemo((): Told => ({ ideas, show, costs, load, status }), [ideas, show, costs, load, status]);
  const locked = auth !== "in" && ideas.state === "wait";

  useEffect(() => startInvoices(), []);
  useEffect(() => {
    if (auth === "out") forget();
    if (auth !== "in" || !shown) return;
    void refresh();
    const seen = () => document.visibilityState === "visible" && void refresh();
    const t = window.setInterval(seen, REREAD_MS);
    return () => window.clearInterval(t);
  }, [auth, shown, refresh, forget]);

  /* ── the scene ── */
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLElement>(null);
  const strip = useRef<HTMLElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const scene = useRef<TowerScene | null>(null);
  const [gl, setGl] = useState<"wait" | "on" | "none">("wait");
  useSceneReady(gl !== "wait");
  const go = useCallback((f: Floor) => {
    setAt(f);
    setPick(null);
    setPoint(null);
  }, []);
  // A phone has one bar, the Desk's: its Spire button is the lift.
  const phone = useRoomViews("spire", FLOORS.map((f) => ({ id: f.id, label: f.name, icon: FLOOR_ICON[f.id] })), at, (id) => go(id as Floor));
  const insets = useCallback((): Insets => {
    const r = root.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect(), s = strip.current?.getBoundingClientRect();
    if (!r || !p) return { top: 0, right: 0, bottom: 0, left: 0 };
    return p.width < r.width * 0.7 ? { top: 0, right: r.right - p.left, bottom: s ? r.bottom - s.top : 0, left: 0 } : { top: 0, right: 0, bottom: r.bottom - p.top, left: 0 };
  }, []);
  // Written straight to the label: it follows the pointer.
  const onOver = useCallback((t: Tip | null, x: number, y: number) => {
    const el = tip.current, r = root.current?.getBoundingClientRect();
    if (!el || !r) return;
    el.hidden = !t;
    if (!t) return;
    el.firstElementChild!.textContent = t.name;
    el.lastElementChild!.textContent = t.says;
    el.style.translate = `${Math.min(x - r.left + 16, r.width - el.offsetWidth - 12)}px ${Math.max(12, y - r.top - el.offsetHeight - 12)}px`;
  }, []);
  useEffect(() => {
    let gone = false;
    let ro: ResizeObserver | null = null;
    void import("./towerScene.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const s = new m.TowerScene(canvas.current, { onGo: go, onPick: setPick, onOver }, reduced());
        scene.current = s;
        s.setInsets(insets());
        ro = new ResizeObserver(() => s.setInsets(insets()));
        for (const el of [root.current, panel.current, strip.current]) if (el) ro.observe(el);
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      ro?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [go, insets, onOver]);
  useEffect(() => scene.current?.setShown(shown), [shown, gl]);
  useEffect(() => {
    scene.current?.go(at);
    if (panel.current) panel.current.scrollTop = 0;
  }, [at, gl]);
  const facts = useMemo((): TowerFacts => {
    const of = (f: Exclude<Floor, "tower">) => lineOf(f, told);
    return {
      signs: { ideas: of("ideas").short, show: hide ? "" : of("show").short, invoices: hide ? "" : of("invoices").short, costs: hide ? "" : of("costs").short },
      needs: { ideas: false, show: false, invoices: of("invoices").needs, costs: of("costs").needs },
      ideas: ideas.state === "ready" ? inOrder(ideas.data).flatMap((i) => (i.stage === "shelf" ? [] : [{ id: i.id, title: i.title, stage: i.stage, answered: answered(i) }])) : [],
      posts: show.state === "ready" ? latest(show.data.posts).reverse().map((p) => ({ id: postKey(p), title: postTitle(p), views: p.views, platform: p.platform })) : [],
      followers: show.state === "ready" ? followersOf(show.data.profiles) : null,
      piles: status?.paypal === "live" ? { drafts: status.drafts, open: status.open, overdue: status.overdue, paid: status.paid } : null,
      gauges: costs.state === "ready" ? gaugesOf(costs.data) : [],
      hide,
    };
  }, [told, ideas, show, costs, status, hide]);
  useEffect(() => scene.current?.set(facts), [facts, gl]);
  useEffect(() => scene.current?.mark(point ?? pick), [point, pick, facts, gl]);
  // The sky keeps the hour.
  useEffect(() => {
    if (!shown) return;
    scene.current?.setTime(new Date());
    const t = window.setInterval(() => scene.current?.setTime(new Date()), REREAD_MS);
    return () => window.clearInterval(t);
  }, [shown, gl]);

  // Escape steps back out to the whole tower.
  useEffect(() => {
    if (at === "tower" || !shown) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as HTMLElement | null)?.closest?.("input, select, textarea")) return;
      go("tower");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [at, shown, go]);

  const open = at === "ideas" && pick && ideas.state === "ready" ? ideas.data.find((i) => i.id === pick) : undefined;
  useScreenContext(
    shown
      ? {
          room: "spire",
          tab: FLOORS.find((f) => f.id === at)!.name,
          fields: { invoices: lineOf("invoices", told).line },
          private: {
            ...(ideas.state === "ready" && { ideas: lineOf("ideas", told).line }),
            ...(open && { "idea in view": open.title }),
            ...(show.state === "ready" && { show: lineOf("show", told).line }),
            ...(costs.state === "ready" && { costs: lineOf("costs", told).line }),
          },
        }
      : null,
  );

  const name = FLOORS.find((f) => f.id === at)!.name;
  return (
    <div className="wv-page rm rm-spire sp-page" data-room="spire">
      <div className="sp-hall" ref={root} data-gl={gl}>
        <h1 className="sp-title">The Spire</h1>
        <canvas ref={canvas} className="sp-cv" aria-hidden="true" />
        <div className="sp-tip" ref={tip} aria-hidden="true" hidden>
          <b />
          <span />
        </div>
        <aside className="sp-panel" ref={panel} aria-label={name}>
          <div className="sp-words" key={at}>
            {at === "tower" ? (
              <TowerPanel told={told} locked={locked} onGo={go} />
            ) : locked ? (
              <h2>{name}</h2>
            ) : at === "ideas" ? (
              <IdeasPanel read={ideas} open={pick} onOpen={setPick} onPoint={setPoint} />
            ) : at === "show" ? (
              <ShowPanel read={show} pick={pick} onPoint={setPoint} />
            ) : at === "invoices" ? (
              <InvoicesSection line={lineOf("invoices", told).line} pile={pick} onAll={() => setPick(null)} />
            ) : (
              <CostsPanel read={costs} pick={pick} onPoint={setPoint} />
            )}
            {locked &&
              (auth === "out" ? (
                asking ? (
                  <DeskSignIn compact onDone={() => setAsking(false)} onCancel={() => setAsking(false)} />
                ) : (
                  <>
                    <p>Sign in to turn the lights on.</p>
                    <button type="button" className="sp-btn is-main" onClick={() => setAsking(true)}>
                      Sign in
                    </button>
                  </>
                )
              ) : (
                <p>{auth === "off" ? "The floors run on the live Desk only." : "Turning the lights on…"}</p>
              ))}
          </div>
        </aside>
        {!phone && (
          <nav className="sp-views" ref={strip} aria-label="The lift">
            {FLOORS.map((f) => (
              <button key={f.id} type="button" aria-pressed={at === f.id} onClick={() => go(f.id)}>
                {f.name}
              </button>
            ))}
          </nav>
        )}
      </div>
    </div>
  );
}
