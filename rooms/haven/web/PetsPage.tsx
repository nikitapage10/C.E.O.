import "@fontsource-variable/bodoni-moda";
import "@fontsource-variable/jost";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLite } from "@ceo/engine/web/lite.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { closeClock, useHome, type DeviceReading, type PetHabit } from "@ceo/desk/homeDevices.ts";
import { drinkSay } from "@ceo/desk/petDay.ts";
import { DryDay, FountainDay, WetDay } from "./PetDay.tsx";
import { useFlash } from "./DevicePops.tsx";
import { Said } from "./Said.tsx";
import { ago, pct, waitFor } from "./say.ts";
import { flowing } from "./plates.ts";
import { BOOTHS, postersOf, statesOf, type Booth, type Pets } from "./petBooths.ts";
import { PetsStill } from "./PetsStill.tsx";
import type { Insets, PetStage } from "./petStage.ts";
import "./sheetfull.css";
import "./pets.css";

/**
 * The Pets page: the cat's own dining room at night, a machine in each of four lamp-lit niches with its reading over it
 * in brass. On a computer all four show first and one is picked to walk up to; on a phone it is one at a time, swiped or
 * tapped. An open machine shows what it holds (petStage.ts), and its words, its day and its buttons stand beside it.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const find = (devices: DeviceReading[] | null, kind: DeviceReading["kind"]) => devices?.find((d) => d.kind === kind) ?? null;

/** Everything that wants a hand, in one sentence. */
function sentence({ dry, wet, water, litter }: Pets, habit: PetHabit | null): string {
  const say = [
    dry?.foodLow && "dry food is low",
    water && typeof water.water === "number" && water.water < 25 && "the fountain is low",
    water && (water.filterDays ?? 1) <= 0 && "the fountain's filter is due",
    litter && (litter.drawer ?? 0) >= 85 && "the drawer is full",
  ].filter(Boolean) as string[];
  const drank = drinkSay(water?.online ? water.drankMl : undefined, habit?.usual);
  if (drank?.low) say.unshift("Myshka has drunk far less than usual today");
  if (say.length) return `${say.join(", ").replace(/^./, (c) => c.toUpperCase())}.`;
  return dry || wet || water || litter ? `All good. Last fed ${ago(dry?.lastFed ?? wet?.lastFed)}${drank ? `, and he has drunk ${drank.text}` : ""}.` : "The cat's machines aren't connected yet.";
}

/** A level drawn as a solid rule. */
function Level({ k, v, warn }: { k: string; v: number | null | undefined; warn: boolean }) {
  return (
    <p className={`pt-level${warn ? " is-warn" : ""}`}>
      <span>{k}</span>
      <b>{pct(v)}%</b>
      <i aria-hidden="true">
        <i style={{ width: `${Math.max(0, Math.min(100, v ?? 0))}%` }} />
      </i>
    </p>
  );
}

/** What each number is about, under it. */
const WORD: Record<Booth, string> = { dry: "Dry", wet: "Wet", fountain: "Water", litter: "Litter" };

export function PetsPage({ devices, asking = false, petlibro, whisker }: { devices: DeviceReading[] | null; asking?: boolean; petlibro: string; whisker: string }) {
  const act = useHome((s) => s.act);
  const busy = useHome((s) => s.busy);
  const habit = useHome((s) => s.view?.habit ?? null);
  const phone = useIsPhone();
  const shown = useRoomShown();
  const pets = useMemo<Pets>(() => ({ dry: find(devices, "dry-feeder"), wet: find(devices, "wet-feeder"), water: find(devices, "fountain"), litter: find(devices, "litter") }), [devices]);
  const { dry, wet, water, litter } = pets;
  const [cycled, flashCycled] = useFlash(9000);
  const posters = useMemo(() => postersOf(pets), [pets]);
  const [pick, setPick] = useState<Booth | null>(null);
  // One at a time on a phone, starting with whatever wants a hand.
  const at: Booth | null = pick ?? (phone ? (BOOTHS.find((b) => posters[b.id].warn)?.id ?? "dry") : null);

  /* ── the stage ── */
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLElement>(null);
  const stage = useRef<PetStage | null>(null);
  const [gl, setGl] = useState<"idle" | "on" | "none">("idle");
  const insets = useCallback((): Insets => {
    const r = root.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect(), h = head.current?.getBoundingClientRect();
    if (!r || !h) return { top: 0, right: 0, bottom: 0, left: 0 };
    if (!p) return { top: 0, right: 0, bottom: 0, left: 0 };
    return p.width < r.width * 0.7 ? { top: h.bottom - r.top, right: r.right - p.left, bottom: 0, left: 0 } : { top: h.bottom - r.top, right: 0, bottom: 0, left: 0 };
  }, []);
  const step = useCallback((by: 1 | -1) => setPick((p) => BOOTHS[(BOOTHS.findIndex((b) => b.id === (p ?? atNow.current ?? "dry")) + by + BOOTHS.length) % BOOTHS.length]!.id), []);
  const atNow = useRef(at);
  atNow.current = at;
  // A Mac that struggles with the 3D gets pictures of the same room, and so does a browser that can't draw it at all.
  const lite = useLite(), still = lite || gl === "none";
  useEffect(() => {
    if (lite) return setGl("idle");
    let gone = false, ro: ResizeObserver | null = null;
    void import("./petStage.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const s = new m.PetStage(canvas.current, { onPick: setPick, onSwipe: step }, reduce());
        stage.current = s;
        s.setInsets(insets());
        ro = new ResizeObserver(() => s.setInsets(insets()));
        for (const el of [root.current, head.current]) if (el) ro.observe(el);
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      ro?.disconnect();
      stage.current?.dispose();
      stage.current = null;
    };
  }, [insets, step, lite]);
  useEffect(() => {
    stage.current?.set(statesOf(pets, cycled));
    stage.current?.setPosters(posters);
  }, [pets, posters, cycled, gl]);
  useEffect(() => {
    stage.current?.setFocus(at);
    stage.current?.setInsets(insets());
    panel.current?.scrollTo({ top: 0 });
  }, [at, phone, gl, insets]);
  useEffect(() => stage.current?.setShown(shown), [shown, gl]);
  useEffect(() => {
    if (!shown || !at) return;
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest("input, textarea, [contenteditable]")) return;
      if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else if (e.key === "Escape" && pick && !phone) {
        // The first Escape steps back to all four; the page closes on the next.
        e.stopPropagation();
        setPick(null);
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [at, pick, phone, shown, step]);

  const waterAlerts = water?.alerts.filter((a) => !(a === "filter due" && water.filterDays !== undefined) && !(a === "needs a clean" && water.cleanDays !== undefined)) ?? [];
  const dryLeft = dry ? Math.max(0, (dry.manualCap ?? 2) - (dry.manualToday ?? 0)) : 0;
  const body: Record<Booth, () => ReactNode> = {
    dry: () =>
      dry ? (
        <>
          <p className="pt-state">{!dry.online ? "Offline" : dry.foodLow ? "The hopper is running low." : "Plenty in the hopper."}</p>
          <p className="pt-note">
            {dry.lastFed ? `Last fed ${ago(dry.lastFed)}.` : "Not fed yet."} {dryLeft === 1 ? "1 extra portion" : `${dryLeft} extra portions`} left today.
          </p>
          <div className="pt-acts">
            <button type="button" className="pt-btn" disabled={!dry.online || busy !== null || dryLeft <= 0} onClick={() => void act("feeder.feed", dry.id).then((ok) => ok && stage.current?.feed())}>
              Feed 1 portion
            </button>
          </div>
          <Said />
          <DryDay d={dry} />
        </>
      ) : (
        <p className="pt-state">{asking ? "Asking the machine…" : waitFor("Petlibro", petlibro)}</p>
      ),
    wet: () =>
      wet ? (
        <>
          <p className="pt-state" data-testid="wet-state">
            {!wet.online ? "offline" : wet.closesAt ? `Open, closes at ${closeClock(wet.closesAt)}` : wet.state}
          </p>
          <p className="pt-note">
            {wet.lastFed ? `Last opened ${ago(wet.lastFed)}.` : "Not opened yet."} {wet.manualToday ?? 0} of {wet.manualCap ?? 2} extra openings used today.
          </p>
          {/* An opening from here closes itself after two hours (#713): Open again restarts them, Close shuts it now. */}
          <div className="pt-acts">
            <button type="button" className="pt-btn" disabled={!wet.online || busy !== null || (wet.closesAt ? false : wet.state === "lid open" || (wet.manualToday ?? 0) >= (wet.manualCap ?? 2))} onClick={() => void act("wet.open", wet.id)}>
              {wet.closesAt ? "Two more hours" : "Open for 2 hours"}
            </button>
            {wet.state === "lid open" && (
              <button type="button" className="pt-btn is-line" disabled={!wet.online || busy !== null} onClick={() => void act("wet.close", wet.id)}>
                Close
              </button>
            )}
          </div>
          <Said />
          <WetDay d={wet} />
        </>
      ) : (
        <p className="pt-state">{asking ? "Asking the machine…" : waitFor("Petlibro", petlibro)}</p>
      ),
    fountain: () =>
      water ? (
        <>
          <p className="pt-state">{!water.online ? "Offline" : flowing(water) ? "Flowing" : water.state}</p>
          {water.filterDays === undefined && <Level k="Filter" v={water.filter} warn={(water.filter ?? 100) < 15} />}
          {waterAlerts.length > 0 && <p className="pt-note is-warn">{waterAlerts.join(", ")}</p>}
          <FountainDay d={water} habit={habit} />
        </>
      ) : (
        <p className="pt-state">{asking ? "Asking the machine…" : waitFor("Petlibro", petlibro)}</p>
      ),
    litter: () =>
      litter ? (
        <>
          <p className="pt-state">{!litter.online ? "Offline" : litter.state === "cat-inside" ? "Cat inside" : litter.state.replace(/^./, (c) => c.toUpperCase())}</p>
          <p className="pt-note">{litter.lastUse ? `Last visit ${ago(litter.lastUse)}. A day without one goes on Today.` : "No visit yet."}</p>
          <Level k="Drawer" v={litter.drawer} warn={(litter.drawer ?? 0) >= 85} />
          <Level k="Litter" v={litter.litter} warn={(litter.litter ?? 100) < 20} />
          {litter.alerts.length > 0 && <p className="pt-note is-warn">{litter.alerts.join(", ")}</p>}
          <div className="pt-acts">
            <button type="button" className="pt-btn" disabled={!litter.online || busy !== null || litter.state !== "ready"} onClick={() => void act("litter.clean", litter.id).then((ok) => ok && flashCycled())}>
              Clean now
            </button>
          </div>
          <Said />
        </>
      ) : (
        <p className="pt-state">{asking ? "Asking the machine…" : waitFor("Whisker", whisker)}</p>
      ),
  };
  const open = at ? BOOTHS.find((b) => b.id === at)! : null;
  return (
    <div className="pt" ref={root} data-gl={still ? "still" : gl} data-at={at ?? "all"}>
      {still ? <PetsStill at={at} states={statesOf(pets, cycled)} posters={posters} /> : <canvas ref={canvas} className="pt-gl" aria-hidden="true" />}
      <header className="pt-head" ref={head}>
        <p className="pt-say" role="status">
          {asking ? "Asking the cat's machines…" : sentence(pets, habit)}
        </p>
      </header>
      {open ? (
        <div className="pt-panel" ref={panel}>
          <nav className="pt-pick" aria-label="The cat's machines">
            {!phone && (
              <button type="button" className="pt-all" onClick={() => setPick(null)}>
                All four
              </button>
            )}
            {BOOTHS.map((b) => (
              <button key={b.id} type="button" aria-pressed={b.id === at} aria-label={`${b.name}${posters[b.id].warn ? ", needs a look" : ""}`} data-warn={posters[b.id].warn || undefined} onClick={() => setPick(b.id)}>
                <span>{posters[b.id].big || "–"}</span>
                <small>{WORD[b.id]}</small>
              </button>
            ))}
          </nav>
          <section className="pt-one" aria-label={open.name} key={open.id}>
            <h3>{open.name}</h3>
            {posters[open.id].big && <p className="pt-big">{posters[open.id].big}</p>}
            {body[open.id]()}
          </section>
        </div>
      ) : (
        <div className={`pt-cols${still ? " pt-frame is-wall" : ""}`}>
          {BOOTHS.map((b) => (
            <button key={b.id} type="button" data-warn={posters[b.id].warn || undefined} onClick={() => setPick(b.id)} aria-label={`${b.name}: ${[posters[b.id].big, posters[b.id].small].filter(Boolean).join(", ")}${posters[b.id].warn ? ", needs a look" : ""}`}>
              <span>{b.name}</span>
              <small>{posters[b.id].warn ? "Needs a look" : "Open"}</small>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
