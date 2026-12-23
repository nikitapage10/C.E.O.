import { useCallback, useEffect, useRef, useState } from "react";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { afterScene, afterSet, downNote, held, HOLD_MS, holdScene, LIGHTS_LIVE_MS, loadLights, postLights, shownLights, type Holds, type Light, type LightsLoad, type LightsView } from "../lights.ts";
import "./lightsQuick.css";

/**
 * The lights on a phone, quickly (@ceo/desk/quick): every room and lamp as a pane that glows while it is on, a tap each,
 * and the scenes above them. The same list, switches and holds as the Haven's Lights panel (lights.ts); colours, moods
 * and where a light stands on the house stay there.
 */

const word = (l: Light) => (l.stale ? "Unreachable" : !l.online ? "Offline" : l.on === null ? "Unknown" : l.on ? "On" : "Off");

export function LightsQuick() {
  const [load, setLoad] = useState<LightsLoad>({ state: "idle" });
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const holds = useRef<Holds>(new Map());
  const alive = useRef(true);
  const timers = useRef<number[]>([]);

  const refresh = useCallback(async (fresh = false) => {
    const l = await loadLights(fetch, fresh, true);
    if (!alive.current) return;
    if (l.state === "out") return useDeskAuth.getState().lost();
    setLoad((cur) => (l.state === "ready" ? { state: "ready", view: held({ ...l.view, lights: shownLights(l.view.lights) }, holds.current, Date.now()) } : cur.state === "ready" ? cur : l));
  }, []);
  useEffect(() => {
    alive.current = true;
    const waiting = timers.current;
    void refresh();
    const seen = () => document.visibilityState === "visible" && void refresh();
    const t = window.setInterval(seen, LIGHTS_LIVE_MS);
    document.addEventListener("visibilitychange", seen);
    return () => {
      alive.current = false;
      window.clearInterval(t);
      waiting.forEach((x) => window.clearTimeout(x));
      document.removeEventListener("visibilitychange", seen);
    };
  }, [refresh]);
  const later = (...ms: number[]) => ms.forEach((x) => timers.current.push(window.setTimeout(() => void refresh(true), x)));

  const change = (f: (v: LightsView) => LightsView) => setLoad((l) => (l.state === "ready" ? { state: "ready", view: f(l.view) } : l));
  const flip = (id: string, on: boolean | null) => change((v) => ({ ...v, lights: v.lights.map((x) => (x.id === id ? { ...x, on } : x)) }));

  if (load.state !== "ready") return <p className="lq-say">{load.state === "off" ? "The lights aren't set up on this copy of the Desk." : load.state === "failed" ? "The lights didn't answer. Trying again in a moment." : "Reading the lights…"}</p>;
  const { view } = load;

  // It shows at once and goes back if the light refuses.
  const tap = async (l: Light) => {
    const on = l.on !== true;
    setBusy(l.id);
    setNote(null);
    flip(l.id, on);
    holds.current.set(l.id, { on, until: Date.now() + HOLD_MS });
    const r = await postLights({ op: "set", id: l.id, on });
    if (!alive.current) return;
    setBusy(null);
    if (!r.ok) {
      holds.current.delete(l.id);
      flip(l.id, l.on);
      setNote(r.say);
    } else if (l.vendor !== "govee") later(3_000);
  };
  const scene = async (id: string, name: string) => {
    setBusy(id);
    setNote(null);
    const r = await postLights({ op: "scene", id });
    if (!alive.current) return;
    setBusy(null);
    setNote(r.say);
    if (!r.ok) return;
    if (r.set) change((v) => afterSet(v, r.set!, holds.current, Date.now()));
    else {
      holdScene(view, name, holds.current, Date.now());
      change((v) => afterScene(v, name));
    }
    later(2_500, 8_000, 20_000);
  };

  const scenes = [...(view.house ?? []), ...view.scenes];
  const down = downNote(view);
  const groups = [
    { t: "Rooms", lights: view.lights.filter((l) => l.vendor === "switchbot") },
    { t: "Lamps", lights: view.lights.filter((l) => l.vendor === "govee") },
  ].filter((g) => g.lights.length);
  return (
    <div className="lq">
      {scenes.length > 0 && (
        <div className="lq-scenes" role="group" aria-label="Scenes">
          {scenes.map((s) => (
            <button key={s.id} type="button" className="qk-btn" disabled={busy !== null} onClick={() => void scene(s.id, s.name)}>
              {busy === s.id ? "Setting…" : s.name}
            </button>
          ))}
        </div>
      )}
      {groups.map((g) => (
        <section key={g.t} aria-label={g.t}>
          {groups.length > 1 && <h3>{g.t}</h3>}
          <div className="lq-grid">
            {g.lights.map((l) => (
              <button key={l.id} type="button" className="lq-pane" data-lit={(l.online && l.on === true) || undefined} aria-pressed={l.on === true} disabled={busy !== null || !l.online} style={l.rgb ? { ["--lc" as string]: l.rgb } : undefined} onClick={() => void tap(l)}>
                <b>{l.name}</b>
                <small>{word(l)}</small>
              </button>
            ))}
          </div>
        </section>
      ))}
      {!groups.length && !down && <p className="lq-say">No lights listed yet.</p>}
      {(note || down) && (
        <p className="lq-note" role="status">
          {note ?? down}
        </p>
      )}
    </div>
  );
}
