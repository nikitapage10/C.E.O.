import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import { THERMO_MAX_F, THERMO_MIN_F, useHome, type DeviceReading } from "@ceo/desk/homeDevices.ts";
import { angleOf, cardOf, dialOf, DIAL_A0, DIAL_SWEEP, turnTo, type Gauge, type GaugeId, type PopId } from "./plinth.ts";
import { HousePicture } from "./HousePicture.tsx";
import { renderUrl, type Render } from "./plates.ts";
import { moodOf, sameAs, useClimateQueue, type ClimateMood } from "./climateQueue.ts";

/**
 * The house-wide controls down the right of the house (#680, #729, redrawn 2026-12-23): one glass console with the
 * climate on its dial, then a card for each machine with its own picture and what it is doing, the Gym and the packages
 * as small views of those rooms in his own house, and the Lists closed up at the foot. A card opens its controls beside
 * the console; while one is under the cursor (or open) a line runs from it to its thing in the house (house.ts,
 * `setPointer`), and there is no line otherwise. On a phone the same cards stand in one column under the lights.
 *
 * Climate is the rotary dial: tap it for the Climate control (ClimatePop), or turn it to move the set point; a change is
 * held three seconds after the last turn and then sent once (climateQueue.ts), through the same thermostat.set action
 * and its rails (60 to 80 °F).
 */

const STEP = DIAL_SWEEP / (THERMO_MAX_F - THERMO_MIN_F);
const R = 40;
const C = 50;
const pt = (a: number, r: number) => [+(C + Math.cos(a) * r).toFixed(2), +(C + Math.sin(a) * r).toFixed(2)] as const;
const seg = (a: number, r0: number, r1: number) => {
  const [x1, y1] = pt(a, r0), [x2, y2] = pt(a, r1);
  return { x1, y1, x2, y2 };
};

/** The dial's weather (#718): embers rising while it heats, frost falling while it cools, a slow breath while it holds. */
function Weather({ mood }: { mood: ClimateMood }) {
  if (mood === "off") return null;
  const motes = [];
  for (let i = 0; i < 9; i++) {
    const x = 26 + ((i * 37) % 48);
    motes.push(<circle key={i} className="hv-wxMote" cx={x} cy={mood === "cool" ? 18 : 82} r={i % 3 ? 1.4 : 2} style={{ animationDelay: `${(-i * 0.47).toFixed(2)}s`, ["--dx" as string]: `${((i % 4) - 1.5) * 3}px` }} />);
  }
  return (
    <g className="hv-wx" data-mood={mood}>
      <defs>
        <radialGradient id="hv-wx-ring">
          <stop offset="62%" stopColor="currentColor" stopOpacity="0" />
          <stop offset="76%" stopColor="currentColor" stopOpacity="1" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </radialGradient>
      </defs>
      <circle cx={C} cy={C} r={R + 24} className="hv-wxGlow" />
      {mood !== "hold" && <g className="hv-wxMotes">{motes}</g>}
    </g>
  );
}

function DialFace({ inside, set, live, heat, mood }: { inside: string; set: number | null; live: boolean; heat: boolean; mood: ClimateMood }) {
  const ticks = [];
  for (let i = 0; i <= THERMO_MAX_F - THERMO_MIN_F; i++) {
    const a = DIAL_A0 + i * STEP, f = THERMO_MIN_F + i;
    const lit = set !== null && (heat ? f <= set : f >= set);
    ticks.push(<line key={i} {...seg(a, R + 2, i % 5 ? R + 7 : R + 10)} className={lit ? "is-lit" : undefined} strokeWidth={i % 5 ? 1 : 1.6} />);
  }
  const ka = set !== null ? angleOf(set) : null;
  return (
    <svg className="hv-dialFace" viewBox="-4 -4 108 108" aria-hidden="true" data-live={live ? "" : undefined} data-mood={mood} data-side={heat ? "heat" : "cool"}>
      <Weather mood={mood} />
      <circle cx={C} cy={C} r={R} className="hv-dialRim" />
      {/* Blue (cool) to orange (heat) round the sweep (#729), the same arc as the Climate control's. */}
      <defs>
        <linearGradient id="hv-dial-grad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#5faaff" />
          <stop offset="50%" stopColor="#c7b3f0" />
          <stop offset="100%" stopColor="#ff8a3a" />
        </linearGradient>
      </defs>
      <path className="hv-dialArc" d={`M ${pt(DIAL_A0, R + 5).join(" ")} A ${R + 5} ${R + 5} 0 1 1 ${pt(DIAL_A0 + DIAL_SWEEP, R + 5).join(" ")}`} stroke="url(#hv-dial-grad)" />
      <circle cx={C} cy={C} r={R - 6} className="hv-dialIn" />
      <g className="hv-dialTicks">{ticks}</g>
      {ka !== null && <line className="hv-dialKnob" {...seg(ka, R - 16, R - 4)} />}
      <text x={C} y={C + 2} className="hv-dialV" textAnchor="middle" dominantBaseline="middle">
        {inside}
      </text>
    </svg>
  );
}

function ClimateDial({ g, thermo, open, onToggle, point }: { g: Gauge; thermo: DeviceReading | null; open: boolean; onToggle: () => void; point: PointProps }) {
  const busy = useHome((s) => s.busy);
  const pending = useClimateQueue((s) => s.pending);
  const hold = useClimateQueue((s) => s.hold);
  const cancel = useClimateQueue((s) => s.cancel);
  const dial = dialOf(thermo);
  // The set point while a finger is on the dial; once it lifts the change is held (climateQueue.ts).
  const [turning, setTurning] = useState<number | null>(null);
  const drag = useRef<{ a: number; set: number; moved: number; at: number } | null>(null);
  const dragged = useRef(false);
  const face = useRef<HTMLButtonElement>(null);
  const held = pending && thermo && pending.device === thermo.id ? pending.f : null;

  const turnable = !!thermo && !!dial && busy === null;
  const commit = (f: number) => {
    if (!thermo || !dial) return;
    const extra = turnTo(thermo, f);
    if (!extra || sameAs(thermo, extra)) return cancel();
    hold(thermo.id, f, extra);
  };
  const angle = (e: PointerEvent) => {
    const b = face.current!.getBoundingClientRect();
    return Math.atan2(e.clientY - (b.top + b.height / 2), e.clientX - (b.left + b.width / 2));
  };
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (!turnable || e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const from = held ?? dial!.set;
    drag.current = { a: angle(e), set: from, moved: 0, at: from };
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    const d = drag.current;
    if (!d) return;
    let da = angle(e) - d.a;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    d.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
    if (d.moved < 6) return;
    // Turning it like a knob: the change in angle, a degree a tick, the start carried along so it can go round.
    const f = Math.max(THERMO_MIN_F, Math.min(THERMO_MAX_F, d.set + Math.round(da / STEP)));
    if (Math.abs(da) > STEP * 6) {
      d.a = angle(e);
      d.set = f;
    }
    d.at = f;
    setTurning(f);
  };
  const up = () => {
    const d = drag.current;
    drag.current = null;
    setTurning(null);
    if (!d || d.moved < 6) return;
    dragged.current = true;
    commit(d.at);
  };
  const key = (e: KeyboardEvent) => {
    if (!turnable) return;
    const by = e.key === "ArrowUp" || e.key === "ArrowRight" ? 1 : e.key === "ArrowDown" || e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    commit(Math.max(THERMO_MIN_F, Math.min(THERMO_MAX_F, (held ?? dial!.set) + by)));
  };

  const set = turning ?? held ?? dial?.set ?? null;
  const heat = thermo?.mode !== "cool";
  const mood = moodOf(thermo, turning ?? held);
  const state = turning !== null ? "Let go to set it" : held !== null ? "Sending in a moment" : set !== null ? (mood === "heat" ? "Heating now" : mood === "cool" ? "Cooling now" : "Holding") : g.state;
  const body = (
    <>
      <span className="hv-dialWrap">
        <DialFace inside={g.tone === "wait" ? "–" : g.value} set={set} live={g.tone === "on"} heat={heat} mood={thermo ? mood : "off"} />
      </span>
      <span className="hv-gTxt">
        <span className="hv-gName">{g.name}</span>
        <b className="hv-gV">{set !== null ? `${heat ? "Heat" : "Cool"} to ${set}°` : g.value}</b>
        <span className="hv-gState">{state}</span>
      </span>
    </>
  );
  if (!thermo)
    return (
      <div className="hv-gauge is-dial" data-tone={g.tone} data-gauge="climate" {...point}>
        {body}
      </div>
    );
  const at = held ?? dial?.set ?? null;
  // One degree a tap, right on the card: the taps add up, and go out together three seconds after the last.
  const step = (by: number, word: string) => (
    <button type="button" className="hv-step" aria-label={`Climate: one degree ${word}`} disabled={!turnable || at === null || at + by > THERMO_MAX_F || at + by < THERMO_MIN_F} onClick={() => at !== null && commit(at + by)}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={by > 0 ? "M3 8h10M8 3v10" : "M3 8h10"} />
      </svg>
    </button>
  );
  const card = (
    <button
      type="button"
      ref={face}
      className="hv-gauge is-dial is-btn"
      data-tone={g.tone}
      data-gauge="climate"
      {...point}
      data-mood={mood}
      data-turning={turning !== null || held !== null ? "" : undefined}
      aria-expanded={open}
      aria-label={`Climate: ${g.value === "Down" ? "down" : `${g.value} inside`}${set !== null ? `, set to ${set}°F` : ""}${held !== null ? ", sending in a moment" : ""}. Opens the climate control${dial ? "; arrow keys turn the set point" : ""}.`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        drag.current = null;
        setTurning(null);
      }}
      onKeyDown={key}
      onClick={() => {
        if (dragged.current) {
          dragged.current = false;
          return;
        }
        onToggle();
      }}
    >
      {body}
    </button>
  );
  return (
    <div className="hv-climate">
      {card}
      {dial && (
        <span className="hv-steps">
          {step(1, "warmer")}
          {step(-1, "cooler")}
        </span>
      )}
      <ClimateHeld thermo={thermo} />
    </div>
  );
}

/** The held change, under the strip's dial: what it will send, a countdown, Cancel and Send now. */
export function ClimateHeld({ thermo }: { thermo: DeviceReading | null }) {
  const pending = useClimateQueue((s) => s.pending);
  const cancel = useClimateQueue((s) => s.cancel);
  const flush = useClimateQueue((s) => s.flush);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!pending) return;
    const t = window.setInterval(() => tick((n) => n + 1), 250);
    return () => window.clearInterval(t);
  }, [pending]);
  if (!pending || !thermo || pending.device !== thermo.id) return null;
  const left = Math.max(0, Math.ceil((pending.at - Date.now()) / 1000));
  const what = pending.extra.tempF !== undefined ? `${pending.extra.tempF}°` : `heat ${pending.extra.heatF}° · cool ${pending.extra.coolF}°`;
  return (
    <div className="hv-held" role="status">
      <span className="hv-heldRing" aria-hidden="true" />
      <span>
        Setting <b>{what}</b> in {left}s
      </span>
      <button type="button" onClick={cancel}>
        Cancel
      </button>
      <button type="button" className="is-pri" onClick={flush}>
        Send now
      </button>
    </div>
  );
}

/** Tells the page which control is under the cursor (or has the keyboard), so the house can point at its thing. */
export type OnPoint = (id: string | null, el?: HTMLElement) => void;
export const pointAt = (id: string, onPoint?: OnPoint) => ({
  onPointerEnter: (e: PointerEvent<HTMLElement>) => e.pointerType !== "touch" && onPoint?.(id, e.currentTarget),
  onPointerLeave: () => onPoint?.(null),
  onFocus: (e: FocusEvent<HTMLElement>) => e.currentTarget.matches(":focus-visible") && onPoint?.(id, e.currentTarget),
  onBlur: () => onPoint?.(null),
});
export type PointProps = ReturnType<typeof pointAt>;

/** Each machine's own picture (our renders, `/desk/haven/`) and what he calls it. */
const MACHINE: Partial<Record<GaugeId, { title: string; art: Render }>> = {
  roborock: { title: "Vacuum", art: "vacuum" },
  petlibro: { title: "Food & water", art: "dry" },
  whisker: { title: "Litter box", art: "litter" },
};

export interface PlinthProps {
  gauges: Gauge[];
  /** The devices' full readings, signed in; the cards say more with them. */
  devices: DeviceReading[] | null;
  thermo: DeviceReading | null;
  /** What is open beside the console (Climate's control, a device's controls, the to-dos, #1056, or the Lists). */
  pop: PopId | null;
  onPop: (id: GaugeId) => void;
  onClose: () => void;
  /** Does this card open a pop-up of controls? */
  canPop: (id: GaugeId) => boolean;
  onGym?: () => void;
  /** How many packages wait; null until read (signed in only). */
  parcels: number | null;
  /** How many more are due today by the shops' own mail. */
  parcelsDue: number;
  onPackages?: () => void;
  /** The rooms the two views show, by id in the plan. */
  views: { gym: string | null; packages: string | null };
  onPoint?: OnPoint;
  consoleRef?: Ref<HTMLElement>;
  /** The Lists, closed up at the foot of the console. */
  lists?: ReactNode;
  /** The open pop-up, laid beside the console. */
  children?: ReactNode;
}

function Machine({ g, devices, open, onPop, point }: { g: Gauge; devices: DeviceReading[] | null; open: boolean; onPop: (() => void) | null; point: PointProps }) {
  const { title, art } = MACHINE[g.id]!;
  const says = g.tone === "on" ? cardOf(g.id, devices) : null;
  const value = says?.value ?? g.value, line = says?.line ?? g.state;
  const inner = (
    <>
      <span className="hv-mArt" data-busy={says?.busy ? "" : undefined}>
        {typeof says?.level === "number" && (
          <svg className="hv-mRing" viewBox="0 0 76 76" aria-hidden="true">
            <circle cx="38" cy="38" r="36" pathLength="100" />
            <circle cx="38" cy="38" r="36" pathLength="100" className="is-level" strokeDasharray={`${says.level} 100`} />
          </svg>
        )}
        <img src={renderUrl(art)} alt="" loading="lazy" decoding="async" draggable={false} />
      </span>
      <span className="hv-gTxt">
        <span className="hv-gName">{title}</span>
        <b className="hv-gV">{value}</b>
        {line && <span className="hv-gState">{line}</span>}
      </span>
    </>
  );
  const attrs = { className: `hv-gauge is-machine${onPop ? " is-btn" : ""}`, "data-tone": g.tone, "data-needs": says?.needs ? "" : undefined, "data-gauge": g.id, ...point };
  return onPop ? (
    <button type="button" {...attrs} aria-expanded={open} aria-label={`${title}: ${value}${line ? `, ${line}` : ""}. Opens its controls.`} onClick={onPop}>
      {inner}
    </button>
  ) : (
    <div {...attrs}>{inner}</div>
  );
}

/**
 * What a card opens stands beside that card, not in the middle of the page: as near level with it as the page's top and
 * the room bar allow, and again when its own height changes. On a phone it is a sheet from the foot of the page, over a
 * dimmed house: a tap outside it, or its top pulled down, closes it.
 */
function Beside({ pop, onClose, children }: { pop: PopId | null; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const at = box.current, open = at?.firstElementChild as HTMLElement | null | undefined;
    if (!at || !open) return;
    const place = () => {
      const card = at.parentElement?.querySelector(`[data-gauge="${pop}"]`) ?? at.parentElement?.querySelector(".hv-lists-h");
      if (!card) return;
      const frame = at.getBoundingClientRect(), c = card.getBoundingClientRect();
      const top = Math.max(0, Math.min(frame.height - open.offsetHeight, c.top + c.height / 2 - frame.top - open.offsetHeight / 2));
      at.style.setProperty("--hv-at", `${Math.round(top)}px`);
      at.style.setProperty("--hv-from", `${Math.round(c.top + c.height / 2 - frame.top - top)}px`);
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(at);
    ro.observe(open);
    return () => ro.disconnect();
  }, [pop]);
  const pull = useRef<number | null>(null);
  const sheet = () => box.current?.firstElementChild as HTMLElement | null;
  const drop = (y: number | null) => {
    const el = sheet();
    if (!el) return;
    el.style.transition = y === null ? "transform 0.2s ease" : "none";
    el.style.transform = y ? `translateY(${y}px)` : "";
  };
  const letGo = (e: PointerEvent, close: boolean) => {
    if (pull.current === null) return;
    const by = e.clientY - pull.current;
    pull.current = null;
    if (close && by > 70) onClose();
    else drop(null);
  };
  return (
    <>
      <div className="hv-scrim" aria-hidden="true" onClick={onClose} />
      <div
        className="hv-popAt"
        data-pop={pop ?? undefined}
        ref={box}
        onPointerDown={(e) => {
          const on = e.target as HTMLElement;
          if (e.pointerType === "mouse" || !on.closest(".hv-th-top") || on.closest("button") || !window.matchMedia("(max-width: 760px)").matches) return;
          pull.current = e.clientY;
          e.currentTarget.setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => pull.current !== null && drop(Math.max(0, e.clientY - pull.current))}
        onPointerUp={(e) => letGo(e, true)}
        onPointerCancel={(e) => letGo(e, false)}
      >
        {children}
      </div>
    </>
  );
}

/** A room as a small view of itself in his own house, with its one number under it. */
function View({ id, of, title, says, onOpen, point }: { id: string; of: string | null; title: string; says: string; onOpen?: () => void; point?: PointProps }) {
  return (
    <button type="button" className="hv-gauge is-view is-btn" data-gauge={id} disabled={!onOpen} onClick={onOpen} {...point}>
      {of && <HousePicture of={`room:${of}`} />}
      <span className="hv-gName">{title}</span>
      <b className="hv-gV">{says}</b>
    </button>
  );
}

export function Plinth({ gauges, devices, thermo, pop, onPop, onClose, canPop, onGym, parcels, parcelsDue, onPackages, views, onPoint, consoleRef, lists, children }: PlinthProps) {
  const gym = gauges.find((g) => g.id === "gym");
  return (
    <aside className="hv-plinth" aria-label="House-wide" ref={consoleRef}>
      {/* The glass stands still and the cards scroll inside it: Safari paints a scrolling box's own glass short of its
          scrollbar, which left the old panel with a square corner and a gap (Nikita's Mac, 2026-12-23). */}
      <div className="hv-console">
        <div className="hv-plate">
          {gauges.map((g) =>
            g.id === "climate" ? (
              <ClimateDial key={g.id} g={g} thermo={thermo} open={pop === "climate"} onToggle={() => onPop("climate")} point={pointAt(g.id, onPoint)} />
            ) : MACHINE[g.id] ? (
              <Machine key={g.id} g={g} devices={devices} open={pop === g.id} onPop={canPop(g.id) ? () => onPop(g.id) : null} point={pointAt(g.id, onPoint)} />
            ) : null,
          )}
          <div className="hv-views">
            {gym && <View id="gym" of={views.gym} title="Gym" says={gym.tone === "wait" ? "No week yet" : `${gym.value} ${gym.state}`} onOpen={onGym} point={pointAt("gym", onPoint)} />}
            {onPackages && <View id="packages" of={views.packages} title="Packages" says={parcels === null ? "Reading" : parcels ? `${parcels} waiting` : parcelsDue ? `${parcelsDue} due today` : "None waiting"} onOpen={onPackages} />}
          </div>
        </div>
        {lists}
      </div>
      {children && (
        <Beside key={pop} pop={pop} onClose={onClose}>
          {children}
        </Beside>
      )}
    </aside>
  );
}
