import { useEffect, useRef, useState } from "react";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import type { IslandScene } from "./islandScene.ts";
import { ISLAND_SAID } from "./islandSize.ts";
import "./island.css";

/**
 * The Island (#1367): the interactive kitchen island Nikita is building, to try on a screen before the projector and the
 * Kinect are up. It says plainly that it is a stand-in: nothing here reaches the real countertop yet.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function IslandTab() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const far = useRef<HTMLOutputElement>(null);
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
        scene.current = new m.IslandScene(canvas.current, { still: reduce(), onLost: () => setGl("none"), onMove: (m) => {
          const el = far.current;
          if (!el) return;
          el.dataset.on = m ? "1" : "0";
          if (!m) return;
          el.textContent = `${m.feet} ft`;
          el.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px) translate(-50%, -100%)`;
        } });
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
      <canvas ref={canvas} className="isl-gl" role="img" aria-label="The kitchen island with the Tide's sea chart on it. Touch it to ring the water, or drag a piece." />
      <output ref={far} className="isl-far" data-on="0" aria-label="How far the piece has moved" />
      <header className="isl-head">
        <h2>The island</h2>
        <p>{gl === "none" ? "This browser can't draw the table in 3D." : "Touch the water. Move a piece."}</p>
        <p className="isl-not">Your island, {ISLAND_SAID}. The real countertop isn't connected yet.</p>
      </header>
      <div className="isl-does" role="group" aria-label="The table">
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
