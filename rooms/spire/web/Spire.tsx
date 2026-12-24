import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { answered } from "../../../api/_spire/shape.ts";
import { useHide } from "@ceo/engine/web/hide.ts";
import { flashAt, outsideNow, useOutside } from "@ceo/engine/web/home/outside.ts";
import { useRoomViews } from "@ceo/engine/web/roomViews.ts";
import { useRoomShown, useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { agendaOf, dollars, FLOORS, gaugesOf, latest, lineOf, platformName, postKey, postTitle, useFloors, type Agendum, type Floor, type Told } from "../data/floors.ts";
import { startInvoices, useInvoices } from "../data/invoices.ts";
import { InvoicesSection } from "./InvoicesSection.tsx";
import { moodOf, weatherOf } from "./mood.ts";
import { BoardPanel, CostsPanel, IdeasPanel, inOrder, ShowPanel, TowerPanel } from "./panels.tsx";
import { tiles } from "./places.ts";
import type { Insets, SpireFacts, SpireStage, Tip } from "./stage.ts";
import "./spire.css";

/** Drawn on a 24-unit square, for the phone's bar. */
const FLOOR_ICON: Record<Floor, ReactNode> = {
  tower: <path d="M12 2.5c-3.4 4.6-4.6 9-2.6 13.2.7 1.6.8 3.6.2 5.8M12 2.5c3.4 4.6 4.6 9 2.6 13.2-.7 1.6-.8 3.6-.2 5.8M8.6 9.5h6.8M8.7 14h6.6" />,
  boardroom: <path d="M5.5 13.5c0-1.7 2.9-3 6.5-3s6.5 1.3 6.5 3-2.9 3-6.5 3-6.5-1.3-6.5-3zM8 7.5V5M12 7V4.5M16 7.5V5M8 21v-2M16 21v-2M12 21.5v-2" />,
  ideas: <path d="M9 17.5h6M10 20.2h4M8.8 14.6A5.8 5.8 0 1 1 15.2 14.6c-.7.6-.9 1.3-.9 2.9H9.7c0-1.6-.2-2.3-.9-2.9z" />,
  show: <path d="M7.5 4h9v16h-9zM10.5 9l3.8 3-3.8 3z" />,
  invoices: <path d="M7 4h10v16l-2.5-1.7L12 20l-2.5-1.7L7 20zM10 9h4M10 13h4" />,
  costs: <path d="M5 19h14M7.5 19v-5M12 19V9M16.5 19V5" />,
};

/**
 * The Spire (#1374): the business as one slender tower above the clouds. From outside each of its five floors is lit and
 * tagged; inside, the lift goes down from the boardroom (what there is to decide) through the ideas, the show and the
 * invoices to what the AI costs. The rooms are finished pictures with his real things live in them (stage.ts, live.ts);
 * the words for the floor in view stand beside it. Everything on it is read live and nothing is made up. The invoices'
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
  const tags = useRef<HTMLDivElement>(null);
  const wall = useRef<HTMLDivElement>(null);
  const scene = useRef<SpireStage | null>(null);
  // The weather and the hour where Nikita is, the same on every page.
  const out = useOutside(shown), weather = useMemo(() => weatherOf(out.look), [out.look]), mood = moodOf(out.alt);
  const [gl, setGl] = useState<"wait" | "on" | "none">("wait");
  const [made, setMade] = useState(false);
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
    const beside = p.width < r.width * 0.7;
    // On a phone the picture stops where the words begin, a little behind their edge.
    root.current!.style.setProperty("--sp-foot", beside ? "0px" : `${Math.max(0, r.bottom - p.top - 24)}px`);
    return beside ? { top: 0, right: r.right - p.left, bottom: s ? r.bottom - s.top : 0, left: 0 } : { top: 0, right: 0, bottom: 24, left: 0 };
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
    void import("./stage.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const now = outsideNow(), s = new m.SpireStage(canvas.current, { tags: tags.current, wall: wall.current }, { onGo: go, onPick: setPick, onOver, onReady: (ok) => !gone && setGl(ok ? "on" : "none") }, reduced(), { floor: "tower", mood: moodOf(now.alt) });
        s.setWeather(weatherOf(now.look));
        scene.current = s;
        s.setInsets(insets());
        ro = new ResizeObserver(() => s.setInsets(insets()));
        for (const el of [root.current, panel.current, strip.current]) if (el) ro.observe(el);
        setMade(true);
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      ro?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [go, insets, onOver]);
  useEffect(() => scene.current?.setShown(shown), [shown, made]);
  useEffect(() => {
    scene.current?.go(at);
    if (panel.current) panel.current.scrollTop = 0;
  }, [at, made]);
  const facts = useMemo(
    (): SpireFacts => ({
      agenda: agendaOf(told).map(({ id, floor, title }) => ({ id, floor, title })),
      needs: { invoices: lineOf("invoices", told).needs, costs: lineOf("costs", told).needs },
      ideas: ideas.state === "ready" ? inOrder(ideas.data).flatMap((i) => (i.stage === "shelf" ? [] : [{ id: i.id, title: i.title, stage: i.stage, answered: answered(i) }])) : [],
      piles: status?.paypal === "live" ? { drafts: status.drafts, open: status.open, overdue: status.overdue, paid: status.paid } : null,
      gauges: costs.state === "ready" ? gaugesOf(costs.data) : [],
      spent: costs.state === "ready" ? dollars(costs.data.month.usd) : "",
      hide,
    }),
    [told, ideas, costs, status, hide],
  );
  useEffect(() => scene.current?.set(facts), [facts, made]);
  useEffect(() => scene.current?.mark(point ?? pick), [point, pick, facts, made]);
  useEffect(() => scene.current?.setMood(mood), [mood, made]);
  useEffect(() => scene.current?.setWeather(weather, () => flashAt(Date.now() / 1000)), [weather, made]);
  // The show's latest posts play on its screen, the best one largest.
  const posts = useMemo(() => {
    const all = show.state === "ready" ? latest(show.data.posts, 13) : [], best = all.reduce((b, p, i) => (p.views > (all[b]?.views ?? -1) ? i : b), -1);
    return tiles(all.length, best).map((at, i) => ({ p: all[i]!, at }));
  }, [show]);
  const openAgendum = useCallback(
    (a: Agendum) => {
      go(a.floor);
      if (a.pick) setPick(a.pick);
    },
    [go],
  );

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
            ...(ideas.state === "ready" && { "the board's agenda": agendaOf(told).map((a) => a.title).join("; ") || "nothing to decide" }),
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
      <div className="sp-hall" ref={root} data-gl={gl} data-sky={out.kind}>
        <h1 className="sp-title">The Spire</h1>
        <canvas ref={canvas} className="sp-cv" aria-hidden="true" />
        <div className="sp-wall" ref={wall} data-private={hide || undefined}>
          {posts.map(({ p, at: t }) => (
            <button key={postKey(p)} type="button" data-col={t.col} data-row={t.row} data-span={t.span} data-on={(point ?? pick) === postKey(p) || undefined} onClick={() => setPick(postKey(p))} aria-label={`${postTitle(p)}, ${platformName(p.platform)}`}>
              {p.thumb && <img src={p.thumb} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={(e) => e.currentTarget.remove()} />}
              <span>{postTitle(p)}</span>
              {!hide && <b>{p.views.toLocaleString("en-US")}</b>}
            </button>
          ))}
        </div>
        <div className="sp-tags" ref={tags}>
          {FLOORS.flatMap((f) => {
            if (f.id === "tower") return [];
            const l = lineOf(f.id, told);
            return [
              <button key={f.id} type="button" data-stop={f.id} data-needs={l.needs || undefined} onClick={() => go(f.id)}>
                <i aria-hidden="true" />
                <b>{f.name}</b>
                {l.short && !(hide && f.id !== "ideas") && <span>{l.short}</span>}
              </button>,
            ];
          })}
        </div>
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
            ) : at === "boardroom" ? (
              <BoardPanel told={told} onOpen={openAgendum} onPoint={setPoint} />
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
