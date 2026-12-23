import { useEffect, useMemo, useRef, useState, type CSSProperties, type MutableRefObject } from "react";
import { useFoundry } from "../../../world/src/foundry.ts";
import { useWorldFeed } from "../../../world/src/chronicle.ts";
import { useTalks } from "../confluence/Talks.tsx";
import { COUNCIL_RC as RC } from "../council/deskPulses.ts";
import { councilLines, memberLive, SKIPPY_MODEL, type CouncilPulse } from "../council/live.ts";
import { MemberCard } from "../council/MemberCard.tsx";
import { modelReady } from "../modelCache.ts";
import { reducedMotion } from "@ceo/engine/sigils/wvCanvas.ts";
import type { ChamberLink } from "../../../../rooms/today/web/TodayNow.tsx";
import type { Rotunda as Scene, RotundaSeat } from "./rotundaScene.ts";
import { createVoice, setSound, useRotundaSound, type RotundaVoice } from "./voice.ts";
import { isArchived, isSaid, useSenateMemory } from "./heard.ts";
import { useLite } from "@ceo/engine/web/lite.ts";
import { useRoomReady } from "@ceo/engine/web/roomReady.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import { PRIORITY, registerHoldToTalk } from "../holdToTalk.ts";
import { useSkippy } from "../skippy/chat.ts";
import { useTalk } from "../skippy/talk.ts";
import { floorCancel, floorEnd, floorStart, setFloorScene, useFloor } from "./senateFloor.ts";
import { createRecess } from "./liveTalk.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import "./rotunda.css";

/**
 * The Senate (#740, the round 3 concept Nikita picked on 2026-11-04): Today's Council as a round chamber.
 * Skippy chairs it from the podium; the subminds sit round the bowl on bronze pods, each floating on a short field of
 * sigils and motes in its room's colour. A pod is lit from real state: dim when its submind isn't active, glowing when
 * it is, brightest while its room is at work (live.ts). The docket's items play on the floor one by one (rite.ts), and
 * between items a lit member flies in and says what it's doing, from the same real feed (councilLines). Each is said
 * once per viewer (#900, heard.ts); with nothing new left, the chamber goes to its recess debates, made live on a new
 * topic every time (#910, liveTalk.ts).
 *
 * The 3D (rotundaScene.ts) loads with three.js in its own chunk once the page has painted. Until then, and on a device
 * without WebGL, the chamber is drawn flat in CSS with every pod in place, so the page is whole at once. Every pod is a
 * button either way: point at it for its name and state, click for its card (MemberCard.tsx).
 */

type GL = "idle" | "loading" | "on" | "off";
const PHONE_Q = "(max-width: 760px)";
const isPhone = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia(PHONE_Q).matches;
const hex = (rgb: string) => `#${rgb.split(",").map((v) => Number(v).toString(16).padStart(2, "0")).join("")}`;
/** The pods' order round the bowl, left to right (the concept's). */
const ORDER = ["foundry", "relay", "exchange", "green", "spire", "archive", "boiler", "breakroom", "workshop", "studio", "annex", "haven"];
const STATE_WORD = { busy: "at work", steady: "steady", waiting: "waiting", warn: "needs a look", down: "needs a look", sim: "not set up" } as const;

/** Where a pod sits in the flat chamber, in percent of the stage: the same arc as the 3D bowl, seen from the rim. */
function flatSeat(i: number, n: number) {
  const u = i / Math.max(1, n - 1);
  const a = Math.PI / 2 + Math.PI * 0.27 + u * Math.PI * 1.46;
  // Spread evenly across, so no two pods' buttons overlap; the arc gives the depth.
  return { x: 7 + u * 86, y: 50 + Math.sin(a) * 15 - (i % 2 ? 6 : 0) };
}

/**
 * The light version's chamber (packages/engine/src/web/lite.ts): one picture of the real scene in place of the live 3D,
 * and where each seat is in it, in percent of the picture. Take both again together (docs/ROOMS.md) when the scene changes.
 */
const STILL = "/desk/senate-still.webp";
const STILL_SEATS: Record<string, readonly [number, number]> = {
  kernel: [51, 44],
  foundry: [11.25, 61.77],
  relay: [11.60, 42.71],
  exchange: [19.15, 45.94],
  green: [28.00, 35.31],
  spire: [37.85, 39.58],
  archive: [47.60, 33.02],
  boiler: [57.45, 38.65],
  breakroom: [67.55, 33.96],
  workshop: [77.50, 42.50],
  studio: [87.60, 38.85],
  annex: [37.70, 48.44],
  haven: [96.55, 50.83],
};
const seatStyle = (id: string, x: number, y: number) => {
  const at = STILL_SEATS[id];
  return { "--fx": `${x}%`, "--fy": `${y}%`, ...(at && { "--sx": at[0] / 100, "--sy": at[1] / 100 }) };
};

export interface RotundaProps {
  link: ChamberLink;
  pulses: CouncilPulse[];
  now: number;
  since: number;
  held: Record<string, number>;
  skippySays: string;
  /** Lets the docket light a room's pod while one of its cards is pointed at. */
  hotRef: MutableRefObject<(room: string | null) => void>;
}

export function Rotunda({ link, pulses, now, since, held, skippySays, hotRef }: RotundaProps) {
  const stage = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<Scene | null>(null);
  const seatEls = useRef(new Map<string, HTMLElement>());
  const [gl, setGl] = useState<GL>("idle");
  const [hot, setHot] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(null);
  const [phone, setPhone] = useState(isPhone);
  // On a machine that struggles with 3D the chamber is its picture (not on a phone, whose chamber is another shape).
  const still = useLite() && !phone;
  // Today's room loader (#752, #759) holds until the chamber's first real frame (or its flat fallback, without WebGL). The
  // picture is no scene: the loader keeps its short cap for it, however slowly the rest of the page comes in.
  useRoomReady(gl === "on" || gl === "off", !still);
  useTalks();
  const changelog = useFoundry((s) => s.data.changelog);
  const world = useWorldFeed().feed;

  const ordered = useMemo(() => [...pulses].sort((a, b) => (ORDER.indexOf(a.id) + 1 || 99) - (ORDER.indexOf(b.id) + 1 || 99)), [pulses]);
  const seats: RotundaSeat[] = useMemo(
    () => ordered.map((p) => ({ id: p.id, title: p.submind.title, room: p.name, colour: hex(RC[p.id] ?? "200,200,220"), alive: p.submind.active && p.state !== "sim", working: memberLive(p, now) > 0 })),
    [ordered, now],
  );
  const seatSig = JSON.stringify(seats);
  const ambient = useMemo(
    () =>
      Object.values(councilLines({ pulses, changes: changelog, ilyr: world?.recent ?? [], now }))
        .filter((l) => l.length)
        .map((l) => ({ by: l[0]!.room, text: l[0]!.text })),
    [pulses, changelog, world, now],
  );
  const ambientSig = JSON.stringify(ambient);

  // The latest of everything the scene calls back into, read through a ref so the scene is built once.
  const live = useRef({ link, seats, ambient });
  live.current = { link, seats, ambient };

  useEffect(() => {
    const mq = typeof window.matchMedia === "function" ? window.matchMedia(PHONE_Q) : null;
    const on = () => setPhone(!!mq?.matches);
    mq?.addEventListener?.("change", on);
    return () => mq?.removeEventListener?.("change", on);
  }, []);

  // Without the 3D, a card brought to the floor is still marked as the one on the floor.
  useEffect(() => {
    if (gl !== "on") link.bring.current = (key) => live.current.link.onFloor(key);
  }, [gl, link.bring]);

  // The 3D: loaded once the page has painted (at once if the model is already here this visit).
  useEffect(() => {
    const cv = canvas.current;
    const el = host.current;
    if (!cv || !el || still) return;
    let dead = false;
    const placed = new Map<string, { x: number; y: number }>();
    // The voices (#755): quiet until the sound button is on; the scene paces itself by them.
    const voice: RotundaVoice | undefined = typeof Audio === "function" ? createVoice() : undefined;
    // The recess's arguments (#910): asked for live as the chamber opens, from public-safe facts only.
    const recess = createRecess({
      facts: () => ({
        seated: live.current.seats.map((s) => s.id),
        working: live.current.seats.filter((s) => s.working).map((s) => s.id),
        docket: live.current.link.docket.length,
      }),
      heard: (key) => !!useSenateMemory.getState().said[key],
      hear: (key) => useSenateMemory.getState().said_(key, "1"),
      auth: () => useDeskAuth.getState().auth.status,
    });
    const start = () => {
      if (dead) return;
      setGl("loading");
      void import("./rotundaScene.ts")
        .then((m) =>
          m.createRotunda(el, cv, {
            phone: isPhone(),
            reduce: reducedMotion(),
            seats: live.current.seats,
            voice,
            recess,
            // Each thing said once (#900): read live from this viewer's memory, which the docket marks as items are said.
            memory: {
              fresh: (key, ver) => {
                const m = useSenateMemory.getState();
                return !isSaid(m, key, ver) && !isArchived(m, key, ver);
              },
              heard: (key) => !!useSenateMemory.getState().said[key],
              hear: (key) => useSenateMemory.getState().said_(key, "1"),
            },
            onFloor: (key) => live.current.link.onFloor(key),
            onDone: (key) => live.current.link.onDone(key),
            onPlace: (id, x, y, visible) => {
              const s = seatEls.current.get(id);
              if (!s) return;
              // Moved only once it has drifted a few pixels: the button stays still enough to point at while the pod bobs.
              const was = placed.get(id);
              if (!was || Math.abs(was.x - x) > 3 || Math.abs(was.y - y) > 3) {
                placed.set(id, { x, y });
                s.style.setProperty("--gx", `${Math.round(x)}px`);
                s.style.setProperty("--gy", `${Math.round(y)}px`);
              }
              s.classList.toggle("is-away", !visible);
            },
            safeBottom: () => {
              if (isPhone()) return 0;
              const dock = el.closest(".rt-hall")?.querySelector<HTMLElement>(".rt-dock");
              return dock ? dock.offsetHeight + 16 : 190;
            },
          }),
        )
        .then((c) => {
          if (dead) return c.dispose();
          scene.current = c;
          c.setDocket(live.current.link.docket);
          c.setAmbient(live.current.ambient);
          live.current.link.bring.current = c.bring;
          setGl("on");
        })
        .catch(() => !dead && setGl("off"));
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    const viaIdle = !modelReady(SKIPPY_MODEL) && typeof w.requestIdleCallback === "function";
    const idle = !viaIdle ? window.setTimeout(start, modelReady(SKIPPY_MODEL) ? 0 : 400) : w.requestIdleCallback!(start, { timeout: 1500 });
    return () => {
      dead = true;
      if (viaIdle) w.cancelIdleCallback?.(idle);
      else window.clearTimeout(idle);
      scene.current?.dispose();
      scene.current = null;
      voice?.dispose();
      recess.dispose();
    };
  }, [still]);

  // Real state into the scene as it changes.
  useEffect(() => {
    scene.current?.setSeats(live.current.seats);
  }, [seatSig, gl]);
  useEffect(() => {
    scene.current?.setDocket(link.docket);
  }, [link.docket, gl]);
  useEffect(() => {
    scene.current?.setAmbient(live.current.ambient);
  }, [ambientSig, gl]);
  const lit = hot ?? sel;
  useEffect(() => {
    scene.current?.setHot(lit === "kernel" ? null : lit);
  }, [lit, gl]);
  hotRef.current = setHot;

  // Hold Space to take the floor (#905, senateFloor.ts): the Senate's handler, above the page's own while the chamber is up.
  useEffect(() => {
    setFloorScene({
      hold: (on) => scene.current?.hold(on),
      talk: (by, seconds) => scene.current?.talk(by, seconds),
      seated: () => live.current.seats.map((s) => s.id),
      topic: () => scene.current?.topic() ?? null,
      join: (said, j) => scene.current?.join(said, j) ?? false,
      rise: (id) => scene.current?.rise(id),
      where: () => scene.current?.where() ?? null,
      light: (id) => setHot(id),
    });
    const off = registerHoldToTalk(
      {
        start: floorStart,
        end: () => void floorEnd(),
        cancel: floorCancel,
        ownIndicator: true,
        // Kept mounted out of sight on another page (#759, keptRooms.ts), the Senate leaves Space to that page.
        // Skippy's chat or a call has the floor: the page's own handler says so instead.
        when: () => !!stage.current?.getClientRects().length && !useSkippy.getState().open && useTalk.getState().phase === "idle",
      },
      PRIORITY.senate,
    );
    const esc = (e: KeyboardEvent) => e.key === "Escape" && useFloor.getState().phase !== "idle" && floorCancel();
    window.addEventListener("keydown", esc);
    return () => {
      off();
      window.removeEventListener("keydown", esc);
      setFloorScene(null);
    };
  }, []);
  // While he has the floor the session's own captions wait, dimmed; the floor's line is the one written large.
  const floorOn = useFloor((s) => s.phase !== "idle");
  const said = useFloor((s) => (s.turn && s.phase !== "listening" ? s.turn : null));

  useEffect(() => {
    if (!sel) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setSel(null);
    const away = (e: PointerEvent) => !(e.target as Element | null)?.closest?.(".ti-card, .rt-pod, .rt-pres") && setSel(null);
    window.addEventListener("keydown", key);
    window.addEventListener("pointerdown", away);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointerdown", away);
    };
  }, [sel]);

  const active = pulses.filter((p) => p.submind.active).length;
  const seatRef = (id: string) => (el: HTMLElement | null) => {
    if (el) seatEls.current.set(id, el);
    else seatEls.current.delete(id);
  };
  const point = (id: string | null) => setHot(id);

  return (
    <div ref={stage} className={`rt-stage${floorOn ? " is-floor" : ""}`} data-gl={gl} data-still={still || undefined} role="group" aria-label={`The Senate, the Council of Skippies in session: ${active} of ${pulses.length} subminds active`}>
      <div className="rt-flat" aria-hidden="true">
        <i className="rt-flat-shaft" />
        <i className="rt-flat-podium" />
      </div>
      {still && <img className="rt-still" src={STILL} alt="" onLoad={() => setGl("off")} onError={() => setGl("off")} />}
      <canvas ref={canvas} className="rt-gl" aria-hidden="true" />
      <div className="rt-vig" aria-hidden="true" />
      <div ref={host} className="rt-host" />
      <button
        ref={seatRef("kernel")}
        type="button"
        className={`rt-pres${lit === "kernel" ? " is-lit" : ""}`}
        style={seatStyle("kernel", 50, 48) as CSSProperties}
        aria-expanded={sel === "kernel"}
        aria-label="Skippy, the Magnificent: open what he says"
        onClick={() => setSel(sel === "kernel" ? null : "kernel")}
        onPointerEnter={() => point("kernel")}
        onPointerLeave={() => point(null)}
        onFocus={() => point("kernel")}
        onBlur={() => point(null)}
      >
        <b>Skippy, the Magnificent</b>
        <span>presiding</span>
        {said?.by === "kernel" && <FloorSaid by="Skippy, the Magnificent" turn={said} c="143,216,255" />}
      </button>
      {ordered.map((p, i) => {
        const s = seats[i]!;
        const f = flatSeat(i, ordered.length);
        return (
          <button
            key={p.id}
            ref={seatRef(p.id)}
            type="button"
            className={`rt-pod${s.alive ? "" : " is-still"}${s.working ? " is-working" : ""}${lit === p.id ? " is-lit" : ""}${held[p.id] ? " is-held" : ""}`}
            data-room={p.id}
            style={{ ...seatStyle(p.id, f.x, f.y), "--c": RC[p.id] ?? "200,200,220" } as CSSProperties}
            aria-expanded={sel === p.id}
            aria-label={`${p.submind.title}, ${p.name}: ${p.state === "sim" ? "not set up" : p.status}${held[p.id] ? `, ${held[p.id]} held for you` : ""}`}
            onClick={() => setSel(sel === p.id ? null : p.id)}
            onPointerEnter={() => point(p.id)}
            onPointerLeave={() => point(null)}
            onFocus={() => point(p.id)}
            onBlur={() => point(null)}
          >
            <i className="rt-pod-body" aria-hidden="true" />
            {said?.by === p.id && <FloorSaid by={`${p.submind.title} · ${p.name}`} turn={said} c={RC[p.id] ?? "200,200,220"} />}
            {lit === p.id && !sel && said?.by !== p.id && (
              <span className="rt-tip" aria-hidden="true">
                <b>{p.submind.title}</b>
                <span>
                  {p.name} · {p.state === "sim" ? "not set up yet" : s.working ? STATE_WORD.busy : STATE_WORD[p.state]}
                </span>
              </span>
            )}
          </button>
        );
      })}
      {!still && <SoundButton />}
      <FloorCaption />
      {sel && <MemberCard id={sel} pulses={pulses} now={now} since={since} held={held} skippySays={skippySays} active={active} phone={phone} onClose={() => setSel(null)} />}
    </div>
  );
}

/**
 * Nikita's floor (#905): his words as the floor's caption while he holds Space. Since #948 that is all it shows: on the
 * release the box goes, and the answer is said aloud in the chamber, captioned over whoever says it (`FloorSaid`).
 */
function FloorCaption() {
  const phase = useFloor((s) => s.phase);
  const question = useFloor((s) => s.question);
  const turn = useFloor((s) => (s.phase === "listening" ? null : s.turn));
  if (phase === "idle") return null;
  if (phase !== "listening")
    // Screen readers still hear the answer; on screen it is the chamber's caption.
    return turn ? (
      <div className="wv-sr" role="status" aria-live="polite">
        <Private>{turn.say}</Private>
      </div>
    ) : null;
  return (
    <div className="rt-ask" role="status" aria-live="polite">
      <div className="rt-ask-q">
        <span className="rt-ask-who">Nikita has the floor</span>
        <p>{question ? <Private>{question}</Private> : "Listening… let go of L to ask."}</p>
      </div>
    </div>
  );
}

/**
 * A line said on the floor (#948), captioned over the one who says it as any line in the Senate is: risen on his podium
 * to answer Nikita, or steering the chamber back. It rides on his seat's button, so it follows him as he rises.
 */
function FloorSaid({ by, turn, c }: { by: string; turn: { say: string; failed: boolean }; c: string }) {
  return (
    <span className={`rt-said${turn.failed ? " is-failed" : ""}`} style={{ "--c": c } as CSSProperties} aria-hidden="true">
      <b>{by}</b>
      <Private as="span" className="rt-said-p">
        {turn.say}
      </Private>
    </span>
  );
}

/**
 * The chamber's sound (#755): off by default, remembered on this device. On, the chair and the subminds speak their
 * lines (voice.ts) and a small level moves while one does.
 */
function SoundButton() {
  const on = useRotundaSound((s) => s.on);
  const speaking = useRotundaSound((s) => s.speaking);
  // On, but the phone held the voices back until a tap: the button asks for that tap instead of turning the sound off.
  const blocked = useRotundaSound((s) => s.on && s.blocked);
  return (
    <button
      type="button"
      className={`rt-sound${on ? " is-on" : ""}${on && speaking ? " is-speaking" : ""}${blocked ? " is-blocked" : ""}`}
      aria-pressed={on}
      title={blocked ? "Tap to hear the chamber" : on ? "Turn the chamber's voices off" : "Hear the chamber: Skippy and the subminds speak their lines"}
      onClick={() => setSound(blocked ? true : !on)}
    >
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <path className="rt-sound-c" d="M3 7.5h3l4-3.5v12l-4-3.5H3z" />
        {on ? <path className="rt-sound-w" d="M13 7a4 4 0 0 1 0 6M15.2 5a7 7 0 0 1 0 10" /> : <path className="rt-sound-w" d="M13.5 8l4 4M17.5 8l-4 4" />}
      </svg>
      <span className="rt-sound-t">{blocked ? "Tap to hear" : on ? "Sound on" : "Sound off"}</span>
      {on && (
        <span className="rt-sound-lv" aria-hidden="true">
          <i />
          <i />
          <i />
        </span>
      )}
    </button>
  );
}
