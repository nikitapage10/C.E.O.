import { createContext, useContext, useEffect, useRef } from "react";

/**
 * A small view of one spot in his own 3D house, for a control's card (Nikita, 2026-12-23: "utilizing some of the images
 * or some of the views that we did"). The house itself paints them (house.ts, `retake`), again when the lights or the
 * daylight change; nothing of them is a file, because the floor plan stays private. Without a house to paint them (a
 * phone, signed out, no 3D) there is no picture and the card stands without it.
 */
export type AddPicture = (of: string, el: HTMLCanvasElement) => () => void;
export const Pictures = createContext<AddPicture | null>(null);

export function HousePicture({ of }: { of: string }) {
  const add = useContext(Pictures);
  const el = useRef<HTMLCanvasElement>(null);
  useEffect(() => (add && el.current ? add(of, el.current) : undefined), [add, of]);
  return add ? <canvas ref={el} className="hv-pic" width={280} height={152} aria-hidden="true" /> : null;
}
