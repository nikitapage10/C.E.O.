import { useEffect, useRef, useState, type FormEvent } from "react";
import { clockAp, dayWord, daysTo, shortDate } from "@ceo/desk/frontier/feed.ts";
import { MarkIcon, type Mark } from "./marks.tsx";
import { daysAt, find, weatherAt, type DayAhead, type Found, type Weather } from "./outside.ts";
import { Back, plural, Row, tint, whenOf, yearly } from "./bits.tsx";
import { photoUrl } from "./photos.ts";
import { CATS, colorOf, HOME_COLOR, HOME_ID, isAhead, kmBetween, MEMORY_COLOR, momentIn, storyOf, TRIP_COLOR, type Memory, type Place, type Quest, type TripPin } from "./places.ts";

/**
 * His journal (#1381): trips, and the moments in them, told as one story (Nikita, 2026-12-24: "trips and memories should
 * kind of be one and the same"). A trip is its days; what happened on them, with his words and photos, hangs under it.
 */

export const momentMark = (m: Memory): Mark => m.c ?? "moment";
const hourOf = (m: Memory) => (m.a !== undefined ? clockAp(m.a) : "");
const lineOf = (m: Memory, today: string, year = false) => [m.d >= today ? dayWord(m.d, today) : year ? yearly(m.d, today) : shortDate(m.d), hourOf(m), m.at !== m.n && m.at].filter(Boolean).join(", ");

export const tripWhen = (p: TripPin, today: string): string => {
  const { from, to } = p.trip;
  if (!from) return "No dates yet";
  const n = daysTo(today, from), span = to && to !== from ? `${shortDate(from)} to ${shortDate(to)}` : shortDate(from);
  return n > 1 ? `${span}, in ${n} days` : n === 1 ? `${span}, tomorrow` : n === 0 ? `${span}, today` : (to ?? from) >= today ? `${span}, you're on it` : span;
};
const photosIn = (list: readonly Memory[]) => list.flatMap((m) => m.ph);

function Moment({ m, today, year, onOpen }: { m: Memory; today: string; year?: boolean; onOpen: (id: string) => void }) {
  return (
    <button type="button" className="fr-moment" style={tint(m.c ? CATS[m.c].c : MEMORY_COLOR)} data-coming={m.d > today || undefined} onClick={() => onOpen(m.id)}>
      <MarkIcon m={momentMark(m)} />
      <span><b>{m.n}</b><small>{lineOf(m, today, year)}</small>{m.t && <q>{m.t.split("\n")[0]!.slice(0, 110)}</q>}</span>
      {m.ph[0] && <img src={photoUrl(m.ph[0], true)} alt="" loading="lazy" />}
    </button>
  );
}

/** The years he opened or closed, so coming back from a moment finds them as he left them. */
const folds = new Map<string, boolean>();
/** One year of it, closed until he opens it: his journal goes back a long way. */
function Year<T extends { c: { story: Memory[] } | null }>({ y, list, open, one }: { y: string; list: T[]; open: boolean; one: (x: T) => React.ReactNode }) {
  const [on, setOn] = useState(folds.get(y) ?? open), trips = list.filter((x) => x.c).length, moments = list.reduce((n, x) => n + (x.c ? x.c.story.length : 1), 0);
  return (
    <section>
      <h3 className="fr-year"><button type="button" aria-expanded={on} onClick={() => (folds.set(y, !on), setOn(!on))}><b>{y}</b><small>{[trips && plural(trips, "trip"), moments && plural(moments, "moment")].filter(Boolean).join(", ")}</small></button></h3>
      {on && list.map(one)}
    </section>
  );
}

export function JournalPanel({ pins, memories, today, onTrip, onMoment, onFind, onHome, onPhotos, onAlbum }: { pins: TripPin[]; memories: Memory[]; today: string; onTrip: (id: string) => void; onMoment: (id: string) => void; onFind: (t: TripPin["trip"]) => void; onHome: () => void; onPhotos: (f: File[]) => void; onAlbum: () => void }) {
  const told = new Set<string>();
  const chapters = pins.map((p) => {
    const story = storyOf(p.trip, p.place, memories).filter((m) => !told.has(m.id));
    story.forEach((m) => told.add(m.id));
    return { p, story, d: p.trip.from ?? "" };
  });
  const loose = memories.filter((m) => !told.has(m.id));
  const ahead = (c: (typeof chapters)[number]) => c.p.trip.st === "Booked";
  const soon = [...chapters.filter(ahead).map((c) => ({ d: c.d, c, m: null })), ...loose.filter((m) => isAhead(m, today)).map((m) => ({ d: m.d, c: null, m }))].sort((a, b) => a.d.localeCompare(b.d));
  const ideas = chapters.filter((c) => c.p.trip.st === "Idea");
  const past = [...chapters.filter((c) => c.p.trip.st === "Past").map((c) => ({ d: c.d, c, m: null })), ...loose.filter((m) => !isAhead(m, today)).map((m) => ({ d: m.d, c: null, m }))].sort((a, b) => b.d.localeCompare(a.d));
  const years = [...new Set(past.map((x) => x.d.slice(0, 4)))];
  const chapter = ({ p, story }: (typeof chapters)[number]) => (
    <section key={p.trip.id} className="fr-chapter" style={tint(p.trip.st === "Idea" ? TRIP_COLOR : HOME_COLOR)}>
      <button type="button" className="fr-trip" onClick={() => onTrip(p.trip.id)}>
        <MarkIcon m="trip" />
        <span><b>{p.trip.n}</b><small>{tripWhen(p, today)}</small></span>
        {photosIn(story).length > 0 && <em>{plural(photosIn(story).length, "photo")}</em>}
      </button>
      {!p.place && <button type="button" className="fr-mini" onClick={() => onFind(p.trip)}>Put it on the map</button>}
      {story.map((m) => <Moment key={m.id} m={m} today={today} onOpen={onMoment} />)}
    </section>
  );
  const one = (x: (typeof soon)[number]) => (x.c ? chapter(x.c) : <Moment key={x.m!.id} m={x.m!} today={today} onOpen={onMoment} />);
  return (
    <>
      <div className="fr-acts"><AddPhotos onPhotos={onPhotos} main>Add photos</AddPhotos><button type="button" className="fr-b" onClick={onAlbum}>Your photo library</button></div>
      <p className="fr-quiet">They sort themselves by the day and place they were taken.</p>
      {soon.length > 0 && <section><h3>Coming up</h3>{soon.map(one)}</section>}
      {years.map((y, i) => <Year key={y} y={y} list={past.filter((x) => x.d.startsWith(y))} open={i < 1} one={one} />)}
      {ideas.length > 0 && <section><h3>Ideas</h3>{ideas.map(chapter)}</section>}
      {!pins.length && !memories.length && <p>Your trips and what happened on them are told here. Open any place, or tap the map, to write the first one down.</p>}
      <button type="button" className="fr-more" onClick={onHome}>Plan a trip on Home</button>
    </>
  );
}

/* ── Photos ── */

export function AddPhotos({ onPhotos, main, children }: { onPhotos: (f: File[]) => void; main?: boolean; children: string }) {
  const box = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" className={main ? "fr-b fr-main" : "fr-b"} onClick={() => box.current?.click()}>{children}</button>
      <input ref={box} type="file" accept="image/jpeg,image/*" multiple hidden aria-label={children} onChange={(e) => {
        const list = [...(e.target.files ?? [])];
        e.target.value = "";
        if (list.length) onPhotos(list);
      }} />
    </>
  );
}
function Photos({ ids, onRemove }: { ids: string[]; onRemove?: (id: string) => void }) {
  const [big, setBig] = useState<string | null>(null), box = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (big && box.current && !box.current.open) box.current.showModal();
  }, [big]);
  if (!ids.length) return null;
  const go = (n: number) => setBig(ids[(ids.indexOf(big!) + n + ids.length) % ids.length]!);
  return (
    <>
      <div className="fr-photos" data-one={ids.length === 1 || undefined}>
        {ids.map((id, i) => <button key={id} type="button" aria-label={`Photo ${i + 1} of ${ids.length}`} onClick={() => setBig(id)}><img src={photoUrl(id, true)} alt="" loading="lazy" /></button>)}
      </div>
      {big && (
        <dialog ref={box} className="fr-big" aria-label="Photo" onClose={() => setBig(null)} onClick={(e) => e.target === e.currentTarget && box.current?.close()} onKeyDown={(e) => (e.key === "ArrowRight" ? go(1) : e.key === "ArrowLeft" && go(-1))}>
          <img src={photoUrl(big)} alt="" onClick={() => go(1)} />
          <p>
            {ids.length > 1 && <><button type="button" onClick={() => go(-1)}>Back</button><button type="button" onClick={() => go(1)}>Next</button></>}
            {onRemove && <button type="button" onClick={() => (onRemove(big), box.current?.close())}>Remove</button>}
            <button type="button" onClick={() => box.current?.close()}>Close</button>
          </p>
        </dialog>
      )}
    </>
  );
}

/* ── One moment ── */

export type Told = Pick<Memory, "n" | "t" | "d" | "a" | "at"> & { lat?: number; lng?: number };
/** What happened, when, where and the story. Where is looked up only when he asks. */
export function MemoryForm({ today, start, near, onSave, onCancel }: { today: string; start?: Partial<Memory>; near?: { lat: number; lng: number }; onSave: (m: Told) => void; onCancel: () => void }) {
  const [n, setN] = useState(start?.n ?? ""), [d, setD] = useState(start?.d ?? today), [t, setT] = useState(start?.t ?? ""), [at, setAt] = useState(start?.at ?? "");
  const [spot, setSpot] = useState<{ lat: number; lng: number } | null>(null), [list, setList] = useState<Found[] | null | "wait">(null);
  const look = async () => {
    if (!at.trim()) return;
    setList("wait");
    setList((await find(at, near && { ...near, zoom: 11 })) ?? []);
  };
  const send = (e: FormEvent) => {
    e.preventDefault();
    if (n.trim() && d) onSave({ n: n.trim(), d, t: t.trim(), ...(start?.a !== undefined && { a: start.a }), ...(at.trim() && { at: at.trim() }), ...spot });
  };
  return (
    <form className="fr-form" onSubmit={send}>
      <label>What happened<input value={n} maxLength={90} autoFocus onChange={(e) => setN(e.target.value)} /></label>
      <label>When<input type="date" value={d} onChange={(e) => setD(e.target.value)} /></label>
      <label>Where, if you want to say<input value={at} maxLength={90} enterKeyHint="search" onChange={(e) => (setAt(e.target.value), setSpot(null), setList(null))} onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), void look())} /></label>
      {at.trim() && at !== start?.at && !spot && list === null && <button type="button" className="fr-more" onClick={() => void look()}>Find it on the map</button>}
      {list === "wait" ? <p className="fr-quiet" role="status">Looking…</p> : list && (list.length ? <div>{list.slice(0, 4).map((f, i) => <Row key={i} color={MEMORY_COLOR} name={f.name} line={f.line} onClick={() => (setAt(f.name), setSpot(f), setList(null))} />)}</div> : <p className="fr-quiet">Nothing by that name. It stays where the map is.</p>)}
      <label>The story<textarea value={t} rows={4} maxLength={3000} onChange={(e) => setT(e.target.value)} /></label>
      <div className="fr-acts"><button type="submit" className="fr-b fr-main" disabled={!n.trim()}>Keep it</button><button type="button" className="fr-b" onClick={onCancel}>Cancel</button></div>
    </form>
  );
}

export function MemoryCard({ memory: m, more, onOpenMemory, today, trip, place, busy, act, onBack, onSave, onRemove, onPhotos, onDrop, onOpenTrip, onOpenPlace, onPlace }: {
  memory: Memory; /** The other times at the same spot. */ more: Memory[]; onOpenMemory: (id: string) => void; today: string; trip?: TripPin; place?: Place; busy: boolean; act?: React.ReactNode; onBack: () => void; onSave: (m: Memory) => void; onRemove: () => void; onPhotos: (f: File[]) => void; onDrop: (id: string) => void;
  onOpenTrip: (id: string) => void; onOpenPlace: (id: string) => void; onPlace: () => void;
}) {
  const [edit, setEdit] = useState(false), coming = isAhead(m, today);
  return (
    <div className="fr-card" style={tint(m.c ? CATS[m.c].c : MEMORY_COLOR)}>
      <Back onClick={onBack} />
      <p className="fr-kind"><MarkIcon m={momentMark(m)} />{[m.d > today ? dayWord(m.d, today) : m.d === today ? "Today" : yearly(m.d, today), hourOf(m)].filter(Boolean).join(", ")}</p>
      <h2>{m.n}</h2>
      {(m.at || trip) && (
        <p>
          {m.at && m.at !== m.n && <>{place ? <button type="button" className="fr-in-line" onClick={() => onOpenPlace(place.id)}>{m.at}</button> : m.at}{trip && ", "}</>}
          {trip && <>on <button type="button" className="fr-in-line" onClick={() => onOpenTrip(trip.trip.id)}>{trip.trip.n}</button></>}
        </p>
      )}
      {act}
      {edit ? (
        <MemoryForm today={today} start={m} near={m} onSave={(x) => (setEdit(false), onSave({ ...m, ...x }))} onCancel={() => setEdit(false)} />
      ) : (
        <>
          <Photos ids={m.ph} onRemove={onDrop} />
          {m.t ? <p className="fr-story">{m.t}</p> : !coming && <button type="button" className="fr-ask" onClick={() => setEdit(true)}>What do you remember about it?</button>}
          {busy && <p className="fr-quiet" role="status">Putting your photos away…</p>}
          <div className="fr-acts">
            <AddPhotos onPhotos={onPhotos} main={!coming}>Add photos</AddPhotos>
            <button type="button" className="fr-b" onClick={() => setEdit(true)}>{m.t ? "Edit" : "Write a note"}</button>
            {m.u && <a className="fr-b" href={m.u} target="_blank" rel="noreferrer">About the event</a>}
          </div>
          <details className="fr-edit">
            <summary>More</summary>
            {!place && <button type="button" className="fr-more" onClick={onPlace}>I go here a lot: make it one of my places</button>}
            <button type="button" className="fr-more" onClick={onRemove}>Take it off the map</button>
          </details>
          {more.length > 0 && <section className="fr-also"><h3>Also here</h3>{more.map((x) => <Moment key={x.id} m={x} today={today} year onOpen={onOpenMemory} />)}</section>}
        </>
      )}
    </div>
  );
}

/* ── One trip ── */

/** What waits in a trip's city: the hour and weather there now, the forecast for its days, and what he has to do there. */
function TripThere({ place, from, to, today, quests, places, onOpen }: { place: Place; from?: string; to?: string; today: string; quests: Quest[]; places: Place[]; onOpen: (id: string) => void }) {
  const { lat, lng } = place, end = to ?? from, ahead = !!end && end >= today;
  const [sky, setSky] = useState<Weather | null>(null), [days, setDays] = useState<DayAhead[]>([]);
  useEffect(() => {
    if (!ahead) return;
    let gone = false;
    void weatherAt(lat, lng).then((x) => gone || setSky(x));
    void daysAt(lat, lng).then((x) => gone || setDays(x)).catch(() => {});
    return () => void (gone = true);
  }, [lat, lng, ahead]);
  const there = (p: Place) => p.id !== HOME_ID && p.id !== place.id && !p.trip && kmBetween(p, place) < 80;
  // A moment of the trip is told in its story already.
  const doing = quests.filter((q) => q.kind === "charter" && q.guess && !momentIn(q.guess.place.id) && there(q.guess.place) && (!from || (q.d! >= from && q.d! <= end!)));
  const near = places.filter((p) => there(p) && !doing.some((q) => q.guess!.place.id === p.id));
  const skies = days.filter((d) => from && d.d >= from && d.d <= end!);
  const plan = [...new Set([...skies.map((k) => k.d), ...doing.map((q) => q.d!)])].sort().map((d) => ({ d, sky: skies.find((k) => k.d === d), list: doing.filter((q) => q.d === d) }));
  const clock = sky && new Date(Date.now() + sky.offset * 1000);
  return (
    <>
      {sky && clock && <p>It's {clockAp(clock.getUTCHours() + clock.getUTCMinutes() / 60)} there now, {sky.temp}° and {sky.words.toLowerCase()}.</p>}
      {plan.length > 0 && (
        <section>
          <h3>Day by day</h3>
          <ol className="fr-days">
            {plan.map(({ d, sky: k, list }) => (
              <li key={d} data-now={d === today || undefined}>
                <p><span>{dayWord(d, today)}</span>{k && <><b>{k.hi}°</b><small>{k.lo}°</small><em>{k.words}</em></>}</p>
                {list.map((q) => <Row key={q.key} color={colorOf(q.guess!.place)} maybe={!q.guess!.sure} name={q.n} line={[q.a !== undefined && clockAp(q.a), q.guess!.place.n, q.leave !== undefined && `leave at ${clockAp(q.leave)}`].filter(Boolean).join(", ")} onClick={() => onOpen(q.guess!.place.id)} />)}
              </li>
            ))}
          </ol>
        </section>
      )}
      {near.length > 0 && <section><h3>Your places there</h3>{near.map((p) => <Row key={p.id} color={colorOf(p)} mark={p.c} on={p.been.length > 0} name={p.n} line={p.when ? `${p.when.n}, ${whenOf(p.when, today)}` : CATS[p.c].n} onClick={() => onOpen(p.id)} />)}</section>}
    </>
  );
}

export function TripCard({ pin, today, places, quests, memories, busy, onFly, onBack, onFind, onSee, onOpen, onHome, onMoment, onTell, onPhotos }: {
  pin: TripPin; today: string; places: Place[]; quests: Quest[]; memories: Memory[]; busy: boolean; onFly?: () => void; onBack: () => void; onFind: (q: string) => void; onSee: () => void; onOpen: (id: string) => void; onHome: () => void;
  onMoment: (id: string) => void; onTell: (m: Told) => void; onPhotos: (f: File[]) => void;
}) {
  const { trip: t, place } = pin;
  const [q, setQ] = useState(t.way?.[1] ?? t.n), [tell, setTell] = useState(false);
  const left = [...t.op, ...t.todo].filter((x) => !x[1]).length, story = storyOf(t, place, memories), over = t.st === "Past" || (!!t.from && t.from <= today);
  return (
    <div className="fr-card" style={tint(t.st === "Idea" ? TRIP_COLOR : HOME_COLOR)}>
      <Back onClick={onBack} />
      <p className="fr-kind"><MarkIcon m="trip" />{t.st === "Idea" ? "An idea" : tripWhen(pin, today)}</p>
      <h2>{t.n}</h2>
      {!place && (
        <form className="fr-form" onSubmit={(e) => (e.preventDefault(), onFind(q))}>
          <label>Where is it?<input value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="fr-acts"><button type="submit" className="fr-b fr-main">Find it</button><button type="button" className="fr-b" onClick={onHome}>Open the plan</button></div>
        </form>
      )}
      <Photos ids={photosIn(story)} />
      {story.length > 0 && <section><h3>{over ? "What happened" : "What's planned"}</h3>{story.map((m) => <Moment key={m.id} m={m} today={today} onOpen={onMoment} />)}</section>}
      {busy && <p className="fr-quiet" role="status">Putting your photos away…</p>}
      {place && (tell ? (
        <MemoryForm today={today} start={{ d: t.from && t.from <= today ? ((t.to ?? t.from) < today ? t.from : today) : (t.from ?? today) }} near={place} onSave={(m) => (setTell(false), onTell(m))} onCancel={() => setTell(false)} />
      ) : (
        <div className="fr-acts">
          <button type="button" className="fr-b fr-main" onClick={() => setTell(true)}>{over ? "Add a moment" : "Add a plan"}</button>
          {over && <AddPhotos onPhotos={onPhotos}>Add photos</AddPhotos>}
          <button type="button" className="fr-b" onClick={onSee}>See the city</button>
          {onFly && !over && <button type="button" className="fr-b" onClick={onFly}>Fly there</button>}
          <button type="button" className="fr-b" onClick={onHome}>Open the plan</button>
        </div>
      ))}
      {left > 0 && t.st !== "Past" && <p>{plural(left, "thing")} still to sort out in the plan.</p>}
      {place && <TripThere place={place} {...(t.from && { from: t.from })} {...(t.to && { to: t.to })} today={today} quests={quests} places={places} onOpen={onOpen} />}
      {t.it.length > 0 && <section><h3>The plan</h3>{t.it.map((d, i) => <div key={i} className="fr-day"><b>{d.d ? `${dayWord(d.d, today)}, ` : ""}{d.n}</b>{d.l.map(([at, what], j) => <small key={j}>{at} {what}</small>)}</div>)}</section>}
    </div>
  );
}
