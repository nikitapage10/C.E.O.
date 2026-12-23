import { useEffect, useRef, useState } from "react";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import type { IslandScene } from "./islandScene.ts";
import "./island.css";

/**
 * The Island (#1367): the interactive kitchen island Nikita is building, to try on a screen before the projector and the
 * Kinect are up. It says plainly that it is a stand-in: nothing here reaches the real countertop yet.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

export function IslandTab({ long, onHouse, setOnHouse }: { long: number; onHouse: boolean; setOnHouse: (on: boolean) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<IslandScene | null>(null);
  const [gl, setGl] = useState<"idle" | "on" | "none">("idle");
  const [fog, setFog] = useState(false);
  const [birds, setBirds] = useState(true);
  const shown = useRoomShown();
  useEffect(() => {
    let gone = false;
    void import("./islandScene.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        scene.current = new m.IslandScene(canvas.current, { long, still: reduce(), onLost: () => setGl("none") });
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [long]);
  useEffect(() => scene.current?.setShown(shown), [shown, gl]);
  useEffect(() => scene.current?.setFog(fog), [fog, gl]);
  useEffect(() => scene.current?.setBirds(birds), [birds, gl]);

  return (
    <div className="isl" data-gl={gl}>
      <canvas ref={canvas} className="isl-gl" role="img" aria-label="The kitchen island with the Tide's sea chart on it. Touch it to ring the water, or drag a piece." />
      <header className="isl-head">
        <h2>The island</h2>
        <p>{gl === "none" ? "This browser can't draw the table in 3D." : "Touch the water. Drag a piece."}</p>
        <p className="isl-not">A stand-in for now: the real countertop isn't connected yet.</p>
      </header>
      <div className="isl-does" role="group" aria-label="The table">
        <button type="button" aria-pressed={fog} onClick={() => setFog((v) => !v)}>
          Fog of war
        </button>
        <button type="button" aria-pressed={birds} onClick={() => setBirds((v) => !v)}>
          Birds
        </button>
        <button type="button" aria-pressed={onHouse} title="Show the picture on the island in the 3D house" onClick={() => setOnHouse(!onHouse)}>
          Show in the house
        </button>
        <button type="button" onClick={() => scene.current?.reset()}>
          Reset pieces
        </button>
      </div>
    </div>
  );
}
