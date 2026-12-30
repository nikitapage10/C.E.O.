import { useCallback, useEffect, useRef, useState } from "react";
import { clockAp, itemNow, newId, pastEvents, put, shortDate } from "@ceo/desk/frontier/feed.ts";
import { loadStack, readList, saveStack, stackOf, type Known, type Stay } from "./album.ts";
import { plural, tint } from "./bits.tsx";
import { MarkIcon } from "./marks.tsx";
import { HOME_ID, MEMORY_COLOR, memoryValue, placeValue, TRIP_COLOR } from "./places.ts";

/**
 * Keep or skip (#1381): what his photo library says he did, one at a time, with the map standing where it happened.
 * The list comes off his own Mac (album.ts). Nothing is saved but what he keeps.
 */

const KIND = { trip: "A trip", night: "A night out", day: "A day out" } as const;
const whenIt = (s: Stay) => (s.kind === "trip" ? `${shortDate(s.d)}${s.e ? ` to ${shortDate(s.e)}` : ""}` : `${shortDate(s.d)}, ${clockAp(s.a)}${s.b - s.a > 0.4 || s.b < s.a ? ` to ${clockAp(s.b)}` : ""}`);

export function Album({ known, today, near, onAt, onClose }: {
  known: Omit<Known, "events">; today: string;
  /** What the map has by name round the one being asked about, nearest first. */
  near: string[];
  /** Which one is being asked about, for the map to go to. */
  onAt: (s: Stay | null) => void; onClose: () => void;
}) {
  const [stack, setStack] = useState(loadStack), [kept, setKept] = useState(0);
  const [busy, setBusy] = useState(false), [bad, setBad] = useState(""), [over, setOver] = useState(false);
  const [last, setLast] = useState<{ stays: Stay[]; skipped: string[]; keys: string[]; n: number } | null>(null);
  const [told, setTold] = useState<{ always: number; all: number } | null>(null);
  const [name, setName] = useState("");
  const head = useRef<HTMLHeadingElement>(null), file = useRef<HTMLInputElement>(null);
  // A big library comes a year at a time, the latest first.
  const years = [...new Set(stack.stays.map((x) => x.y))].sort().reverse(), [year, setYear] = useState<string | null>(null);
  const left = year ? stack.stays.filter((x) => x.y === year) : [], s = left[0] ?? null, id = s?.id;
  const set = useCallback((next: typeof stack) => (saveStack(next), setStack(next)), []);
  useEffect(() => {
    setName(s?.n ?? "");
    onAt(s);
    head.current?.focus({ preventScroll: true });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onAt(null), []); // eslint-disable-line react-hooks/exhaustive-deps

  const take = async (f: File) => {
    setBusy(true);
    setBad("");
    const home = known.places.find((p) => p.id === HOME_ID) ?? null, shots = readList(f.size < 100_000_000 ? await f.text() : "", home, Date.now());
    if (!shots.length) {
      setBusy(false);
      return setBad("That file isn't the list of dates and places. It's called photo-dates.csv.");
    }
    const events = (await pastEvents(shots[0]!.at, shots.at(-1)!.at)) ?? [];
    const got = stackOf(shots, { ...known, events }), gone = new Set(stack.skipped);
    const stays = got.stays.filter((x) => !gone.has(x.id) && !itemNow(`${x.kind === "trip" ? "trip" : "memory"}:${x.id}`));
    setTold({ always: got.always, all: shots.length });
    setKept(0);
    setLast(null);
    setYear(null);
    set({ ...stack, stays });
    setBusy(false);
    if (!stays.length) setBad("Nothing new in there: it's all everyday places, or already in your journal.");
  };
  const next = (stays: Stay[], skipped: string[], keys: string[]) => {
    setLast({ stays: stack.stays, skipped: stack.skipped, keys, n: kept });
    if (keys.length) setKept(kept + 1);
    set({ stays, skipped });
  };
  const keep = () => {
    if (!s) return;
    const n = (name.trim() || near[0] || KIND[s.kind]).slice(0, 90), keys: string[] = [];
    if (s.kind === "trip") {
      const p = newId();
      put(`trip:${s.id}`, { n, st: (s.e ?? s.d) < today ? "Past" : "Booked", from: s.d, to: s.e ?? s.d, o: 0 });
      put(`place:${p}`, placeValue({ id: p, n, lat: s.lat, lng: s.lng, c: "travel", t: "", been: [], a: [], q: [], trip: s.id }));
      keys.push(`trip:${s.id}`, `place:${p}`);
    } else {
      put(`memory:${s.id}`, memoryValue({ id: s.id, n, t: "", d: s.d, a: Math.round(s.a * 4) / 4 % 24, lat: s.lat, lng: s.lng, ph: [], ...((s.at ?? near[0]) && (s.at ?? near[0]) !== n && { at: s.at ?? near[0]! }), ...(s.kind === "night" && { c: "fun" as const }), ...(s.trip && { trip: s.trip }) }));
      keys.push(`memory:${s.id}`);
    }
    next(stack.stays.filter((x) => x !== s), stack.skipped, keys);
  };
  const skip = () => {
    if (!s) return;
    // A trip he doesn't want takes what happened on it along.
    const gone = stack.stays.filter((x) => x === s || (s.kind === "trip" && x.trip === s.id)).map((x) => x.id);
    next(stack.stays.filter((x) => !gone.includes(x.id)), [...stack.skipped, ...gone], []);
  };
  const undo = () => {
    if (!last) return;
    for (const k of last.keys) put(k, null);
    setKept(last.n);
    set({ stays: last.stays, skipped: last.skipped });
    setLast(null);
  };

  if (s) {
    const on = s.kind === "trip" ? stack.stays.filter((x) => x.trip === s.id).length : 0;
    return (
      <div className="fr-survey fr-album" role="dialog" aria-label="Your photo library" style={tint(s.kind === "trip" ? TRIP_COLOR : MEMORY_COLOR)}>
        <div className="fr-sv-in" key={s.id}>
          <p className="fr-al-left">{kept ? `${kept} kept, ` : ""}{left.length} to go in {year}</p>
          <h2 ref={head} tabIndex={-1}><MarkIcon m={s.kind === "trip" ? "trip" : s.kind === "night" ? "fun" : "moment"} />{KIND[s.kind]}</h2>
          <p>{whenIt(s)}. {plural(s.shots, "photo")}{on ? `, and ${plural(on, "moment")} on it to look at next` : ""}.</p>
          <form className="fr-sv-find" onSubmit={(e) => (e.preventDefault(), keep())}>
            <input value={name} maxLength={90} placeholder={near[0] ?? "Give it a name"} aria-label="What to call it" enterKeyHint="done" autoComplete="off" onChange={(e) => setName(e.target.value)} />
          </form>
          {near.length > 0 && <div className="fr-sv-near">{near.slice(0, 5).map((x) => <button key={x} type="button" aria-pressed={name === x} onClick={() => setName(x)}><b>{x}</b></button>)}</div>}
          <div className="fr-acts">
            <button type="button" className="fr-b fr-main" onClick={keep}>Keep</button>
            <button type="button" className="fr-b" onClick={skip}>{s.kind === "trip" && on ? "Skip the trip" : "Skip"}</button>
            {last && <button type="button" className="fr-b fr-bare" onClick={undo}>Undo</button>}
            <button type="button" className="fr-b fr-bare" onClick={onClose}>Finish later</button>
          </div>
        </div>
      </div>
    );
  }
  const picker = (
    <>
      <button type="button" className={years.length ? "fr-b fr-bare" : "fr-b fr-main"} disabled={busy} onClick={() => file.current?.click()}>{busy ? "Sorting…" : years.length ? "Open a newer list" : "Open the list"}</button>
      <input ref={file} type="file" accept=".csv,.txt,text/csv,text/plain" hidden aria-label="The list of dates and places" onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) void take(f);
      }} />
    </>
  );
  const count = (y: string) => stack.stays.filter((x) => x.y === y).length;
  return (
    <div className="fr-survey fr-album" role="dialog" aria-label="Your photo library" data-over={over || undefined}
      onDragOver={(e) => (e.preventDefault(), setOver(true))} onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f && !busy) void take(f);
      }}>
      <div className="fr-sv-in">
        <h2 ref={head} tabIndex={-1}>{year ? `${year} is done` : years.length ? "Pick a year" : "Your photo library"}</h2>
        {year ? <p>{kept ? `${kept === 1 ? "One new entry" : `${kept} new entries`} in your journal. Open any of them there to add its photos and what you remember.` : "Nothing was added."}</p>
          : told ? <p>{told.all.toLocaleString("en-US")} photos read here on this device.{told.always > 0 && ` ${told.always.toLocaleString("en-US")} from home and other everyday places are left out.`}</p>
          : !years.length && <p>This opens the list your Mac makes of when and where each photo was taken. There are no pictures in it, and it isn't uploaded. You choose what goes in your journal, one at a time.</p>}
        {years.length > 0 && <div className="fr-sv-near">{years.map((y) => <button key={y} type="button" onClick={() => (setKept(0), setLast(null), setYear(y))}><b>{y}</b><small>{count(y)}</small></button>)}</div>}
        {bad && <p role="alert">{bad}</p>}
        <div className="fr-acts">
          {year && <button type="button" className="fr-b fr-main" onClick={onClose}>Open the journal</button>}
          {year && last && <button type="button" className="fr-b" onClick={undo}>Undo the last one</button>}
          {!year && picker}
          {!year && <button type="button" className="fr-b fr-bare" onClick={onClose}>Not now</button>}
        </div>
      </div>
    </div>
  );
}
