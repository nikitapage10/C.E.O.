import { useEffect, useRef, useState } from "react";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import type { IslandScene } from "./islandScene.ts";
import { STAND } from "./islandStand.ts";
import { ISLAND_SAID } from "./islandSize.ts";
import "./island.css";

/**
 * The Island (#1367): the interactive kitchen island Nikita is building, to try on a screen before the projector and the
 * Kinect are up. It says plainly that it is a stand-in: nothing here reaches the real countertop yet.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

/** A small label riding over something on the table. Written straight to the page: it moves every frame. */
function ride(el: HTMLElement | null, words: string | null, at: { x: number; y: number } | null) {
  if (!el) return;
  el.dataset.on = words ? "1" : "0";
  if (!words || !at) return;
  if (el.textContent !== words) el.textContent = words;
  el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -100%)`;
}

const STEP: Record<string, [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] };

export function IslandTab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const far = useRef<HTMLSpanElement>(null);
  const rolled = useRef<HTMLOutputElement>(null);
  const scene = useRef<IslandScene | null>(null);
  const [gl, setGl] = useState<"idle" | "on" | "none">("idle");
  const [fog, setFog] = useState(false);
  const [birds, setBirds] = useState(true);
  const [rain, setRain] = useState(false);
  const shown = useRoomShown();
  useEffect(() => {
    let gone = false;
    void import("./islandScene.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        scene.current = new m.IslandScene(canvas.current, {
          still: reduce(),
          onLost: () => setGl("none"),
          onMove: (m) => ride(far.current, m && `${m.feet} ft`, m),
          onRoll: (m) => ride(rolled.current, m && `${m.n}`, m),
        });
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, []);
  useEffect(() => scene.current?.setShown(shown), [shown, gl]);
  useEffect(() => scene.current?.setFog(fog), [fog, gl]);
  useEffect(() => scene.current?.setBirds(birds), [birds, gl]);
  useEffect(() => scene.current?.setRain(rain), [rain, gl]);

  return (
    <div className="isl" data-gl={gl}>
      <canvas ref={canvas} className="isl-gl" role="img" aria-label="The kitchen island with the Tide's sea chart on it. Touch it to ring the water, or move a piece." />
      <span ref={far} className="isl-far" data-on="0" aria-hidden />
      <output ref={rolled} className="isl-far is-roll" data-on="0" />
      <header className="isl-head">
        <h2>The island</h2>
        <p>{gl === "none" ? "This browser can't draw the table in 3D." : "Touch the water. Move a piece."}</p>
        <p className="isl-not">Your island, {ISLAND_SAID}. The real countertop isn't connected yet.</p>
      </header>
      <div className="isl-keys" role="group" aria-label="The pieces. The arrow keys move the one you are on.">
        {STAND.map((p, i) => (
          <button
            key={p.kind}
            type="button"
            onKeyDown={(e) => {
              const go = STEP[e.key];
              if (!go) return;
              // The arrows turn the camera everywhere else on the page.
              e.preventDefault();
              e.stopPropagation();
              scene.current?.walk(i, ...go);
            }}
          >
            The {p.kind}: arrow keys move it
          </button>
        ))}
      </div>
      <div className="isl-does" role="group" aria-label="The table">
        <button type="button" onClick={() => scene.current?.roll()}>
          Roll
        </button>
        <button type="button" aria-pressed={fog} onClick={() => setFog((v) => !v)}>
          Fog
        </button>
        <button type="button" aria-pressed={birds} onClick={() => setBirds((v) => !v)}>
          Birds
        </button>
        {!reduce() && (
          <button type="button" aria-pressed={rain} onClick={() => setRain((v) => !v)}>
            Rain
          </button>
        )}
        <button type="button" onClick={() => scene.current?.reset()}>
          Reset
        </button>
      </div>
    </div>
  );
}
