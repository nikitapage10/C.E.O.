import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { homeDay, loadPackages } from "./packages.ts";
import { PACKAGE_ROOM } from "./packageRoomId.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { startHome, useHome, type Vendor, type VendorState } from "@ceo/desk/homeDevices.ts";
import { loadCounts, loadKitchen, tickItem, type KitchenItem } from "@ceo/desk/haven.ts";
import { openTodos, useTodos } from "@ceo/desk/todos/todos.ts";
import { climateOf, litRooms, loadPlan, PLAN_NOTE, savePlan, summaryOf, tabOf, type PlanLoad, type SheetTab, type Spot } from "./data.ts";
import { DoorDashTab, KitchenTab, PageWait, RoomTab, TAB_NAME } from "./panels.tsx";
import { doordashMoved, kitchenModeOf } from "./orderIn.ts";
import { HavenLists } from "./HavenLists.tsx";
import { LightsPanel, LightsWaiting, rememberCount, type Look } from "./LightsPanel.tsx";
import { BACK_MS, putBack, afterScene, afterSet, held as heldLights, HOLD_MS, holdScene, LIGHTS_IDLE_MS, LIGHTS_LIVE_MS, loadLights, placeLightAt, placeLights, postLights, shownLights, type Holds, type Light, type LightsLoad } from "./lights.ts";
import { lightKey, type PlanLight } from "../../../api/_haven/planShape.ts";
import { isRun, kindOf } from "./fixtures.ts";
import { ClimatePop } from "./ClimatePop.tsx";
import { lookOf, skyLine, useSky } from "./skyNow.ts";
import { useLiveMap } from "./liveRun.ts";
import { runOnPlan } from "./vacuumPlace.ts";
import { PetlibroPop, VacuumPop, WhiskerPop } from "./DevicePops.tsx";
import { TodosPop } from "./TodosPop.tsx";
import { Plinth, type OnPoint } from "./Plinth.tsx";
import { gaugesOf, type GaugeId, type PopId } from "./plinth.ts";
import { Pictures, type AddPicture } from "./HousePicture.tsx";
import { ViewBar } from "./ViewBar.tsx";
import { moodOf, useClimateQueue } from "./climateQueue.ts";
import type { House } from "./house.ts";
// The page is built on the flow kit's classes (fl-page, fl-stage, fl-eyb), so it loads them itself.
import "@ceo/engine/sigils/flow.css";
import "@fontsource/cormorant-garamond/500.css";
import "@fontsource/cormorant-garamond/500-italic.css";
import { useRoomShown, useSceneReady } from "@ceo/engine/web/roomReady.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { sectionOf } from "@ceo/engine/web/sections.ts";
import { navigateTo, routeOf, usePathname } from "../../../apps/world/src/route.ts";
import { SECTIONS } from "../sections.ts";
import { SheetSigils } from "./SheetSigils.tsx";
import { BAR_H, RoomBar } from "./RoomBar.tsx";
// The page's frame (its margins, the small heading): asked for here, so it is there whichever page he opens first.
import "@ceo/desk/flow/index.ts";
import "./haven.css";
import "./controls.css";
import "./sheetdeck.css";

/**
 * The Haven (#616): home and health on the Desk. Nikita's round-6 pick: the house in 3D, night-lit behind frosted
 * glass, where only the rooms with something going on light up. The lights stand down its left, the house-wide controls
 * down its right (Plinth.tsx), and a line runs from a control to its thing only while it is under the cursor or open. Tap a room and the camera flies in (300 ms), the house blurs behind,
 * and the room's content opens over it (Kitchen, with DoorDash as its other side, Hall, Pets, Gym, or the room's own sheet). Each tab has its own address
 * (/haven/kitchen and on, `../sections.ts`, #871), which the Desk's bar lists under the Haven.
 *
 * Privacy: the floor plan lives in the private store and is read only by a passkey session (/api/haven-plan); signed
 * out the Haven shows counts and states only, with no map. Health, pantry and device details stay behind the passkey.
 * The 3D chunk (three, from the Lattice's own chunk) loads only when there is a plan to draw.
 */

/** The closet (#1348) loads only when opened, so the house keeps its first-load size. */
const ClosetTab = lazy(() => import("./ClosetTab.tsx").then((m) => ({ default: m.ClosetTab })));
/** The Gym (#1379), the same. */
const GymTab = lazy(() => import("./GymTab.tsx").then((m) => ({ default: m.GymTab })));
/** The plants (#1352), the same. */
const PlantsTab = lazy(() => import("./PlantsTab.tsx").then((m) => ({ default: m.PlantsTab })));
/** The cat's machines and the vacuum's floor (#1369), the same. */
const PetsPage = lazy(() => import("./PetsPage.tsx").then((m) => ({ default: m.PetsPage })));
const HallPage = lazy(() => import("./HallPage.tsx").then((m) => ({ default: m.HallPage })));
/** The package room (#1353), the same. */
const PackagesTab = lazy(() => import("./PackagesTab.tsx").then((m) => ({ default: m.PackagesTab })));

/** The Island (#1367), the same. */
const IslandTab = lazy(() => import("./IslandTab.tsx").then((m) => ({ default: m.IslandTab })));

const ACCENT = "240,201,135";

const reduce = () => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const dayWord = (d = new Date()) => `${d.toLocaleDateString("en-US", { weekday: "long" })} ${d.getHours() < 12 ? "morning" : d.getHours() < 17 ? "afternoon" : "evening"}`;
const stateWord: Record<VendorState, string> = { live: "live", down: "down", waiting: "waiting" };

type Open = { tab: SheetTab } | { room: string } | null;

const thePlanOf = (p: PlanLoad) => (p.state === "ready" ? p.plan : null);

function PlanImport({ onSaved }: { onSaved: (p: PlanLoad) => void }) {
  const [text, setText] = useState("");
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const save = async (raw: string) => {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      setNote(PLAN_NOTE["bad-plan"]!);
      return;
    }
    setBusy(true);
    const got = await savePlan(parsed);
    setBusy(false);
    if (got.ok) {
      setText("");
      onSaved({ state: "ready", plan: got.plan });
    } else setNote(PLAN_NOTE[got.error] ?? PLAN_NOTE.failed!);
  };
  return (
    <details className="hv-import">
      <summary>Import your floor plan</summary>
      <p className="hv-note">Paste the plan's JSON, or pick its file. It's kept in the private store and drawn only for your passkey.</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} spellCheck={false} aria-label="Floor plan JSON" placeholder='{ "v": 1, "w": …, "rooms": [ … ] }' />
      <div className="hv-btns">
        <button type="button" className="hv-btn is-pri" disabled={busy || !text.trim()} onClick={() => void save(text)}>
          {busy ? "Saving…" : "Save the plan"}
        </button>
        <label className="hv-btn">
          Pick a file
          <input type="file" accept="application/json,.json" hidden onChange={(e) => void e.target.files?.[0]?.text().then(save)} />
        </label>
      </div>
      {note && (
        <p className="hv-note is-warn" role="status">
          {note}
        </p>
      )}
    </details>
  );
}

export function Haven() {
  const auth = useDeskAuth((s) => s.auth.status);
  const signedIn = auth === "in";
  const home = useHome((s) => s.view);
  const pub = useHome((s) => s.pub);
  const homeLoad = useHome((s) => s.load);
  const todos = useTodos((s) => s.state);
  const [items, setItems] = useState<KitchenItem[] | null>(null);
  // How many packages wait (#1353); null until read. Only the count is kept here, never a code.
  const [parcels, setParcels] = useState<number | null>(null);
  /** How many more the shops say come today. */
  const [parcelsDue, setParcelsDue] = useState(0);
  const [counts, setCounts] = useState<{ kitchen: number; todos: number; gym: { perWeek: number; doneThisWeek: number } | null } | null>(null);
  const [plan, setPlan] = useState<PlanLoad>({ state: "idle" });
  // The open tab is the address's (#871): /haven/kitchen opens the Kitchen, on a reload and back and forward too. A
  // room picked on the house has no address of its own and opens over /haven.
  const pathname = usePathname();
  const section = routeOf(pathname) === "haven" ? sectionOf(SECTIONS, pathname).id : "house";
  const pathTab = section === "house" ? null : (section as SheetTab);
  const [room, setRoom] = useState<string | null>(null);
  const open: Open = useMemo(() => (pathTab ? { tab: pathTab } : room ? { room } : null), [pathTab, room]);
  const setOpen = useCallback((o: Open) => {
    setRoom(o && "room" in o ? o.room : null);
    if (routeOf(window.location.pathname) !== "haven") return;
    // DoorDash's own parameters (a store, a meal-plan slot) stay with it, not with the other tabs or meal prep.
    const q = new URLSearchParams(window.location.search);
    for (const k of ["store", "slot", "week"]) q.delete(k);
    navigateTo((o && "tab" in o ? `/haven/${o.tab}` : "/haven") + (q.size ? `?${q}` : ""));
  }, []);
  // The Kitchen's side (#1206): DoorDash at /haven/kitchen/doordash, meal prep at /haven/kitchen.
  const kitchenMode = kitchenModeOf(pathname);
  const backToKitchen = useCallback(() => {
    const q = new URLSearchParams(window.location.search);
    for (const k of ["store", "slot", "week"]) q.delete(k);
    navigateTo(`/haven/kitchen${q.size ? `?${q}` : ""}`);
  }, []);
  // The old DoorDash tab's address (#1195) lands on the Kitchen's DoorDash side, its store, slot and week kept.
  useEffect(() => {
    const moved = doordashMoved(pathname, window.location.search);
    if (moved) navigateTo(moved, true);
  }, [pathname]);
  const [gl, setGl] = useState<"idle" | "on" | "none">("idle");
  /** The house's first frame is on its way (its shaders are in), so the loader can go without a blank behind it. */
  const [drawn, setDrawn] = useState(false);
  // On a phone (#1045) the controls come first and the house shows between the page's title and the lights,
  // still to the touch; a tap on it ("Explore the house") brings it forward to turn, zoom and tap, with the controls set aside until "Back to the controls".
  const phone = useIsPhone();
  const [explore, setExplore] = useState(false);
  const behind = useRef(false);
  behind.current = phone && !explore;
  /** The clear part of a phone's page, where the house shows; a tap on it is Explore. */
  const windowOn = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!phone) setExplore(false);
  }, [phone]);
  // Sent from the Kitchen chip or Controls (?open=kitchen): the Kitchen opens (#664).
  const houseHost = useRef<HTMLDivElement>(null);
  const labelHost = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  const house = useRef<House | null>(null);
  // The opening fly-up (#1076) plays once per open of the Haven: the first house drawn on this page, and again each time
  // the kept Haven (#759) comes back on screen. A house drawn again (a new plan) or a tab switch within the room starts
  // on the standard view.
  const flown = useRef(false);
  const onScreen = useRoomShown();
  const wasOnScreen = useRef(onScreen);
  useEffect(() => {
    if (onScreen && !wasOnScreen.current) house.current?.rise();
    wasOnScreen.current = onScreen;
  }, [onScreen]);
  const strip = useRef<HTMLElement>(null);
  // The control under the cursor (its card, and what the line lands on), and the cards' small views of the house.
  const pointEl = useRef<HTMLElement | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const onPoint = useCallback<OnPoint>((id, el) => {
    if (id) pointEl.current = el ?? null;
    setPointed(id);
  }, []);
  const pictures = useRef(new Map<string, HTMLCanvasElement>());
  const addPicture = useCallback<AddPicture>((of, el) => {
    pictures.current.set(of, el);
    house.current?.retake(300);
    return () => void (pictures.current.get(of) === el && pictures.current.delete(of));
  }, []);

  useEffect(() => startHome(), []);
  // The old ?open=kitchen spelling becomes the Kitchen's own address, in place.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    if (q.get("open") !== "kitchen" || routeOf(window.location.pathname) !== "haven") return;
    q.delete("open");
    navigateTo(`/haven/kitchen${q.size ? `?${q}` : ""}`, true);
  }, []);
  useEffect(() => {
    if (auth === "checking") return;
    void useTodos.getState().refresh();
    if (signedIn) {
      // A read that fails on a weak signal is tried twice more before the pages say there is no plan.
      void (async () => {
        for (const wait of [0, 1500, 5000]) {
          if (wait) await new Promise((r) => setTimeout(r, wait));
          const p = await loadPlan();
          if (p.state === "out") return useDeskAuth.getState().lost();
          if (p.state !== "failed" || wait === 5000) return setPlan(p);
        }
      })();
    } else setPlan({ state: "idle" });
    const read = () => {
      if (signedIn)
        void loadKitchen().then((l) => {
          if (l.state === "ready") setItems(l.view.items);
          else if (l.state === "out") useDeskAuth.getState().lost();
        });
      else setItems(null);
      if (signedIn) void loadPackages().then((l) => {
        if (l.state !== "ready") return;
        setParcels(l.view.packages.filter((p) => !p.cleared).length);
        setParcelsDue(l.view.onWay.filter((t) => t.stage !== "delivered" && t.due === homeDay(Date.now())).length);
      });
      else setParcels(null);
      // The status view's counts: all there is signed out, and the Gym's sessions (#660) signed in too.
      void loadCounts().then((l) => setCounts(l.state === "ready" && l.view.ready ? { kitchen: l.view.kitchen.open, todos: l.view.todos, gym: l.view.gym ?? null } : null));
    };
    read();
    const t = window.setInterval(read, 120_000);
    return () => window.clearInterval(t);
  }, [auth, signedIn]);

  // The lights (#931): SwitchBot and Govee, passkey only. #1077: read every 20 s while the Lights panel is on screen
  // (and no sheet covers it), every 2 minutes while the tab is visible otherwise, never while it's hidden, and at once
  // when the tab comes back. Govee's lamps are read on the server's shared cache at the same pace (route `live`).
  const [lights, setLights] = useState<LightsLoad>({ state: "idle" });
  const [lightBusy, setLightBusy] = useState<string | null>(null);
  // The lights whose own switch is on the way: each waits for itself, never for the others.
  const [sending, setSending] = useState<ReadonlySet<string>>(new Set());
  const mark = useCallback((id: string, on: boolean) => setSending((cur) => {
    const next = new Set(cur);
    if (on) next.add(id);
    else next.delete(id);
    return next;
  }), []);
  const [lightNote, setLightNote] = useState<string | null>(null);
  // What a switch or a scene was set to, held against reads that still say otherwise (#1022, lights.ts held).
  const holds = useRef<Holds>(new Map());
  const shown = useCallback((l: LightsLoad): LightsLoad => (l.state === "ready" ? { state: "ready", view: heldLights(l.view, holds.current, Date.now()) } : l), []);
  const panelSeen = useRef(false);
  const sheetOpen = useRef(false);
  const lastRead = useRef(0);
  useEffect(() => {
    if (!signedIn) return setLights({ state: "idle" });
    let gone = false;
    const looking = () => panelSeen.current && !sheetOpen.current;
    const read = () => {
      lastRead.current = Date.now();
      void loadLights(fetch, false, looking()).then((l) => !gone && (l.state === "out" ? useDeskAuth.getState().lost() : setLights((cur) => (l.state === "failed" && cur.state === "ready" ? cur : shown(l)))));
    };
    read();
    // A short tick decides: a read once 20 s (panel on screen) or 2 minutes (otherwise) have passed, and none hidden.
    const t = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastRead.current >= (looking() ? LIGHTS_LIVE_MS : LIGHTS_IDLE_MS) - 500) read();
    }, 5_000);
    const back = () => document.visibilityState === "visible" && Date.now() - lastRead.current >= LIGHTS_LIVE_MS && read();
    document.addEventListener("visibilitychange", back);
    return () => {
      gone = true;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", back);
    };
  }, [signedIn, shown]);
  // The lights Nikita uses (#1002): the ones he doesn't (lights.ts HIDDEN_LIGHTS) are left out of the panel and the house.
  const lightView = useMemo(() => (lights.state === "ready" ? { ...lights.view, lights: shownLights(lights.view.lights) } : null), [lights]);
  useEffect(() => {
    if (lightView) rememberCount(lightView);
  }, [lightView]);
  // The vendors' states read again, fresh (#1020): what really happened wins over what was shown at once.
  const refresh = useCallback(() => loadLights(fetch, true).then((l) => l.state === "ready" && setLights(shown(l))), [shown]);
  const setLight = useCallback(async (id: string, on: boolean) => {
    mark(id, true);
    setLightNote(null);
    // The switch shows at once; it goes back if the vendor refuses.
    const flip = (v: boolean | null) => (l: LightsLoad): LightsLoad => (l.state === "ready" ? { state: "ready", view: { ...l.view, lights: l.view.lights.map((x) => (x.id === id ? { ...x, on: v } : x)) } } : l);
    const was = lights.state === "ready" ? (lights.view.lights.find((x) => x.id === id)?.on ?? null) : null;
    const govee = lights.state === "ready" && lights.view.lights.find((x) => x.id === id)?.vendor === "govee";
    setLights(flip(on));
    holds.current.set(id, { on, until: Date.now() + HOLD_MS });
    const r = await postLights({ op: "set", id, on });
    mark(id, false);
    if (!r.ok) {
      holds.current.delete(id);
      setLights(flip(was));
      setLightNote(r.say);
      // A Govee lamp shows what it was set to (#1077): no read straight back, its next read in turn says.
    } else if (!govee) window.setTimeout(() => void refresh(), 3_000);
  }, [lights, refresh, mark]);
  // How the lights stood just before a one-tap scene, kept a while so a slip is one tap to undo (a house scene has its own way back).
  const [before, setBefore] = useState<ReadonlyMap<string, boolean> | null>(null);
  useEffect(() => {
    if (!before) return;
    const t = window.setTimeout(() => setBefore(null), BACK_MS);
    return () => window.clearTimeout(t);
  }, [before]);
  const back = useMemo(() => (before && lightView ? putBack(before, lightView.lights) : []), [before, lightView]);
  // A light he sets himself after the scene stays as he set it.
  const keepAsSet = (id: string) => setBefore((cur) => cur && new Map([...cur].filter(([k]) => k !== id)));
  const undoScene = () => {
    setBefore(null);
    for (const l of back) void setLight(l.id, l.on);
  };
  const runScene = useCallback(async (id: string) => {
    const were = lightView?.scenes.some((s) => s.id === id) ? new Map(lightView.lights.flatMap((l) => (l.on === null ? [] : [[l.id, l.on] as const]))) : null;
    setBefore(null);
    setLightBusy(id);
    setLightNote(null);
    const r = await postLights({ op: "scene", id });
    setLightBusy(null);
    setLightNote(r.say);
    if (!r.ok) return;
    setBefore(were);
    // An off scene shows every switch off at once (#1020) and holds them off (#1022) while the real switches follow:
    // reads that still say on don't turn them back on; one that agrees, or the hold's end, hands back to the reads.
    setLights((cur) => {
      if (cur.state !== "ready") return cur;
      // A house scene (#1351) says what it set each light to; its button turns to its end with the next read.
      if (r.set) return { state: "ready", view: afterSet(cur.view, r.set, holds.current, Date.now()) };
      const name = cur.view.scenes.find((x) => x.id === id)?.name ?? "";
      holdScene(cur.view, name, holds.current, Date.now());
      return { state: "ready", view: afterScene(cur.view, name) };
    });
    if (r.set) void refresh();
    for (const ms of [2_500, 8_000, 20_000, HOLD_MS + 2_000]) window.setTimeout(() => void refresh(), ms);
  }, [refresh, lightView]);
  // A Govee light's colour, white, brightness or mood (#974): Skippy's line back when it didn't take.
  const setLook = useCallback(async (id: string, look: Look) => {
    mark(id, true);
    setLightNote(null);
    // Shown at once (#1077), no read straight back: on, in its new colour or brightness. It goes back if refused.
    const rgb = "rgb" in look ? look.rgb : null;
    const brightness = "brightness" in look ? look.brightness : null;
    const was = lights.state === "ready" ? lights.view.lights.find((x) => x.id === id) : undefined;
    const put = (change: Partial<Light>) => setLights((cur) => (cur.state === "ready" ? { state: "ready", view: { ...cur.view, lights: cur.view.lights.map((x) => (x.id === id ? { ...x, ...change } : x)) } } : cur));
    put({ on: true, ...(rgb && { rgb }), ...(brightness !== null && { brightness }) });
    holds.current.set(id, { on: true, until: Date.now() + HOLD_MS });
    const r = await postLights({ op: "look", id, ...look });
    mark(id, false);
    if (r.ok) return;
    holds.current.delete(id);
    if (was) put({ on: was.on, rgb: was.rgb, brightness: was.brightness });
    setLightNote(r.say);
  }, [lights, mark]);
  // Where the lights stand (#974): the plan's spots, kept here so placing one doesn't rebuild the house.
  const [spots, setSpots] = useState<PlanLight[] | null>(null);
  useEffect(() => setSpots(null), [plan]);
  const theSpots = useMemo(() => spots ?? thePlanOf(plan)?.lights ?? [], [spots, plan]);
  const placedIds = useMemo(() => new Set(thePlanOf(plan) && lightView ? placeLights(thePlanOf(plan)!, lightView.lights, theSpots).placed.map((p) => p.light.id) : []), [plan, lightView, theSpots]);
  // Placing a light: tap it in the panel, then its spot on the house.
  const [placing, setPlacing] = useState<string | null>(null);

  const devices = signedIn ? (home?.devices ?? null) : null;
  // Until the first answer is in, a page says it is asking, never that a machine isn't connected.
  const asking = signedIn && !devices && homeLoad !== "failed" && homeLoad !== "off";
  // The Nest (#637): live from the thermostat's reading once it's connected; waiting before, and always signed out.
  const climate = useMemo(() => climateOf(devices), [devices]);
  const kitchenOpen = signedIn ? (items ? items.filter((i) => !i.done).length : null) : (counts?.kitchen ?? null);
  const openList = useMemo(() => (signedIn ? openTodos(todos, Date.now()) : []), [todos, signedIn]);
  const todoCount = signedIn ? openList.length : (counts?.todos ?? null);
  const thePlan = plan.state === "ready" ? plan.plan : null;
  // A page of its own (Plants, Packages, the Hall…) says what it is still reading, so it never waits behind the loader
  // for the house or for the machines' clouds, which can take seconds.
  // The house itself waits only for its own first frame: the lights and the machines fill in as each maker's cloud answers.
  useSceneReady(auth !== "checking" && (pathTab !== null || (thePlan ? drawn || gl === "none" : signedIn ? plan.state !== "idle" : homeLoad !== "idle")));
  const hasGym = !!counts?.gym;
  const lit = useMemo(() => (thePlan ? litRooms(thePlan, { devices, kitchenOpen, climate, gym: hasGym, now: Date.now() }) : {}), [thePlan, devices, kitchenOpen, climate, hasGym]);
  // The thermostat control (#671): from the plinth's Climate dial or the Nest's marker, passkey only.
  const thermo = signedIn ? (devices?.find((d) => d.kind === "thermostat") ?? null) : null;
  // What is open beside the console (#718): Climate's control, a device's, his to-dos, or the Lists.
  const [pop, setPop] = useState<PopId | "lists" | null>(null);
  const closePop = useCallback(() => setPop(null), []);
  const held = useClimateQueue((s) => s.pending);
  const vendors: Record<Vendor, VendorState> = useMemo(() => (signedIn ? home?.vendors : pub?.vendors) ?? { roborock: "waiting", petlibro: "waiting", whisker: "waiting", nest: "waiting" }, [signedIn, home, pub]);

  /* ── the 3D house, only with a plan ── */
  // Built when it is first looked at, never behind a tab opened by its own address or with the Haven off screen: each
  // page has the machine to itself (keptRooms.ts). Once built it stays, stopped while something covers it.
  const [wanted, setWanted] = useState(false);
  useEffect(() => {
    if (onScreen && !pathTab) setWanted(true);
  }, [onScreen, pathTab]);
  const onPick = useCallback((id: string | null) => {
    // The package room is only on the drawing (#1353): it opens its page.
    if (id === PACKAGE_ROOM) setOpen({ tab: "packages" });
    else if (id) setOpen({ room: id });
  }, [setOpen]);
  // The plant cabinet or the office plants tapped on the house (#1352): the Plants page, on that side.
  const [plantsAt, setPlantsAt] = useState<"cabinet" | "office">("cabinet");
  const onPlants = useCallback((at: "cabinet" | "office") => {
    setPlantsAt(at);
    setOpen({ tab: "plants" });
  }, [setOpen]);
  // The kitchen island (#1367): a tap opens its page.
  const onIsland = useCallback(() => setOpen({ tab: "island" }), [setOpen]);
  useEffect(() => {
    if (!thePlan || !wanted || !houseHost.current || !labelHost.current) return;
    let gone = false;
    const build = (House: typeof import("./house.ts").House) => {
      if (!houseHost.current || !labelHost.current) return;
      try {
        const head = houseHost.current.parentElement?.querySelector(".hv-head");
        // Over the controls on a phone the house fits the clear part of the page between its title and the lights.
        const gap = () => (behind.current && windowOn.current && houseHost.current ? { b: windowOn.current.getBoundingClientRect(), h: houseHost.current.getBoundingClientRect() } : null);
        const clearTop = () => {
          const g = gap();
          return g ? g.b.top - g.h.top - 14 : !behind.current && head && houseHost.current ? head.getBoundingClientRect().bottom - houseHost.current.getBoundingClientRect().top : 0;
        };
        const host = houseHost.current;
        // The panels either side, in the house's own frame (#680): the fit keeps the rooms clear of them.
        const keepClear = () => {
          if (behind.current) return [];
          const h = host.getBoundingClientRect();
          return [".hv-lights", ".hv-console"].flatMap((q) => {
            const b = host.parentElement?.querySelector(q)?.getBoundingClientRect();
            return b?.width ? [{ x: b.left - h.left, y: b.top - h.top, w: b.width, h: b.height }] : [];
          });
        };
        const clearFoot = () => {
          const g = gap();
          return g ? g.h.bottom - g.b.bottom : behind.current ? 0 : barH.current;
        };
        // The line leaves the pointing card's own edge, or the open controls' edge, on the side the house is.
        const pointFrom = (): [number, number] | null => {
          const card = pointEl.current;
          if (!card?.isConnected || behind.current) return null;
          const beside = card.getAttribute("aria-expanded") === "true" ? strip.current?.querySelector(".hv-popAt") : null;
          const b = (beside ?? card).getBoundingClientRect(), h = host.getBoundingClientRect();
          if (!b.width) return null;
          return [(b.left - h.left > h.width / 2 ? b.left : b.right) - h.left, b.top + b.height / 2 - h.top];
        };
        house.current = new House(host, labelHost.current, thePlan, { reduce: reduce(), onPick, onPlants, onIsland, onAway: setAway, clearTop, clearFoot, keepClear, pointFrom, pictures: pictures.current, onSpot: (spot) => spot === "thermostat" && setPop("climate"), intro: !flown.current, onReady: () => setDrawn(true) });
        flown.current = true;
        setGl("on");
      } catch {
        setGl("none");
      }
    };
    void import("./house.ts").then(async ({ House, canDraw3D, finishReady }) => {
      await finishReady();
      if (gone || !houseHost.current || !labelHost.current) return;
      if (!canDraw3D()) return setGl("none");
      build(House);
    });
    return () => {
      gone = true;
      house.current?.dispose();
      house.current = null;
      setAway(false);
    };
  }, [thePlan, wanted, onPick, onPlants, onIsland]);

  // What each room's label and each device's tag say, from the readings.
  useEffect(() => {
    const h = house.current;
    if (!h || !thePlan) return;
    const facts: Record<string, { fact?: string }> = {};
    for (const [id, l] of Object.entries(lit)) facts[id] = { fact: l.why[0] };
    const tags: Partial<Record<Spot, string>> = {};
    for (const d of devices ?? []) {
      const spot = d.kind as Spot;
      if (d.kind === "vacuum") tags[spot] = d.online ? `${d.state}${typeof d.battery === "number" ? ` · ${d.battery}%` : ""}` : "offline";
      else if (d.kind === "litter") tags[spot] = d.online ? d.state : "offline";
      else if (d.kind === "fountain") tags[spot] = typeof d.water === "number" ? `${d.water}%` : d.state;
      else if (d.kind === "dry-feeder" && d.foodLow) tags[spot] = "food low";
    }
    tags.thermostat = climate.state === "live" ? `${climate.inside}°F${climate.target !== null ? ` → ${climate.target}°F` : ""}` : homeLoad === "idle" ? "Climate: reading" : "Climate: waiting";
    if (parcels) facts[PACKAGE_ROOM] = { fact: `${parcels} waiting` };
    else if (parcelsDue) facts[PACKAGE_ROOM] = { fact: `${parcelsDue} due today` };
    h.setLit(parcels ? { ...lit, [PACKAGE_ROOM]: { level: 0.7, needs: false, why: [] } } : lit, facts, tags);
    h.setPackages(parcels ?? 0);
  }, [lit, devices, thePlan, gl, climate, parcels, parcelsDue, homeLoad]);

  // The weather outside and the vacuum's place (#1358), read only while the house itself is on screen: the Hall has its
  // own map of a run, and a page over the house has the machine to itself.
  const watching = signedIn && onScreen && !!thePlan && gl === "on";
  const sky = useSky(watching);
  useEffect(() => {
    if (gl === "on") house.current?.setSky(lookOf(sky));
  }, [gl, sky]);
  const vac = devices?.find((d) => d.kind === "vacuum") ?? null;
  const vacOut = !!vac?.online && ["cleaning", "returning", "paused"].includes(vac.state);
  const live = useLiveMap(vac?.id ?? null, watching && !open && vacOut);
  useEffect(() => {
    const h = house.current;
    if (!h || gl !== "on" || !thePlan) return;
    // Out, and its map not read yet: it stays where it was last seen.
    if (vacOut && (!live || live.kind === "off")) return;
    const run = vacOut && live?.kind === "map" ? runOnPlan(thePlan, live.map) : null;
    h.setVacuum(!vacOut || live?.kind === "idle" ? null : (run ?? "unknown"));
  }, [gl, thePlan, live, vacOut]);

  // The lights on the house (#931, #974, #1020): each placed light drawn and lit as it really is, with no marker over
  // it (the Lights panel switches and moves them). Until the lights are read (or without their keys), the rooms'
  // activity glow stands in.
  useEffect(() => {
    house.current?.setLights(lightView?.lights ?? null, theSpots);
  }, [gl, lightView, theSpots]);
  // A row of spots or a backlight (#1007, fixtures.ts) is a run: two taps, where it starts and where it ends.
  const [runStart, setRunStart] = useState<{ x: number; y: number } | null>(null);
  useEffect(() => setRunStart(null), [placing]);
  const placingName = placing ? (lightView?.lights.find((l) => l.id === placing)?.name ?? null) : null;
  const placingRun = placingName !== null && isRun(kindOf(placingName, theSpots.find((s) => lightKey(s.name) === lightKey(placingName))));
  useEffect(() => {
    const name = placingName;
    house.current?.setPlacing(name, (x, y) => {
      if (!name) return;
      if (placingRun && !runStart) return setRunStart({ x, y });
      setPlacing(null);
      const at = placingRun && runStart ? { ...runStart, x2: x, y2: y } : { x, y };
      void placeLightAt(name, at).then((r) => (r.ok ? (setSpots(r.spots), setLightNote(`${name} is on the map.`)) : setLightNote(r.say)));
    });
  }, [placingName, placingRun, runStart, gl]);
  // On a phone the house takes a tap only while it is forward: placing brings it, and it goes back after.
  useEffect(() => {
    if (phone) setExplore(placing !== null);
  }, [placing, phone]);
  useEffect(() => {
    if (!placing) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPlacing(null);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [placing]);

  // Myshka in the house (#729): a feed (the dry feeder's last meal, or the wet tray opened from here) and the
  // Litter-Robot's cycle, nothing else; the house decides where he walks.
  useEffect(() => {
    const dry = devices?.find((d) => d.kind === "dry-feeder"), wet = devices?.find((d) => d.kind === "wet-feeder"), box = devices?.find((d) => d.kind === "litter");
    const times = [dry?.lastFed, wet?.closesAt].map((v) => (v ? Date.parse(v) : NaN)).filter(Number.isFinite);
    house.current?.setCat({ fedAt: times.length ? Math.max(...times) : null, litterCycling: Boolean(box?.online && /cycl/i.test(box.state)) });
  }, [devices, gl]);

  // Opening a room flies the camera in and lays the house behind the content; closing flies back out.
  const roomId = open && "tab" in open && open.tab === "packages" ? PACKAGE_ROOM : open && "room" in open ? open.room : open && "tab" in open && thePlan ? (thePlan.rooms.find((r) => tabOf(thePlan, r) === open.tab)?.id ?? null) : null;
  useEffect(() => {
    house.current?.focus(roomId);
    house.current?.setBackdrop(open !== null);
  }, [roomId, open, gl]);
  // The sheet opens below the Desk's nav, whatever height the nav wraps to.
  const [top, setTop] = useState(60);
  // The room bar (RoomBar.tsx) runs along the bottom, but on a phone; every page leaves it this much.
  const bar = signedIn && !phone ? BAR_H : 0;
  const barH = useRef(bar);
  barH.current = bar;
  const [navH, setNavH] = useState(60);
  useEffect(() => {
    const m = () => setNavH(Math.round(document.querySelector(".wv-nav")?.getBoundingClientRect().height ?? 60));
    m();
    window.addEventListener("resize", m);
    return () => window.removeEventListener("resize", m);
  }, []);
  useEffect(() => {
    if (!open) return;
    // The house behind the sheet is at the top of the page: bring it into view, then measure the nav there.
    window.scrollTo({ top: 0 });
    setTop(Math.max(0, Math.round(document.querySelector(".wv-nav")?.getBoundingClientRect().bottom ?? 0)));
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(null);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, setOpen]);

  // On a phone the house fits again when it comes forward or goes back behind the controls; Escape sends it back.
  useEffect(() => {
    if (!phone) return;
    house.current?.refit();
    house.current?.touch();
    if (!explore) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setExplore(false);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [explore, phone, gl]);

  /* ── the house-wide controls (#680), and the line from the one under the cursor into the house ── */
  const gauges = useMemo(
    () => gaugesOf({ signedIn, loading: homeLoad === "idle", vendors, devices: pub?.devices ?? [], climate, gym: counts?.gym ?? null }),
    [signedIn, homeLoad, vendors, pub, climate, counts],
  );
  // The one line: the control under the cursor, else the one whose controls are open. None on a phone.
  const target = pointed ?? (pop && pop !== "lists" && pop !== "todos" ? pop : null);
  useEffect(() => {
    if (!target) return house.current?.setPointer(null);
    if (!pointed) pointEl.current = strip.current?.querySelector<HTMLElement>(`[data-gauge="${target}"]`) ?? null;
    if (target.startsWith("light:")) {
      const l = lightView?.lights.find((x) => `light:${x.id}` === target);
      const rgb = l?.on && l.rgb ? [1, 3, 5].map((i) => parseInt(l.rgb!.slice(i, i + 2), 16)).join(",") : undefined;
      return house.current?.setPointer({ id: target as `light:${string}`, tone: l?.on ? "on" : "wait", level: 0.4, ...(rgb && { rgb }) });
    }
    const g = gauges.find((x) => x.id === target);
    if (!g) return house.current?.setPointer(null);
    // The climate's line runs ember-orange while it heats and ice-blue while it cools (#718).
    const mood = moodOf(thermo, held && thermo && held.device === thermo.id ? held.f : null);
    const hot = g.id === "climate" && (mood === "heat" || mood === "cool");
    const busy = hot || (g.id === "roborock" && devices?.some((d) => d.kind === "vacuum" && /clean/i.test(d.state)));
    house.current?.setPointer({ id: g.id, tone: g.tone, level: busy ? 0.9 : 0.4, ...(hot && { rgb: mood === "heat" ? "255,140,64" : "110,180,255" }) });
  }, [target, pointed, gauges, lightView, devices, gl, thermo, held]);
  // The panels' sizes change with their readings and the page's width: fit the house between them again.
  const hasLights = !!lightView;
  useEffect(() => {
    const ro = new ResizeObserver(() => house.current?.refit());
    for (const q of [".hv-lights", ".hv-console", ".hv-head"]) {
      const el = strip.current?.parentElement?.querySelector(q);
      if (el) ro.observe(el);
    }
    return () => ro.disconnect();
  }, [gl, hasLights]);
  const togglePop = useCallback((id: PopId | "lists") => setPop((v) => (v === id ? null : id)), []);
  const canPop = useCallback((id: GaugeId) => (id === "climate" ? !!thermo : signedIn && (id === "roborock" || id === "petlibro" || id === "whisker")), [thermo, signedIn]);
  const gymId = useMemo(() => thePlan?.rooms.find((r) => r.tab === "gym")?.id ?? null, [thePlan]);
  // The Lists close on Escape like the other things that open beside the console.
  useEffect(() => {
    if (pop !== "lists") return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setPop(null);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [pop]);

  const tick = (item: KitchenItem) => {
    const done = !item.done;
    setItems((cur) => cur?.map((i) => (i.id === item.id ? { ...i, done } : i)) ?? cur);
    void tickItem(item.id, done).then((r) => !r.ok && loadKitchen().then((l) => l.state === "ready" && setItems(l.view.items)));
  };
  // Remove with Undo (#673): the Kitchen tab hides the item at once and keeps Undo; these keep the list in step.
  const drop = (item: KitchenItem) => setItems((cur) => cur?.filter((i) => i.id !== item.id) ?? cur);
  const reread = () => void loadKitchen().then((l) => l.state === "ready" && setItems(l.view.items));

  // Until the machines are read, the line says that, not that all is quiet.
  const summary = thePlan ? (homeLoad === "idle" ? "Checking on the house…" : summaryOf(lit, thePlan)) : signedIn ? "The house, the pets and the kitchen, from what's connected." : "Counts and states only. Sign in to see the house.";
  const openRoom = open && "room" in open ? thePlan?.rooms.find((r) => r.id === open.room) : undefined;
  const openTab: SheetTab | null = open && "tab" in open ? open.tab : openRoom && thePlan ? tabOf(thePlan, openRoom) : null;
  // A sheet over the house covers the Lights panel (#1077): the lamps go back to the 2-minute pace.
  sheetOpen.current = Boolean(open && signedIn);
  // These draw their own full scene, over the whole of the house.
  const covers = openTab === "gym" || openTab === "closet" || openTab === "plants" || openTab === "packages" || openTab === "pets" || openTab === "hall" || openTab === "island" || (openTab === "kitchen" && kitchenMode === "prep");
  const sheetTitle = openTab ? TAB_NAME[openTab] : (openRoom?.name ?? "");

  return (
    <Pictures.Provider value={gl === "on" && !phone ? addPicture : null}>
    <div className="hv fl-page" data-room="haven" data-open={open ? "" : undefined} data-cover={open && covers ? "" : undefined} data-explore={explore || undefined} style={{ ["--fl-accent" as string]: ACCENT, ["--hv-navh" as string]: `${navH}px`, ["--hv-bar" as string]: `${bar}px` }}>
      {signedIn && !phone && <RoomBar at={openTab ?? (open ? null : "house")} onPick={(id) => setOpen(id === "house" ? null : { tab: id as SheetTab })} />}
      <section className="hv-stage fl-stage" aria-label="The house">
        <div className="hv-houseWrap">
          <div className="hv-house ph-scene" ref={houseHost} data-gl={gl} data-ph-live={explore || undefined} />
          <div className="hv-labs" ref={labelHost} aria-hidden="true" />
          <header className="hv-head">
            <p className="fl-eyb">
              <span>Haven</span>
              <i />
              {dayWord()}
            </p>
            <h1 className="hv-h1">The Haven</h1>
            <p className="hv-sum">{summary}</p>
            {watching && sky && <p className="hv-sum hv-out-now">{skyLine(sky)}</p>}
            {phone && gl === "on" && !explore && (
              <button type="button" className="hv-explore" ref={windowOn} onClick={() => setExplore(true)}>
                <span>Explore the house</span>
              </button>
            )}
            {signedIn && (lights.state === "idle" || lights.state === "failed") && <LightsWaiting failed={lights.state === "failed"} onRetry={() => (setLights({ state: "idle" }), void loadLights().then((l) => setLights(shown(l))))} />}
            {signedIn && lightView && (
              <LightsPanel view={lightView} placed={placedIds} placing={placing} placingStep={placingRun ? (runStart ? "end" : "start") : null} canPlace={gl === "on"} busy={lightBusy} sending={sending} note={lightNote} onSet={(id, on) => (keepAsSet(id), void setLight(id, on))} onPutBack={back.length ? undoScene : undefined} onScene={(id) => void runScene(id)} onLook={(id, look) => (keepAsSet(id), void setLook(id, look))} onPlace={setPlacing} onSeen={(v) => void (panelSeen.current = v)} onPoint={onPoint} />
            )}
          </header>
          {!signedIn && (
            <div className="hv-out">
              <p>The house draws only for your passkey.</p>
            </div>
          )}
          {signedIn && plan.state === "waiting" && (
            <div className="hv-out">
              <p className="hv-wait">
                <i aria-hidden="true" />
                Waiting for your floor plan.
              </p>
              <PlanImport onSaved={setPlan} />
            </div>
          )}
          {signedIn && plan.state === "failed" && (
            <div className="hv-out">
              <p>The floor plan didn't load. It'll try again when you come back.</p>
            </div>
          )}
          {gl === "none" && (
            <div className="hv-out">
              <p>This browser can't draw the house in 3D. Everything else is below.</p>
            </div>
          )}
          {gl === "on" && <ViewBar away={away} exploring={explore} ask={phone && placingName ? (placingRun ? `Tap where ${placingName} ${runStart ? "ends" : "starts"}` : `Tap where ${placingName} stands`) : null} covered={open !== null} onZoom={(by) => house.current?.zoom(by)} onReset={() => house.current?.resetView()} onBack={() => (setPlacing(null), setExplore(false))} />}
          <Plinth
            gauges={gauges}
            devices={devices}
            thermo={thermo}
            pop={pop === "lists" ? null : pop}
            onPop={togglePop}
            onClose={closePop}
            canPop={canPop}
            onGym={signedIn ? () => setOpen({ tab: "gym" }) : undefined}
            parcels={parcels}
            parcelsDue={parcelsDue}
            onPackages={signedIn ? () => setOpen({ tab: "packages" }) : undefined}
            views={{ gym: gymId, packages: thePlan ? PACKAGE_ROOM : null }}
            onPoint={onPoint}
            consoleRef={strip}
            lists={<HavenLists open={pop === "lists"} onToggle={() => togglePop("lists")} todos={todoCount} onTodos={() => setPop("todos")} />}
          >
            {open || !signedIn ? null : pop === "climate" && thermo ? (
              <ClimatePop d={thermo} onClose={closePop} />
            ) : pop === "roborock" ? (
              <VacuumPop devices={devices} plan={thePlan} state={vendors.roborock} onClose={closePop} />
            ) : pop === "petlibro" ? (
              <PetlibroPop devices={devices} state={vendors.petlibro} onClose={closePop} />
            ) : pop === "whisker" ? (
              <WhiskerPop devices={devices} state={vendors.whisker} onClose={closePop} />
            ) : pop === "todos" ? (
              <TodosPop onClose={closePop} />
            ) : null}
          </Plinth>
        </div>
      </section>


      {open && signedIn && (
        <div className={`hv-sheet${pathTab ? " is-tab" : ""}${covers ? ` is-${openTab}` : ""}`} role="dialog" aria-modal="false" aria-label={sheetTitle} style={{ ["--hv-top" as string]: `${top}px` }}>
          <SheetSigils />
          <div className="hv-sheetIn">
            <p className="hv-eyb">Haven · {sheetTitle}</p>
            {/* On a phone (#1210) the title and DoorDash's way back share one slim line; the room bar picks the tab. */}
            <div className={`hv-sheetHead${openTab === "kitchen" ? " is-kitchen" : ""}`}>
              <h2 className="hv-h2">{sheetTitle}</h2>
              {openTab === "kitchen" ? (
                <button type="button" className="hv-back" onClick={backToKitchen}>
                  Back to the week
                </button>
              ) : null}
            </div>
            {openTab === "kitchen" && kitchenMode === "doordash" ? (
              <DoorDashTab />
            ) : openTab === "kitchen" ? (
              <KitchenTab items={items} onTick={tick} onDrop={drop} onReread={reread} />
            ) : openTab === "hall" ? (
              <Suspense fallback={<PageWait>Opening the hall…</PageWait>}>
                <HallPage devices={devices} asking={asking} connected={vendors.roborock !== "waiting"} room={openRoom} plan={thePlan} planState={plan.state} />
              </Suspense>
            ) : openTab === "pets" ? (
              <Suspense fallback={<PageWait>Calling the cat…</PageWait>}>
                <PetsPage devices={devices} asking={asking} petlibro={stateWord[vendors.petlibro]} whisker={stateWord[vendors.whisker]} />
              </Suspense>
            ) : openTab === "gym" ? (
              <Suspense fallback={<PageWait>Waking the monkey…</PageWait>}>
                <GymTab />
              </Suspense>
            ) : openTab === "closet" ? (
              <Suspense fallback={<PageWait>Opening the closet…</PageWait>}>
                <ClosetTab />
              </Suspense>
            ) : openTab === "plants" ? (
              <Suspense fallback={<PageWait>Opening the plants…</PageWait>}>
                <PlantsTab start={plantsAt} />
              </Suspense>
            ) : openTab === "packages" ? (
              <Suspense fallback={<PageWait>Opening the package room…</PageWait>}>
                <PackagesTab onCount={setParcels} />
              </Suspense>
            ) : openTab === "island" ? (
              <Suspense fallback={<PageWait>Lighting the island…</PageWait>}>
                <IslandTab />
              </Suspense>
            ) : openRoom && thePlan ? (
              <RoomTab room={openRoom} lit={lit[openRoom.id]} plan={thePlan} devices={devices} />
            ) : null}
          </div>
        </div>
      )}
    </div>
    </Pictures.Provider>
  );
}
