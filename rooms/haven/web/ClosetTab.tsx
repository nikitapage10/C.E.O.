import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type CSSProperties,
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
  loadPlan,
  loadTrip,
  planLine,
  type Plan,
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
  type HomeWeather,
  type ItemPatch,
  type Occasion,
  type TripWeather,
  dropLook,
  saveLook,
  type Look,
} from "./closet.ts";
import { ClosetFilm } from "./ClosetFilm.tsx";
import { ClosetShop } from "./ClosetShop.tsx";
import {
  Chips,
  FORMAL,
  GAP_KIND,
  Index,
  Pips,
  SEASON_NAME,
  Title,
  WARMTH,
  calm,
  showRun,
} from "./closetParts.tsx";
import {
  ClosetScene,
  type Hooks,
  type Mode,
  type ScenePiece,
} from "./closetScene.ts";
import {
  samplesWorn,
  SHAPES,
  isSample,
  sampleUrl,
} from "./closetSamples.ts";
import { ClosetWorn, SaveLook, SavedLooks } from "./ClosetWorn.tsx";
import "@fontsource-variable/bodoni-moda";
import "@fontsource-variable/jost";
import "./closet.css";

/**
 * The Haven's closet (#1348): the words and controls over one 3D stage (closetScene.ts). Five views of the same
 * clothes: the Rail to flick along, Today's outfit for the weather, what was Worn and when, Pack for a trip, and Gaps,
 * where what's missing hangs as pale tissue. They sit behind one button at the bottom, never a bar at the top. An empty closet shows a made-up wardrobe (closetSamples.ts), labelled, saved nowhere.
 * Passkey only; pictures come through /api/haven-closet with the session's cookie.
 */

export type View = "rail" | "today" | "worn" | "pack" | "gaps";
/** From here up there's room for the shop (ClosetShop.tsx); below it, the closet itself. */
const SHOP_MQ = "(min-width: 900px)";
const watchWide = (f: () => void) => {
  const mq = window.matchMedia?.(SHOP_MQ);
  mq?.addEventListener("change", f);
  return () => mq?.removeEventListener("change", f);
};
const isWide = () => window.matchMedia?.(SHOP_MQ).matches ?? false;
const VIEWS: Array<[View, string]> = [
  ["rail", "Rail"],
  ["today", "Today"],
  ["worn", "Worn"],
  ["pack", "Pack"],
  ["gaps", "Gaps"],
];
/** The day Today dresses for when the forecast doesn't answer: cool and dry. */
const FALLBACK_DAY = { high: 55, low: 35, rain: 0 };
const plusDays = (day: string, n: number) =>
  dayOf(new Date(Date.parse(`${day}T12:00:00`) + n * 86_400_000));

/** One piece's card: what it is, and everything about it that can be put right by a tap. */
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
      <div className="cl-chips">
        <button type="button" aria-pressed={!item.wash} onClick={() => patch({ wash: false })}>
          Clean
        </button>
        <button type="button" aria-pressed={!!item.wash} onClick={() => patch({ wash: true })}>
          In the wash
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
  const wide = useSyncExternalStore(watchWide, isWide, () => false);
  const today = dayOf();
  const [load, setLoad] = useState<ClosetLoad>({ state: "idle" });
  const [samples, setSamples] = useState<ClosetItem[]>(() => samplesWorn(today));
  const [demoLooks, setDemoLooks] = useState<Look[]>([]);
  const [menu, setMenu] = useState(false);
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
  const [film, setFilm] = useState<File | null>(null);
  const [gl, setGl] = useState<"wait" | "on" | "off">("wait");
  const [note, setNote] = useState<string | null>(null);

  // Today
  /** Dressing for tomorrow, the night before. */
  const [ahead, setAhead] = useState(false);
  const [skies, setSkies] = useState<{ today: HomeWeather | null | "wait"; ahead: HomeWeather | null | "wait" }>({ today: "wait", ahead: "wait" });
  const weather = ahead ? skies.ahead : skies.today;
  const lookDay = ahead ? plusDays(today, 1) : today;
  const [find, setFind] = useState("");
  /** The occasion he tapped; until he does, his calendar decides. */
  const [picked, setPicked] = useState<Occasion | null>(null);
  const [plan, setPlan] = useState<Plan | null | "wait">("wait");
  const planned = plan && plan !== "wait" ? plan[ahead ? "tomorrow" : "today"] : null;
  const usual = planned?.occasion ?? "casual";
  const occasion = picked ?? usual;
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
      busy: i.status === "cleaning",
    }));
    if (view === "gaps")
      gaps.forEach((g, i) => {
        if (g.piece) return;
        const s = SHAPES[g.shape ?? "tee"];
        list.push({
          id: `gap${i}${g.shape ?? "tee"}`,
          src: s.src,
          category: s.category,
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
        today: lookDay,
        skip,
        count: 6,
      }),
    [items, sky, occasion, lookDay, skip],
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
  /** What he laid out for a day, while every piece of it is still in the closet. */
  const laidRef = useRef<(day: string) => Look | undefined>(() => undefined);
  const planRef = useRef<(got: Plan | null) => void>(() => undefined);
  const dealRef = useRef(deal);
  useEffect(() => {
    dealRef.current = deal;
  }, [deal]);
  useEffect(() => {
    if (auth !== "in" || (view !== "today" && !wide)) return;
    if (weather === "wait") {
      void loadWeather(ahead).then((w) => setSkies((s) => ({ ...s, [ahead ? "ahead" : "today"]: w })));
      return;
    }
    if (plan === "wait") return;
    const laid = occasion === usual ? laidRef.current(lookDay) : undefined;
    if (!laid) return dealRef.current(0, false);
    stopDeal();
    setLook({ ids: laid.items, why: ahead ? "Laid out for tomorrow." : "You laid this out for today.", n: -1 });
  }, [view, weather, ahead, lookDay, occasion, usual, plan, demo, wide, auth, load.state]);
  const asked = useRef(false);
  useEffect(() => {
    if (auth !== "in" || asked.current || !(wide || view === "today" || view === "pack")) return;
    asked.current = true;
    void loadPlan().then((got) => planRef.current(got));
  }, [auth, view, wide]);
  const way = useRef(1);
  const swap = (id: string, dir = 1) => {
    stopDeal();
    way.current = dir;
    const it = byId.get(id);
    if (!it) return;
    const of = items.filter((i) => i.category === it.category);
    const next = of[(of.findIndex((i) => i.id === id) + dir + of.length) % of.length]!;
    if (next.id !== id)
      setLook((l) => ({
        ...l,
        ids: l.ids.map((x) => (x === id ? next.id : x)),
        why: "Your own mix.",
      }));
  };

  /* ── saved outfits ── */
  const looks = demo ? demoLooks : load.state === "ready" ? load.view.looks : [];
  const laidFor = (day: string) => looks.find((l) => l.day === day && l.items.every((id) => byId.has(id)));
  useEffect(() => {
    laidRef.current = laidFor;
  });
  const setLooks = async (sample: (l: Look[]) => Look[], send: () => Promise<Look[] | null>) => {
    if (demo) return setDemoLooks(sample);
    const got = await send();
    if (got) setLoad((l) => (l.state === "ready" ? { ...l, view: { ...l.view, looks: got } } : l));
    setNote(got ? null : "That didn't save. Try again.");
  };
  const layOut = () => {
    const ids = look.ids;
    return setLooks((l) => [{ id: `sample${lookDay}`, items: ids, added: today, day: lookDay }, ...l.filter((x) => x.day !== lookDay)], () => saveLook(ids, lookDay));
  };
  const laid = laidFor(lookDay)?.items;
  const isLaid = !!laid && laid.length === look.ids.length && laid.every((id) => look.ids.includes(id));
  const saved = {
    looks: looks.filter((l) => !l.day),
    byId,
    src: srcOf,
    now: look.ids,
    onSave: () => {
      const ids = look.ids;
      void setLooks((l) => [{ id: `sample${l.length}${ids[0]}`, items: ids, added: today }, ...l], () => saveLook(ids));
    },
    onDrop: (id: string) => void setLooks((l) => l.filter((x) => x.id !== id), () => dropLook(id)),
    onPick: (ids: string[]) => {
      stopDeal();
      setLook((l) => ({ ...l, ids, why: "One you saved." }));
    },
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
  const checkTrip = async ({ place, from, to }: { place: string; from: string; to: string } = trip) => {
    if (!place.trim()) return;
    setForecast("wait");
    const got = await loadTrip(place.trim(), from, to);
    setForecast(got ?? "none");
    if (got)
      setTrip((t) => ({
        ...t,
        high: got.high,
        low: got.low,
        wet: got.rain >= 50,
      }));
  };
  /** The next trip on his calendar fills in the case, unless he typed one first. */
  const fillPlan = (got: Plan | null) => {
    setPlan(got);
    const next = got?.trip;
    if (!next || trip.place) return;
    setTrip((t) => ({ ...t, place: next.place, from: next.from, to: next.to }));
    void checkTrip(next);
  };
  useEffect(() => {
    planRef.current = fillPlan;
  });
  const tripWhat = plan && plan !== "wait" && plan.trip?.place === trip.place ? plan.trip.what : null;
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
  const wear = async (ids: string[], undo = false, day = today) => {
    if (!undo && day === today) scene.current?.burst(ids);
    let ok = true;
    for (const id of ids) {
      const it = byId.get(id);
      if (!it) continue;
      if (isSample(id))
        put({
          ...it,
          worn: undo
            ? it.worn.filter((d) => d !== day)
            : [...new Set([...it.worn, day])].sort(),
        });
      else {
        const got = await woreItem(id, day, undo);
        if (got.ok && got.item) put(got.item);
        else ok = false;
      }
    }
    setNote(ok ? null : "That didn't save. Try again.");
  };
  /** Into the wash, or back from it. */
  const wash = async (ids: string[], on: boolean) => {
    let ok = true;
    for (const id of ids) {
      const it = byId.get(id);
      if (it && !!it.wash !== on) ok = (await patch(it, { wash: on })) && ok;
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
    // Two at a time: each upload waits for its cutout (about 30 s).
    const queue = [...files];
    const work = async () => {
      for (let f = queue.shift(); f; f = queue.shift()) {
        const id = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
        const up = async () => uploadPhoto(await shrinkPhoto(f), id);
        const no = () => ({ ok: false as const, error: "failed" });
        // One more try each: a long batch over a phone's connection drops the odd one.
        let got = await up().catch(no);
        if (!got.ok) got = await up().catch(no);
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

  /** What was picked or dropped: photos go straight up, a video is looked through first. */
  const take = async (files: File[]) => {
    const seen = files.find((f) => f.type.startsWith("video/"));
    if (seen) setFilm(seen);
    await addFiles(files.filter((f) => !f.type.startsWith("video/")));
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
      onSwipe: (id, dir) => swap(id, dir),
      onRun: (speed, at) => {
        const el = root.current;
        if (!el) return;
        showRun(el, mark.current, speed, at);
      },
      onReady: () => setGl("on"),
    };
  });
  useEffect(() => {
    if (!ready || wide || !canvas.current) return;
    const h = <K extends keyof Hooks>(k: K) =>
      ((...a: Parameters<Hooks[K]>) =>
        (hooks.current?.[k] as (...x: unknown[]) => void)?.(...a)) as Hooks[K];
    try {
      scene.current = new ClosetScene(
        canvas.current,
        {
          onFocus: h("onFocus"),
          onTap: h("onTap"),
          onSwipe: h("onSwipe"),
          onRun: h("onRun"),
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
  }, [ready, wide]);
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
  }, [pieces, rail, ready, wide]);
  useEffect(() => {
    scene.current?.setLook(look.ids, way.current);
    way.current = 1;
  }, [look.ids, ready, wide]);
  useEffect(
    () => scene.current?.setPack(inCase, packed),
    [inCase, packed, ready, wide],
  );
  useEffect(() => scene.current?.setMode(mode, open), [mode, open, ready, wide]);
  useEffect(
    () =>
      scene.current?.setSky(
        sky?.snow ? "snow" : (sky?.rain ?? 0) >= 50 ? "rain" : "clear",
      ),
    [sky, ready, wide],
  );
  useEffect(() => scene.current?.setShown(shown && !film && view !== "worn"), [shown, film, view, ready, wide]);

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
  }, [view, open, ready, gl, wide]);
  // Escape puts a piece back before it closes the closet.
  useEffect(() => {
    if (!open && !menu) return;
    const f = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      if (menu) setMenu(false);
      else setOpen(null);
    };
    window.addEventListener("keydown", f, true);
    return () => window.removeEventListener("keydown", f, true);
  }, [open, menu]);

  const shut = useCallback(() => setFilm(null), []);
  const go = (v: View) => {
    stopDeal();
    setOpen(null);
    setMenu(false);
    setFind("");
    if (v !== "today") setAhead(false);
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

  const clean = async (item: ClosetItem) => {
    const got = await recleanItem(item.id);
    if (got.ok && got.item) put(got.item);
    return got.ok;
  };
  const remove = async (item: ClosetItem) => {
    const got = await removeItem(item.id);
    if (got.ok) {
      setOpen(null);
      await reread();
    }
    return got.ok;
  };
  const budget = load.state === "ready" ? load.view.budget : null;
  const words = find.trim().toLowerCase().split(/\s+/);
  const found = find.trim() ? items.filter((i) => words.every((w) => `${i.name} ${i.colors.join(" ")} ${CATEGORY_NAME[i.category]}`.toLowerCase().includes(w))).slice(0, 30) : [];
  const filming = film && (
    <ClosetFilm
      film={film}
      left={budget && budget.capUsd - budget.usd}
      onClose={shut}
      onAdd={(files) => (shut(), void addFiles(files))}
    />
  );
  if (wide)
    return (
      <>
      <ClosetShop
        {...{ view, go, items, today, demo, gaps, openItem, setOpen, srcOf, adding, addFiles: take, note, setNote, patch, wear, clean, remove }}
        {...{ weather, sky, occasion, look, wearing, swap, trip, setTrip, forecast, checkTrip, list, inCase, packed, tick, days }}
        onOccasion={(o) => (setSkip([]), setPicked(o))}
        planned={planned && planned.occasion === occasion ? planned : null}
        tripWhat={tripWhat}
        onAnother={() => deal(look.n + 1, false)}
        more={outfits.length > 1}
        {...{ saved, ahead, setAhead: (on: boolean) => (setPicked(null), setAhead(on)), layOut, isLaid, wash }}
        laid={looks}
        wishes={load.state === "ready" ? load.view.wishes : null}
      />
      {filming}
      </>
    );

  return (
    <>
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

      {menu && (
        <nav className="cl-menu" aria-label="Closet views">
          <input type="search" className="cl-find" value={find} placeholder="Search your clothes" aria-label="Search your clothes" enterKeyHint="search" onChange={(e) => setFind(e.target.value)} />
          {find.trim() ? (
            <ul className="cl-found">
              {found.map((i) => (
                <li key={i.id}>
                  <button type="button" onClick={() => (go("rail"), setCat("all"), setOpen(i.id))}>
                    <img src={srcOf(i)} alt="" />
                    <Private>{i.name}</Private>
                  </button>
                </li>
              ))}
              {!found.length && <li className="cl-hint">Nothing by that name.</li>}
            </ul>
          ) : (
          <>
          {VIEWS.map(([id, label], n) => (
            <button key={id} type="button" className="cl-go" style={{ "--n": n } as CSSProperties} aria-pressed={view === id && cat === "all"} onClick={() => (setCat("all"), go(id))}>
              {label}
            </button>
          ))}
          <div className="cl-kinds" role="group" aria-label="On the rail">
            {CATEGORIES.filter((c) => items.some((i) => i.category === c)).map((c) => (
              <button key={c} type="button" aria-pressed={view === "rail" && cat === c} onClick={() => (setCat(c), go("rail"))}>
                {CATEGORY_NAME[c]}
              </button>
            ))}
          </div>
          </>
          )}
        </nav>
      )}
      {!openItem && (
        <div className="cl-bar" data-inset="bottom">
          <button type="button" className="cl-here" aria-expanded={menu} onClick={() => setMenu(!menu)}>
            {menu ? "Close" : view === "rail" && cat !== "all" ? CATEGORY_NAME[cat] : VIEWS.find(([id]) => id === view)![1]}
          </button>
          <button type="button" className="cl-btn cl-add" disabled={!!adding} onClick={() => (setMenu(false), file.current?.click())}>
            {adding ? `Adding ${Math.min(adding.done + 1, adding.total)} of ${adding.total}` : "Add clothes"}
          </button>
        </div>
      )}
      <input
        ref={file}
        type="file"
        accept="image/*,video/*"
        multiple
        hidden
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = "";
          void take(files);
        }}
      />

      {openItem ? (
        <Tag
          key={openItem.id}
          item={openItem}
          today={today}
          sample={isSample(openItem.id)}
          onPatch={(p) => patch(openItem, p)}
          onWore={() => void wear([openItem.id], openItem.worn.includes(today))}
          onClean={() => clean(openItem)}
          onRemove={() => remove(openItem)}
          onClose={() => setOpen(null)}
        />
      ) : view === "rail" ? (
        <footer className="cl-foot" data-inset="bottom">
          {here && <Title id={here.id} text={here.name} />}
          {here && (
            <p className="cl-line">
              {here.status === "cleaning"
                ? "Making the cutout…"
                : `${WARMTH[here.warmth]}, ${FORMAL[here.formality]!.toLowerCase()}${here.worn.includes(today) ? ", worn today" : ""}${here.wash ? ", in the wash" : ""}`}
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
      ) : view === "worn" ? (
        <div className="cl-page">
          <ClosetWorn
            items={items}
            src={srcOf}
            today={today}
            onWear={wear}
            onWash={wash}
            laid={looks}
            onOpen={(id) => {
              go("rail");
              setCat("all");
              setOpen(id);
            }}
          />
          {demo && <p className="cl-demo">Sample clothes and days, until you add yours.</p>}
        </div>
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
                  {ahead ? "Tomorrow" : sky.place}, {(sky.sky || "today").toLowerCase()}
                  <br />
                  down to {Math.round(sky.low)}° {ahead ? "at night" : "tonight"}
                </span>
              </>
            ) : (
              "The forecast didn't answer, so this is for a cool, dry day."
            )}
            <button type="button" className="cl-day" onClick={() => (stopDeal(), setPicked(null), setAhead(!ahead))}>
              {ahead ? "Back to today" : "Tomorrow"}
            </button>
          </p>
          <Chips
            all={OCCASIONS}
            names={OCCASION_NAME}
            label="Occasion"
            on={(o) => occasion === o}
            onPick={(o) => (setSkip([]), setPicked(o))}
          />
          {planned && planned.occasion === occasion && (
            <p className="cl-on">
              On your calendar: <Private>{planLine(planned)}</Private>
            </p>
          )}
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
              disabled={!look.ids.length || (ahead ? isLaid : wearing)}
              onClick={() => void (ahead ? layOut() : wear(look.ids))}
            >
              {ahead ? (isLaid ? "Laid out" : "Lay it out") : wearing ? "Wearing it today" : "Wear this"}
            </button>
            <button
              type="button"
              className="cl-btn"
              disabled={outfits.length < 2}
              onClick={() => deal(look.n + 1)}
            >
              Another look
            </button>
            <SaveLook {...saved} className="cl-btn is-quiet" />
          </div>
          <SavedLooks {...saved} />
          {!saved.looks.length && <p className="cl-hint">Swipe a piece sideways to change it.</p>}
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
          {tripWhat && (
            <p className="cl-on">
              From your calendar: <Private>{tripWhat}</Private>
            </p>
          )}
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
    {filming}
    </>
  );
}
