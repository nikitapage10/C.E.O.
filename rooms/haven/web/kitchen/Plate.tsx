import { useMemo, useState } from "react";
import type { Meal } from "../meals.ts";
import { photoUrl } from "../mealPhotos.ts";
import { BY } from "./cooking.js";

/** A dish as he'd see it on the table: round, on a white plate. The ones in the recipe book have their own cut-out picture. */
export function Plate({ meal, big, cls = "pl" }: { meal: Pick<Meal, "id" | "name" | "photo">; big?: boolean; cls?: string }) {
  const src = BY[meal.id] ? `/kitchen/${meal.id}${big ? "" : "-s"}.webp` : meal.photo ? photoUrl(meal.photo) : null;
  const [bad, setBad] = useState<string | null>(null);
  return <span className={cls}>{src && src !== bad ? <img src={src} alt="" draggable={false} loading={big ? "eager" : "lazy"} decoding="async" onError={() => setBad(src)} /> : <span className="pl-word">{meal.name}</span>}</span>;
}

let stone: string | null = null;
/** The dark stone everything sits on, drawn once in the browser. */
export function useStone(): string {
  return useMemo(() => {
    if (stone !== null) return stone;
    const c = document.createElement("canvas");
    c.width = c.height = 420;
    const x = c.getContext("2d");
    if (!x) return (stone = "none");
    const d = x.createImageData(420, 420);
    for (let i = 0; i < d.data.length; i += 4) {
      const n = 13 + Math.random() * 9 + (Math.random() > 0.997 ? 24 : 0);
      d.data[i] = n;
      d.data[i + 1] = n + 0.6;
      d.data[i + 2] = n + 2;
      d.data[i + 3] = 255;
    }
    x.putImageData(d, 0, 0);
    return (stone = `url(${c.toDataURL()})`);
  }, []);
}

export const isStill = (): boolean => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
