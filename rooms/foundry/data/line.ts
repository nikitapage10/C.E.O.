import { useEffect, useState } from "react";
import type { HallRead } from "../../../api/_foundry/line.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";

/** What the threads say they are doing (GET /api/foundry-line, #1372): read in the passkey session while the page shows. */
export const LINE_PATH = "/api/foundry-line";
const EVERY_MS = 45_000;

export type LineLoad = { state: "wait" } | { state: "out" } | { state: "failed" } | { state: "ready"; read: HallRead };

export async function readLine(res: Response): Promise<LineLoad> {
  if (res.status === 401) return { state: "out" };
  if (!res.ok) return { state: "failed" };
  const b = (await res.json().catch(() => null)) as HallRead | null;
  return b && Array.isArray(b.threads) && Array.isArray(b.days) ? { state: "ready", read: b } : { state: "failed" };
}

export function useLine(shown: boolean): LineLoad {
  const auth = useDeskAuth((s) => s.auth.status);
  const [load, setLoad] = useState<LineLoad>({ state: "wait" });
  useEffect(() => {
    if (auth === "out") setLoad({ state: "out" });
    if (auth !== "in" || !shown) return;
    let live = true;
    const read = () => {
      if (document.visibilityState !== "visible") return;
      fetch(LINE_PATH, { headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(readLine)
        .catch((): LineLoad => ({ state: "failed" }))
        .then((l) => {
          if (!live) return;
          if (l.state === "out") useDeskAuth.getState().lost();
          // A read that fails keeps what the page already has.
          setLoad((cur) => (l.state === "failed" && cur.state === "ready" ? cur : l));
        });
    };
    read();
    const t = window.setInterval(read, EVERY_MS);
    document.addEventListener("visibilitychange", read);
    return () => {
      live = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", read);
    };
  }, [auth, shown]);
  return load;
}
