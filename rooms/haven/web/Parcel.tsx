import { useEffect, useRef, type PointerEvent } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { barsOf, spaced } from "./barcode.ts";
import { carrierOf } from "./carriers.ts";
import { CarrierMark } from "./CarrierMark.tsx";
import { Barcode, spotOf } from "./packageParts.tsx";
import type { ShelfPackage } from "./packages.ts";
import "./parcel.css";

/**
 * The package room's light picture (Nikita, 2026-12-23: he likes the package animation on his phone, "but it takes a
 * while to load... so maybe a simplified animation"). The place is a photograph of our own 3D lobby (packageScene.ts, taken by
 * scripts/package-stills.mjs) and only the parcel and its locker's door are CSS: the door springs, swings, and the parcel
 * slides out with the pickup label on its face. A finger turns the box. With nothing waiting it is the lobby itself, seen
 * from where the 3D starts. The 3D stays one tap away.
 */

/** A picture of the place, its middle on the stage's middle; it fades in once it is whole. */
function Place({ of, wide }: { of: "lobby" | "locker" | "shelf"; wide?: boolean }) {
  return (
    <picture>
      {wide && <source media="(min-width: 900px)" srcSet="/desk/packages-lobby-wide.webp" />}
      <img className="pcl-place" data-of={of} src={`/desk/packages-${of}.webp`} alt="" draggable={false} decoding="async" ref={(i) => void (i?.complete && i.setAttribute("data-in", ""))} onLoad={(e) => e.currentTarget.setAttribute("data-in", "")} />
    </picture>
  );
}

const REST = { x: -9, y: 20 };
const clamp = (v: number, most: number) => Math.max(-most, Math.min(most, v));

export function Parcel({ p, going }: { p: ShelfPackage | null; going?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const turn = (x: number, y: number) => {
    box.current?.style.setProperty("--rx", `${x}deg`);
    box.current?.style.setProperty("--ry", `${y}deg`);
  };
  useEffect(() => turn(REST.x, REST.y), [p?.id]);
  if (!p)
    return (
      <div className="pcl pcl-shut" aria-hidden="true">
        <Place of="lobby" wide />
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
    <div className="pcl" data-spot={p.spot?.kind ?? "box"} data-going={going || undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <Place of={p.spot?.kind === "room" ? "shelf" : "locker"} />
      <div className="pcl-bay" key={p.id}>
        <div className="pcl-out">
          <div className="pcl-box" ref={box}>
            <span className="pcl-side is-top" aria-hidden="true" />
            <span className="pcl-side is-left" aria-hidden="true" />
            <span className="pcl-side is-right" aria-hidden="true" />
            <div className="pcl-front">
              <div className="pcl-label">
                <p>
                  <CarrierMark name={p.carrier} />
                  <Private>{spotOf(p)}</Private>
                  {!carrierOf(p.carrier) && <span>{p.kiosk && `Kiosk ${p.kiosk}`}</span>}
                </p>
                {code && (
                  <Private as="div" block className="pcl-code">
                    <Barcode code={code} />
                    <strong>{spaced(code)}</strong>
                  </Private>
                )}
              </div>
            </div>
          </div>
        </div>
        <span className="pcl-door" aria-hidden="true" />
      </div>
    </div>
  );
}
