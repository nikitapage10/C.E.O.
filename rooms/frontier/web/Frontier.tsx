import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dayKey, finishTodo, itemNow, itemsNow, navigateTo, newId, pastEvents, put, shortDate, undoTodo, useFrontierFeed } from "@ceo/desk/frontier/feed.ts";
import { useHide } from "@ceo/engine/web/hide.ts";
import { sunAt } from "@ceo/engine/web/home/daylight.ts";
import { flashAt, hereIs, outsideNow, useOutside } from "@ceo/engine/web/home/outside.ts";
import { useLite, asksStill } from "@ceo/engine/web/lite.ts";
import { useRoomShown, useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { useRoomViews } from "@ceo/engine/web/roomViews.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { DeskSignIn } from "@ceo/engine/web/SignIn.tsx";
import type { Spot, World } from "./engine/world.d.ts";
import { ICONS } from "./icons.tsx";
import { drive, endDrives, joined, find, ownSky, weatherAt, type Drive, type Found, type Weather } from "./outside.ts";
import { Album } from "./album.tsx";
import type { Stay } from "./album.ts";
import { doneOf, momentOf, ownPlace, thatHall } from "./past.ts";
import { askedOf, ROLE_IDS, ROLES, type Role } from "./intake.ts";
import { JournalPanel, MemoryCard, TripCard, type Told } from "./journal.tsx";
import { markOf } from "./marks.tsx";
import { GoThere, KeyPanel, LENSES, NextUp, PlaceCard, PlacesPanel, QuestCard, QuestsPanel, Results, SkyChip, SpotCard, type Picked } from "./panels.tsx";
import { dropPhoto, pilesOf, readTaken, sendPhoto } from "./photos.ts";
import { STARS, starsAt } from "./stars.ts";
import { Survey, type Near } from "./survey.tsx";
import { aheadOf, awayAt, CATS, colorOf, facing, HOME_COLOR, HOME_ID, isAhead, kmBetween, MEMORY_COLOR, memoriesOf, memoryValue, momentIn, movedOf, pinOf, placesOf, placeValue, questsOf, roundOf, settleOf, storyOf, type Stop, TRIP_COLOR, tripPins, type Cat, type Memory, type Place, type Point, type Quest, type TripPin } from "./places.ts";
import "maplibre-gl/dist/maplibre-gl.css";
import "./frontier.css";

/**
 * Frontier (#1381): the outside, as a living map of light. The whole world loads as he moves (engine/), his own places
 * stand finished in it, and what his days ask of him (calendar, to-dos, trips) waits at them as quests. All of his part
 * is kept in his private store and read by the signed-in Desk only; the open map is only ever told which squares to send.
 */

const VIEWS = [
  { id: "map", label: "Map" },
  { id: "places", label: "Places" },
  { id: "quests", label: "Quests" },
  { id: "journal", label: "Journal" },
] as const;
type View = (typeof VIEWS)[number]["id"];
interface Searched {
  /** Null while it looks; false when the search itself failed. */
  list: Found[] | null | false;
  words: string;
  quest?: Quest;
  trip?: { id: string; n: string };
}
export interface Way {
  to: { lat: number; lng: number; name: string };
  from: string;
  color: string;
  got: Drive | null | "wait";
  /** The places it goes through and back again, when it is a round. */
  round?: Stop[];
}
const UI = "ui:frontier";
/** On this device only: he had Where am I on when he left. Never where he was. */
const ME_KEY = "frontier:me";
/** Close enough to a place to offer a check-in, in kilometres. */
const HERE_KM = 0.12;
const TRIP_LIGHT = { Booked: 1, Past: 0.55, Idea: 0.35 } as const;
/** One line to each city, however often he went, as bright as the latest trip there. A year on, it is a trace. */
function linesOf(pins: readonly TripPin[], home: { lat: number; lng: number }, today: string): Array<{ a: Point; b: Point; color: string; w: number }> {
  const yearAgo = `${+today.slice(0, 4) - 1}${today.slice(4)}`, lit = pins.flatMap((p) => (p.place && kmBetween(p.place, home) > 60 ? [{ at: p.place, idea: p.trip.st === "Idea", w: p.trip.st === "Past" && (p.trip.to ?? p.trip.from ?? "") < yearAgo ? 0.2 : TRIP_LIGHT[p.trip.st] }] : [])).sort((a, b) => b.w - a.w);
  return lit.filter((x, i) => !lit.slice(0, i).some((y) => kmBetween(x.at, y.at) < 60)).map((x) => ({ a: point(home), b: point(x.at), color: x.idea ? TRIP_COLOR : HOME_COLOR, w: x.w }));
}
/** Still only for someone who asked their computer for less motion. The light version draws less, but its lights keep moving (Nikita, 2026-12-24). */
const calmNow = asksStill;
const point = (p: { lat: number; lng: number }): Point => [p.lng, p.lat];

export function Frontier() {
  const shown = useRoomShown(), lite = useLite(), hide = useHide((s) => s.on);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!shown) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, [shown]);
  const feed = useFrontierFeed(now);
  const today = dayKey(now);

  const [view, setView] = useState<View>(() => (window.innerWidth <= 760 ? "map" : "places"));
  const [open, setOpen] = useState<Picked | null>(null);
  const [folded, setFolded] = useState(false);
  const [searched, setSearched] = useState<Searched | null>(null);
  const [typed, setTyped] = useState("");
  const [way, setWay] = useState<Way | null>(null);
  const wayNow = useRef<Way | null>(null);
  wayNow.current = way;
  /** Where a flight is going, while there is one. */
  const [flying, setFlying] = useState("");
  const [ride, setRide] = useState<number | null>(null);
  const [flat, setFlat] = useState(false);
  const [toast, setToast] = useState<{ text: string; undo?: () => void } | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);
  const [there, setThere] = useState<{ lat: number; lng: number; zoom: number } | null>(null);
  /** The hour being looked at there, when it isn't the real one. */
  const [hour, setHour] = useState<number | null>(null);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  const [tracking, setTracking] = useState(false);
  const [gl, setGl] = useState<"wait" | "on" | "none">("wait");
  const [traffic, setTraffic] = useState(false);
  const [asking, setAsking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [step, setStep] = useState<Role | "start" | "end" | null>(null);
  const [busy, setBusy] = useState(false);
  /** His photo library, one moment at a time, and the one the map is standing at. */
  const [album, setAlbum] = useState(false), [stay, setStay] = useState<Stay | null>(null), [named, setNamed] = useState<string[]>([]);
  useSceneReady(gl !== "wait");

  /* ── what he has ── */
  const { items, trips } = feed;
  const all = useMemo(() => placesOf(items), [items]), places = useMemo(() => all.filter((p) => !p.from), [all]);
  const memories = useMemo(() => memoriesOf(items), [items]);
  const ui = items[UI]?.v;
  const fog = ui?.fog !== 0;
  const passed: readonly unknown[] = useMemo(() => (Array.isArray(ui?.passed) ? ui.passed : []), [ui]);
  const no = useMemo(() => new Set(Array.isArray(ui?.no) ? ui.no.filter((x): x is string => typeof x === "string") : []), [ui]);
  const hourNow = new Date(now).getHours() + new Date(now).getMinutes() / 60;
  const [zone, setZone] = useState<((lat: number, lng: number) => string) | null | undefined>(undefined);
  useEffect(() => {
    // Which clocks a place goes by, worked out here: his places are not sent anywhere for it.
    void import("@photostructure/tz-lookup").then((m) => setZone(() => m.default)).catch(() => setZone(null));
  }, []);
  useEffect(() => {
    for (const [k, v] of settleOf(all, today)) put(k, v);
  }, [all, today]);
  /** Where his days can send him: his places, and what is coming up at a point of its own. */
  const spotsAhead = useMemo(() => [...places, ...aheadOf(memories, today)], [places, memories, today]);
  const quests = useMemo(() => questsOf({ zone: zone ?? null, places: spotsAhead, rules: (ui?.rules ?? {}) as Record<string, unknown>, events: feed.events, todos: feed.todos, today, hour: hourNow, no }), [zone, spotsAhead, ui, feed.events, feed.todos, today, hourNow, no]);
  // His calendar moved something a place was kept for: the place follows it.
  useEffect(() => {
    if (!zone) return;
    for (const p of movedOf(spotsAhead, quests, { d: today, h: hourNow }, zone)) {
      const m = memories.find((x) => x.id === momentIn(p.id));
      if (m) put(`memory:${m.id}`, memoryValue({ ...m, d: p.when!.d, ...(p.when!.a !== undefined && { a: p.when!.a }) }));
      else put(`place:${p.id}`, placeValue(p));
    }
  }, [zone, spotsAhead, memories, quests, today, hourNow]);
  const pins = useMemo(() => tripPins(trips, places), [trips, places]);
  const away = useMemo(() => (zone ? awayAt(places, pins, quests, today, zone) : null), [zone, places, pins, quests, today]);
  const home = places.find((p) => p.id === HOME_ID) ?? null;
  const round = useMemo(() => {
    const a = me ?? home;
    return a && !hide ? roundOf(quests, a, today) : [];
  }, [quests, me, home, hide, today]);

  const stops = way?.round;
  const spots = useMemo(() => {
    const spot = (p: Place): Spot => {
      const q = quests.find((x) => x.kind !== "rumour" && x.guess?.sure && x.guess.place.id === p.id);
      const stop = (stops?.findIndex((x) => x.place.id === p.id) ?? -1) + 1;
      return {
        id: p.id, name: p.n, lng: p.lng, lat: p.lat, up: p.own?.h ?? (p.trip ? 0 : 26), color: p.trip ? TRIP_COLOR : colorOf(p), kind: p.id === HOME_ID ? "home" : p.trip ? "trip" : "place", mark: markOf(p.id === HOME_ID ? "home" : p.trip ? "trip" : p.c), on: p.id === HOME_ID || p.been.length > 0, n: Math.max(p.id === HOME_ID ? 6 : 0, p.been.length),
        ...(p.trip && { flat: true }), ...(q && p.id !== HOME_ID && { tag: (stop ? `${stop}. ` : "") + (q.n.length > 34 ? `${q.n.slice(0, 32).trimEnd()}…` : q.n) }), ...(p.own && { own: p.own }),
      };
    };
    // Hide means someone else is looking: none of his places are drawn.
    if (hide) return { home: null, list: [] };
    const list = places.filter((p) => p.id !== HOME_ID).map(spot);
    // Every moment stands where it happened, so he comes across them as he looks around.
    for (const m of memories) {
      if (step || (m.p && open?.type !== "memory")) continue;
      const coming = isAhead(m, today);
      list.push({ id: pinOf(m), name: m.n, lng: m.lng, lat: m.lat, up: 22, color: coming && m.c ? CATS[m.c].c : MEMORY_COLOR, on: !coming, n: 1, kind: coming ? "coming" : "moment", mark: markOf(m.c ?? "moment"), ...(!m.at && { flat: true }) });
    }
    if (stay) list.push({ id: "tap", name: "", lng: stay.lng, lat: stay.lat, up: stay.kind === "trip" ? 0 : 24, color: stay.kind === "trip" ? TRIP_COLOR : MEMORY_COLOR, on: true, n: 3, flat: true });
    if (open?.type === "spot") list.push({ id: "tap", name: open.name, lng: open.lng, lat: open.lat, up: 20, color: "#ffffff", on: false, n: 0, flat: true, maybe: true });
    return { home: home ? spot(home) : null, list };
  }, [places, quests, memories, home, hide, open, stay, stops, step, today]);

  /* ── the map ── */
  const hall = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), panel = useRef<HTMLElement>(null), top = useRef<HTMLDivElement>(null), tools = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const tapped = useRef<(p: { lat: number; lng: number; name?: string; kind?: string }) => void>(() => {});
  const picked = useRef<(id: string) => void>(() => {});
  const moment = useRef<Date | null>(null), sky = useRef<HTMLDivElement>(null);
  const [lit, setLit] = useState({ day: 0, dusk: 0 }), [lens, setLens] = useState<string | null>(null), [keyOpen, setKeyOpen] = useState(false);
  const begin = useRef<{ lng: number; lat: number; zoom: number; bearing?: number } | null>(null);
  // The store answers within a moment of the page: the map waits for it, so it opens on his own street, or where he is headed when he's away.
  const settled = feed.ready && zone !== undefined;
  if (settled && !begin.current) begin.current = away && !hide ? { lng: away.place.lng, lat: away.place.lat, zoom: away.city ? 11.5 : 13.5 } : home && !hide ? { lng: home.lng, lat: home.lat, zoom: 14.9, ...(home.own && { bearing: facing(home.own) }) } : { lng: -98, lat: 36, zoom: 2.2 };
  const stepNow = useRef(false);
  stepNow.current = !!step || album;
  const pad = useCallback(() => {
    const none = { left: 0, right: 0, top: 0, bottom: 0 }, h = hall.current?.getBoundingClientRect(), p = panel.current?.getBoundingClientRect();
    if (h && stepNow.current) return h.width > 760 ? { ...none, left: Math.min(560, h.width * 0.42) } : { ...none, bottom: h.height * 0.5 };
    if (!h || !p || !p.height) return none;
    return p.width > h.width * 0.7 ? { ...none, bottom: Math.max(0, h.bottom - p.top) } : { ...none, left: p.right - h.left };
  }, []);
  useEffect(() => {
    if (!settled || !stage.current || !begin.current) return;
    let gone = false;
    const el = stage.current;
    void import("./engine/world.js")
      .then((m) =>
        m.createWorld(el, {
          small: el.clientWidth <= 760, calm: calmNow(), lite, fog: true, at: begin.current!, pad, sun: (when, lat, lng) => sunAt(when, lat, lng), when: () => moment.current ?? new Date(), flash: flashAt,
          bars: () => {
            if (!hall.current) return []; // one last frame can come after the page is left
            const o = hall.current.getBoundingClientRect();
            // the words, the search, the buttons, and the Desk's own Ask Skippy over the corner
            return [panel.current, top.current, tools.current, document.querySelector(".desk .vdock__ask")].flatMap((x) => {
              const r = x?.getBoundingClientRect();
              return r && r.height ? [[r.left - o.left, r.top - o.top, r.right - o.left, r.bottom - o.top] as [number, number, number, number]] : [];
            });
          },
          onPick: (id) => picked.current(id), onTap: (p) => tapped.current(p), onRide: setRide, onTraffic: setTraffic, onLost: () => setGl("none"), gone: () => gone,
          onDay: (d, dusk) => setLit((was) => (Math.abs(was.day - d) < 0.02 && Math.abs(was.dusk - dusk) < 0.05 ? was : { day: d, dusk })),
          onTurn: (lng, lat, zoom) => zoom < 9 && sky.current && (sky.current.style.backgroundPosition = starsAt(lng, lat)),
        }),
      )
      .then((w) => {
        if (!w) return;
        if (gone) return w.dispose();
        world.current = w;
        w.map.on("moveend", () => setThere(w.view()));
        setThere(w.view());
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    const ro = new ResizeObserver(() => world.current?.resize());
    ro.observe(el);
    return () => {
      gone = true;
      ro.disconnect();
      world.current?.dispose();
      world.current = null;
      endDrives();
    };
  }, [settled, lite, pad]);
  const w = gl === "on" ? world.current : null;
  useEffect(() => w?.pause(!shown), [w, shown]);
  useEffect(() => w?.setTraffic(!feed.signedOut), [w, feed.signedOut]);
  useEffect(() => w?.setPlaces({ home: spots.home, spots: spots.list }), [w, spots]);
  const openId = open?.type === "place" ? open.id : open?.type === "memory" ? `m:${open.id}` : open?.type === "quest" ? (quests.find((q) => q.key === open.id)?.guess?.place.id ?? null) : open?.type === "spot" ? "tap" : open?.type === "trip" ? (pins.find((p) => p.trip.id === open.id)?.place?.id ?? null) : null;
  useEffect(() => w?.setOpen(openId), [w, openId, spots]);
  useEffect(() => w?.setFog(fog), [w, fog]);
  useEffect(() => {
    if (w) w.setArcs(home && !hide ? [...linesOf(pins, home, today), ...(step ? places.filter((p) => p.k).map((p) => ({ a: point(home), b: point(p), color: colorOf(p), w: 0.8 })) : [])] : []);
  }, [w, pins, places, step, home, hide, today]);

  /* ── the survey: he is asked where he goes, once, on the map itself ── */
  const left = useMemo(() => askedOf(new Set(places.flatMap((p) => (p.k ? [p.k] : []))), passed), [places, passed]);
  const [lamps, setLamps] = useState<{ role: Role; list: Near[]; done: boolean } | null>(null);
  const greeted = useRef(false);
  useEffect(() => {
    if (greeted.current || gl === "wait" || !feed.ready || !home || hide || !shown || feed.signedOut || ui?.surveyed || window.location.search) return;
    greeted.current = true;
    setStep("start");
  }, [gl, home, hide, shown, feed.ready, feed.signedOut, ui]);
  const role = step && step !== "start" && step !== "end" ? step : null;
  const glow = role ?? lens, glowColor = role ? CATS[ROLES[role].c].c : (LENSES.find((l) => l.id === lens)?.c ?? HOME_COLOR);
  useEffect(() => w?.setLens(glow, glowColor), [w, glow, glowColor]);
  const homeAt = home ? `${home.lng},${home.lat}` : "";
  useEffect(() => {
    if (!w || !role || !homeAt) return;
    const [lng, lat] = homeAt.split(",").map(Number) as [number, number];
    setLamps({ role, list: [], done: false });
    const from = w.view();
    if (from.zoom < 13.4 || from.zoom > 15 || kmBetween(from, { lat, lng }) > 1.5) void w.goTo({ lat, lng, zoom: 14.1, pitch: 40 });
    // The squares round his home arrive one by one.
    const ts = [250, 1200, 2600, 5000].map((ms, i) => window.setTimeout(() => setLamps({ role, list: w.near(role, { lat, lng }, 14), done: i === 3 }), ms));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [w, role, homeAt]);
  const stepTo = (next: Role | "start" | "end" | null) => {
    if (step === null) show(null, false);
    setKeyOpen(false);
    setLens(null);
    if (next === null || next === "end") setting("surveyed", Date.now());
    setStep(next);
    stepNow.current = next !== null;
    if (next === "end" && home) void world.current?.goTo({ lat: home.lat, lng: home.lng, zoom: 11.4, pitch: 48 });
  };
  /** The next question he hasn't answered, after this one in the row of lights and round again. */
  const onward = (skip?: Role) => {
    const open = left.filter((r) => r !== role && r !== skip), after = role ? open.find((r) => ROLE_IDS.indexOf(r) > ROLE_IDS.indexOf(role)) : open[0];
    stepTo(after ?? "end");
  };
  // The map goes to each stay his photos made, and says what stands there.
  useEffect(() => {
    if (!w || !stay) return;
    setNamed([]);
    const far = stay.kind === "trip";
    void w.goTo({ lat: stay.lat, lng: stay.lng, zoom: far ? 10.6 : 15.6 });
    const ts = [900, 2200, 4200, 7000].map((ms) => window.setTimeout(() => {
      const got = w.named(stay);
      setNamed(far ? (got.town ? [got.town] : []) : got.spots);
    }, ms));
    return () => ts.forEach((t) => window.clearTimeout(t));
  }, [w, stay]);
  // What was in his calendar and is over goes in the journal by itself. Once a day, from the last day it did so.
  const caught = useRef(false);
  useEffect(() => {
    if (caught.current || !shown || !feed.ready || feed.signedOut || hide || zone === undefined || step || album) return;
    caught.current = true;
    const upTo = ui?.told;
    if (upTo === today) return;
    void (async () => {
      const to = Date.now(), from = typeof upTo === "string" ? Math.max(to - 60 * 86_400_000, Date.parse(upTo) - 86_400_000) : to - 86_400_000;
      const got = await pastEvents(from, to);
      // His calendar didn't answer: tomorrow looks at the same days again.
      if (!got) return;
      for (const d of doneOf(got, to).slice(0, 20)) {
        if (itemNow(`memory:${d.id}`)) continue;
        const day = dayKey(d.s), about = [home, ...pins.filter((p) => p.trip.from && p.trip.from <= day && (p.trip.to ?? p.trip.from) >= day).map((p) => p.place)].flatMap((p) => p ?? []);
        const at = ownPlace(d.hall, places) ?? thatHall(d, (await find(d.ask)) ?? [], about), m = at && momentOf(d, at, zone?.(at.lat, at.lng) ?? null, memoriesOf(itemsNow()));
        if (m) put(`memory:${m.id}`, memoryValue(m));
      }
      setting("told", today);
    })();
  }, [shown, feed.ready, feed.signedOut, hide, zone, step, album]); // eslint-disable-line react-hooks/exhaustive-deps
  const openAlbum = () => {
    show(null, false);
    setKeyOpen(false);
    setLens(null);
    setAlbum(true);
  };
  useEffect(() => {
    if (!shown || !feed.ready || feed.signedOut || hide || !/[?&]photos\b/.test(window.location.search)) return;
    window.history.replaceState(window.history.state, "", "/frontier");
    greeted.current = true;
    openAlbum();
  });
  const chart = (x: Near) => {
    if (!role) return;
    const same = places.find((p) => !p.trip && p.id !== HOME_ID && kmBetween(p, x) < 0.08 && p.n.toLowerCase() === x.name.toLowerCase());
    const p: Place = same ? { ...same, k: role } : { id: newId(), n: x.name.slice(0, 80), lat: x.lat, lng: x.lng, c: ROLES[role].c, k: role, t: "", been: [], a: [], q: [] };
    put(`place:${p.id}`, placeValue(p));
    world.current?.built(p);
  };
  const unchart = (p: Place) => put(`place:${p.id}`, p.been.length || p.t ? placeValue((({ k: _k, ...own }) => own)(p)) : null);

  /* ── the hour and the weather there ── */
  const asked = useRef<{ lat: number; lng: number } | null>(null), read = useRef<Weather | null>(null);
  const own = useOutside(shown).sky;
  const showSky = useCallback((x: Weather, at: { lat: number; lng: number }) => {
    const o = outsideNow(), here = o.here && kmBetween({ lat: o.here.lat, lng: o.here.lon }, at) < 40, y = here ? ownSky(x, o.sky) : x;
    setWeather(y);
    world.current?.setSky(y);
  }, []);
  useEffect(() => {
    if (own && w && read.current && asked.current) showSky(read.current, asked.current);
  }, [own, w, showSky]);
  useEffect(() => {
    if (!w || !there || there.zoom < 11 || !shown) return;
    if (weather && asked.current && kmBetween(asked.current, there) < 25) return;
    let gone = false;
    const t = window.setTimeout(() => {
      void weatherAt(there.lat, there.lng).then((x) => {
        if (gone || !x) return;
        asked.current = there;
        read.current = x;
        showSky(x, there);
      });
    }, 500);
    return () => {
      gone = true;
      window.clearTimeout(t);
    };
  }, [w, there, weather, shown, showSky]);
  const offset = weather?.offset ?? Math.round((there?.lng ?? 0) / 15) * 3600;
  const local = new Date(now + offset * 1000), localHour = local.getUTCHours() + local.getUTCMinutes() / 60;
  moment.current = hour === null ? null : new Date(now + (hour - localHour) * 3_600_000);
  useEffect(() => w?.shade(), [w, hour, now]);

  /* ── where he is, only while he has it on and the page is open ── */
  const again = useRef(false), wanted = useRef<{ lat: number; lng: number; name: string; color?: string } | null>(null);
  const track = (on: boolean) => {
    again.current = false;
    setTracking(on);
    try {
      if (on) localStorage.setItem(ME_KEY, "1");
      else localStorage.removeItem(ME_KEY);
    } catch {
      /* a browser that keeps nothing asks again next time */
    }
  };
  useEffect(() => {
    // He left it on: it comes back by itself, but only where the browser won't ask him anything.
    try {
      if (!localStorage.getItem(ME_KEY)) return;
    } catch {
      return;
    }
    void navigator.permissions?.query({ name: "geolocation" }).then((p) => {
      if (p.state !== "granted") return;
      again.current = true;
      setTracking(true);
    }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!tracking || !shown) return;
    if (!navigator.geolocation) {
      setTracking(false);
      setToast({ text: "This browser can't say where you are." });
      return;
    }
    let first = true;
    const id = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const p = { lat: coords.latitude, lng: coords.longitude };
        setMe(p);
        hereIs({ lat: p.lat, lon: p.lng });
        if (first && !again.current && !wanted.current) void world.current?.goTo({ ...p, zoom: 15.6 });
        if (first && !again.current) setToast({ text: "The blue dot is you. Only the town is kept, for the Desk's weather." });
        first = false;
      },
      (e) => {
        // Between buildings a reading is often late: the last one stands until the next.
        if (!first && e.code !== 1) return;
        setTracking(false);
        if (wanted.current) setWay(null);
        wanted.current = null;
        setToast({ text: e.code === 1 ? "Your browser isn't allowed to share your location with the Desk. You can change that in its settings for this site." : "Your location didn't come through. Try again in a moment." });
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 20_000 },
    );
    return () => {
      navigator.geolocation.clearWatch(id);
      setMe(null);
    };
  }, [tracking, shown]);
  useEffect(() => w?.setMe(me), [w, me]);
  const by = me && places.find((p) => !p.trip && p.id !== HOME_ID && kmBetween(me, p) < HERE_KM && !p.been.includes(today));

  /* ── doing things ── */
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.undo ? 8000 : 5000);
    return () => window.clearTimeout(t);
  }, [toast]);
  /** Changes one item, with its Undo. */
  const change = useCallback((key: string, v: Record<string, unknown> | null, say?: string) => {
    const was = itemNow(key);
    put(key, v);
    if (say) setToast({ text: say, undo: () => put(key, was) });
  }, []);
  const save = useCallback((p: Place, say?: string) => change(`place:${p.id}`, placeValue(p), say), [change]);
  const setting = (k: string, v: unknown) => put(UI, { ...(itemNow(UI) ?? {}), [k]: v });
  const face = home?.own && facing(home.own);
  const goTo = useCallback((p: { lat: number; lng: number }, near = false) => void world.current?.fly(p, { near, ...(near && face !== undefined && { bearing: face }) }), [face]);
  const clearWay = useCallback(() => {
    wanted.current = null;
    setWay(null);
    world.current?.stop();
    world.current?.route(null);
  }, []);
  const questAt = useRef<(key: string) => { lat: number; lng: number } | undefined>(() => undefined);
  questAt.current = (key) => quests.find((q) => q.key === key)?.guess?.place;
  const show = useCallback(
    (x: Picked | null, fly = true) => {
      setOpen(x);
      setSearched(null);
      setFolded(false);
      clearWay();
      if (panel.current) panel.current.scrollTop = 0;
      if (!x || !fly) return;
      const at = x.type === "spot" ? x : x.type === "quest" ? questAt.current(x.id) : x.type === "place" ? places.find((p) => p.id === x.id) : x.type === "memory" ? memories.find((m) => m.id === x.id) : pins.find((p) => p.trip.id === x.id)?.place;
      if (at) window.setTimeout(() => (x.type === "trip" ? void world.current?.goTo({ lat: at.lat, lng: at.lng, zoom: 11.5 }) : goTo(at, x.type === "place" && x.id === HOME_ID)), 60);
    },
    [places, memories, pins, clearWay, goTo],
  );
  picked.current = (id) => {
    if (id === "tap" || step || album) return;
    if (id.startsWith("m:")) return show({ type: "memory", id: id.slice(2) });
    const p = places.find((x) => x.id === id);
    show(p?.trip ? { type: "trip", id: p.trip } : { type: "place", id });
  };
  tapped.current = (p) => {
    // While he is being asked, a tap on a lit place is his answer.
    if (step) return void (p.name && role && chart({ name: p.name, lat: p.lat, lng: p.lng }));
    if (album) return;
    // A second tap on bare ground closes what is open.
    if (!p.name && open) return show(null);
    show({ type: "spot", lat: p.lat, lng: p.lng, name: p.name ?? "This spot", ...(p.kind && { line: p.kind }) }, false);
  };
  const add = (x: { name: string; lat: number; lng: number }, c: Cat = "other", more: Partial<Place> = {}) => {
    const p: Place = { id: more.id ?? newId(), n: x.name, lat: x.lat, lng: x.lng, c, t: "", been: [], a: [], q: [], ...more };
    save(p, `${p.n} is on your map`);
    world.current?.built(p);
    setOpen(p.trip ? { type: "trip", id: p.trip } : { type: "place", id: p.id });
    setSearched(null);
    return p;
  };
  const visit = (p: Place, day = today) => {
    if (p.been.includes(day)) return;
    const first = !p.been.length;
    save({ ...p, been: [...p.been, day].sort() }, first ? `${p.n} is charted` : `Checked in at ${p.n}`);
    world.current?.built(p);
  };
  const look = async (words: string, more: Pick<Searched, "quest" | "trip"> = {}) => {
    const q = words.trim();
    if (!q) return;
    setSearched({ list: null, words: q, ...more });
    setFolded(false);
    const v = world.current?.view();
    const got = await find(q, more.trip || !v ? undefined : v);
    setSearched((s) => (s?.words === q ? { ...s, list: got ?? false } : s));
  };
  const choose = (f: Found) => {
    const s = searched;
    setTyped("");
    if (s?.quest) {
      add(f, "other", { q: [s.quest.key], ...(s.quest.where && { a: [s.quest.where] }) });
      void world.current?.fly(f);
    } else if (s?.trip) {
      add({ ...f, name: s.trip.n }, "travel", { trip: s.trip.id });
      void world.current?.goTo({ lat: f.lat, lng: f.lng, zoom: Math.min(f.zoom, 11.5) });
    } else {
      setSearched(null);
      setOpen({ type: "spot", lat: f.lat, lng: f.lng, name: f.name, line: f.line });
      void world.current?.goTo({ lat: f.lat, lng: f.lng, zoom: f.zoom });
    }
  };
  const keepGuess = (q: Quest) => {
    const p = q.guess?.place;
    if (!p) return;
    save({ ...p, q: [...p.q.filter((k) => k !== q.key), q.key], a: q.where && !p.a.includes(q.where) ? [...p.a, q.where] : p.a }, `${q.n}: at ${p.n}`);
  };
  const dropGuess = (q: Quest) => {
    if (!q.guess) return;
    const list = [...no, `${q.key}|${q.guess.place.id}`].slice(-200), was = itemNow(UI);
    setting("no", list);
    setToast({ text: "Not there, then", undo: () => put(UI, was) });
  };
  /** Done: the to-do is ticked, and going there counts as a visit. One Undo takes both back. */
  const tick = (q: Quest) => {
    const at = q.guess?.sure ? places.find((p) => p.id === q.guess!.place.id) : undefined, went = at && at.id !== HOME_ID && !at.been.includes(today) ? at : null, was = itemNow(UI);
    if (q.todo) finishTodo(q.todo);
    else setting("no", [...no, `done|${q.key}|${q.d}`].slice(-200));
    if (went) {
      put(`place:${went.id}`, placeValue({ ...went, been: [...went.been, today].sort() }));
      world.current?.built(went);
    }
    setToast({ text: went ? `Done, and ${went.n} is charted` : "Done", undo: () => {
      if (q.todo) undoTodo();
      else put(UI, was);
      if (went) put(`place:${went.id}`, placeValue(went));
    } });
    if (open?.type === "quest") show(null, false);
  };
  /** A finished quest, kept: it becomes a moment at its place, open for his words and photos. */
  const story = (q: Quest) => {
    const p = q.guess?.place;
    if (!p) return;
    tick(q);
    saveMemory({ id: newId(), n: q.n.slice(0, 90), t: "", d: q.d && q.d < today ? q.d : today, lat: p.lat, lng: p.lng, p: p.id, at: p.n, c: p.c, ph: [], ...(q.a !== undefined && { a: q.a }) }, "Done, and kept in your journal");
  };
  const stayIn = (q: Quest) => {
    const was = itemNow(UI);
    setting("no", [...no, `in|${q.key}`].slice(-200));
    setToast({ text: "It stays on Home", undo: () => put(UI, was) });
  };
  /** Puts photos away, each with the moment of its own day and place, or a new one. */
  const pin = async (files: File[], to: { moment?: Memory; trip?: string; at: { lat: number; lng: number; d: string }; name?: string }) => {
    if (busy) return;
    setBusy(true);
    const taken = to.moment ? [] : await Promise.all(files.map(async (f) => readTaken(await f.slice(0, 262_144).arrayBuffer())));
    const ids: Array<string | null> = [];
    for (const f of files.slice(0, 60)) ids.push(await sendPhoto(f));
    const sent = ids.filter((x) => x !== null).length;
    const piles = to.moment ? [{ moment: to.moment, d: to.moment.d, lat: 0, lng: 0, photos: files.map((_, i) => i) }] : pilesOf(taken, to.trip ? memories.filter((m) => kmBetween(m, to.at) < 90) : memories, to.at);
    let last = "";
    for (const x of piles) {
      const ph = x.photos.flatMap((i) => (ids[i] ? [ids[i]!] : []));
      if (!ph.length) continue;
      const now = x.moment && memoriesOf({ x: { v: itemNow(`memory:${x.moment.id}`), at: 0 } } as never)[0];
      const had = x.moment ? { ...x.moment, ...(now ? { ph: now.ph } : {}) } : null;
      const m: Memory = had ? { ...had, ph: [...had.ph, ...ph] } : { id: newId(), n: `${to.name ?? "Photos"}, ${shortDate(x.d)}`, t: "", d: x.d, lat: x.lat, lng: x.lng, ph, ...("a" in x && x.a !== undefined && { a: x.a }), ...(to.trip && { trip: to.trip }) };
      put(`memory:${m.id}`, memoryValue(m));
      last = m.id;
    }
    setBusy(false);
    setToast({ text: !sent ? "Those photos didn't go through. Try again in a moment." : sent < files.length ? `${sent} of ${files.length} photos are in. The rest didn't go through.` : sent === 1 ? "Your photo is in" : `${sent} photos are in` });
    if (last && !to.moment && !to.trip && piles.length === 1) show({ type: "memory", id: last });
  };
  const routeTo = async (to: { lat: number; lng: number; name: string; color?: string }) => {
    if (!me && away) {
      // Home is a flight away: the drive starts where he is, once the browser says where that is.
      clearWay();
      setWay({ to, from: "where you are", color: to.color ?? HOME_COLOR, got: "wait" });
      wanted.current = to;
      return track(true);
    }
    const a = me ?? home;
    if (!a) return setToast({ text: "Set your home first, or turn on Where am I, so there's somewhere to start from." });
    await lay({ to, from: me ? "where you are" : "home", color: to.color ?? HOME_COLOR, got: "wait" }, [a, to]);
  };
  const setOff = useRef(routeTo);
  setOff.current = routeTo;
  useEffect(() => {
    if (me && wanted.current) void setOff.current(wanted.current);
  }, [me]);
  /** Through today's stops and back to where he started. */
  const goRound = async () => {
    const a = me ?? home;
    if (a && round.length > 1) await lay({ to: { ...a, name: "Today's round" }, from: me ? "where you are" : "home", color: HOME_COLOR, got: "wait", round }, [a, ...round.map((s) => s.place), a]);
  };
  const lay = async (next: Way, through: Array<{ lat: number; lng: number }>) => {
    const a = through[0]!, to = through.at(-1)!;
    clearWay();
    setWay(next);
    wayNow.current = next;
    const legs = await Promise.all(through.slice(1).map((p, i) => drive(point(through[i]!), point(p)).catch(() => null)));
    const got = legs.length === 1 ? legs[0]! : joined(legs);
    // Something else was opened while it was being worked out.
    if (wayNow.current !== next) return;
    setWay({ ...next, got });
    if (!world.current) return;
    if (got?.path) {
      world.current.route(got.path, next.color);
      // the way is drawn at once; what traffic adds follows when it is known
      const times = await import("./engine/delay.js").then((d) => d.slowed(got.path!)).catch(() => null);
      if (times !== null) setWay((cur) => (cur?.got === got ? { ...cur, got: { ...got, times } } : cur));
    } else if (got?.far) world.current.route((await import("./engine/world.js")).arc(point(a), point(to)), next.color, true);
  };
  const flyTo = (p: Place, name: string) => {
    if (!home) return undefined;
    return () => {
      clearWay();
      setFlying(name);
      if (phone) setFolded(true);
      world.current?.flight(home, p);
    };
  };
  const dive = () => {
    if (!home) return;
    const [lng, lat] = home.own?.at ?? point(home);
    clearWay();
    setLeaving(true);
    void world.current?.fly({ lng, lat }, { dive: true, ms: 2200, ...(face !== undefined && { bearing: face }) });
    window.setTimeout(() => navigateTo("/haven"), world.current && !calmNow() ? 2100 : 0);
  };
  useEffect(() => {
    if (shown) setLeaving(false);
  }, [shown]);

  const goView = useCallback((id: string) => {
    setView(id as View);
    setOpen(null);
    setSearched(null);
    setFolded(false);
    clearWay();
  }, [clearWay]);
  const waiting = quests.filter((q) => q.kind === "charter" && q.d === today).length;
  const phone = useRoomViews("frontier", VIEWS.map((v) => ({ ...v, icon: ICONS[v.id], ...(v.id === "quests" && waiting > 0 && { mark: waiting }) })), view, goView);
  useEffect(() => {
    if (!phone && view === "map") setView("places");
  }, [phone, view]);

  // A route he sent to this phone opens on its own card (api/_frontier/phone.ts).
  const go = useRef(false);
  useEffect(() => {
    const m = shown && feed.ready && gl !== "wait" ? /[?&]go=(place|memory)\.([\w-]{1,48})$/.exec(window.location.search) : null;
    if (!m || (go.current && open)) return;
    const [, type, id] = m as unknown as [string, "place" | "memory", string];
    if (!(type === "place" ? places : memories).some((x) => x.id === id)) return;
    go.current = true;
    window.history.replaceState(window.history.state, "", "/frontier");
    const q = quests.find((x) => x.guess?.sure && x.guess.place.id === (type === "place" ? id : `m:${id}`));
    show(q ? { type: "quest", id: q.key } : { type, id }, !!w);
  });

  // Escape steps back, one thing at a time.
  useEffect(() => {
    if (!shown) return;
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (step) return stepTo(null);
      if (album) return setAlbum(false);
      if (keyOpen) return setKeyOpen(false);
      if (ride !== null) return world.current?.stop();
      if (way) return clearWay();
      if (searched) return setSearched(null);
      if (open) show(null);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [shown, ride, way, searched, open, show, clearWay, step, album, keyOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const here = open?.type === "place" ? places.find((p) => p.id === open.id) : undefined;
  const memory = open?.type === "memory" ? memories.find((m) => m.id === open.id) : undefined;
  const quest = open?.type === "quest" ? quests.find((q) => q.key === open.id) : undefined;
  const inTrip = memory && pins.find((p) => storyOf(p.trip, p.place, [memory]).length > 0);
  const openQuest = (q: Quest) => show({ type: "quest", id: q.key });
  const openPlace = (id: string) => {
    const m = momentIn(id);
    show(m ? { type: "memory", id: m } : { type: "place", id });
  };
  const trip = open?.type === "trip" ? pins.find((p) => p.trip.id === open.id) : undefined;
  useScreenContext(
    shown
      ? {
          room: "frontier",
          tab: VIEWS.find((v) => v.id === view)!.label,
          fields: { places: places.length, trips: trips.length },
          private: { ...(here && { "open place": here.n }), ...(memory && { "open memory": memory.n }), ...(trip && { "open trip": trip.trip.n }), ...(quests.length > 0 && { quests: quests.slice(0, 12).map((q) => `${q.n}${q.d ? ` (${q.d})` : ""}${q.guess ? ` at ${q.guess.place.n}` : ""}`) }) },
        }
      : null,
  );

  const near = typed.trim().length > 1 ? typed.trim().toLowerCase() : "";
  const mine = near && !hide ? places.filter((p) => p.n.toLowerCase().includes(near)).slice(0, 5) : [];
  const around = near && w ? w.search(near) : [];
  const saveMemory = (m: Memory, say = "Memory kept") => {
    change(`memory:${m.id}`, memoryValue(m), say);
    setOpen({ type: "memory", id: m.id });
  };
  /** What he wrote down, where he said, or at the point it was started from. */
  const told = (m: Told, at: { lat: number; lng: number }, more: Partial<Memory> = {}) => saveMemory({ ph: [], ...more, n: m.n, t: m.t, d: m.d, id: newId(), lat: m.lat ?? at.lat, lng: m.lng ?? at.lng, ...(m.at && { at: m.at }) });
  const drop = (p: Place) => change(`place:${p.id}`, null, `${p.n} is off your map`);
  const wayProps = { way, ride, onRide: () => world.current?.ride(), onStop: () => world.current?.stop(), onClear: clearWay };
  const words = searched ? (
    <Results s={searched} onBack={() => setSearched(null)} onPick={choose} onAgain={(q) => void look(q, { ...(searched.quest && { quest: searched.quest }), ...(searched.trip && { trip: searched.trip }) })} />
  ) : quest ? (
    <QuestCard
      key={quest.key} q={quest} quests={quests} today={today} {...wayProps} onBack={() => show(null)} onRoute={() => { const p = quest.guess!.place; void routeTo({ ...p, name: p.n, color: colorOf(p) }); }}
      onPlace={openPlace} onOpen={openQuest} onDone={() => tick(quest)} onStory={() => story(quest)} onKeep={() => keepGuess(quest)} onDrop={() => dropGuess(quest)} onFind={() => void look(quest.where ?? quest.n, { quest })} onRole={(r) => stepTo(r)}
    />
  ) : here ? (
    <PlaceCard
      key={here.id} place={here} today={today} quests={quests.filter((q) => q.guess?.place.id === here.id && q.kind !== "rumour")} memories={memories.filter((m) => m.p === here.id)} {...wayProps}
      onBack={() => show(null)} onSave={save} onVisit={(d) => visit(here, d)} onRoute={() => void routeTo({ ...here, name: here.n, color: colorOf(here) })} onDive={dive} onQuest={openQuest}
      onRemove={() => {
        drop(here);
        show(null);
      }}
      onMemory={(m) => told(m, here, { p: here.id, c: here.c })} onOpenMemory={(id) => show({ type: "memory", id })}
    />
  ) : memory ? (
    <MemoryCard
      key={memory.id} memory={memory} more={memories.filter((m) => m.id !== memory.id && kmBetween(m, memory) < 0.15)} onOpenMemory={(id) => show({ type: "memory", id })} today={today} busy={busy} {...(inTrip && { trip: inTrip })} {...(places.find((p) => p.id === memory.p) && { place: places.find((p) => p.id === memory.p)! })}
      act={isAhead(memory, today) && <GoThere to={memory} name={memory.n} go={`memory.${memory.id}`} />}
      onBack={() => show(null)} onSave={(m) => saveMemory(m, "Saved")} onPhotos={(f) => void pin(f, { moment: memory, at: memory })} onOpenTrip={(id) => show({ type: "trip", id })} onOpenPlace={openPlace}
      onDrop={(id) => {
        put(`memory:${memory.id}`, memoryValue({ ...memory, ph: memory.ph.filter((x) => x !== id) }));
        dropPhoto(id);
      }}
      onPlace={() => {
        const p = add({ name: memory.at ?? memory.n, lat: memory.lat, lng: memory.lng }, memory.c ?? "other", { been: memory.d <= today ? [memory.d] : [] });
        put(`memory:${memory.id}`, memoryValue({ ...memory, p: p.id }));
      }}
      onRemove={() => {
        change(`memory:${memory.id}`, null, "It's off your map");
        show(null);
      }}
    />
  ) : trip ? (
    <TripCard
      key={trip.trip.id} pin={trip} today={today} places={places} quests={quests} memories={memories} busy={busy} {...(trip.place && home && { onFly: flyTo(trip.place, trip.place.n)! })} onBack={() => show(null)} onFind={(q) => void look(q, { trip: trip.trip })} onSee={() => trip.place && goTo(trip.place)}
      onOpen={openPlace} onHome={() => navigateTo("/home/trips")} onMoment={(id) => show({ type: "memory", id })} onTell={(m) => trip.place && told(m, trip.place, { trip: trip.trip.id })}
      onPhotos={(f) => trip.place && void pin(f, { trip: trip.trip.id, name: trip.place.n, at: { lat: trip.place.lat, lng: trip.place.lng, d: trip.trip.from ?? today } })}
    />
  ) : open?.type === "spot" ? (
    <SpotCard key={`${open.lat},${open.lng}`} spot={open} today={today} home={home} {...wayProps} onBack={() => show(null)} onAdd={(name, c) => add({ ...open, name }, c)} onHome={() => add({ ...open, name: "Home" }, "other", { id: HOME_ID })} onRoute={() => void routeTo(open)} onMemory={(m) => told(m, open)} locked={feed.signedOut} />
  ) : feed.signedOut ? (
    <div className="fr-words">
      <h2>Your part of the map is locked</h2>
      <p>The world is open to look around. Sign in to see your places, quests, trips and memories in it.</p>
      {asking ? <DeskSignIn compact onDone={() => setAsking(false)} onCancel={() => setAsking(false)} /> : <button type="button" className="fr-b fr-main" onClick={() => setAsking(true)}>Sign in</button>}
    </div>
  ) : hide ? (
    <div className="fr-words"><p>Your places are hidden while Hide is on.</p></div>
  ) : view === "quests" ? (
    <QuestsPanel round={round} onRound={() => void goRound()} {...wayProps} quests={quests} today={today} home={feed.todos.length - quests.filter((q) => q.todo).length} onOpen={openQuest} onPlace={openPlace} onKeep={keepGuess} onDrop={dropGuess} onTick={tick} onFind={(q) => void look(q.where ?? q.n, { quest: q })} onRole={(r) => stepTo(r)} onIn={stayIn} />
  ) : view === "journal" ? (
    <JournalPanel pins={pins} memories={memories} today={today} onTrip={(id) => show({ type: "trip", id })} onMoment={(id) => show({ type: "memory", id })} onFind={(t) => void look(t.way?.[1] ?? t.n, { trip: t })} onHome={() => navigateTo("/home/trips")} onAlbum={openAlbum} onPhotos={(f) => void pin(f, { at: { ...(me ?? home ?? { lat: there?.lat ?? 0, lng: there?.lng ?? 0 }), d: today } })} />
  ) : (
    <PlacesPanel left={left.length} onSurvey={() => stepTo(ui?.surveyed ? (left[0] ?? "end") : "start")} places={places} ready={feed.ready} today={today} me={me ?? home} onOpen={openPlace} />
  );
  // On a phone the map is the page: nothing covers it until something is open.
  const bare = (phone && view === "map" && !open && !searched && !feed.signedOut) || !!step || album;

  return (
    <div className="wv-page rm rm-frontier fr-page" data-room="frontier">
      <div className="fr-hall" ref={hall} data-gl={gl} data-folded={folded || undefined} data-leaving={leaving || undefined} data-riding={ride !== null || undefined} data-survey={step ? (role ?? "words") : album ? "album" : undefined}>
        <h1 className="fr-title">Frontier</h1>
        <div className="fr-stars" ref={sky} style={{ backgroundImage: STARS }} />
        <div className="fr-map" ref={stage} />
        {gl === "none" && <p className="fr-none">The map can't be drawn in this browser right now. Your places, quests and trips still work.</p>}
        <div className="fr-find" ref={top}>
          <form
            role="search"
            onSubmit={(e) => {
              e.preventDefault();
              (document.activeElement as HTMLElement | null)?.blur?.();
              void look(typed);
            }}
          >
            <input type="search" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search anywhere in the world" aria-label="Search anywhere in the world" enterKeyHint="search" autoComplete="off" spellCheck={false} />
          </form>
          {near && !searched && (
            <ul className="fr-hits">
              {mine.map((p) => (
                <li key={p.id}><button type="button" onClick={() => (setTyped(""), show({ type: "place", id: p.id }))}><b>{p.n}</b><small>{p.id === HOME_ID ? "Home" : "One of your places"}</small></button></li>
              ))}
              {around.slice(0, 5 - Math.min(3, mine.length)).map((f) => (
                <li key={`${f.name}${f.lat}`}><button type="button" onClick={() => (setTyped(""), show({ type: "spot", lat: f.lat, lng: f.lng, name: f.name, line: f.kind }))}><b>{f.name}</b><small>{f.kind}, around here</small></button></li>
              ))}
              <li><button type="button" className="fr-all" onClick={() => void look(typed)}>Search the whole world for “{typed.trim()}”</button></li>
            </ul>
          )}
        </div>
        {!bare && (
          <aside className="fr-panel" ref={panel} aria-label={VIEWS.find((v) => v.id === view)!.label}>
            {phone ? (
              <button type="button" className="fr-grip" aria-label={folded ? "Open the panel" : "Fold the panel away"} aria-expanded={!folded} onClick={() => setFolded(!folded)} />
            ) : (
              <nav className="fr-tabs" aria-label="Your part of the map">
                {VIEWS.slice(1).map((v) => (
                  <button key={v.id} type="button" aria-pressed={view === v.id} onClick={() => goView(v.id)}>
                    {v.label}
                    {v.id === "quests" && waiting > 0 && <i>{waiting}</i>}
                  </button>
                ))}
              </nav>
            )}
            <div className="fr-in" key={searched ? "find" : open ? `${open.type}${"id" in open ? open.id : open.lat}` : view}>{words}</div>
          </aside>
        )}
        <SkyChip weather={weather} hour={hour ?? localHour} real={hour === null} close={(there?.zoom ?? 0) >= 11 && !step && !album} day={lit} onHour={setHour} />
        <div className="fr-tools" ref={tools} role="group" aria-label="The map">
          <button type="button" title="The whole world" aria-label="The whole world" onClick={() => (clearWay(), void world.current?.world())}>{ICONS.world}</button>
          <button type="button" title="Home" aria-label="Home" disabled={!home || hide} onClick={() => home && goTo(home, true)}>{ICONS.home}</button>
          <button type="button" title={tracking ? "Stop showing where I am" : "Where am I"} aria-label="Where am I" aria-pressed={tracking} onClick={() => track(!tracking)}>{ICONS.me}</button>
          <button type="button" title={flat ? "Tilt the city" : "Look straight down"} aria-label={flat ? "Tilt the city" : "Look straight down"} aria-pressed={flat} onClick={() => setFlat(world.current?.tilt() ?? false)}>{ICONS.flat}</button>
          <button type="button" title="What the map shows" aria-label="What the map shows" aria-expanded={keyOpen} aria-pressed={keyOpen || !!lens} onClick={() => setKeyOpen(!keyOpen)}>{ICONS.key}</button>
          <button type="button" className="fr-zoom" title="Closer" aria-label="Closer" onClick={() => world.current?.zoom(1)}>+</button>
          <button type="button" className="fr-zoom" title="Further" aria-label="Further" onClick={() => world.current?.zoom(-1)}>−</button>
        </div>
        {keyOpen && !step && !album && <KeyPanel lens={lens} traffic={traffic} fog={fog} onLens={(id) => {
          setLens(id);
          const v = world.current?.view();
          if (id && v && v.zoom < 14) void world.current?.goTo({ ...(v.zoom < 9 && home ? home : v), zoom: 14.4 });
        }} onFog={() => (setting("fog", fog ? 0 : 1), setToast({ text: fog ? "The fog is lifted from everywhere" : "The fog is back. It clears around places you've been" }))} />}
        {step && home && <Survey role={step} near={lamps && lamps.role === role ? lamps.list : []} looking={!lamps?.done && gl === "on"} places={places} passed={passed} home={home} onRole={stepTo} onPick={chart} onDrop={unchart} onNext={() => onward()} onSkip={() => role && (setting("passed", [...passed.filter((x) => x !== role), role]), onward(role))} onLater={() => stepTo(null)} onDone={() => (stepTo(null), home && goTo(home))} />}
        {album && !step && zone !== undefined && <Album known={{ places, memories, trips, zone }} today={today} near={named} onAt={setStay} onClose={() => (setAlbum(false), goView("journal"))} />}
        {bare && !step && !album && !hide && !toast && !by && ride === null && <NextUp quests={quests} pins={pins} today={today} onQuests={() => goView("quests")} onQuest={(q) => (setView("quests"), openQuest(q))} onTrip={(id) => (setView("journal"), show({ type: "trip", id }))} />}
        {ride !== null && (
          <div className="fr-ride" role="status">
            <span>To {way?.to.name ?? flying}</span>
            <i style={{ "--at": ride } as React.CSSProperties} />
            <button type="button" className="fr-b" onClick={() => world.current?.stop()}>Stop</button>
          </div>
        )}
        {by && !toast && ride === null && (
          <div className="fr-toast" role="status">
            <span>You're at {by.n}</span>
            <button type="button" onClick={() => visit(by)}>Check in</button>
          </div>
        )}
        {toast && (
          <div className="fr-toast" role="status">
            <span>{toast.text}</span>
            {toast.undo && <button type="button" onClick={() => (toast.undo!(), setToast(null))}>Undo</button>}
          </div>
        )}
        <p className="fr-credit">
          <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>
          {weather && <> Weather by <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">Open-Meteo</a></>}
          {traffic && <> Live traffic <a href="https://www.tomtom.com/" target="_blank" rel="noreferrer">©TomTom</a></>}
        </p>
      </div>
    </div>
  );
}
