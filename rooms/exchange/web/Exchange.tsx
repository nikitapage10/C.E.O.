import { useEffect, useMemo, useRef, useState } from "react";
import { Keeper } from "@ceo/desk/rooms/parts.tsx";
import { SetupAsks } from "@ceo/desk/skippy/SetupAsks.tsx";
import { useHide } from "@ceo/engine/web/hide.ts";
import { useRoomReady } from "@ceo/engine/web/roomReady.ts";
import { sectionOf } from "@ceo/engine/web/sections.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { ViewBar } from "@ceo/engine/web/ViewBar.tsx";
import { navigateTo, usePathname } from "../../../apps/world/src/route.ts";
import { byMove } from "../data/asides.ts";
import { bookCols, COLUMNS, floorMarkets, hallView, marketCols, PHONE_COLUMNS, standing, worthPinning } from "../data/hall.ts";
import { startPolymarket, usePolymarket, type PmMarket } from "../data/polymarket.ts";
import { startPositions, usePositions } from "../data/positions.ts";
import { SECTIONS, type ExchangeView } from "../sections.ts";
import { FloorHud } from "./FloorHud.tsx";
import { Hall, isPhone } from "./Hall.tsx";
import { MarketView, PinForm, readLine } from "./MarketView.tsx";
import { PositionsView } from "./PositionsBoard.tsx";
// The flow kit's type (Bodoni, Jost); the hall draws its own scene.
import "@ceo/desk/flow/index.ts";
import "./exchange.css";

/**
 * The Exchange (#225; the trade floor since #823; glass columns and its own views since #1370). One screen: a dark hall
 * where each market in the open view is a glass column filled to its chance (Hall). The floor's words sit in the corner;
 * the world's markets, the watchlist and Nikita's own book are views of their own on the bar along the bottom
 * (`sections.ts`), each opening as one sheet beside the same columns, which slide and refill to it. So there is one
 * thing to read at a time and nothing piled above it (Nikita, 2026-12-23).
 *
 * Public odds only, read-only; his positions show only signed in, every figure private for Hide, and the hall shows
 * their share of the book, never an amount.
 */

const GOLD = "201,168,92";

const ICONS: Record<ExchangeView, React.ReactNode> = {
  floor: <path d="M5 20V9.5h3.5V20M10.2 20V4h3.6v16M15.5 20v-7H19v7M3 20h18" />,
  world: <path d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4.3 12h15.4M12 4c2.4 2.3 3.4 5 3.4 8s-1 5.7-3.4 8c-2.4-2.3-3.4-5-3.4-8S9.6 6.3 12 4z" />,
  watchlist: <path d="M12 4.5l2.3 4.7 5.2.8-3.7 3.6.9 5.1-4.7-2.4-4.7 2.4.9-5.1L4.5 10l5.2-.8z" />,
  book: <path d="M5 5.5h5a2 2 0 0 1 2 2V19a2 2 0 0 0-2-1.5H5zM19 5.5h-5a2 2 0 0 0-2 2V19a2 2 0 0 1 2-1.5h5z" />,
};

/** The view the address names; while another room is on screen, the one last shown here. */
function useView(): ExchangeView {
  const pathname = usePathname();
  const last = useRef<ExchangeView>("floor");
  if (pathname.split("/")[1] === "exchange") last.current = sectionOf(SECTIONS, pathname).id;
  return last.current;
}

const pathOf = (v: ExchangeView) => SECTIONS.find((s) => s.id === v)!.path;
const go = (path: string) => navigateTo(path + window.location.search);
const NONE: Record<ExchangeView, string | null> = { floor: null, world: null, watchlist: null, book: null };

export function Exchange() {
  const status = usePolymarket((s) => s.status);
  const board = usePolymarket((s) => s.board);
  const pos = usePositions((s) => s.status);
  const book = usePositions((s) => s.data);
  const reason = usePositions((s) => s.reason);
  const signIn = useDeskAuth((s) => s.signIn);
  const hide = useHide((s) => s.on);
  useRoomReady(status !== "idle");
  useEffect(() => startPolymarket(), []);
  useEffect(() => startPositions(), []);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const view = useView();
  /** What is open in each view: a market, or a position. On the floor nothing is until a column is pressed. */
  const [sel, setSel] = useState(NONE);
  const open = sel[view];
  const pick = (id: string | null, v: ExchangeView = view) => setSel((s) => ({ ...s, [v]: id }));

  const markets = useMemo<readonly PmMarket[]>(() => (view === "floor" ? floorMarkets(board) : view === "world" ? byMove(board?.world ?? []) : view === "watchlist" ? (board?.watch ?? []) : []), [view, board]);
  const chosen = view === "book" ? open : (markets.find((m) => m.id === open)?.id ?? (view === "floor" ? null : (markets[0]?.id ?? null)));
  // While nothing is pinned, the markets worth pinning stand in the hall instead.
  const ideas = useMemo(() => (view === "watchlist" && !markets.length ? worthPinning(board, isPhone() ? PHONE_COLUMNS : 5) : []), [view, markets, board]);
  const hall = useMemo(() => hallView(status, board, view === "book" ? bookCols(pos, book?.positions, hide) : ideas.length ? marketCols(ideas) : marketCols(standing(markets, chosen, isPhone() ? PHONE_COLUMNS : COLUMNS))), [status, board, view, pos, book, hide, markets, ideas, chosen]);
  /** Opens a market where it lives: the floor, or the world's own view. */
  const show = (id: string) => {
    const v: ExchangeView = floorMarkets(board).some((m) => m.id === id) ? "floor" : "world";
    pick(id, v);
    go(pathOf(v));
  };
  const onFloor = useMemo(() => new Set(hall.cols.map((c) => c.id)), [hall]);

  // Escape closes the open market, then goes back to the floor. Not while something is typed, nor over a dialog.
  useEffect(() => {
    if (view === "floor" && !open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || (e.target as HTMLElement | null)?.closest?.("input, textarea, [role=dialog]")) return;
      if (view === "floor") setSel((s) => ({ ...s, floor: null }));
      else go(pathOf("floor"));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [view, open]);
  // Each view, and each market, opens at its top.
  const sheet = useRef<HTMLElement>(null);
  useEffect(() => {
    sheet.current?.scrollTo?.(0, 0);
    if (view !== "book" && isPhone() && window.scrollY > 0) window.scrollTo(0, 0);
  }, [view, chosen]);

  const words = view === "floor" && !chosen;
  const title = SECTIONS.find((s) => s.id === view)!.label;
  return (
    <div className="wv-page fl-page xc" data-room="exchange" style={{ "--fl-accent": GOLD } as React.CSSProperties}>
      <Hall view={hall} sel={chosen} at={words ? "floor" : "sheet"} label={view === "book" ? "Your open positions, each filled to its share of your book" : `${title}: each market a column, filled to its chance`} onPick={(id) => (ideas.length ? show(id) : pick(id))}>
        {words ? (
          <FloorHud
            board={board}
            status={status}
            standing={onFloor}
            now={now}
            onWorld={(id) => {
              pick(id, "world");
              go(pathOf("world"));
            }}
          />
        ) : (
          <section key={view} ref={sheet} className="xc-sheet" aria-label={title}>
            {view === "book" ? (
              <>
                <PositionsView status={pos} data={book} reason={reason} sel={open} onSel={(id) => pick(id)} onSignIn={() => void signIn()} />
                <SetupAsks room="exchange" />
              </>
            ) : (
              <>
                {markets.length > 0 ? (
                  <MarketView markets={markets} sel={chosen} onSel={(id) => pick(id)} also={view === "floor" ? "Also busy today" : view === "world" ? "Also moving" : "Also pinned"} onClose={view === "floor" ? () => pick(null) : undefined} />
                ) : (
                  view !== "watchlist" && <p className="xc-lead">{board ? "No open markets came back." : `${readLine(status, board, now)}.`}</p>
                )}
                {view === "watchlist" && <PinForm empty={markets.length === 0} ideas={ideas} onOpen={show} />}
                {view === "world" && <Keeper page="exchange" className="xc-keeper" />}
              </>
            )}
          </section>
        )}
      </Hall>
      <ViewBar sections={SECTIONS} current={view} icons={ICONS} go={go} label="The Exchange's views" />
    </div>
  );
}
