import { createPortal } from "react-dom";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useRoomReady } from "@ceo/engine/web/roomReady.ts";
import { useRoomViews } from "@ceo/engine/web/roomViews.ts";
import { useScreenContext } from "@ceo/engine/web/screen.ts";
import { ideaName, POPUPS, useAnnex, type Popup, type PopupStatus } from "../data/annex.ts";
import { lanternJobs, matchOf, useJobs, type JobState } from "../data/jobs.ts";
import { GlassStage, type StageName, type Tip } from "./GlassStage.tsx";
import type { BedState, GlassFocus, GlassHit, GlassView } from "./glasshouse.ts";
import { NurseryCard } from "./NurseryCard.tsx";
import { useOutside } from "@ceo/engine/web/home/outside.ts";
import { outsideLine, weatherOf } from "./outside.ts";
import { PopupCard } from "./PopupCard.tsx";
import { ShelfCard } from "./ShelfCard.tsx";
import "./annex.css";

/**
 * The Annex (#618), the Glasshouse since #829, stood inside of since #1375: the Desk's staging room. Short-lived
 * pop-ups run here on the C.E.O. engine, each a small module of its own (an api route, a page section, a feed); one that
 * proves itself can graduate into a full room. The house fills the screen and every plant in it is a real thing: the Job
 * search is a tree with a lantern for each job, Election night a bed with a flower for each race called, an idea for a
 * new pop-up a seedling under a bell jar in the nursery bed, and a shelved pop-up a small dried plant in a jar in the
 * vault under the floor. Touch one, or its label on the rail, and the house brings it round with a card beside it.
 *
 * Shelving a pop-up stops it whole: its section unmounts, so its feed and timers stop, and the server stops reading for
 * it; its timers skip it and its connections are off (#1079, api/_annex/route.ts `gateOf`); its keys, code and settings
 * stay, and one tap re-spins it as it was. Skippy, the Stagehand, keeps it.
 */

const ElectionNight = lazy(() => import("./ElectionNight.tsx").then((m) => ({ default: m.ElectionNight })));
const JobSearch = lazy(() => import("./JobSearch.tsx").then((m) => ({ default: m.JobSearch })));

export const STATUS_WORD: Record<PopupStatus, string> = { live: "Growing", ended: "Ended", archived: "On the Shelf", graduated: "Graduated" };
const BED_OF: Record<PopupStatus, BedState> = { live: "bed", ended: "bed", archived: "vault", graduated: "plot" };
const STATE_WORD: Partial<Record<JobState, string>> = { new: "New", saved: "Saved", applied: "Applied" };

function Section({ popup, shown }: { popup: Popup; shown: boolean }) {
  return popup.id === "elections" ? <ElectionNight /> : <JobSearch shown={shown} />;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The rail's marks: a tree, a flower, a bell jar and a stoppered jar, drawn in one line each. */
const MARK = {
  jobs: "M12 21v-7m0 0-4-3m4 3 4-4M12 3a5 5 0 0 0-5 5 4 4 0 0 0 1 7h8a4 4 0 0 0 1-7 5 5 0 0 0-5-5Z",
  elections: "M12 21v-9m0 5c-3 0-5-1.5-5-4 3 0 5 1.5 5 4Zm0 2c3 0 5-1.5 5-4-3 0-5 1.5-5 4ZM8 4l2 2 2-3 2 3 2-2v4a4 4 0 0 1-8 0Z",
  nursery: "M5 20h14M7 20v-8a5 5 0 0 1 10 0v8M12 7V5m0 15v-5m0 1c-2 0-3-1-3-3 2 0 3 1 3 3Zm0-1c1.5 0 2.5-1 2.5-2.5-1.5 0-2.5 1-2.5 2.5Z",
  home: "M4 20h16M5 20v-7a7 7 0 0 1 14 0v7M12 6v14M5 13h14",
  vault: "M9 3h6v3H9zM8 9c0-1.5 1-2 1-3h6c0 1 1 1.5 1 3v10a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2ZM8 14h8",
} as const;

const Mark = ({ of }: { of: keyof typeof MARK }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={MARK[of]} />
  </svg>
);

function RailTab({ mark, name, note, on, onPick }: { mark: keyof typeof MARK; name: string; note: string; on: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" className="an-tab" aria-pressed={on} onClick={onPick}>
        <Mark of={mark} />
        <span>
          <b>{name}</b>
          <small>{note}</small>
        </span>
      </button>
    </li>
  );
}

const hashId = () => (typeof window !== "undefined" && window.location.hash.length > 1 ? decodeURIComponent(window.location.hash.slice(1)) : null);

export function Annex() {
  const { status, load, signedIn, setStatus, follows, growth, ideas } = useAnnex();
  useRoomReady(load !== "idle");
  const jobsView = useJobs((s) => s.view);
  const pickJob = useJobs((s) => s.pickJob);
  const [focus, setFocus] = useState<GlassFocus>(null);
  const outside = useOutside(signedIn);
  useEffect(() => {
    void useAnnex.getState().refresh();
  }, []);

  const running = POPUPS.filter((p) => status[p.id] === "live" || status[p.id] === "ended");
  const shelf = POPUPS.filter((p) => status[p.id] === "archived");
  const out = POPUPS.filter((p) => status[p.id] === "graduated");
  // The pop-ups with a dashboard: each running (or graduated) one opens in a glass pane over the Glasshouse.
  const shown = [...running, ...out];
  // The pane open is kept in the address (/annex#jobs), so a pop-up's dashboard can be linked.
  const [openWant, setOpenWant] = useState<string | null>(hashId);
  const openId = shown.some((p) => p.id === openWant) ? openWant : null;
  const setAddress = (id: string | null) => {
    try {
      window.history.replaceState(window.history.state, "", `${window.location.pathname}${window.location.search}${id ? `#${encodeURIComponent(id)}` : ""}`);
    } catch {
      // The address is a nicety; the pane still opens.
    }
  };
  const back = useRef<HTMLElement | null>(null);
  const open = (id: string, job: string | null = null) => {
    back.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    pickJob(job);
    setOpenWant(id);
    setAddress(id);
  };
  const close = () => {
    setOpenWant(null);
    setAddress(null);
    pickJob(null);
    back.current?.focus({ preventScroll: true });
  };
  // Open: Esc closes, the page under it holds still, and focus starts on the pane's close.
  useEffect(() => {
    if (!openId) return;
    const was = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.setTimeout(() => document.querySelector<HTMLElement>(`#an-pane-${openId} .an-pane-x`)?.focus({ preventScroll: true }), 30);
    return () => void (document.body.style.overflow = was);
  }, [openId]);
  // Esc steps back once: out of a pane, then away from whatever was brought round.
  const stepBack = useRef(() => {});
  stepBack.current = () => (openId ? close() : setFocus(null));
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) stepBack.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const lanterns = useMemo(() => lanternJobs(jobsView), [jobsView]);
  const view: GlassView = useMemo(
    () => ({
      popups: POPUPS.map((p) => ({
        id: p.id,
        name: p.name,
        kind: p.id === "jobs" ? ("tree" as const) : ("flowers" as const),
        state: BED_OF[status[p.id]],
        ended: status[p.id] === "ended",
        staked: follows[p.id].length > 0,
        parts: growth[p.id]?.parts ?? [],
        fruits: p.id === "jobs" ? lanterns.map((j) => ({ id: j.id, tone: j.state as "new" | "saved" | "applied", score: matchOf(j) })) : [],
      })),
      ideas: ideas.map((i) => ({ id: i.id, name: ideaName(i.text) })),
    }),
    [status, follows, growth, lanterns, ideas],
  );

  const isOn = (f: GlassFocus) => JSON.stringify(f) === JSON.stringify(focus);
  const go = (f: GlassFocus) => setFocus(isOn(f) ? null : f);
  const near = focus?.kind === "popup" ? POPUPS.find((p) => p.id === focus.id) : undefined;
  const onHit = (hit: GlassHit) => {
    if (hit.kind !== "popup") return setFocus({ kind: hit.kind });
    if (status[hit.id as Popup["id"]] === "archived") return setFocus({ kind: "vault" });
    // A lantern opens its job. Under a finger the tree has to be near first, or a tap meant for the tree lands on one.
    if (hit.fruit && (near?.id === hit.id || !window.matchMedia("(pointer: coarse)").matches)) return open(hit.id, hit.fruit);
    setFocus({ kind: "popup", id: hit.id });
  };
  const tip = (hit: GlassHit): Tip | null => {
    if (hit.kind === "popup" && hit.fruit) {
      const j = lanterns.find((x) => x.id === hit.fruit);
      return j ? { title: j.title, line: `${j.company}${j.location ? ` · ${j.location}` : ""}`, mark: `${matchOf(j)} match · ${STATE_WORD[j.state] ?? j.state}` } : null;
    }
    if (hit.kind === "nursery" && hit.idea) {
      const i = ideas.find((x) => x.id === hit.idea);
      return i ? { title: ideaName(i.text, 60), line: i.issue ? `At the Foundry, #${i.issue}` : "Planted, not sent yet" } : null;
    }
    return null;
  };

  // A phone has one bar, the Desk's (Nikita, 2026-12-23): its Annex button opens these, and no rail is drawn.
  const phone = useRoomViews(
    "annex",
    [
      { id: "home", label: "The house", icon: <Mark of="home" /> },
      ...shown.map((p) => ({ id: p.id as string, label: p.name, icon: <Mark of={p.id} /> })),
      { id: "nursery", label: "Nursery", icon: <Mark of="nursery" />, mark: ideas.length },
      { id: "vault", label: "The Shelf", icon: <Mark of="vault" />, mark: shelf.length },
    ],
    near?.id ?? focus?.kind ?? "home",
    (id) => setFocus(id === "home" ? null : id === "nursery" || id === "vault" ? { kind: id } : { kind: "popup", id }),
  );

  const noteOf = (p: Popup) => growth[p.id]?.note || (status[p.id] === "live" ? "Growing" : STATUS_WORD[status[p.id]]);
  const seeds = shelf.length ? plural(shelf.length, "seed") : "Empty";
  const planted = ideas.length ? plural(ideas.length, "idea") : "Plant an idea";
  const names: StageName[] = focus
    ? focus.kind === "nursery"
      ? ideas.map((i) => ({ id: `idea:${i.id}`, name: ideaName(i.text, 22), onPick: () => {} }))
      : focus.kind === "vault"
        ? shelf.map((p) => ({ id: p.id, name: p.name, onPick: () => {} }))
        : []
    : [...shown.map((p) => ({ id: p.id, name: p.name, note: noteOf(p), onPick: () => setFocus({ kind: "popup", id: p.id }) })), { id: "nursery", name: "The nursery", note: planted, onPick: () => setFocus({ kind: "nursery" }) }];

  const change = (p: Popup, s: PopupStatus) => {
    void setStatus(p.id, s);
    // Follow it to where it lands: a jar in the vault, or its bed.
    setFocus(s === "archived" ? { kind: "vault" } : { kind: "popup", id: p.id });
  };

  // What Nikita is looking at (#1027). A pane open over the house reports itself; the ideas' words are private.
  useScreenContext(
    openId
      ? null
      : {
          room: "annex",
          tab: near?.name ?? (focus?.kind === "nursery" ? "Nursery" : focus?.kind === "vault" ? "The Shelf" : "The Glasshouse"),
          fields: { growing: running.length, shelved: shelf.length, graduated: out.length, ideas: ideas.length },
          ...(focus?.kind === "nursery" && ideas.length && { private: { ideas: ideas.map((i) => i.text) } }),
        },
  );

  return (
    <div className="an" data-room="annex">
      <GlassStage key={outside.place} view={view} focus={focus} paused={!!openId} names={names} weather={outside.sky && weatherOf(outside.look)} tip={tip} onPick={onHit}>
        <header className="an-head">
          <h1 className="an-h1 desk__title">The Glasshouse</h1>
          <p className="an-sub">
            {running.length} growing, {shelf.length} on the Shelf{out.length ? `, ${out.length} graduated` : ""}
          </p>
          {outside.sky && <p className="an-sub an-out">{outsideLine(outside)}</p>}
        </header>

        {near && status[near.id] !== "archived" && (
          <PopupCard key={near.id} popup={near} status={status[near.id]} growth={growth[near.id]} onOpen={(job) => open(near.id, job)} onShelve={() => change(near, "archived")} onClose={() => setFocus(null)} />
        )}
        {focus?.kind === "nursery" && <NurseryCard onClose={() => setFocus(null)} />}
        {focus?.kind === "vault" && <ShelfCard shelf={shelf} signedIn={signedIn} onRespin={(p) => change(p, "live")} onClose={() => setFocus(null)} />}

        {!phone && (
          <nav className="an-rail" aria-label="In the Glasshouse">
            <ul>
              {shown.map((p) => (
                <RailTab key={p.id} mark={p.id} name={p.name} note={noteOf(p)} on={near?.id === p.id} onPick={() => go({ kind: "popup", id: p.id })} />
              ))}
              <RailTab mark="nursery" name="Nursery" note={planted} on={focus?.kind === "nursery"} onPick={() => go({ kind: "nursery" })} />
              <RailTab mark="vault" name="The Shelf" note={seeds} on={focus?.kind === "vault"} onPick={() => go({ kind: "vault" })} />
            </ul>
          </nav>
        )}
      </GlassStage>

      {/* Each pop-up's dashboard, in a pane of the Glasshouse's own glass laid over it (Nikita, 2026-11-10). Every pane
          stays mounted once the page is up, so its feed keeps its plant growing while it is closed; only Shelve stops it. */}
      {load !== "idle" &&
        typeof document !== "undefined" &&
        createPortal(
          shown.map((p) => (
            <div key={p.id} className="an-pane" id={`an-pane-${p.id}`} hidden={openId !== p.id} role="dialog" aria-modal="true" aria-labelledby={`an-pane-t-${p.id}`}>
              <button type="button" className="an-pane-scrim" aria-label="Close" tabIndex={-1} onClick={close} />
              <div className="an-pane-glass">
                <i className="an-pane-mullions" aria-hidden="true" />
                <header className="an-pane-bar">
                  <span className="an-pane-eyb">
                    The Glasshouse <i /> {STATUS_WORD[status[p.id]]}
                  </span>
                  <b id={`an-pane-t-${p.id}`}>{p.name}</b>
                  <button type="button" className="an-pane-x" onClick={close} aria-label={`Close ${p.name}`}>
                    <span aria-hidden="true">×</span>
                  </button>
                </header>
                <div className="an-pane-body">
                  <Suspense fallback={<div className="desk__loading" role="status" aria-label="Loading" />}>
                    <Section popup={p} shown={openId === p.id} />
                  </Suspense>
                </div>
              </div>
            </div>
          )),
          // On the page's body, so no stacking context of the Desk's can put its bar over the pane.
          document.body,
        )}
    </div>
  );
}
