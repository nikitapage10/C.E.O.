import { useEffect, useMemo, useRef, useState } from "react";
import { Keeper } from "@ceo/desk/rooms/parts.tsx";
import { SetupAsks } from "@ceo/desk/skippy/SetupAsks.tsx";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { RoomPart, useRoomParts } from "@ceo/engine/web/RoomPart.tsx";
import { useRoomReady } from "@ceo/engine/web/roomReady.ts";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { usePathname } from "../../../apps/world/src/route.ts";
import { byMove } from "../data/asides.ts";
import { biggestMoves } from "../data/floor.ts";
import { COLUMNS, floorMarkets, hallView, marketCols, PHONE_COLUMNS, worthPinning } from "../data/hall.ts";
import { startPolymarket, usePolymarket, type PmMarket } from "../data/polymarket.ts";
import { startPositions, usePositions } from "../data/positions.ts";
import { PARTS } from "../parts.ts";
import { FloorHud } from "./FloorHud.tsx";
import { Hall } from "./Hall.tsx";
import { MarketView, PinForm, readLine, Rows } from "./MarketView.tsx";
import { bookSays, PositionsView } from "./PositionsBoard.tsx";
// The flow kit's type (Bodoni, Jost); the hall draws its own scene.
import "@ceo/desk/flow/index.ts";
import "./exchange.css";

/**
 * The Exchange (#225; the trade floor since #823; glass columns since #1370), all of it on one page (Nikita, 2026-12-23:
 * he didn't like it split into several rooms). On top a dark hall where each of the day's busiest markets is a glass
 * column filled to its chance (Hall); pressing one opens it beside the columns, under them on a phone. Below, on the
 * same page: the markets on the news, the watchlist and his own book, each market a row that opens in place. Nothing is
 * laid over the columns.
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

  /** The column opened, the row opened in each list, and the position opened: one of each at a time. */
  const [column, setColumn] = useState<string | null>(null);
  const [row, setRow] = useState<string | null>(null);
  const [held, setHeld] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const top = useMemo(() => floorMarkets(board), [board]);
  const floor = useMemo(() => top.slice(0, phone ? PHONE_COLUMNS : COLUMNS), [top, phone]);
  const onFloor = useMemo(() => new Set(floor.map((m) => m.id)), [floor]);
  const hall = useMemo(() => hallView(status, board, marketCols(floor)), [status, board, floor]);
  const world = useMemo(() => byMove(board?.world ?? []).filter((m) => !onFloor.has(m.id)), [board, onFloor]);
  const busy = useMemo(() => top.filter((m) => !onFloor.has(m.id) && !world.some((w) => w.id === m.id)), [top, onFloor, world]);
  const watch = board?.watch ?? [];
  const ideas = useMemo(() => (board?.watch.length ? [] : worthPinning(board, 4)), [board]);
  const chosen = floor.find((m) => m.id === column) ?? null;

  // Escape closes the open column. Not while something is typed, nor over a dialog.
  useEffect(() => {
    if (!column) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !(e.target as HTMLElement | null)?.closest?.("input, textarea, [role=dialog]")) setColumn(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [column]);
  // On a phone the open market lands under the columns: enough of it comes on screen to be read, the columns kept over it.
  const under = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (column && phone) under.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [column, phone]);

  const market = chosen && <MarketView key={chosen.id} m={chosen} onClose={() => setColumn(null)} />;
  const list = { open: row, onOpen: setRow };
  const part = { room: "exchange", parts };
  const waiting = `${readLine(status, board, now)}.`;
  return (
    <div className="wv-page fl-page xc" data-room="exchange" style={{ "--fl-accent": GOLD } as React.CSSProperties}>
      <Hall view={hall} sel={chosen?.id ?? null} at={chosen && !phone ? "open" : "floor"} label="The busiest markets, each a column filled to its chance" onPick={(id) => setColumn((c) => (c === id ? null : id))}>
        {market && !phone ? <div className="xc-hud is-open">{market}</div> : <FloorHud board={board} status={status} standing={onFloor} now={now} />}
      </Hall>
      {market && phone && (
        <div ref={under} className="xc-under">
          {market}
        </div>
      )}
      <div className="rp-page">
        <div className="rp-col">
          <RoomPart {...part} id="world" label="Moving the world" says={board ? worldSays(world) : waiting} order={1}>
            <Rows markets={all ? world : world.slice(0, FIRST)} {...list} />
            {world.length > FIRST && (
              <button type="button" className="xc-txt" aria-expanded={all} onClick={() => setAll((a) => !a)}>
                {all ? "Show fewer" : `Show all ${world.length}`}
              </button>
            )}
            {busy.length > 0 && (
              <>
                <h3 className="xc-h3">Also busy today</h3>
                <Rows markets={busy} {...list} />
              </>
            )}
            <p className="xc-note">Odds are the market&apos;s price, not financial advice.</p>
          </RoomPart>
        </div>
        <div className="rp-col">
          <RoomPart {...part} id="watchlist" label="Watchlist" says={watch.length ? `${watch.length} pinned.` : "Nothing pinned yet."} order={2}>
            {watch.length > 0 && <Rows markets={watch} {...list} />}
            <PinForm empty={watch.length === 0} ideas={ideas} />
          </RoomPart>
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
