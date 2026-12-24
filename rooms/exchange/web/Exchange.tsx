import { useEffect, useMemo, useRef, useState } from "react";
import { Keeper } from "@ceo/desk/rooms/parts.tsx";
import { SetupAsks } from "@ceo/desk/skippy/SetupAsks.tsx";
import { reducedMotion } from "@ceo/engine/sigils/wvCanvas.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { RoomPart, useRoomParts } from "@ceo/engine/web/RoomPart.tsx";
import { useRoomReady } from "@ceo/engine/web/roomReady.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { usePathname } from "../../../apps/world/src/route.ts";
import { byMove } from "../data/asides.ts";
import { biggestMoves } from "../data/floor.ts";
import { needChart, useChart } from "../data/chart.ts";
import { floorMarkets, hallView, leadMarket, NO_BARS, spanMove, upToNow, worthPinning } from "../data/hall.ts";
import { startPolymarket, usePolymarket, type PmMarket, type PmSpan } from "../data/polymarket.ts";
import { startPositions, usePositions } from "../data/positions.ts";
import { PARTS } from "../parts.ts";
import { Board, FloorHud } from "./FloorHud.tsx";
import { Hall } from "./Hall.tsx";
import { Acts, PinForm, readLine, Rows, Traded } from "./MarketView.tsx";
import { bookSays, PositionsView } from "./PositionsBoard.tsx";
// The flow kit's type (Bodoni, Jost); the hall draws its own scene.
import "@ceo/desk/flow/index.ts";
import "./exchange.css";

/**
 * The Exchange (#225; the trade floor since #823), all of it on one page (Nikita, 2026-12-23: he didn't like it split
 * into several rooms; 2026-12-24: glass columns looked like "tubes of beer"). On top one market stands on the floor as a
 * giant candlestick chart (Hall), its words beside it. Under it the board of the busiest markets: pressing one puts it
 * on the big chart. Then the markets on the news, the watchlist and his own book, each market a row that opens in
 * place. Nothing is laid over the chart.
 *
 * Public odds only, read-only; his positions show only signed in, every figure private for Hide.
 */

const GOLD = "201,168,92";
/** World rows before "Show all". */
const FIRST = 8;

/** The news in one line: which way it went since yesterday. */
function worldSays(world: readonly PmMarket[]): string {
  if (!world.length) return "No open markets on the news.";
  const moved = biggestMoves(world);
  const up = moved.filter((m) => m.change24h! > 0).length;
  return moved.length ? [up && `${up} up`, moved.length - up && `${moved.length - up} down`].filter(Boolean).join(", ") + " since yesterday." : "The news held still today.";
}

export function Exchange() {
  const status = usePolymarket((s) => s.status);
  const board = usePolymarket((s) => s.board);
  const pos = usePositions((s) => s.status);
  const book = usePositions((s) => s.data);
  const reason = usePositions((s) => s.reason);
  const signIn = useDeskAuth((s) => s.signIn);
  const phone = useIsPhone();
  useRoomReady(status !== "idle");
  useEffect(() => startPolymarket(), []);
  useEffect(() => startPositions(), []);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const parts = useRoomParts("exchange", PARTS, usePathname(), status !== "idle");

  /** The market on the big chart and how far back it goes; the row opened in each list; the position opened. */
  const [picked, setPicked] = useState<string | null>(null);
  const [span, setSpan] = useState<PmSpan>("day");
  const [tiles, setTiles] = useState(false);
  const [row, setRow] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const top = useMemo(() => floorMarkets(board), [board]);
  const onBoard = useMemo(() => new Set(top.map((m) => m.id)), [top]);
  const world = useMemo(() => byMove(board?.world ?? []).filter((m) => !onBoard.has(m.id)), [board, onBoard]);
  // It opens on the liveliest of them, and stays on that one while the odds move.
  const lead = useMemo(() => leadMarket(top), [top]);
  useEffect(() => setPicked((p) => (p !== null && onBoard.has(p) ? p : (lead?.id ?? null))), [lead, onBoard]);
  const chosen = top.find((m) => m.id === picked) ?? lead;
  const read = useChart(chosen, span);
  useEffect(() => needChart(chosen?.id ?? null, span), [chosen?.id, span]);
  const chart = useMemo(() => upToNow(typeof read === "string" ? NO_BARS : read, chosen?.prob), [read, chosen?.prob]);
  const move = spanMove(chosen, span, chart);
  const hall = useMemo(() => hallView(status, board, chosen?.id ?? null, chart, move), [status, board, chosen?.id, chart, move]);
  const watch = board?.watch ?? [];
  const ideas = useMemo(() => (board?.watch.length ? [] : worthPinning(board, 4)), [board]);
  const stage = useRef<HTMLDivElement>(null);
  const pick = (id: string) => {
    setPicked(id);
    // The board can be a screen below the chart it changes.
    const box = stage.current?.getBoundingClientRect();
    if (box && box.top < -40) stage.current!.scrollIntoView({ block: "start", behavior: reducedMotion() ? "auto" : "smooth" });
  };

  const list = { open: row, onOpen: setRow };
  const part = { room: "exchange", parts };
  const waiting = `${readLine(status, board, now)}.`;
  return (
    <div className="wv-page fl-page xc" data-room="exchange" style={{ "--fl-accent": GOLD } as React.CSSProperties}>
      <div ref={stage} className="xc-stage">
        <Hall view={hall} empty={!chosen ? "" : read === "reading" ? "Reading the prices" : `Polymarket sent no prices for the ${span}.`} label={chosen ? `${chosen.question} The price as candlesticks` : "The trading floor"}>
          <FloorHud board={board} status={status} m={chosen} move={move} span={span} onSpan={setSpan} phone={phone} now={now} />
        </Hall>
        {phone && chosen && (
          <div className="xc-under">
            <Traded m={chosen} />
            <Acts m={chosen} />
          </div>
        )}
      </div>
      <Board board={board} markets={top} sel={chosen?.id ?? null} all={tiles} phone={phone} now={now} onAll={() => setTiles((t) => !t)} onPick={pick} />
      <div className="rp-page">
        <div className="rp-col">
          <RoomPart {...part} id="world" label="Moving the world" says={board ? worldSays(world) : waiting} order={1}>
            <Rows markets={all ? world : world.slice(0, FIRST)} {...list} />
            {world.length > FIRST && (
              <button type="button" className="xc-txt" aria-expanded={all} onClick={() => setAll((a) => !a)}>
                {all ? "Show fewer" : `Show all ${world.length}`}
              </button>
            )}
            <p className="xc-note">Odds are the market&apos;s price, not financial advice.</p>
          </RoomPart>
          <RoomPart {...part} id="watchlist" label="Watchlist" says={watch.length ? `${watch.length} pinned.` : "Nothing pinned yet."} order={2}>
            {watch.length > 0 && <Rows markets={watch} {...list} />}
            <PinForm empty={watch.length === 0} ideas={ideas} />
          </RoomPart>
        </div>
        <div className="rp-col">
          <RoomPart {...part} id="book" label="My book" says={bookSays(pos, book)} order={3}>
            <PositionsView status={pos} data={book} reason={reason} sel={held} onSel={setHeld} onSignIn={() => void signIn()} />
            <SetupAsks room="exchange" />
          </RoomPart>
        </div>
        <Keeper page="exchange" className="xc-keeper" />
      </div>
    </div>
  );
}
