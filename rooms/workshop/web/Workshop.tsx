import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type ReactNode } from "react";
import { useOutside } from "@ceo/engine/web/home/outside.ts";
import { loadOfficeWall } from "@ceo/engine/web/home/officePlan.ts";
import { useHide } from "@ceo/engine/web/hide.ts";
import { useRoomViews } from "@ceo/engine/web/roomViews.ts";
import { useRoomShown, useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { coverSrc, isBusy, loadBench, pictureSrc, printerNamed, PRINTERS, sendBench, spoolLow, STAGES, type BenchAct, type BenchLoad } from "./bench.ts";
import type { BenchFacts, BenchScene, Insets, Station } from "./benchScene.ts";
import { CheckPanel, useChecked } from "./CheckPanel.tsx";
import { FilamentPanel, PrinterPanel, PrintsPanel, QueuePanel } from "./panels.tsx";
import { grownOf, screenOf, spoolName, STATE_WORDS } from "./words.ts";
import "./workshop.css";

/**
 * The Workshop (#1366): Nikita's 3D printing, in 3D in the office where his P2S stands (benchScene.ts). Five places in
 * it, the way a print goes: what to print, checking a model, the printer, the filament, the finished prints. The strip at the foot walks
 * between them, or a tap on the thing itself; the words for the one in view stand beside it. On a phone the Desk's own
 * bar opens the five instead (roomViews.ts). Checking a model needs no sign-in and keeps the file here; the rest is his passkey's.
 */

const STOPS: { id: Station; name: string }[] = [
  { id: "queue", name: "To print" },
  { id: "check", name: "Check a model" },
  { id: "printer", name: "Printer" },
  { id: "filament", name: "Filament" },
  { id: "prints", name: "Prints" },
];
/** Drawn on a 24-unit square, for the phone's bar. */
const STOP_ICON: Record<Station, ReactNode> = {
  queue: <path d="M5 7.5l1.5 1.5L9 6M5 15.5l1.5 1.5L9 14M12 8h7M12 16h7" />,
  check: <path d="M12 4.5 18.5 8v7L12 18.5 5.5 15V8zM5.5 8l6.5 3.5L18.5 8M12 11.5v7" />,
  printer: <path d="M5 5h14v14H5zM8 8h8M12 8v3M8 16h8M10 16v-2.5h4V16" />,
  filament: <path d="M12 4.5a7.5 7.5 0 1 0 0 15 7.5 7.5 0 0 0 0-15zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM12 19.5h8" />,
  prints: <path d="M4 18.5h16M6 18.5v-6h5v6M13 18.5V7h5v11.5" />,
};
const REREAD_MS = 60_000;
const reduced = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]/g, "") === b.toLowerCase().replace(/[^a-z0-9]/g, "");

/** The bench is lit as it is built, so it is built again when Nikita is somewhere else (#1386). */
export function Workshop() {
  return <Bench key={useOutside(false).place} />;
}

function Bench() {
  const auth = useDeskAuth((s) => s.auth.status);
  const hide = useHide((s) => s.on);
  const shown = useRoomShown();
  const [load, setLoad] = useState<BenchLoad>({ state: "idle" });
  const [at, setAt] = useState<Station>("printer");
  const [pick, setPick] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [asking, setAsking] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const view = load.state === "ready" ? load.view : null;
  const printer = printerNamed(view?.printer) ?? PRINTERS[0]!;
  const checked = useChecked(printer);

  /* ── the bench's facts ── */
  const again = useRef(0);
  const refresh = useCallback(async () => {
    const l = await loadBench();
    setNow(Date.now());
    if (l.state === "out") return useDeskAuth.getState().lost();
    setLoad((cur) => (l.state === "failed" && cur.state === "ready" ? cur : l));
    // The account is being read as this answers: look again shortly, a few times at most.
    if (l.state === "ready" && l.view.reading && again.current < 4) {
      again.current++;
      window.setTimeout(() => void refresh(), 4_000);
    } else again.current = 0;
  }, []);
  useEffect(() => {
    if (auth !== "in" || !shown) return;
    void refresh();
    const seen = () => document.visibilityState === "visible" && void refresh();
    const t = window.setInterval(seen, REREAD_MS);
    document.addEventListener("visibilitychange", seen);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", seen);
    };
  }, [auth, shown, refresh]);
  useEffect(() => {
    if (auth === "out") setLoad({ state: "idle" });
  }, [auth]);
  const send = useCallback(async (b: BenchAct) => {
    const r = await sendBench(b);
    setNow(Date.now());
    if (r.ok && r.view) setLoad({ state: "ready", view: r.view });
    else if (!r.ok && r.error === "out") useDeskAuth.getState().lost();
    return r;
  }, []);

  /* ── the scene ── */
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLElement>(null);
  const strip = useRef<HTMLElement>(null);
  const scene = useRef<BenchScene | null>(null);
  const [gl, setGl] = useState<"wait" | "on" | "none">("wait");
  useSceneReady(gl !== "wait");
  const go = useCallback((s: Station) => {
    setAt(s);
    setPick(null);
  }, []);
  // A phone has one bar, the Desk's: its Workshop button opens the stops.
  const phone = useRoomViews("workshop", STOPS.map((s) => ({ id: s.id, label: s.name, icon: STOP_ICON[s.id] })), at, (id) => go(id as Station));
  const insets = useCallback((): Insets => {
    const r = root.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect(), s = strip.current?.getBoundingClientRect();
    if (!r || !p) return { top: 0, right: 0, bottom: 0, left: 0 };
    return p.width < r.width * 0.7 ? { top: 0, right: r.right - p.left, bottom: s ? r.bottom - s.top : 0, left: 0 } : { top: 0, right: 0, bottom: r.bottom - p.top, left: 0 };
  }, []);
  useEffect(() => {
    let gone = false;
    let ro: ResizeObserver | null = null;
    void Promise.all([import("./benchScene.ts"), loadOfficeWall()])
      .then(async ([m, wall]) => {
        if (gone || !canvas.current) return;
        const s = new m.BenchScene(canvas.current, { onGo: go, onPick: (_, id) => setPick(id) }, reduced(), wall);
        scene.current = s;
        s.setInsets(insets());
        ro = new ResizeObserver(() => s.setInsets(insets()));
        for (const el of [root.current, panel.current, strip.current]) if (el) ro.observe(el);
        await s.ready;
        if (gone) return;
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      ro?.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [go, insets]);
  useEffect(() => scene.current?.setShown(shown), [shown, gl]);
  const { look: outside } = useOutside(shown);
  useEffect(() => scene.current?.setWeather(outside), [outside, gl]);
  useEffect(() => {
    scene.current?.go(at);
    if (panel.current) panel.current.scrollTop = 0;
  }, [at, gl]);
  const live = view?.live ?? null;
  const facts = useMemo((): BenchFacts => {
    const busy = live !== null && isBusy(live.state), fed = live?.trays.find((t) => t.now) ?? live?.trays[0];
    return {
      busy,
      on: live !== null && live.state !== "offline",
      grown: Math.round(grownOf(live) * 500) / 500,
      color: fed?.color ?? "#e3c98d",
      screen: screenOf(view, printer.name),
      trays: live?.trays ?? [],
      spools: (view?.spools ?? []).filter((s) => !s.loaded || !live?.trays.length).map((s) => ({ id: s.id, color: s.color, left: s.left / s.full, low: spoolLow(s) })),
      cards: (view?.jobs ?? []).map((j) => ({ id: j.id, stage: STAGES.indexOf(j.stage), title: j.title, picture: j.picture ? pictureSrc(j.id, j.movedAt) : null })),
      prints: (view?.prints ?? []).filter((p) => p.result !== "running").slice(0, 8).map((p) => ({ id: p.id, title: p.title, cover: p.cover ? coverSrc(p.id) : null, colors: p.colors, failed: p.result === "failed" })),
      plate: printer.plate,
      hide,
    };
  }, [view, live, printer, hide]);
  useEffect(() => scene.current?.set(facts), [facts, gl]);
  const { stood } = checked;
  useEffect(() => scene.current?.setModel(stood), [stood, gl]);
  // Checked here first, a print grows in its own shape.
  const own = stood && facts.busy && live && same(stood.name, live.title) && stood.kinds.length < 250_000 ? stood.soup : null;
  useEffect(() => scene.current?.setPrintShape(own), [own, gl]);

  // Escape steps back to the printer.
  useEffect(() => {
    if (at === "printer" || !shown) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as HTMLElement | null)?.closest?.("input, select, textarea")) return;
      go("printer");
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [at, shown, go]);

  const file = (e: DragEvent) => [...e.dataTransfer.types].includes("Files");
  const jobs = view?.jobs.filter((j) => j.stage !== "printed") ?? [];
  const low = view?.spools.filter(spoolLow) ?? [];
  useScreenContext(
    shown
      ? {
          room: "workshop",
          tab: STOPS.find((s) => s.id === at)!.name,
          fields: { printer: printer.name, ...(live && { state: STATE_WORDS[live.state], ...(live.percent !== null && { percent: live.percent }) }) },
          private: {
            ...(live?.title && { print: live.title }),
            ...(jobs.length > 0 && { "to print": jobs.slice(0, 10).map((j) => j.title) }),
            ...(low.length > 0 && { "low filament": low.slice(0, 6).map(spoolName) }),
            ...(at === "check" && stood && { model: stood.name, problems: stood.findings.filter((f) => !f.ok).map((f) => f.title) }),
          },
        }
      : null,
  );

  const p = { now, send };
  return (
    <div
      className="wv-page rm rm-workshop ws-page"
      data-room="workshop"
      onDragOver={(e) => {
        if (!file(e)) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => e.currentTarget.contains(e.relatedTarget as Node | null) || setOver(false)}
      onDrop={(e) => {
        if (!file(e)) return;
        e.preventDefault();
        setOver(false);
        go("check");
        void checked.take(e.dataTransfer.files[0]);
      }}
    >
      <div className="ws-hall" ref={root} data-gl={gl} data-over={over || undefined}>
        <h1 className="ws-title">Workshop</h1>
        <canvas ref={canvas} className="ws-cv" aria-hidden="true" />
        <aside className="ws-panel" ref={panel} aria-label={STOPS.find((s) => s.id === at)!.name}>
          <div className="ws-words" key={at}>
          {at === "check" ? (
            <CheckPanel
              c={checked}
              printer={printer}
              spools={view?.spools ?? []}
              signedIn={view !== null}
              onAdd={async (title, grams) => (await send({ action: "job-add", job: { title: title.slice(0, 90), stage: "model", grams } })).ok}
            />
          ) : view ? (
            at === "printer" ? (
              <PrinterPanel view={view} {...p} printer={printer} onQueue={() => go("queue")} />
            ) : at === "filament" ? (
              <FilamentPanel view={view} {...p} pick={pick} />
            ) : at === "queue" ? (
              <QueuePanel view={view} {...p} open={pick} onOpen={setPick} />
            ) : (
              <PrintsPanel view={view} {...p} pick={pick} />
            )
          ) : auth === "out" ? (
            <>
              <h2>Your bench is locked</h2>
              <p>Sign in to see the printer, your filament and your list. Checking a model works without it.</p>
              {asking ? (
                <DeskSignIn compact onDone={() => setAsking(false)} onCancel={() => setAsking(false)} />
              ) : (
                <button type="button" className="ws-btn is-main" onClick={() => setAsking(true)}>
                  Sign in
                </button>
              )}
            </>
          ) : (
            <p>{load.state === "off" || auth === "off" ? "The bench isn't answering on this copy of the Desk. Checking a model still works." : load.state === "failed" ? "The bench didn't load. It tries again by itself in a minute." : "Turning the lights on…"}</p>
          )}
          </div>
        </aside>
        {!phone && (
          <nav className="ws-views" ref={strip} aria-label="Along the bench">
            {STOPS.map((s) => (
              <button key={s.id} type="button" aria-pressed={at === s.id} onClick={() => go(s.id)}>
                {s.name}
              </button>
            ))}
          </nav>
        )}
        {over && <p className="ws-dropHint">Drop it on the plate</p>}
      </div>
    </div>
  );
}
