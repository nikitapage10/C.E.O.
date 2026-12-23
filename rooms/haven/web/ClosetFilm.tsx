import { useEffect, useMemo, useRef, useState } from "react";
import { frameAt, openFilm, picksOf, readFilm } from "./closetFilm.ts";

/** What one cutout counts for against the month's image budget (api/_haven/closet.ts, CLEAN_COST_USD). */
const EACH_USD = 0.06;

interface Shot {
  t: number;
  file: File;
  url: string;
  on: boolean;
}

const mmss = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/**
 * Clothes from a video (#1348): the video is read on this device, one frame is picked for each piece held still, and
 * nothing goes up until the picks are looked over. A piece it missed is added by pausing the video on it.
 */
export function ClosetFilm({ film, left, onAdd, onClose }: { film: File; left: number | null; onAdd: (files: File[]) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [src, setSrc] = useState("");
  const [part, setPart] = useState(0);
  const [state, setState] = useState<"reading" | "ready" | "failed">("reading");
  const [shots, setShots] = useState<Shot[]>([]);
  const [small, setSmall] = useState(false);
  const [missed, setMissed] = useState(false);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    const url = URL.createObjectURL(film);
    setSrc(url);
    return () => URL.revokeObjectURL(url);
  }, [film]);
  useEffect(() => {
    if (!src) return;
    let gone = false;
    const made = urls.current;
    const shot = async (v: HTMLVideoElement, t: number, on: boolean): Promise<Shot> => {
      const file = await frameAt(v, t);
      const url = URL.createObjectURL(file);
      made.push(url);
      return { t, file, url, on };
    };
    const run = async () => {
      const v = video.current!;
      await openFilm(v);
      setSmall(Math.min(v.videoWidth, v.videoHeight) < 700);
      const looks = await readFilm(v, (p) => !gone && setPart(p), () => gone);
      const list: Shot[] = [];
      for (const p of picksOf(looks)) {
        if (gone) return;
        list.push(await shot(v, p.t, !p.bare));
        setShots([...list]);
      }
      if (!gone) setState("ready");
    };
    run().catch(() => !gone && setState("failed"));
    return () => {
      gone = true;
      made.splice(0).forEach((u) => URL.revokeObjectURL(u));
    };
  }, [src]);
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, [onClose]);

  const picked = useMemo(() => shots.filter((s) => s.on), [shots]);
  const cost = picked.length * EACH_USD;
  const take = async () => {
    const v = video.current!;
    v.pause();
    setMissed(false);
    try {
      const t = v.currentTime;
      const file = await frameAt(v, t);
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      setShots((l) => [...l, { t, file, url, on: true }].toSorted((a, b) => a.t - b.t));
    } catch {
      setMissed(true);
    }
  };

  return (
    <section className="cf" data-state={state} role="dialog" aria-modal="true" aria-label="Clothes from your video">
      <header className="cf-head">
        <button type="button" className="cl-close" onClick={onClose}>
          Cancel
        </button>
        <h3>{state === "reading" ? "Looking through your video" : state === "failed" ? "This video can't be read here" : shots.length ? "Check the pieces" : "No still moments found"}</h3>
        <p>
          {state === "reading"
            ? shots.length
              ? `Taking the clearest picture of each piece. ${shots.length} so far.`
              : `${Math.round(part * 100)}%. It's read on this device and isn't uploaded.`
            : state === "failed"
              ? "Try a different video, or add photos instead."
              : shots.length
                ? "Tap any picture you don't want. If a piece is missing, pause the video on it and add that frame."
                : "Pause the video on each piece and add that frame, or film again and hold each piece still for about two seconds."}
        </p>
        {small && state !== "failed" && <p>This video is low resolution, so prints and logos may not come out exactly. Filming in 4K helps.</p>}
      </header>
      <div className="cf-body">
        {state !== "failed" && (
          <div className="cf-film">
            <video ref={video} src={src || undefined} muted playsInline preload="auto" controls={state === "ready"} />
            {state === "reading" ? (
              <span className="cf-bar" style={{ transform: `scaleX(${part})` }} />
            ) : (
              <button type="button" className="cl-btn" onClick={() => void take()}>
                Add this frame
              </button>
            )}
            {missed && <p role="status">That frame didn't come through. Try again.</p>}
          </div>
        )}
        <ul className="cf-shots">
          {shots.map((s) => (
            <li key={s.url}>
              <button type="button" aria-pressed={s.on} aria-label={`Piece at ${mmss(s.t)}`} onClick={() => setShots((l) => l.map((x) => (x.url === s.url ? { ...x, on: !x.on } : x)))}>
                <img src={s.url} alt="" />
              </button>
              <span>{s.on ? mmss(s.t) : "Left out"}</span>
            </li>
          ))}
        </ul>
      </div>
      {state === "ready" && shots.length > 0 && (
        <footer className="cf-foot">
          <button type="button" className="cl-btn is-pri" disabled={!picked.length} onClick={() => onAdd(picked.map((s) => s.file))}>
            Add {picked.length} {picked.length === 1 ? "piece" : "pieces"}
          </button>
          <p>
            {left !== null && cost > left
              ? `About $${cost.toFixed(2)} to redraw, and $${Math.max(0, left).toFixed(2)} is left this month. The rest keep your own picture for now.`
              : `About $${cost.toFixed(2)} to redraw.`}
          </p>
        </footer>
      )}
    </section>
  );
}
