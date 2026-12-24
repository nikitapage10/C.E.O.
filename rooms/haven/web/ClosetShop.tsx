import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type Dispatch, type SetStateAction } from "react";
import { flushSync } from "react-dom";
import { Private } from "@ceo/engine/web/Private.tsx";
import {
  CATEGORIES,
  CATEGORY_NAME,
  OCCASIONS,
  OCCASION_NAME,
  SEASONS,
  colorFamily,
  goesWith,
  planLine,
  swatch,
  type Category,
  type ClosetItem,
  type DayPlan,
  type Gap,
  type HomeWeather,
  type ItemPatch,
  type Look,
  type Occasion,
  type PackList,
  type Season,
  type TripWeather,
} from "./closet.ts";
import { Chips, FORMAL, GAP_KIND, Pips, SEASON_NAME, WARMTH, calm } from "./closetParts.tsx";
import { ClosetWorn, SaveLook, SavedLooks, type Saved } from "./ClosetWorn.tsx";
import { ClosetRail } from "./ClosetRail.tsx";
import { SHAPES, isSample } from "./closetSamples.ts";
import type { View } from "./ClosetTab.tsx";
import { addWish, dropWish, type Wish } from "./closet.ts";
import "@fontsource-variable/bodoni-moda";
import "@fontsource-variable/jost";
import "./closetShop.css";

/**
 * The closet on a desktop (#1348; Nikita, 2026-12-23: "like a storefront, white background"). The same clothes and the
 * same rules as the phone's rail, laid out as a clothing shop: today's outfit up front, a grid to browse, a page for
 * each piece, a bag for a trip and what's worth adding. ClosetTab owns the data; this only draws it.
 */

export interface Trip {
  place: string;
  from: string;
  to: string;
  high: number;
  low: number;
  wet: boolean;
  laundry: boolean;
  occasions: Occasion[];
}

export interface ShopProps {
  view: View;
  go: (v: View) => void;
  items: ClosetItem[];
  today: string;
  demo: boolean;
  gaps: Gap[];
  /** His own wish list, or null when the closet could not be read (no list is shown then). */
  wishes: Wish[] | null;
  openItem: ClosetItem | undefined;
  setOpen: (id: string | null) => void;
  srcOf: (i: ClosetItem) => string;
  adding: { done: number; total: number; failed: number } | null;
  addFiles: (f: File[]) => Promise<void>;
  note: string | null;
  setNote: (s: string | null) => void;
  patch: (i: ClosetItem, p: ItemPatch) => Promise<boolean>;
  wear: (ids: string[], undo?: boolean, day?: string) => Promise<void>;
  clean: (i: ClosetItem) => Promise<boolean>;
  remove: (i: ClosetItem) => Promise<boolean>;
  weather: HomeWeather | null | "wait";
  sky: HomeWeather | null;
  occasion: Occasion;
  onOccasion: (o: Occasion) => void;
  /** The event on his calendar that set the occasion, and the trip it filled in. */
  planned: DayPlan | null;
  tripWhat: string | null;
  look: { ids: string[]; why: string; n: number };
  onAnother: () => void;
  more: boolean;
  wearing: boolean;
  swap: (id: string) => void;
  saved: Saved;
  /** Dressing for tomorrow rather than today. */
  ahead: boolean;
  setAhead: (on: boolean) => void;
  layOut: () => Promise<void>;
  isLaid: boolean;
  laid: Look[];
  wash: (ids: string[], on: boolean) => Promise<void>;
  trip: Trip;
  setTrip: Dispatch<SetStateAction<Trip>>;
  forecast: TripWeather | "wait" | "none" | null;
  checkTrip: () => Promise<void>;
  list: PackList;
  inCase: string[];
  packed: Set<string>;
  tick: (id: string) => void;
  days: number;
}

type Sort = "featured" | "least" | "warm" | "dressy";
const SORTS: Array<[Sort, string]> = [
  ["featured", "Featured"],
  ["least", "Least worn"],
  ["warm", "Warmest first"],
  ["dressy", "Dressiest first"],
];

/** The page changes with the picked piece carried across, where the browser can. */
function morph(change: () => void) {
  if (calm() || !document.startViewTransition) return change();
  document.startViewTransition(() => flushSync(change));
}

const wornLine = (i: ClosetItem, today: string) => {
  if (i.wash) return "In the wash";
  const last = i.worn[i.worn.length - 1];
  if (!last) return "Not worn yet";
  return last === today ? "Worn today" : `Last worn ${new Date(`${last}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
};

function Tile({ item, n, src, today, named, onOpen, onWear }: { item: ClosetItem; n: number; src: string; today: string; named: boolean; onOpen: () => void; onWear?: () => void }) {
  return (
    <li className="sh-tile" style={{ "--n": Math.min(n, 11) } as CSSProperties}>
      <button type="button" className="sh-pic" onClick={onOpen} aria-label={`Open ${item.name}`}>
        <img src={src} alt="" loading={n > 7 ? "lazy" : undefined} style={named ? { viewTransitionName: "closet-piece" } : undefined} />
      </button>
      <div className="sh-cap">
        <Private>{item.name}</Private>
      </div>
      <div className="sh-under">
        <p className="sh-sub">{item.status === "cleaning" ? "Making the photo…" : wornLine(item, today)}</p>
        {onWear && (
          <button type="button" className="sh-quick" onClick={onWear}>
            {item.worn.includes(today) ? "Undo" : "Wear today"}
          </button>
        )}
      </div>
    </li>
  );
}

/** An outfit laid out as it would be worn. */
function Outfit({ pieces, src, onPick, label }: { pieces: ClosetItem[]; src: (i: ClosetItem) => string; onPick: (i: ClosetItem) => void; label: string }) {
  return (
    <div className="sh-fit" data-coat={pieces.some((p) => p.category === "outer") ? "" : undefined}>
      {pieces.map((p, i) => (
        <button key={p.category + p.id} type="button" className={`is-${p.category}`} style={{ "--n": i } as CSSProperties} onClick={() => onPick(p)} aria-label={`${label} ${p.name}`}>
          <img src={src(p)} alt="" />
        </button>
      ))}
    </div>
  );
}

/** The big picture on a piece's page: move over it to see the cloth. */
function Zoom({ src, name }: { src: string; name: string }) {
  const el = useRef<HTMLDivElement>(null);
  const from = useRef<{ x: number; y: number } | null>(null);
  return (
    <div
      className="sh-zoom"
      ref={el}
      onPointerLeave={() => {
        from.current = null;
        el.current!.removeAttribute("data-near");
      }}
      onPointerMove={(e) => {
        // The page opens under the pointer; it zooms once the pointer means it.
        from.current ??= { x: e.clientX, y: e.clientY };
        if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 24) el.current!.setAttribute("data-near", "");
        const r = el.current!.getBoundingClientRect();
        el.current!.style.setProperty("--x", `${((e.clientX - r.left) / r.width) * 100}%`);
        el.current!.style.setProperty("--y", `${((e.clientY - r.top) / r.height) * 100}%`);
      }}
    >
      <img src={src} alt={name} style={{ viewTransitionName: "closet-piece" }} />
    </div>
  );
}

function Piece(p: ShopProps & { item: ClosetItem; onOpen: (id: string | null) => void }) {
  const { item, today, srcOf } = p;
  const [name, setName] = useState(item.name);
  const [colors, setColors] = useState(item.colors.join(", "));
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const tell = async (done: Promise<boolean>, bad: string) => setNote((await done) ? null : bad);
  const save = (x: ItemPatch) => void tell(p.patch(item, x), "That didn't save. Try again.");
  const mates = useMemo(() => goesWith(item, p.items), [item, p.items]);
  const src = srcOf(item);
  const sample = isSample(item.id);
  const worn = item.worn.includes(today);
  return (
    <article className="sh-page">
      <button type="button" className="sh-link sh-back" onClick={() => p.onOpen(null)}>
        Back to all clothes
      </button>
      <div className="sh-main">
        <div className="sh-gallery">
        <Zoom src={src} name={item.name} />
        <div className="sh-crop" aria-hidden="true">
          <img src={src} alt="" />
        </div>
        <div className="sh-crop is-low" aria-hidden="true">
          <img src={src} alt="" />
        </div>
      </div>
      <div className="sh-buy">
        <p className="sh-sub">{CATEGORY_NAME[item.category]}</p>
        <h3>
          <Private>{item.name}</Private>
        </h3>
        <p className="sh-sub">
          {wornLine(item, today)}
          {item.worn.length > 1 ? `, ${item.worn.length} times in all` : ""}
        </p>
        <button type="button" className="sh-btn is-pri" onClick={() => void p.wear([item.id], worn)}>
          {worn ? "Worn today. Undo" : "Wear today"}
        </button>
        <button type="button" className="sh-link" onClick={() => void p.wash([item.id], !item.wash)}>
          {item.wash ? "It's clean" : "Put in the wash"}
        </button>
        <dl>
          <dt>Warmth</dt>
          <dd>{WARMTH[item.warmth]}</dd>
          <dt>Dress</dt>
          <dd>{FORMAL[item.formality]}</dd>
          <dt>Seasons</dt>
          <dd>{item.seasons.length === 4 ? "All year" : item.seasons.map((s) => SEASON_NAME[s]).join(", ") || "None set"}</dd>
          <dt>Colour</dt>
          <dd className="sh-dots">
            {item.colors.slice(0, 3).map((c) => (
              <i key={c} style={{ background: swatch(c) }} />
            ))}
            {item.colors.join(", ")}
          </dd>
        </dl>
        <details>
          <summary>Edit details</summary>
          <div className="sh-edit">
            <label className="sh-field">
              <span>Name</span>
              <Private as="div">
                <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== item.name && save({ name: name.trim() })} />
              </Private>
            </label>
            <label className="sh-field">
              <span>Colours</span>
              <input value={colors} placeholder="navy, white" onChange={(e) => setColors(e.target.value)} onBlur={() => colors !== item.colors.join(", ") && save({ colors: colors.split(/\s*,\s*/).filter(Boolean) })} />
            </label>
            <Chips all={CATEGORIES} names={CATEGORY_NAME} label="Kind" on={(c) => item.category === c} onPick={(category) => save({ category })} />
            <Pips label="Warmth" value={item.warmth} words={WARMTH} onChange={(warmth) => save({ warmth })} />
            <Pips label="Dress" value={item.formality} words={FORMAL} onChange={(formality) => save({ formality })} />
            <Chips all={SEASONS} names={SEASON_NAME} label="Seasons" on={(s) => item.seasons.includes(s)} onPick={(s) => save({ seasons: item.seasons.includes(s) ? item.seasons.filter((x) => x !== s) : [...item.seasons, s] })} />
            {!sample && (
              <div className="sh-row">
                <button type="button" className="sh-btn" disabled={item.status === "cleaning"} onClick={() => void tell(p.clean(item), "It's already being made.")}>
                  {item.status === "cleaning" ? "Making the photo…" : item.clean ? "Redo the photo" : "Make the photo"}
                </button>
                <button type="button" className="sh-link" onClick={() => (sure ? void tell(p.remove(item), "That didn't remove. Try again.") : setSure(true))}>
                  {sure ? "Yes, remove it" : "Remove"}
                </button>
              </div>
            )}
          </div>
        </details>
        {!sample && item.status === "budget" && <p className="sh-note">This month's image budget is spent, so it keeps your photo for now.</p>}
        {!sample && item.status === "failed" && <p className="sh-note">The studio photo didn't come out. Your own photo is safe; try it again.</p>}
        {note && (
          <p className="sh-note" role="status">
            {note}
          </p>
        )}
      </div>
      </div>
      {mates.length > 0 && (
        <section className="sh-mates">
          <h4>Goes well with</h4>
          <ul className="sh-grid is-row">
            {mates.map((m, n) => (
              <Tile key={m.id} item={m} n={n} src={srcOf(m)} today={today} named={false} onOpen={() => p.onOpen(m.id)} />
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

/** His own wish list: what he said he wants, typed here or told to Skippy. Add one, or take one off. */
function Wishes({ start }: { start: Wish[] }) {
  const [list, setList] = useState(start);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => setList(start), [start]);
  const run = async (job: Promise<Wish[] | null>) => {
    setBusy(true);
    const got = await job;
    setBusy(false);
    setFailed(!got);
    if (got) setList(got);
    return !!got;
  };
  return (
    <div className="sh-mine">
      {list.length > 0 && (
        <ul>
          {list.map((w) => (
            <li key={w.id}>
              <Private>{w.text}</Private>
              <button type="button" className="sh-link" disabled={busy} aria-label={`Take ${w.text} off the wish list`} onClick={() => void run(dropWish(w.id))}>
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const t = text.trim();
          if (t && !busy) void run(addWish(t)).then((ok) => ok && setText(""));
        }}
      >
        <input value={text} maxLength={120} onChange={(e) => setText(e.target.value)} placeholder="Something you want, like a rain jacket" aria-label="Add to the wish list" />
        <button type="submit" disabled={busy || !text.trim()}>
          Add
        </button>
      </form>
      {failed && <p className="sh-note">That didn't save. Try again.</p>}
      <p className="sh-note">You can also tell Skippy: "add a rain jacket to my closet wish list".</p>
    </div>
  );
}

export function ClosetShop(p: ShopProps) {
  const { view, items, today, srcOf, openItem, look, sky, trip, setTrip } = p;
  const [cat, setCat] = useState<Category | "all">("all");
  const [find, setFind] = useState("");
  const [season, setSeason] = useState<Season | "">("");
  const [family, setFamily] = useState("");
  const [sort, setSort] = useState<Sort>("featured");
  const [last, setLast] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const page = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const spot = useRef(0);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const openId = openItem?.id;
  const open = (id: string | null) => {
    if (!openItem) spot.current = page.current?.scrollTop ?? 0;
    if (openItem) setLast(openItem.id);
    // The tile has to carry the name before the page changes, or there's nothing to carry across.
    if (id && !openItem) flushSync(() => setLast(id));
    morph(() => p.setOpen(id));
  };
  // A piece opens at the top of its page, and closing it goes back to the same place in the shop.
  useLayoutEffect(() => {
    if (page.current) page.current.scrollTop = openId ? 0 : spot.current;
  }, [openId]);
  // A piece picked off the rail fades to its page: there's no still picture of it to carry across.
  const fromRail = (id: string) => {
    spot.current = page.current?.scrollTop ?? 0;
    flushSync(() => setLast(null));
    morph(() => p.setOpen(id));
  };
  const turn = (v: View, c: Category | "all" = "all") => {
    spot.current = 0;
    setLast(null);
    morph(() => {
      setCat(c);
      setFind("");
      p.go(v);
    });
    if (page.current) page.current.scrollTop = 0;
  };
  useEffect(() => {
    const el = page.current;
    if (!el) return;
    // Only photos and videos dropped here are taken; the browser would otherwise leave the page for one.
    const drop = (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      const files = [...(e.dataTransfer?.files ?? [])].filter((f) => /^(image|video)\//.test(f.type));
      if (files.length) void p.addFiles(files);
    };
    const hover = (e: DragEvent) => {
      e.preventDefault();
      setOver([...(e.dataTransfer?.types ?? [])].includes("Files"));
    };
    const off = (e: DragEvent) => e.relatedTarget === null && setOver(false);
    el.addEventListener("dragover", hover);
    el.addEventListener("dragleave", off);
    el.addEventListener("drop", drop);
    return () => {
      el.removeEventListener("dragover", hover);
      el.removeEventListener("dragleave", off);
      el.removeEventListener("drop", drop);
    };
  });

  const cats = CATEGORIES.filter((c) => items.some((i) => i.category === c));
  const families = useMemo(() => [...new Set(items.map((i) => colorFamily(i.colors[0] ?? "")))].sort(), [items]);
  const shown = useMemo(() => {
    const q = find.trim().toLowerCase();
    const l = items.filter(
      (i) => (q ? `${i.name} ${i.colors.join(" ")} ${CATEGORY_NAME[i.category]}`.toLowerCase().includes(q) : cat === "all" || i.category === cat) && (!season || i.seasons.includes(season)) && (!family || colorFamily(i.colors[0] ?? "") === family),
    );
    if (sort === "least") return l.toSorted((a, b) => a.worn.length - b.worn.length || (a.worn.at(-1) ?? "").localeCompare(b.worn.at(-1) ?? ""));
    if (sort === "warm") return l.toSorted((a, b) => b.warmth - a.warmth);
    if (sort === "dressy") return l.toSorted((a, b) => b.formality - a.formality);
    return l;
  }, [items, cat, find, season, family, sort]);

  const pieces = look.ids.flatMap((id) => byId.get(id) ?? []);
  const day = sky ? `${Math.round(sky.high)}° and ${(sky.sky || "clear").toLowerCase()}` : "today";
  const inBag = p.inCase.filter((id) => p.packed.has(id)).length;
  const browsing = view === "rail" && !openItem;
  const front = browsing && cat === "all" && !find && !season && !family;

  const wearIt = p.ahead ? (
    <button type="button" className="sh-link" disabled={!pieces.length || p.isLaid} onClick={() => void p.layOut()}>
      {p.isLaid ? "Laid out for tomorrow" : "Lay it out for tomorrow"}
    </button>
  ) : (
    <button type="button" className="sh-link" disabled={!pieces.length || p.wearing} onClick={() => void p.wear(look.ids)}>
      {p.wearing ? "Wearing it today" : "Wear this today"}
    </button>
  );
  const another = (
    <button type="button" className="sh-link" disabled={!p.more} onClick={p.onAnother}>
      Another look
    </button>
  );

  return (
    <div className="sh-root" data-over={over ? "" : undefined}>
      <header className="sh-top">
        <button type="button" className="sh-name" onClick={() => turn("rail")}>
          The Closet
        </button>
        <nav aria-label="Clothes">
          <button type="button" aria-pressed={view === "rail" && cat === "all"} onClick={() => turn("rail")}>
            All
          </button>
          {cats.map((c) => (
            <button key={c} type="button" aria-pressed={view === "rail" && cat === c} onClick={() => turn("rail", c)}>
              {CATEGORY_NAME[c]}
            </button>
          ))}
        </nav>
        <nav aria-label="Closet views">
          <input
            type="search"
            value={find}
            placeholder="Search"
            aria-label="Search your clothes"
            onChange={(e) => {
              if (view !== "rail" || openItem) p.go("rail");
              setFind(e.target.value);
            }}
          />
          <button type="button" aria-pressed={view === "today"} onClick={() => turn("today")}>
            Today
          </button>
          <button type="button" aria-pressed={view === "worn"} onClick={() => turn("worn")}>
            Worn
          </button>
          <button type="button" aria-pressed={view === "gaps"} onClick={() => turn("gaps")}>
            Wish list
          </button>
          <button type="button" aria-pressed={view === "pack"} onClick={() => turn("pack")}>
            Bag{inBag ? ` (${inBag})` : ""}
          </button>
          <button type="button" disabled={!!p.adding} onClick={() => file.current?.click()}>
            {p.adding ? `Adding ${Math.min(p.adding.done + 1, p.adding.total)} of ${p.adding.total}` : "Add clothes"}
          </button>
        </nav>
        <input
          ref={file}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void p.addFiles(files);
          }}
        />
      </header>
      <div className="sh-in" ref={page}>

      {openItem ? (
        <Piece key={openItem.id} {...p} item={openItem} onOpen={open} />
      ) : browsing ? (
        <>
          {front && (
            <section className="sh-hero" aria-label="Today's outfit">
              <div className="sh-line">
                {pieces.map((x, i) => (
                  <button key={x.category + x.id} type="button" className={`is-${x.category}`} style={{ "--n": i } as CSSProperties} onClick={() => open(x.id)} aria-label={`Open ${x.name}`}>
                    <img src={srcOf(x)} alt="" />
                  </button>
                ))}
              </div>
              <div className="sh-pitch">
                <h3>{sky ? `Dressed for ${day}` : "Dressed for today"}</h3>
                <p>{look.why || (pieces.length ? "Your own mix." : "Add a top, a bottom and shoes, and outfits show up here.")}</p>
                <div className="sh-row">
                  {wearIt}
                  {another}
                </div>
              </div>
            </section>
          )}
          <div className="sh-bar">
            <h3>
              {find ? `“${find.trim()}”` : cat === "all" ? "All clothes" : CATEGORY_NAME[cat]} <span className="sh-n">{shown.length}</span>
            </h3>
            <div className="sh-filters">
            <div className="sh-colours" role="group" aria-label="Colour">
              {families.map((f) => (
                <button key={f} type="button" aria-pressed={family === f} aria-label={f} title={f} onClick={() => setFamily(family === f ? "" : f)}>
                  <i style={{ background: f === "neutral" ? "linear-gradient(135deg,#fff 50%,#222 50%)" : swatch(f) }} />
                </button>
              ))}
            </div>
            <label>
              <span>Season</span>
              <select value={season} onChange={(e) => setSeason(e.target.value as Season | "")}>
                <option value="">Any</option>
                {SEASONS.map((s) => (
                  <option key={s} value={s}>
                    {SEASON_NAME[s]}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Sort by</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {SORTS.map(([s, n]) => (
                  <option key={s} value={s}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            </div>
          </div>
        </>
      ) : null}
      {/* Always here, only hidden, so the rail is where he left it when a piece's page closes. */}
      <ClosetRail items={shown} srcOf={srcOf} line={(i) => wornLine(i, today)} onOpen={fromRail} hidden={!browsing || shown.length < 3} />
      {openItem ? null : browsing ? (
        <>
          {shown.length ? (
            <ul className={`sh-grid${shown.length > 6 ? " is-book" : ""}`} key={`${cat}${season}${family}${sort}`}>
              {shown.map((i, n) => (
                <Tile key={i.id} item={i} n={n} src={srcOf(i)} today={today} named={last === i.id} onOpen={() => open(i.id)} onWear={() => void p.wear([i.id], i.worn.includes(today))} />
              ))}
            </ul>
          ) : (
            <p className="sh-none">
              Nothing matches.{" "}
              <button
                type="button"
                className="sh-link"
                onClick={() => {
                  setFind("");
                  setSeason("");
                  setFamily("");
                }}
              >
                Clear the filters
              </button>
            </p>
          )}
          {p.demo && <p className="sh-foot">These are sample clothes. Add photos or a video of yours, or drop them anywhere on this page, and they take over.</p>}
        </>
      ) : view === "today" ? (
        <section className="sh-look" aria-label="Today's outfit">
          <Outfit pieces={pieces} src={srcOf} onPick={(i) => p.swap(i.id)} label="Swap" />
          <div className="sh-buy">
            <h3>{p.weather === "wait" ? "Reading the forecast" : sky ? `${Math.round(sky.high)}° in ${sky.place}` : p.ahead ? "Tomorrow" : "Today"}</h3>
            <p className="sh-sub">{sky ? `${sky.sky ? sky.sky.charAt(0) + sky.sky.slice(1).toLowerCase() : "Clear"}, down to ${Math.round(sky.low)}° ${p.ahead ? "at night" : "tonight"}.` : p.weather === "wait" ? "" : "The forecast didn't answer, so this is for a cool, dry day."}</p>
            <Chips all={["today", "tomorrow"] as const} names={{ today: "Today", tomorrow: "Tomorrow" }} label="Day" on={(d) => (d === "tomorrow") === p.ahead} onPick={(d) => p.setAhead(d === "tomorrow")} />
            <Chips all={OCCASIONS} names={OCCASION_NAME} label="Occasion" on={(o) => p.occasion === o} onPick={p.onOccasion} />
            {p.planned && (
              <p className="sh-sub">
                On your calendar: <Private>{planLine(p.planned)}</Private>
              </p>
            )}
            <p>{look.why}</p>
            <div className="sh-row">
              {wearIt}
              {another}
              <SaveLook {...p.saved} className="sh-link" />
            </div>
            <SavedLooks {...p.saved} />
            <ul className="sh-lines">
              {pieces.map((i) => (
                <li key={i.id}>
                  <button type="button" className="sh-thumb" onClick={() => open(i.id)} aria-label={`Open ${i.name}`}>
                    <img src={srcOf(i)} alt="" />
                  </button>
                  <div>
                    <Private>{i.name}</Private>
                    <p className="sh-sub">{wornLine(i, today)}</p>
                  </div>
                  <button type="button" className="sh-link" onClick={() => p.swap(i.id)}>
                    Swap
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </section>
      ) : view === "worn" ? (
        <>
          <ClosetWorn items={items} src={srcOf} today={today} laid={p.laid} onWear={p.wear} onWash={p.wash} onOpen={open} />
          {p.demo && <p className="sh-foot">Sample clothes and days, until you add yours.</p>}
        </>
      ) : view === "pack" ? (
        <section className="sh-bag" aria-label="Pack for a trip">
          <div>
            <h3>
              Trip bag <span className="sh-n">{p.inCase.length}</span>
            </h3>
            <ul className="sh-lines">
              {p.inCase.map((id) => {
                const i = byId.get(id);
                return (
                  i && (
                    <li key={id} data-in={p.packed.has(id) ? "" : undefined}>
                      <button type="button" className="sh-thumb" onClick={() => open(id)} aria-label={`Open ${i.name}`}>
                        <img src={srcOf(i)} alt="" />
                      </button>
                      <div>
                        <Private>{i.name}</Private>
                        <p className="sh-sub">{CATEGORY_NAME[i.category]}</p>
                      </div>
                      <button type="button" className="sh-btn" aria-pressed={p.packed.has(id)} onClick={() => p.tick(id)}>
                        {p.packed.has(id) ? "Packed" : "Pack it"}
                      </button>
                    </li>
                  )
                );
              })}
            </ul>
          </div>
          <form
            className="sh-sum"
            onSubmit={(e) => {
              e.preventDefault();
              void p.checkTrip();
            }}
          >
            <h4>Your trip</h4>
            <label className="sh-field is-wide">
              <span>Where to</span>
              <input value={trip.place} onChange={(e) => setTrip((t) => ({ ...t, place: e.target.value }))} />
            </label>
            <label className="sh-field">
              <span>Leave</span>
              <input type="date" value={trip.from} onChange={(e) => e.target.value && setTrip((t) => ({ ...t, from: e.target.value, to: e.target.value > t.to ? e.target.value : t.to }))} />
            </label>
            <label className="sh-field">
              <span>Return</span>
              <input type="date" value={trip.to} min={trip.from} onChange={(e) => e.target.value && setTrip((t) => ({ ...t, to: e.target.value }))} />
            </label>
            <label className="sh-field">
              <span>Low °F</span>
              <input type="number" value={trip.low} onChange={(e) => setTrip((t) => ({ ...t, low: Number(e.target.value) || 0 }))} />
            </label>
            <label className="sh-field">
              <span>High °F</span>
              <input type="number" value={trip.high} onChange={(e) => setTrip((t) => ({ ...t, high: Number(e.target.value) || 0 }))} />
            </label>
            {p.tripWhat && (
              <p className="sh-sub">
                From your calendar: <Private>{p.tripWhat}</Private>
              </p>
            )}
            <Chips all={OCCASIONS} names={OCCASION_NAME} label="What's on" on={(o) => trip.occasions.includes(o)} onPick={(o) => setTrip((t) => ({ ...t, occasions: t.occasions.includes(o) ? t.occasions.filter((x) => x !== o) : [...t.occasions, o] }))} />
            <div className="cl-chips" role="group" aria-label="Trip">
              <button type="button" aria-pressed={trip.wet} onClick={() => setTrip((t) => ({ ...t, wet: !t.wet }))}>
                Rain likely
              </button>
              <button type="button" aria-pressed={trip.laundry} onClick={() => setTrip((t) => ({ ...t, laundry: !t.laundry }))}>
                Laundry there
              </button>
            </div>
            <button type="submit" className="sh-btn is-pri" disabled={!trip.place.trim() || p.forecast === "wait"}>
              {p.forecast === "wait" ? "Checking…" : "Get the forecast"}
            </button>
            {p.forecast === "none" && <p className="sh-note">No forecast for that place and those dates. It reaches about 16 days out, so set the range yourself.</p>}
            <p className="sh-total">
              <span>
                Packed for {p.days} {p.days === 1 ? "day" : "days"}
              </span>
              <b>
                {inBag} of {p.inCase.length}
              </b>
            </p>
            {p.list.short.length > 0 && <p className="sh-note">Still short: {p.list.short.map((s) => s.charAt(0).toLowerCase() + s.slice(1)).join("; ")}.</p>}
          </form>
        </section>
      ) : (
        <section className="sh-wish" aria-label="Worth adding">
          <h3>
            Wish list <span className="sh-n">{(p.wishes?.length ?? 0) + p.gaps.length}</span>
          </h3>
          {p.wishes && <Wishes start={p.wishes} />}
          {p.gaps.length ? (
            <ul className="sh-grid">
              {p.gaps.map((g, n) => {
                const own = g.piece ? byId.get(g.piece) : undefined;
                return (
                  <li key={g.title} className={`sh-tile${own ? "" : " is-wish"}`} style={{ "--n": n } as CSSProperties}>
                    <div className="sh-pic">
                      <img src={own ? srcOf(own) : SHAPES[g.shape ?? "tee"].src} alt="" />
                    </div>
                    <p className="sh-sub">{GAP_KIND[g.kind]}</p>
                    <div className="sh-cap">{own ? <Private>{g.title}</Private> : g.title}</div>
                    <p className="sh-why">{g.detail}</p>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="sh-none">Nothing missing.</p>
          )}
        </section>
      )}
      {p.note && (
        <p className="sh-toast" role="status">
          {p.note}
          <button type="button" className="sh-link" onClick={() => p.setNote(null)}>
            OK
          </button>
        </p>
      )}
      </div>
    </div>
  );
}
