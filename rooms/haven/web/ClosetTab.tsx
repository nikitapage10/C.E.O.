import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import {
  CATEGORIES,
  CATEGORY_NAME,
  OCCASIONS,
  OCCASION_NAME,
  SEASONS,
  dayOf,
  editItem,
  gapsOf,
  imageUrl,
  loadCloset,
  loadTrip,
  loadWeather,
  packFor,
  recleanItem,
  removeItem,
  shrinkPhoto,
  suggestOutfits,
  swatch,
  uploadPhoto,
  woreItem,
  type Category,
  type ClosetItem,
  type ClosetLoad,
  type Gap,
  type HomeWeather,
  type ItemPatch,
  type Occasion,
  type Season,
  type TripWeather,
} from "./closet.ts";
import {
  ClosetScene,
  type Hooks,
  type Mode,
  type ScenePiece,
} from "./closetScene.ts";
import {
  SAMPLES,
  SHAPES,
  isSample,
  sampleUrl,
  wallFor,
} from "./closetSamples.ts";
import "@fontsource-variable/archivo/wdth.css";
import "./closet.css";

/**
 * The Haven's closet (#1348): the words and controls over one 3D stage (closetScene.ts). Four views of the same
 * clothes: the Rail to flick along, Today's outfit for the weather, Pack for a trip, and Gaps, where what's missing
 * hangs drawn in thread. An empty closet shows a made-up wardrobe (closetSamples.ts), labelled, saved nowhere.
 * Passkey only; pictures come through /api/haven-closet with the session's cookie.
 */

type View = "rail" | "today" | "pack" | "gaps";
const VIEWS: Array<[View, string]> = [
  ["rail", "Rail"],
  ["today", "Today"],
  ["pack", "Pack"],
  ["gaps", "Gaps"],
];
const SEASON_NAME: Record<Season, string> = {
  spring: "Spring",
  summer: "Summer",
  fall: "Fall",
  winter: "Winter",
};
const WARMTH = ["", "Very light", "Light", "Mid", "Warm", "Heavy"];
const FORMAL = ["", "Lounge", "Casual", "Smart", "Dressy", "Formal"];
const GAP_KIND: Record<Gap["kind"], string> = {
  need: "Missing",
  idea: "Worth adding",
  tidy: "Look again",
};
/** The day Today dresses for when the forecast doesn't answer: cool and dry. */
const FALLBACK_DAY = { high: 55, low: 35, rain: 0 };
const calm = () =>
  typeof matchMedia === "function" &&
  matchMedia("(prefers-reduced-motion: reduce)").matches;
const plusDays = (day: string, n: number) =>
  dayOf(new Date(Date.parse(`${day}T12:00:00`) + n * 86_400_000));

/** A name set letter by letter, each time it changes. */
function Title({
  id,
  text,
  hide = true,
}: {
  id: string;
  text: string;
  hide?: boolean;
}) {
  let n = 0;
  const letters = (
    <span className="cl-letters" key={id} aria-hidden="true">
      {text.split(" ").map((w, i) => (
        <span className="cl-word" key={i}>
          {[...w].map((c, k) => (
            <i key={k} style={{ "--n": n++ } as CSSProperties}>
              {c}
            </i>
          ))}{" "}
        </span>
      ))}
    </span>
  );
  return (
    <h3 className="cl-name" aria-live="polite">
      <span className="cl-sr">{hide ? <Private>{text}</Private> : text}</span>
      {hide ? <Private>{letters}</Private> : letters}
    </h3>
  );
}

/** The rail in small: a thread of colour for every piece, dragged to run the real one. */
function Index({
  colors,
  at,
  onPick,
  mark,
}: {
  colors: string[];
  at: number;
  onPick: (i: number) => void;
  mark: React.RefObject<HTMLSpanElement | null>;
}) {
  if (colors.length < 2) return null;
  return (
    <div className="cl-index" style={{ maxWidth: colors.length * 34 }}>
      <span className="cl-ticks" aria-hidden="true">
        {colors.map((c, i) => (
          <i
            key={i}
            className={i === at ? "is-on" : undefined}
            style={{ background: c }}
          />
        ))}
      </span>
      <span className="cl-bead" ref={mark} aria-hidden="true" />
      <input
        type="range"
        min={0}
        max={colors.length - 1}
        step={1}
        value={at}
        aria-label="Along the rail"
        onChange={(e) => onPick(Number(e.target.value))}
      />
    </div>
  );
}

function Pips({
  label,
  value,
  words,
  onChange,
}: {
  label: string;
  value: number;
  words: string[];
  onChange: (n: number) => void;
}) {
  return (
    <div className="cl-row">
      <span>{label}</span>
      <span className="cl-pips" role="radiogroup" aria-label={label}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={value === n}
            aria-label={words[n]}
            className={n <= value ? "is-on" : ""}
            onClick={() => onChange(n)}
          />
        ))}
      </span>
      <em>{words[value]}</em>
    </div>
  );
}

const Chips = <T extends string>({
  all,
  names,
  on,
  onPick,
  label,
}: {
  all: readonly T[];
  names: Record<T, string>;
  on: (t: T) => boolean;
  onPick: (t: T) => void;
  label: string;
}) => (
  <div className="cl-chips" role="group" aria-label={label}>
    {all.map((t) => (
      <button
        key={t}
        type="button"
        aria-pressed={on(t)}
        onClick={() => onPick(t)}
      >
        {names[t]}
      </button>
    ))}
  </div>
);

/** One piece's swing tag: what it is, and everything about it that can be put right by a tap. */
function Tag({
  item,
  today,
  sample,
  onPatch,
  onWore,
  onClean,
  onRemove,
  onClose,
}: {
  item: ClosetItem;
  today: string;
  sample: boolean;
  onPatch: (p: ItemPatch) => Promise<boolean>;
  onWore: () => void;
  onClean: () => Promise<boolean>;
  onRemove: () => Promise<boolean>;
  onClose: () => void;
}) {
  const [name, setName] = useState(item.name);
  const [colors, setColors] = useState(item.colors.join(", "));
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const tell = async (p: Promise<boolean>, bad: string) =>
    setNote((await p) ? null : bad);
  const patch = (p: ItemPatch) =>
    void tell(onPatch(p), "That didn't save. Try again.");
  const wornToday = item.worn.includes(today);
  const last = item.worn[item.worn.length - 1];
  return (
    <section className="cl-tag" data-inset="panel" aria-label={item.name}>
      <button type="button" className="cl-close" onClick={onClose}>
        Back to the rail
      </button>
      <Private as="div">
        <input
          className="cl-tagName"
          value={name}
          maxLength={60}
          aria-label="Name"
          onChange={(e) => setName(e.target.value)}
          onBlur={() =>
            name.trim() &&
            name.trim() !== item.name &&
            patch({ name: name.trim() })
          }
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </Private>
      <div className="cl-wornRow">
        <p className="cl-worn">
          {last
            ? `Last worn ${last === today ? "today" : new Date(`${last}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })}`
            : "Not worn yet"}
          {item.worn.length > 1 ? `, ${item.worn.length} times in all` : ""}
        </p>
        <button type="button" className="cl-btn is-pri" onClick={onWore}>
          {wornToday ? "Worn today. Undo" : "Wore it today"}
        </button>
      </div>
      <Chips
        all={CATEGORIES}
        names={CATEGORY_NAME}
        label="Kind"
        on={(c) => item.category === c}
        onPick={(c) => patch({ category: c })}
      />
      <Pips
        label="Warmth"
        value={item.warmth}
        words={WARMTH}
        onChange={(warmth) => patch({ warmth })}
      />
      <Pips
        label="Dress"
        value={item.formality}
        words={FORMAL}
        onChange={(formality) => patch({ formality })}
      />
      <Chips
        all={SEASONS}
        names={SEASON_NAME}
        label="Seasons"
        on={(s) => item.seasons.includes(s)}
        onPick={(s) =>
          patch({
            seasons: item.seasons.includes(s)
              ? item.seasons.filter((x) => x !== s)
              : [...item.seasons, s],
          })
        }
      />
      <label className="cl-row is-colour">
        <span>Colour</span>
        <span className="cl-dots" aria-hidden="true">
          {item.colors.slice(0, 3).map((c) => (
            <i key={c} style={{ background: swatch(c) }} />
          ))}
        </span>
        <input
          value={colors}
          placeholder="navy, white"
          onChange={(e) => setColors(e.target.value)}
          onBlur={() =>
            colors !== item.colors.join(", ") &&
            patch({ colors: colors.split(/\s*,\s*/).filter(Boolean) })
          }
        />
      </label>
      <div className="cl-acts">
        {!sample && (
          <button
            type="button"
            className="cl-btn"
            disabled={item.status === "cleaning"}
            onClick={() => void tell(onClean(), "It's already being made.")}
          >
            {item.status === "cleaning"
              ? "Making the cutout…"
              : item.clean
                ? "Redo the cutout"
                : "Make the cutout"}
          </button>
        )}
        {!sample && (
          <button
            type="button"
            className="cl-btn is-quiet"
            onClick={() =>
              sure
                ? void tell(onRemove(), "That didn't remove. Try again.")
                : setSure(true)
            }
          >
            {sure ? "Yes, remove it" : "Remove"}
          </button>
        )}
      </div>
      {!sample && item.status === "budget" && (
        <p className="cl-note">
          This month's image budget is spent, so it keeps your photo for now.
        </p>
      )}
      {!sample && item.status === "failed" && (
        <p className="cl-note">
          The cutout didn't come out. Your photo is safe; try it again.
        </p>
      )}
      {note && (
        <p className="cl-note" role="status">
          {note}
        </p>
      )}
    </section>
  );
}

/** No 3D on this device: the same pieces, laid out. */
function Flat({
  items,
  src,
  onOpen,
}: {
  items: ClosetItem[];
  src: (i: ClosetItem) => string;
  onOpen: (id: string) => void;
}) {
  return (
    <div className="cl-flat">
      {items.map((i) => (
        <button
          key={i.id}
          type="button"
          onClick={() => onOpen(i.id)}
          style={{ background: wallFor(i.colors) }}
          aria-label={i.name}
        >
          <img src={src(i)} alt="" loading="lazy" />
        </button>
      ))}
    </div>
  );
}

export function ClosetTab() {
  const auth = useDeskAuth((s) => s.auth.status);
  const shown = useRoomShown();
  const today = dayOf();
  const [load, setLoad] = useState<ClosetLoad>({ state: "idle" });
  const [samples, setSamples] = useState<ClosetItem[]>(SAMPLES);
  const [wantSamples, setWantSamples] = useState(false);
  const [view, setView] = useState<View>("rail");
  const [cat, setCat] = useState<Category | "all">("all");
  const [open, setOpen] = useState<string | null>(null);
  const [front, setFront] = useState<{ id: string; i: number }>({
    id: "",
    i: 0,
  });
  const [adding, setAdding] = useState<{
    done: number;
    total: number;
    failed: number;
  } | null>(null);
  const [gl, setGl] = useState<"wait" | "on" | "off">("wait");
  const [note, setNote] = useState<string | null>(null);

  // Today
  const [weather, setWeather] = useState<HomeWeather | null | "wait">("wait");
  const [occasion, setOccasion] = useState<Occasion>("casual");
  const [look, setLook] = useState<{ ids: string[]; why: string; n: number }>({
    ids: [],
    why: "",
    n: 0,
  });
  const [skip, setSkip] = useState<string[]>([]);
  const dealing = useRef<number[]>([]);
  // Pack
  const [trip, setTrip] = useState({
    place: "",
    from: plusDays(today, 7),
    to: plusDays(today, 10),
    high: 48,
    low: 24,
    wet: false,
    laundry: false,
    occasions: ["casual", "smart"] as Occasion[],
  });
  const [forecast, setForecast] = useState<
    TripWeather | "wait" | "none" | null
  >(null);
  const [packed, setPacked] = useState<Set<string>>(new Set());

  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const scene = useRef<ClosetScene | null>(null);
  const hooks = useRef<Hooks | null>(null);

  const reread = useCallback(async () => setLoad(await loadCloset()), []);
  useEffect(() => {
    if (auth === "in") void reread();
  }, [auth, reread]);
  const own = useMemo(
    () => (load.state === "ready" ? load.view.items : []),
    [load],
  );
  const demo = own.length === 0 || wantSamples;
  const items = demo ? samples : own;
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const cleaning = own.some((i) => i.status === "cleaning");
  useEffect(() => {
    if (!cleaning && !adding) return;
    const t = window.setInterval(() => void reread(), 4000);
    return () => window.clearInterval(t);
  }, [cleaning, adding, reread]);

  // A picture's address changes only when the picture does, so an edited tag never re-hangs the piece.
  const stamps = useRef(new Map<string, { status: string; at: string }>());
  const srcOf = useCallback((i: ClosetItem) => {
    const s = sampleUrl(i.id);
    if (s) return s;
    const had = stamps.current.get(i.id);
    if (!had || had.status !== i.status)
      stamps.current.set(i.id, { status: i.status, at: i.updated });
    return imageUrl({ id: i.id, updated: stamps.current.get(i.id)!.at });
  }, []);

  /* ── what's on the rail ── */
  const gaps = useMemo(() => gapsOf(items, today), [items, today]);
  const rail = useMemo(() => {
    if (view === "gaps")
      return gaps.map((g, i) => g.piece ?? `gap${i}${g.shape ?? "tee"}`);
    return items
      .filter((i) => cat === "all" || i.category === cat)
      .map((i) => i.id);
  }, [view, gaps, items, cat]);
  const pieces = useMemo<ScenePiece[]>(() => {
    const list: ScenePiece[] = items.map((i) => ({
      id: i.id,
      src: srcOf(i),
      category: i.category,
      wall: wallFor(i.colors),
    }));
    if (view === "gaps")
      gaps.forEach((g, i) => {
        if (g.piece) return;
        const s = SHAPES[g.shape ?? "tee"];
        list.push({
          id: `gap${i}${g.shape ?? "tee"}`,
          src: s.src,
          category: s.category,
          wall: g.kind === "need" ? "#16232b" : "#2c2a22",
          ghost: true,
        });
      });
    return list;
  }, [items, gaps, view, srcOf]);

  /* ── today's outfit ── */
  const sky = weather && weather !== "wait" ? weather : null;
  const outfits = useMemo(
    () =>
      suggestOutfits(items, {
        weather: sky ?? FALLBACK_DAY,
        occasion,
        today,
        skip,
        count: 6,
      }),
    [items, sky, occasion, today, skip],
  );
  // Kept in a ref: dressing happens when asked, not every time a tag or a wear changes the list.
  const best = useRef(outfits);
  useEffect(() => {
    best.current = outfits;
  }, [outfits]);
  const stopDeal = () => {
    dealing.current.forEach((t) => window.clearTimeout(t));
    dealing.current = [];
  };
  useEffect(() => stopDeal, []);
  /** Runs through the closet slot by slot and lands on outfit `n`. */
  const deal = useCallback(
    (n: number, spin = true) => {
      stopDeal();
      const list = best.current;
      if (!list.length) return setLook({ ids: [], why: "", n: 0 });
      const at = n % list.length;
      const end = list[at]!;
      const all = [...byId.values()];
      const roll = () =>
        end.items.map((id) => {
          const of = all.filter((i) => i.category === byId.get(id)?.category);
          return of[Math.floor(Math.random() * of.length)]?.id ?? id;
        });
      if (spin && !calm())
        [0, 130, 270, 430].forEach((ms) =>
          dealing.current.push(
            window.setTimeout(
              () => setLook({ ids: roll(), why: "", n: at }),
              ms,
            ),
          ),
        );
      dealing.current.push(
        window.setTimeout(
          () => setLook({ ids: end.items, why: end.why, n: at }),
          spin && !calm() ? 640 : 0,
        ),
      );
    },
    [byId],
  );
  const dealRef = useRef(deal);
  useEffect(() => {
    dealRef.current = deal;
  }, [deal]);
  useEffect(() => {
    if (view !== "today") return;
    if (weather === "wait") void loadWeather().then(setWeather);
    else dealRef.current(0, false);
  }, [view, weather, occasion, demo]);
  const swap = (id: string) => {
    stopDeal();
    const it = byId.get(id);
    if (!it) return;
    const of = items.filter((i) => i.category === it.category);
    const next = of[(of.findIndex((i) => i.id === id) + 1) % of.length]!;
    if (next.id !== id)
      setLook((l) => ({
        ...l,
        ids: l.ids.map((x) => (x === id ? next.id : x)),
        why: "Your own mix.",
      }));
  };

  /* ── the case ── */
  const days =
    Math.max(
      1,
      Math.round((Date.parse(trip.to) - Date.parse(trip.from)) / 86_400_000) +
        1,
    ) || 1;
  const list = useMemo(
    () =>
      packFor(items, {
        days,
        high: trip.high,
        low: trip.low,
        rain: trip.wet ? 60 : 10,
        occasions: trip.occasions,
        laundry: trip.laundry,
        today: trip.from,
      }),
    [items, days, trip],
  );
  const inCase = useMemo(() => list.lines.flatMap((l) => l.items), [list]);
  const checkTrip = async () => {
    if (!trip.place.trim()) return;
    setForecast("wait");
    const got = await loadTrip(trip.place.trim(), trip.from, trip.to);
    setForecast(got ?? "none");
    if (got)
      setTrip((t) => ({
        ...t,
        high: got.high,
        low: got.low,
        wet: got.rain >= 50,
      }));
  };
  const tick = (id: string) =>
    setPacked((s) =>
      s.has(id) ? new Set([...s].filter((x) => x !== id)) : new Set([...s, id]),
    );

  /* ── changes ── */
  const put = useCallback((item: ClosetItem) => {
    if (isSample(item.id))
      return setSamples((l) => l.map((i) => (i.id === item.id ? item : i)));
    setLoad((l) =>
      l.state === "ready"
        ? {
            ...l,
            view: {
              ...l.view,
              items: l.view.items.some((i) => i.id === item.id)
                ? l.view.items.map((i) => (i.id === item.id ? item : i))
                : [...l.view.items, item],
            },
          }
        : l,
    );
  }, []);
  const patch = async (item: ClosetItem, p: ItemPatch) => {
    if (isSample(item.id)) return (put({ ...item, ...p }), true);
    const got = await editItem(item.id, p);
    if (got.ok && got.item) put(got.item);
    return got.ok;
  };
  const wear = async (ids: string[], undo = false) => {
    if (!undo) scene.current?.burst(ids);
    let ok = true;
    for (const id of ids) {
      const it = byId.get(id);
      if (!it) continue;
      if (isSample(id))
        put({
          ...it,
          worn: undo
            ? it.worn.filter((d) => d !== today)
            : [...new Set([...it.worn, today])],
        });
      else {
        const got = await woreItem(id, today, undo);
        if (got.ok && got.item) put(got.item);
        else ok = false;
      }
    }
    setNote(ok ? null : "That didn't save. Try again.");
  };
  const addFiles = async (files: File[]) => {
    if (!files.length) return;
    const st = { done: 0, total: files.length, failed: 0 };
    setAdding({ ...st });
    setWantSamples(false);
    setView("rail");
    setCat("all");
    setOpen(null);
    // Two at a time: each upload waits for its cutout (about 5-10 s).
    const queue = [...files];
    const work = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const got = await shrinkPhoto(f)
          .then(uploadPhoto)
          .catch(() => ({ ok: false as const, error: "failed" }));
        if (got.ok && got.item) put(got.item);
        else st.failed++;
        st.done++;
        setAdding({ ...st });
      }
    };
    await Promise.all([work(), work()]);
    await reread();
    setAdding(null);
    setNote(
      st.failed
        ? `${st.failed} of ${st.total} photos didn't go up. Try ${st.failed === 1 ? "it" : "those"} again.`
        : null,
    );
  };

  /* ── the stage ── */
  const ready =
    auth === "in" &&
    load.state !== "idle" &&
    load.state !== "out" &&
    load.state !== "failed";
  useEffect(() => {
    hooks.current = {
      onFocus: (id, i) => setFront({ id, i }),
      onTap: (id) => {
        if (view === "today") swap(id);
        else if (view === "pack") tick(id);
        else if (byId.has(id)) setOpen((o) => (o === id ? null : id));
      },
      onRun: (speed, at) => {
        const el = root.current;
        if (!el) return;
        const v = Math.max(-1, Math.min(1, speed / 12));
        const was = Number(el.dataset.v ?? 0);
        if (Math.abs(v - was) > 0.015 || (v !== was && Math.abs(v) < 0.01)) {
          el.dataset.v = String(v);
          el.style.setProperty("--run", v.toFixed(3));
        }
        if (mark.current)
          mark.current.style.left = `calc(2px + (100% - 4px) * ${Math.max(0, Math.min(1, at)).toFixed(4)})`;
      },
      onInk: (dark) =>
        root.current?.setAttribute("data-ink", dark ? "dark" : "light"),
      onReady: () => setGl("on"),
    };
  });
  useEffect(() => {
    if (!ready || !canvas.current) return;
    const h = <K extends keyof Hooks>(k: K) =>
      ((...a: Parameters<Hooks[K]>) =>
        (hooks.current?.[k] as (...x: unknown[]) => void)?.(...a)) as Hooks[K];
    try {
      scene.current = new ClosetScene(
        canvas.current,
        {
          onFocus: h("onFocus"),
          onTap: h("onTap"),
          onRun: h("onRun"),
          onInk: h("onInk"),
          onReady: h("onReady"),
        },
        calm(),
      );
    } catch {
      setGl("off");
      return;
    }
    return () => {
      scene.current?.dispose();
      scene.current = null;
    };
  }, [ready]);
  const mode: Mode =
    view === "today"
      ? "look"
      : view === "pack"
        ? "pack"
        : open
          ? "piece"
          : "rail";
  useEffect(() => {
    const s = scene.current;
    if (!s) return;
    s.setPieces(pieces);
    s.setOrder(rail, front.id);
    // `front` only says where to stay when the rail changes; following it here would re-hang on every flick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pieces, rail, ready]);
  useEffect(() => scene.current?.setLook(look.ids), [look.ids, ready]);
  useEffect(
    () => scene.current?.setPack(inCase, packed),
    [inCase, packed, ready],
  );
  useEffect(() => scene.current?.setMode(mode, open), [mode, open, ready]);
  useEffect(
    () =>
      scene.current?.setSky(
        sky?.snow ? "snow" : (sky?.rain ?? 0) >= 50 ? "rain" : "clear",
      ),
    [sky, ready],
  );
  useEffect(() => scene.current?.setShown(shown), [shown, ready]);

  // The stage keeps clear of whatever covers it: the words, the tag, a view's own controls.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => {
      const r = el.getBoundingClientRect();
      const inset = { top: 0, right: 0, bottom: 0, left: 0 };
      for (const n of el.querySelectorAll<HTMLElement>("[data-inset]")) {
        const b = {
          w: n.offsetWidth,
          h: n.offsetHeight,
          x: n.offsetLeft,
          y: n.offsetTop,
        };
        const where = n.dataset.inset;
        if (where === "top") inset.top = Math.max(inset.top, b.y + b.h);
        else if (where === "bottom" || b.w > r.width * 0.7)
          inset.bottom = Math.max(inset.bottom, r.height - b.y);
        else inset.right = Math.max(inset.right, r.width - b.x);
      }
      scene.current?.setInsets(inset);
    };
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    el.querySelectorAll("[data-inset]").forEach((n) => ro.observe(n));
    return () => ro.disconnect();
  }, [view, open, ready, gl]);
  // Escape puts a piece back before it closes the closet.
  useEffect(() => {
    if (!open) return;
    const f = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(null);
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, [open]);

  const go = (v: View) => {
    stopDeal();
    setOpen(null);
    setView(v);
  };
  const say = (text: string, act?: ReactNode) => (
    <div className="cl is-word">
      <p>{text}</p>
      {act}
    </div>
  );
  if (auth !== "in" || load.state === "out")
    return say("The closet is private. Sign in with your passkey to open it.");
  if (load.state === "idle") return say("Opening the closet…");
  if (load.state === "failed")
    return say(
      "The closet didn't open.",
      <button type="button" className="cl-btn" onClick={() => void reread()}>
        Try again
      </button>,
    );

  const openItem = open ? byId.get(open) : undefined;
  const here = byId.get(front.id);
  const gap =
    view === "gaps" ? gaps[Math.min(front.i, gaps.length - 1)] : undefined;
  const wearing =
    look.ids.length > 0 &&
    look.ids.every((id) => byId.get(id)?.worn.includes(today));
  const railColors = rail.map((id) =>
    swatch(byId.get(id)?.colors[0] ?? (view === "gaps" ? "white" : "grey")),
  );

  return (
    <div
      className="cl"
      ref={root}
      data-view={view}
      data-gl={gl}
      data-open={open ? "" : undefined}
    >
      <canvas
        ref={canvas}
        className="cl-stage"
        aria-label="Your clothes on a rail. Drag, or use the arrow keys."
        role="img"
      />
      {gl === "off" && (
        <Flat
          items={items.filter((i) =>
            view === "today"
              ? look.ids.includes(i.id)
              : view === "pack"
                ? inCase.includes(i.id)
                : rail.includes(i.id),
          )}
          src={srcOf}
          onOpen={(id) =>
            view === "rail"
              ? setOpen(id)
              : view === "pack"
                ? tick(id)
                : view === "today"
                  ? swap(id)
                  : undefined
          }
        />
      )}

      <header className="cl-top" data-inset="top">
        <nav className="cl-views" aria-label="Closet views">
          {VIEWS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={view === id}
              onClick={() => go(id)}
            >
              {label}
            </button>
          ))}
        </nav>
        <button
          type="button"
          className="cl-btn cl-add"
          disabled={!!adding}
          onClick={() => file.current?.click()}
        >
          {adding
            ? `Adding ${Math.min(adding.done + 1, adding.total)} of ${adding.total}`
            : "Add clothes"}
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = "";
            void addFiles(files);
          }}
        />
        {view === "rail" && !open && (
          <div className="cl-kinds" role="group" aria-label="Kind">
            {(["all", ...CATEGORIES] as const)
              .filter((c) => c === "all" || items.some((i) => i.category === c))
              .map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-pressed={cat === c}
                  onClick={() => setCat(c)}
                >
                  {c === "all" ? "Everything" : CATEGORY_NAME[c]}
                </button>
              ))}
          </div>
        )}
      </header>

      {openItem ? (
        <Tag
          key={openItem.id}
          item={openItem}
          today={today}
          sample={isSample(openItem.id)}
          onPatch={(p) => patch(openItem, p)}
          onWore={() => void wear([openItem.id], openItem.worn.includes(today))}
          onClean={async () => {
            const got = await recleanItem(openItem.id);
            if (got.ok && got.item) put(got.item);
            return got.ok;
          }}
          onRemove={async () => {
            const got = await removeItem(openItem.id);
            if (got.ok) {
              setOpen(null);
              await reread();
            }
            return got.ok;
          }}
          onClose={() => setOpen(null)}
        />
      ) : view === "rail" ? (
        <footer className="cl-foot" data-inset="bottom">
          {here && <Title id={here.id} text={here.name} />}
          {here && (
            <p className="cl-line">
              {here.status === "cleaning"
                ? "Making the cutout…"
                : `${WARMTH[here.warmth]}, ${FORMAL[here.formality]!.toLowerCase()}${here.worn.includes(today) ? ", worn today" : ""}`}
            </p>
          )}
          <Index
            colors={railColors}
            at={front.i}
            mark={mark}
            onPick={(i) => scene.current?.focus(i)}
          />
          {demo && (
            <p className="cl-demo">
              Sample clothes, until you add yours.
              {own.length > 0 && (
                <button type="button" onClick={() => setWantSamples(false)}>
                  Show mine
                </button>
              )}
            </p>
          )}
        </footer>
      ) : view === "gaps" ? (
        <footer className="cl-foot" data-inset="bottom">
          {gap ? (
            <>
              <p className="cl-line">{GAP_KIND[gap.kind]}</p>
              <Title id={gap.title} text={gap.title} hide={!!gap.piece} />
              <p className="cl-line is-long">{gap.detail}</p>
              <Index
                colors={railColors}
                at={Math.min(front.i, rail.length - 1)}
                mark={mark}
                onPick={(i) => scene.current?.focus(i)}
              />
            </>
          ) : (
            <Title id="none" text="Nothing missing" hide={false} />
          )}
        </footer>
      ) : view === "today" ? (
        <section
          className="cl-panel"
          data-inset="panel"
          aria-label="Today's outfit"
        >
          <p className="cl-temp">
            {weather === "wait" ? (
              "Reading the forecast…"
            ) : sky ? (
              <>
                <b>{Math.round(sky.high)}°</b>
                <span>
                  {sky.place}, {(sky.sky || "today").toLowerCase()}
                  <br />
                  down to {Math.round(sky.low)}° tonight
                </span>
              </>
            ) : (
              "The forecast didn't answer, so this is for a cool, dry day."
            )}
          </p>
          <Chips
            all={OCCASIONS}
            names={OCCASION_NAME}
            label="Occasion"
            on={(o) => occasion === o}
            onPick={(o) => (setSkip([]), setOccasion(o))}
          />
          <p className="cl-why" key={look.why}>
            {look.why ||
              (look.ids.length
                ? "\u00a0"
                : "Add a top, a bottom and shoes, and outfits show up here.")}
          </p>
          <div className="cl-acts">
            <button
              type="button"
              className="cl-btn is-pri"
              disabled={!look.ids.length || wearing}
              onClick={() => void wear(look.ids)}
            >
              {wearing ? "Wearing it today" : "Wear this"}
            </button>
            <button
              type="button"
              className="cl-btn"
              disabled={outfits.length < 2}
              onClick={() => deal(look.n + 1)}
            >
              Another look
            </button>
          </div>
          <p className="cl-hint">Tap any piece to swap it for the next one.</p>
        </section>
      ) : (
        <section
          className="cl-panel is-pack"
          data-inset="panel"
          aria-label="Pack for a trip"
        >
          <form
            className="cl-trip"
            onSubmit={(e) => {
              e.preventDefault();
              void checkTrip();
            }}
          >
            <input
              className="cl-place"
              value={trip.place}
              placeholder="Where to?"
              aria-label="Where to"
              onChange={(e) =>
                setTrip((t) => ({ ...t, place: e.target.value }))
              }
            />
            <button
              type="submit"
              className="cl-btn"
              disabled={!trip.place.trim() || forecast === "wait"}
            >
              {forecast === "wait" ? "Checking…" : "Get weather"}
            </button>
            <label>
              <span>Leave</span>
              <input
                type="date"
                value={trip.from}
                onChange={(e) =>
                  e.target.value &&
                  setTrip((t) => ({
                    ...t,
                    from: e.target.value,
                    to: e.target.value > t.to ? e.target.value : t.to,
                  }))
                }
              />
            </label>
            <label>
              <span>Return</span>
              <input
                type="date"
                value={trip.to}
                min={trip.from}
                onChange={(e) =>
                  e.target.value &&
                  setTrip((t) => ({ ...t, to: e.target.value }))
                }
              />
            </label>
            <label>
              <span>Low °F</span>
              <input
                type="number"
                value={trip.low}
                onChange={(e) =>
                  setTrip((t) => ({ ...t, low: Number(e.target.value) || 0 }))
                }
              />
            </label>
            <label>
              <span>High °F</span>
              <input
                type="number"
                value={trip.high}
                onChange={(e) =>
                  setTrip((t) => ({ ...t, high: Number(e.target.value) || 0 }))
                }
              />
            </label>
          </form>
          {forecast === "none" && (
            <p className="cl-note">
              No forecast for that place and those dates. It reaches about 16
              days out, so set the range yourself.
            </p>
          )}
          <Chips
            all={OCCASIONS}
            names={OCCASION_NAME}
            label="What's on"
            on={(o) => trip.occasions.includes(o)}
            onPick={(o) =>
              setTrip((t) => ({
                ...t,
                occasions: t.occasions.includes(o)
                  ? t.occasions.filter((x) => x !== o)
                  : [...t.occasions, o],
              }))
            }
          />
          <div className="cl-chips" role="group" aria-label="Trip">
            <button
              type="button"
              aria-pressed={trip.wet}
              onClick={() => setTrip((t) => ({ ...t, wet: !t.wet }))}
            >
              Rain likely
            </button>
            <button
              type="button"
              aria-pressed={trip.laundry}
              onClick={() => setTrip((t) => ({ ...t, laundry: !t.laundry }))}
            >
              Laundry there
            </button>
          </div>
          <p className="cl-count">
            <b>{inCase.filter((id) => packed.has(id)).length}</b> of{" "}
            {inCase.length} packed for {days} {days === 1 ? "day" : "days"}
          </p>
          <ul className="cl-items">
            {inCase.map((id) => (
              <li key={id}>
                <button
                  type="button"
                  aria-pressed={packed.has(id)}
                  onClick={() => tick(id)}
                >
                  <i
                    style={{
                      background: swatch(byId.get(id)?.colors[0] ?? "grey"),
                    }}
                  />
                  <Private>{byId.get(id)?.name}</Private>
                </button>
              </li>
            ))}
          </ul>
          {list.short.length > 0 && (
            <p className="cl-note">
              Still short:{" "}
              {list.short
                .map((s) => s.charAt(0).toLowerCase() + s.slice(1))
                .join("; ")}
              .
            </p>
          )}
        </section>
      )}
      {note && !openItem && (
        <p className="cl-toast" role="status">
          {note}
          <button type="button" onClick={() => setNote(null)}>
            OK
          </button>
        </p>
      )}
    </div>
  );
}
