import { useId, type ReactNode } from "react";
import type { DeviceReading } from "@ceo/desk/homeDevices.ts";
import { bowlChip, cycling, dockOf, DRAWER, drawerWidth, flowing, GLOBE, HOPPER, hopperOf, renderUrl, TANK, trayTurn, waterline, type Render } from "./plates.ts";
import "./plates.css";

/**
 * The devices' pictures in the pop-ups (#766), rendered from our own 3D machines (machines/, #1369), each with its live
 * reading drawn on the product where it physically lives: food in the hopper's window, the wet tray turned so the bowl
 * in front sits at the bottom, water in the fountain's tank, an arc round the Litter-Robot while it turns and its drawer
 * below. Every mark comes from the device's reading (plates.ts); a device with no reading shows its picture dimmed. The
 * marks are decorative (aria-hidden): the pop-up's words carry the reading. Reduced motion stills them.
 */

/** A short id safe inside url(#…). */
function useSvgId(): string {
  return `pl${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
}

function Photo({ name, dim, children }: { name: Render; dim?: boolean; children?: ReactNode }) {
  return (
    <div className={`hv-plRd${dim ? " is-dim" : ""}`}>
      <img src={renderUrl(name)} alt="" width={800} height={800} loading="lazy" decoding="async" draggable={false} />
      {children}
    </div>
  );
}

/* ── Dry feeder ── */

export function DryStage({ d, feeding }: { d: DeviceReading | null; feeding?: boolean }) {
  const h = hopperOf(d);
  const { x, top, w, bottom } = HOPPER;
  return (
    <Photo name="dry" dim={!d || !d.online}>
      {h && (
        <svg className="hv-plOv" viewBox="0 0 100 100" aria-hidden="true" data-feeding={feeding ? "" : undefined}>
          <rect className="hv-plDryShade" x={x} y={top} width={w} height={bottom - top} rx={1} style={{ transform: `scaleY(${(h.shadeTo - top) / (bottom - top)})` }} />
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={i} className="hv-plKib" cx={36 + (i % 3) * 2.4} cy={66} r={0.55} style={{ animationDelay: `${i * 0.17}s` }} />
          ))}
        </svg>
      )}
    </Photo>
  );
}

/* ── Wet feeder ── */

/** The tray from above, turned so the bowl in front sits at the bottom; its number chips ride with it. */
export function WetTray({ front }: { front: 1 | 2 | 3 | null }) {
  const turn = trayTurn(front ?? undefined);
  return (
    <div className="hv-plTray" aria-hidden="true">
      <div className="hv-plDisc" style={{ transform: `rotate(${turn}deg)` }}>
        <img src={renderUrl("wettop")} alt="" width={800} height={800} loading="lazy" decoding="async" draggable={false} />
      </div>
      {front && <div className="hv-plFront" />}
      {([1, 2, 3] as const).map((b) => {
        const at = bowlChip(b, turn);
        return (
          <span key={b} className={`hv-plChip${b === front ? " is-on" : ""}`} data-bowl={b} style={{ left: `${at.left}%`, top: `${at.top}%` }}>
            {b}
          </span>
        );
      })}
      <span className="hv-plMark">{front ? "front" : "tray"}</span>
    </div>
  );
}

/** The wet feeder; a warm light sits in its dish while the lid is open. */
export function WetStage({ d }: { d: DeviceReading | null }) {
  const id = useSvgId();
  const open = !!d && d.online && d.state === "lid open";
  return (
    <Photo name="wet" dim={!d || !d.online}>
      {d && (
        <svg className="hv-plOv" viewBox="0 0 100 100" aria-hidden="true">
          <defs>
            <radialGradient id={`${id}p`}>
              <stop offset="0" stopColor="rgb(240,201,135)" stopOpacity=".45" />
              <stop offset="1" stopColor="rgb(240,201,135)" stopOpacity="0" />
            </radialGradient>
          </defs>
          <ellipse className={`hv-plWetPool${open ? " is-on" : ""}`} cx={45} cy={47} rx={15} ry={6} fill={`url(#${id}p)`} />
        </svg>
      )}
    </Photo>
  );
}

/* ── Fountain ── */

export function FountainStage({ d }: { d: DeviceReading | null }) {
  const id = useSvgId();
  const y = waterline(d?.water);
  const run = flowing(d);
  const { x, top, w, bottom } = TANK;
  return (
    <Photo name="fountain" dim={!d || !d.online}>
      {d && (
        <svg className="hv-plOv" viewBox="0 0 100 100" aria-hidden="true" data-still={run ? undefined : ""}>
          <defs>
            <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#7cc4ff" stopOpacity=".55" />
              <stop offset="1" stopColor="#2f6fa8" stopOpacity=".25" />
            </linearGradient>
            <linearGradient id={`${id}g`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset=".5" stopColor="#fff" stopOpacity=".22" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <clipPath id={`${id}f`}>
              <rect x={x} y={top - 1} width={w} height={bottom - top + 1} />
            </clipPath>
            <clipPath id={`${id}t`}>
              <polygon points="13,33 28,25.5 85,29 77,38" />
            </clipPath>
          </defs>
          {y !== null && (
            <>
              <g clipPath={`url(#${id}f)`}>
                <rect className="hv-plTank" x={x} y={y} width={w} height={bottom - y} fill={`url(#${id}w)`} />
                <path className="hv-plSurf" d={`M10 ${y} q 3 -.8 6 0 t 6 0 t 6 0 t 6 0 t 6 0 t 6 0 t 6 0 t 6 0 t 6 0 t 6 0 t 6 0`} />
              </g>
            </>
          )}
          <g clipPath={`url(#${id}t)`}>
            {run && <rect className="hv-plGlint" x={-30} y={20} width={22} height={30} fill={`url(#${id}g)`} />}
            {run && [0, 1, 2].map((i) => <ellipse key={i} className={`hv-plRip r${i}`} cx={24} cy={31} rx={6} ry={1.8} />)}
          </g>
        </svg>
      )}
    </Photo>
  );
}

/* ── Litter-Robot ── */

/** The arc that runs round the opening. */
const ARC = 21.5;

export function LitterStage({ d, flash }: { d: DeviceReading | null; flash?: boolean }) {
  const id = useSvgId();
  const turning = cycling(d, flash);
  const dw = drawerWidth(d?.drawer);
  const full = (d?.drawer ?? 0) >= 85;
  const C = 2 * Math.PI * ARC;
  return (
    <Photo name="litter" dim={!d || !d.online}>
      {d && (
        <svg className="hv-plOv" viewBox="0 0 100 100" aria-hidden="true" data-cycling={turning ? "" : undefined}>
          <defs>
            <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0" stopColor="#fff" stopOpacity="0" />
              <stop offset=".5" stopColor="rgb(240,201,135)" stopOpacity=".22" />
              <stop offset="1" stopColor="#fff" stopOpacity="0" />
            </linearGradient>
            <clipPath id={`${id}c`}>
              <circle cx={GLOBE.cx} cy={GLOBE.cy} r={GLOBE.r} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${id}c)`}>
            <rect className="hv-plBand" x={21} y={5} width={28} height={75} fill={`url(#${id}b)`} />
          </g>
          <circle className="hv-plRingBg" cx={GLOBE.cx} cy={GLOBE.cy} r={ARC} />
          {/* While it cycles an arc runs round the globe: the Litter-Robot doesn't report how far along it is. */}
          {turning && <circle className="hv-plRingRun" cx={GLOBE.cx} cy={GLOBE.cy} r={ARC} strokeDasharray={`${(C * 0.22).toFixed(2)} ${C.toFixed(2)}`} />}
          <rect className="hv-plDisp" x={29.5} y={18.6} width={11} height={1} rx={0.5} />
          {dw !== null && (
            <>
              <rect x={DRAWER.x} y={DRAWER.y} width={DRAWER.w} height={1.6} rx={0.8} className="hv-plDrawerBg" />
              <rect x={DRAWER.x} y={DRAWER.y} width={dw} height={1.6} rx={0.8} className={`hv-plDrawer${full ? " is-warn" : ""}`} />
            </>
          )}
        </svg>
      )}
    </Photo>
  );
}

/* ── Vacuum ── */

/** The robot on its dock, or on its own from above while it is out. */
export function VacuumStage({ d }: { d: DeviceReading | null }) {
  return <Photo name={dockOf(d) === "away" ? "vactop" : "vacuum"} dim={!d || !d.online} />;
}
