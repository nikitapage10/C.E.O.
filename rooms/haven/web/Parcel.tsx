import { useEffect, useRef, type PointerEvent } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { barsOf, spaced } from "./barcode.ts";
import { Barcode, spotOf } from "./packageParts.tsx";
import type { ShelfPackage } from "./packages.ts";
import "./parcel.css";

/**
 * The package room's light picture (Nikita, 2026-12-23: he likes the package animation on his phone, "but it takes a
 * while to load... so maybe a simplified animation"): one gray locker whose door swings open and the parcel slides out,
 * with the pickup label on its face. A finger turns the box. Plain CSS, so it is there with the page's first paint; the
 * lobby in 3D (packageScene.ts) stays one tap away. With nothing waiting, the doors are shut.
 */

const REST = { x: -9, y: 20 };
const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));

export function Parcel({ p }: { p: ShelfPackage | null }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const turn = (x: number, y: number) => {
    box.current?.style.setProperty("--rx", `${x}deg`);
    box.current?.style.setProperty("--ry", `${y}deg`);
  };
  useEffect(() => turn(REST.x, REST.y), [p?.id]);
  if (!p)
    return (
      <div className="pl pl-shut" aria-hidden="true">
        {["L", "M", "S", "M", "L", "S"].map((s, i) => (
          <i key={i} data-size={s} />
        ))}
      </div>
    );
  const down = (e: PointerEvent<HTMLDivElement>) => {
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    box.current?.setAttribute("data-held", "");
  };
  const move = (e: PointerEvent) => {
    const d = drag.current;
    if (d?.id !== e.pointerId) return;
    turn(REST.x - clamp((e.clientY - d.y) / 8, 14), REST.y + clamp((e.clientX - d.x) / 3, 62));
  };
  const up = () => {
    drag.current = null;
    box.current?.removeAttribute("data-held");
    turn(REST.x, REST.y);
  };
  const code = p.code && barsOf(p.code).width > 0 ? p.code : null;
  return (
    <div className="pl" data-spot={p.spot?.kind ?? "box"} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div className="pl-bay" key={p.id}>
        <span className="pl-in" aria-hidden="true" />
        <div className="pl-out">
          <div className="pl-box" ref={box}>
            <span className="pl-side is-top" aria-hidden="true" />
            <span className="pl-side is-left" aria-hidden="true" />
            <span className="pl-side is-right" aria-hidden="true" />
            <div className="pl-front">
              <div className="pl-label">
                <p>
                  <Private>{spotOf(p)}</Private>
                  <span>{p.kiosk && `Kiosk ${p.kiosk}`}</span>
                </p>
                {code && (
                  <Private as="div" block className="pl-code">
                    <Barcode code={code} />
                    <strong>{spaced(code)}</strong>
                  </Private>
                )}
              </div>
            </div>
          </div>
        </div>
        <span className="pl-door" aria-hidden="true" />
      </div>
    </div>
  );
}
