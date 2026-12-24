import { useEffect, useRef, useState } from "react";
import { downNote, type Light, type LightsView } from "./lights.ts";
import { HousePicture } from "./HousePicture.tsx";
import { Lamp } from "./Lamp.tsx";
import { pointAt, type OnPoint } from "./Plinth.tsx";

/**
 * The Lights panel (#931, #974, #1002), down the left of the house. Plain by default (#1002, Nikita: "overly
 * complicated"): the Rooms (SwitchBot's switches, each a room's own lights) as tiles with a small view of that spot in
 * his own house, lit when it is on, and the Lamps (Govee's lights) in their own colour, one tap each and a drag along one to dim it (Lamp.tsx), then the Scenes row (the house's own first, #1351: Movie night, which reads Movie over while it runs; SwitchBot's one-tap scenes and the projector's infrared power). "Edit" opens the rest:
 * a Govee light's colour, white, brightness and moods behind "Colour", Place (or Move once it's on the map: tap it,
 * then its spot on the house; the spot goes in the private plan), and the apps' groups ("Same-Model": on or off,
 * never placed). The lights Nikita doesn't use never reach it (lights.ts HIDDEN_LIGHTS). Passkey only; it shows
 * nothing until the lights' keys are set.
 */

export type Look = { rgb: string } | { kelvin: number } | { brightness: number } | { mood: string };

/** Colours one tap away: the two whites first, then the ones the house's lamps glow in. */
const SWATCHES: { name: string; css: string; look: (l: Light) => Look }[] = [
  { name: "Warm white", css: "#ffd29a", look: (l) => (l.look?.kelvin ? { kelvin: Math.max(l.look.kelvin[0], 2700) } : { rgb: "#ffd29a" }) },
  { name: "White", css: "#fff4e5", look: (l) => (l.look?.kelvin ? { kelvin: Math.min(l.look.kelvin[1], 4500) } : { rgb: "#fff4e5" }) },
  { name: "Green", css: "#39ff7a", look: () => ({ rgb: "#39ff7a" }) },
  { name: "Amber", css: "#ff9a3a", look: () => ({ rgb: "#ff9a3a" }) },
  { name: "Red", css: "#ff3030", look: () => ({ rgb: "#ff3030" }) },
  { name: "Violet", css: "#8a5bff", look: () => ({ rgb: "#8a5bff" }) },
  { name: "Blue", css: "#3a7bff", look: () => ({ rgb: "#3a7bff" }) },
];

/** A lamp's look opens under it, which can be past the panel's edge: bring all of it in. */
const intoView = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

export interface LightsPanelProps {
  view: LightsView;
  /** Ids of the lights that are on the house. */
  placed: ReadonlySet<string>;
  /** The light being placed, by id. */
  placing: string | null;
  /** Placing a run (#1007): the first tap is where it starts, the second where it ends; null for a single spot. */
  placingStep?: "start" | "end" | null;
  /** Placing is possible (the house is drawn). */
  canPlace: boolean;
  /** The scene running, by id: nothing else is switched until it answers. */
  busy: string | null;
  /** The lights whose own switch or look is on the way; the rest stay free. */
  sending: ReadonlySet<string>;
  note: string | null;
  onSet: (id: string, on: boolean) => void;
  onScene: (id: string) => void;
  /** A scene has just changed the lights: put them back as they were. */
  onPutBack?: () => void;
  onLook: (id: string, look: Look) => void;
  onPlace: (id: string | null) => void;
  /** Whether the panel is on screen (#1077): the Haven reads Govee's lamps faster only then. */
  onSeen?: (seen: boolean) => void;
  /** The light under the cursor, for the house to point at. */
  onPoint?: OnPoint;
}

export function LightsPanel({ view, placed, placing, placingStep = null, canPlace, busy, sending, note, onSet, onScene, onPutBack, onLook, onPlace, onSeen, onPoint }: LightsPanelProps) {
  const [open, setOpen] = useState<string | null>(null);
  const [edit, setEdit] = useState(false);
  const box = useRef<HTMLElement | null>(null);
  const seen = useRef(onSeen);
  seen.current = onSeen;
  useEffect(() => {
    const el = box.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => seen.current?.(es.some((e) => e.isIntersecting)));
    io.observe(el);
    return () => {
      io.disconnect();
      seen.current?.(false);
    };
  }, []);
  const groups = view.groups ?? [];
  const house = view.house ?? [];
  const down = downNote(view);
  if (!view.lights.length && !view.scenes.length && !groups.length && !view.remotes.length && !down) return null;
  // #1077: a lamp whose vendor isn't answering stays listed, unreachable.
  const word = (l: Light) => (l.stale ? "unreachable" : !l.online ? "offline" : l.on === null ? "state unknown" : l.on ? "on" : "off");
  const lamps = view.lights.filter((l) => l.vendor === "govee");
  const rooms = view.lights.filter((l) => l.vendor === "switchbot");
  // Placing goes on while the panel is closed only by the house; keep its row's Cancel in reach.
  const editing = edit || placing !== null;
  const placingName = placing ? view.lights.find((l) => l.id === placing)?.name : null;
  const pow = (id: string) => (
    <>
      <button type="button" className="hv-lt-pow" disabled={busy !== null} onClick={() => onSet(id, true)}>
        On
      </button>
      <button type="button" className="hv-lt-pow" disabled={busy !== null} onClick={() => onSet(id, false)}>
        Off
      </button>
    </>
  );

  const lit = rooms.concat(lamps).filter((l) => l.on === true).length;
  const row = (l: Light) => {
    const look = l.look && (l.look.color || l.look.brightness || l.look.kelvin || l.look.moods.length) ? l.look : null;
    const shown = open === l.id && look;
    return (
      <li key={l.id} className="hv-lt-item" data-placing={placing === l.id ? "" : undefined} data-open={shown ? "" : undefined}>
        <div className="hv-lt-line">
          <Lamp light={l} word={word(l)} tile={!editing && l.vendor === "switchbot"} sending={sending.has(l.id)} disabled={busy !== null} onSet={(on) => onSet(l.id, on)} onDim={(brightness) => onLook(l.id, { brightness })} onHold={look && !editing ? () => setOpen(l.id) : undefined} point={placed.has(l.id) ? pointAt(`light:${l.id}`, onPoint) : null}>
            {!editing && l.vendor === "switchbot" && placed.has(l.id) && <HousePicture of={`light:${l.id}`} />}
          </Lamp>
          {look && (editing || shown) && (
            <button type="button" className="hv-lt-mini" aria-expanded={!!shown} aria-label={`${l.name}: color and mood`} onClick={() => setOpen(shown ? null : l.id)}>
              {editing ? "Color" : "Close"}
            </button>
          )}
          {editing && <button type="button" className="hv-lt-mini" aria-pressed={placing === l.id} disabled={!canPlace} aria-label={placing === l.id ? `Stop placing ${l.name}` : `${placed.has(l.id) ? "Move" : "Place"} ${l.name} on the house`} onClick={() => onPlace(placing === l.id ? null : l.id)}>
            {placing === l.id ? "Cancel" : placed.has(l.id) ? "Move" : "Place"}
          </button>}
        </div>
        {shown && (
          <div className="hv-lt-look" ref={intoView} role="group" aria-label={`${l.name}: color and mood`}>
            {(look.color || look.kelvin) && (
              <div className="hv-lt-sw">
                {SWATCHES.filter((s) => look.color || /white/i.test(s.name)).map((s) => (
                  <button key={s.name} type="button" title={s.name} aria-label={`${l.name}: ${s.name}`} aria-pressed={l.on === true && !!l.rgb && l.rgb.toLowerCase() === s.css} disabled={busy !== null} style={{ background: s.css }} onClick={() => onLook(l.id, s.look(l))} />
                ))}
                {look.color && <input type="color" className="hv-lt-pick" title="Any color" aria-label={`${l.name}: any color`} defaultValue={l.rgb ?? "#ffd29a"} disabled={busy !== null} onChange={(e) => onLook(l.id, { rgb: e.currentTarget.value.toLowerCase() })} />}
              </div>
            )}
            {look.brightness && (
              <label className="hv-lt-dim">
                <span>Brightness</span>
                <input type="range" min={1} max={100} defaultValue={l.brightness ?? 100} disabled={busy !== null} aria-label={`${l.name}: brightness`} onPointerUp={(e) => onLook(l.id, { brightness: Number(e.currentTarget.value) })} onKeyUp={(e) => onLook(l.id, { brightness: Number(e.currentTarget.value) })} />
              </label>
            )}
            {look.moods.length > 0 && (
              <select className="hv-lt-mood" aria-label={`${l.name}: mood`} value="" disabled={busy !== null} onChange={(e) => e.currentTarget.value && onLook(l.id, { mood: e.currentTarget.value })}>
                <option value="">Choose a mood</option>
                {look.moods.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
          </div>
        )}
      </li>
    );
  };

  return (
    <section ref={box} className="hv-lights" aria-label="Lights" data-edit={editing ? "" : undefined}>
      <div className="hv-lt-top">
        <h3 className="hv-lt-h">Lights</h3>
        <span className="hv-lt-n">{lit ? `${lit} on` : "all off"}</span>
        <button type="button" className="hv-lt-mini" aria-pressed={edit} aria-label={edit ? "Done editing the lights" : "Edit the lights: color, place, groups"} onClick={() => {
            setEdit(!edit);
            setOpen(null);
            if (edit && placing) onPlace(null);
          }}>
          {edit ? "Done" : "Edit"}
        </button>
      </div>
      <div className="hv-lt-scroll">
      {placingName && (
        <p className="hv-lt-note is-placing" role="status">
          {placingStep === "start" ? `Tap where ${placingName} starts on the house.` : placingStep === "end" ? `Now tap where ${placingName} ends.` : `Tap where ${placingName} stands on the house.`}
        </p>
      )}
      {rooms.length > 0 && (
        <div className="hv-lt-sec" role="group" aria-label="Rooms">
          {editing && <h4 className="hv-lt-sh">Rooms</h4>}
          <ul className="hv-lt-list">{rooms.map(row)}</ul>
        </div>
      )}
      {lamps.length > 0 && (
        <div className="hv-lt-sec" role="group" aria-label="Lamps">
          {editing && <h4 className="hv-lt-sh">Lamps</h4>}
          <ul className="hv-lt-list">{lamps.map(row)}</ul>
        </div>
      )}
      {(house.length > 0 || view.scenes.length > 0 || view.remotes.length > 0 || (editing && groups.length > 0)) && (
        <div className="hv-lt-sec is-scenes" role="group" aria-label="Scenes">
          {editing && <h4 className="hv-lt-sh">Scenes</h4>}
          {house.length > 0 && (
            <div className="hv-lt-row">
              {house.map((s) => (
                <button key={s.id} type="button" className="hv-lt-scene hv-lt-house" data-running={s.running ? "" : undefined} disabled={busy !== null} onClick={() => onScene(s.id)}>
                  {busy === s.id ? (s.running ? "Putting the lights back…" : "Setting the lights…") : s.name}
                </button>
              ))}
            </div>
          )}
          {view.scenes.length > 0 && (
            <div className="hv-lt-row">
              {view.scenes.map((s) => (
                <button key={s.id} type="button" className="hv-lt-scene" disabled={busy !== null} onClick={() => onScene(s.id)}>
                  {busy === s.id ? "Running…" : s.name}
                </button>
              ))}
            </div>
          )}
          {view.remotes.map((r) => (
            <div key={r.id} className="hv-lt-remote" role="group" aria-label={`${r.name} power`}>
              <span>{r.name}</span>
              {pow(r.id)}
            </div>
          ))}
          {editing &&
            groups.map((g) => (
              <div key={g.id} className="hv-lt-remote" role="group" aria-label={`${g.name}, a group`}>
                <span>{g.name}</span>
                {pow(g.id)}
              </div>
            ))}
        </div>
      )}
      {down && <p className="hv-lt-note">{down}</p>}
      {(note || onPutBack) && (
        <div className="hv-lt-said" ref={onPutBack && intoView}>
          <p className="hv-lt-note" role="status">
            {note}
          </p>
          {onPutBack && (
            <button type="button" className="hv-lt-mini" disabled={busy !== null} onClick={onPutBack}>
              Put them back
            </button>
          )}
        </div>
      )}
      </div>
    </section>
  );
}

/** How many tiles the panel held last time, on this device, so the page keeps their room while it asks for them. */
const KEEP = "ceo.haven.lights.count";
export const rememberCount = (view: LightsView) => {
  try {
    window.localStorage.setItem(KEEP, `${view.lights.filter((l) => l.vendor === "switchbot").length},${view.lights.filter((l) => l.vendor === "govee").length}`);
  } catch {
    /* a private window: the usual number */
  }
};
const counts = (): [number, number] => {
  let kept: number[] = [];
  try {
    kept = (window.localStorage.getItem(KEEP) ?? "").split(",").map(Number);
  } catch {
    /* the usual number */
  }
  const n = (v: number | undefined, usual: number) => (Number.isInteger(v) && v! >= 0 && v! <= 12 ? v! : usual);
  return kept.length === 2 ? [n(kept[0], 4), n(kept[1], 5)] : [4, 5];
};

/** The panel before its first answer: the tiles' places, so nothing under it jumps; and, when none came, what to do. */
export function LightsWaiting({ failed, onRetry }: { failed: boolean; onRetry: () => void }) {
  const [[rooms, lamps]] = useState(counts);
  const row = (n: number, tile: boolean) => (
    <ul className="hv-lt-list" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => (
        <li key={i} className={`hv-lt is-wait${tile ? " is-tile" : ""}`} />
      ))}
    </ul>
  );
  return (
    <section className="hv-lights" aria-label="Lights" aria-busy={!failed}>
      <div className="hv-lt-top">
        <h3 className="hv-lt-h">Lights</h3>
        <span className="hv-lt-n" role="status">
          {failed ? "No answer" : "Asking the lights"}
        </span>
        {failed && (
          <button type="button" className="hv-lt-mini" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
      <div className="hv-lt-scroll">
        {failed ? (
          <p className="hv-lt-note">The lights didn't answer. The page keeps asking by itself.</p>
        ) : (
          <>
            {row(rooms, true)}
            {row(lamps, false)}
            <div className="hv-lt is-wait" aria-hidden="true" />
          </>
        )}
      </div>
    </section>
  );
}
