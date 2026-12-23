import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { isLite } from "@ceo/engine/web/lite.ts";
import "./dash.css";

/**
 * Boiler Room 2.0 inner dashboards (#1341): the approved concept's pieces (KPI tags, panels, tick gauge, rings,
 * capsules, bars, ticks, donut, tables) as React, styled by dash.css. They draw what they're given and nothing else:
 * every page feeds them live numbers, never samples.
 */

export const PAL = { gold: "#e8c480", teal: "#5fb8b0", violet: "#9b86d9", sky: "#7fa8e8", rose: "#e0849a", mint: "#8fd1a8", amber: "#f2a54a", coral: "#ff7a5c", sand: "#d9c49c", slate: "#8d93a6" };
export const RED = "#ff5a46";
export const DIM = "#4a4740";
const RUNES = "ᚠᚢᚦᚨᚱᚲᚷᚹᚺᚾᛁᛃᛇᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ";

type Vars = CSSProperties & Record<`--${string}`, string | number>;
const v = (o: Record<string, string | number>) => o as Vars;

/** A tooltip: a title, coloured rows, a footnote. Rendered as text by the page's one floating tip. */
export interface Tip {
  t: string;
  rows?: [string, string, string][];
  foot?: string;
}
export const tip = (x: Tip) => ({ "data-tip": JSON.stringify(x) });

/** The page: eyebrow, headline with its accent clause, the KPI row, the body. One floating tip, edge glow on panels. */
export function Dash({ name, accent, h, em, emTone, sub, updated, act, kpis, children }: { name: string; accent: string; h: string; em: string; emTone?: string; sub: string; updated?: string | null; act?: ReactNode; kpis: ReactNode[]; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  const tipEl = useRef<HTMLDivElement>(null);
  const [t, setT] = useState<Tip | null>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let raf = 0, x = -1e4, y = -1e4;
    const paint = () => {
      raf = 0;
      el.querySelectorAll<HTMLElement>(".cd, .hero3, .tcd").forEach((c) => {
        const r = c.getBoundingClientRect();
        if (r.bottom < -200 || r.top > innerHeight + 200) return;
        c.style.setProperty("--lx", `${(x - r.left).toFixed(1)}px`);
        c.style.setProperty("--ly", `${(y - r.top).toFixed(1)}px`);
      });
    };
    // A finger has no hover: a tap shows the tip above it, and the next tap or a scroll puts it away.
    const touch = (e: PointerEvent) => e.pointerType === "touch";
    const move = (e: PointerEvent) => {
      x = e.clientX;
      y = e.clientY;
      // The light version has no glow to follow the pointer (lite.css).
      if (!raf && !isLite()) raf = requestAnimationFrame(paint);
      const tg = (e.target as Element | null)?.closest?.("[data-tip]");
      const tp = tipEl.current;
      if (!tg || !tp) {
        setT(null);
        return;
      }
      try {
        setT(JSON.parse(tg.getAttribute("data-tip") ?? "null") as Tip);
      } catch {
        setT(null);
      }
      const w = tp.offsetWidth || 200, hgt = tp.offsetHeight || 80;
      tp.style.left = `${touch(e) ? Math.max(8, Math.min(innerWidth - w - 12, x - w / 2)) : Math.min(innerWidth - w - 12, x + 16)}px`;
      tp.style.top = `${Math.max(8, Math.min(innerHeight - hgt - 12, touch(e) ? y - hgt - 26 : y + 16))}px`;
    };
    const leave = (e: PointerEvent) => {
      if (!touch(e)) setT(null);
    };
    const down = (e: PointerEvent) => {
      if (touch(e)) move(e);
    };
    const away = () => setT(null);
    el.addEventListener("pointerdown", down, { passive: true });
    addEventListener("scroll", away, { passive: true, capture: true });
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", leave);
    // Widening KPIs need their resting width to lay their details out beside them.
    const kw = () => {
      const g = el.querySelector(".kgrid");
      if (!g || g.matches(":hover")) return;
      g.querySelectorAll<HTMLElement>(":scope > .kc").forEach((k) => {
        const cs = getComputedStyle(k);
        k.style.setProperty("--kw", `${Math.max(120, k.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))}px`);
      });
    };
    kw();
    const ro = new ResizeObserver(kw);
    ro.observe(el);
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerdown", down);
      removeEventListener("scroll", away, { capture: true });
      ro.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);
  return (
    <div className="b3d" ref={root}>
      <div className="dsh" style={v({ "--sa": accent })}>
        <header className="dh2">
          <div>
            <div className="eb">Boiler Room · {name}</div>
            <h2>
              {h} <em style={v({ "--c": emTone ?? accent })}>{em}</em>
            </h2>
            <p>{sub}</p>
          </div>
          {updated ? (
            <div className="dact">
              <span className="upd">
                <i />
                {updated}
              </span>
            </div>
          ) : null}
          {act}
        </header>
        {kpis.length ? (
          <div className="kgrid" style={v({ "--n": kpis.length })}>
            {kpis}
          </div>
        ) : null}
        <div className="body in">{children}</div>
      </div>
      <div className="tip3" ref={tipEl} style={{ display: t ? "block" : "none" }}>
        {t ? (
          <>
            <b>{t.t}</b>
            {t.rows?.map(([c, k, val], i) => (
              <div key={i}>
                {c ? <i style={{ background: c }} /> : null}
                {k}
                <span>{val}</span>
              </div>
            ))}
            {t.foot ? <div className="tt">{t.foot}</div> : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** A KPI tag: label and rune, a thin big number, a mono note, one micro-visual that answers its question. */
export function Kpi({ i, label, value, of, sub, c = PAL.gold, tone, mv, what, now, next }: { i: number; label: string; value: string; of?: string | null; sub?: string; c?: string; tone?: "red" | "amber" | ""; mv?: ReactNode; what?: string; now?: string; next?: string }) {
  return (
    <div className={`kc ${tone ?? ""}`} style={v({ "--k": tone === "red" ? RED : tone === "amber" ? PAL.amber : c })}>
      <div className="kit-h">
        <span>{label}</span>
        <b className="sg">{RUNES[(i * 5 + 3) % RUNES.length]}</b>
      </div>
      <div className="kv">
        {value}
        {of ? <small>/{of}</small> : null}
      </div>
      <div className="ks">
        <span>{sub}</span>
      </div>
      {mv}
      {what || now ? (
        <div className="kpop">
          <div className="kpc">
            {what ? (
              <>
                <div className="kpk">What it measures</div>
                <p>{what}</p>
              </>
            ) : null}
          </div>
          <div className="kpc">
            {now ? (
              <>
                <div className="kpk">Where it stands</div>
                <p className="kpn">{now}</p>
              </>
            ) : null}
            {next ? (
              <>
                <div className="kpk">Next</div>
                <p>{next}</p>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** What it's made of: one bar split by part, the parts named under it. [label, value, colour, text?] */
export function Seg({ parts }: { parts: [string, number, string, string?][] }) {
  const tot = parts.reduce((s, p) => s + p[1], 0) || 1;
  return (
    <div className="mv">
      <div className="mvb">
        {parts.map(([l, n, c], k) => (n > 0 ? <i key={k} style={v({ flex: n, "--c": c })} {...tip({ t: l, rows: [[c, String(n), `${Math.round((n / tot) * 100)}%`]] })} /> : null))}
      </div>
      <div className="mvl">
        {parts.map(([l, n, c, txt], k) => (
          <span key={k} style={v({ "--c": c })}>
            <i />
            {txt ?? n.toLocaleString()} {l}
          </span>
        ))}
      </div>
    </div>
  );
}

/** How close to a limit: a meter with an optional goal mark. */
export function Meter({ n, max, c, lo, hi, mark, markTxt }: { n: number; max: number; c: string; lo: string; hi: string; mark?: number; markTxt?: string }) {
  return (
    <div className="mv">
      <div className="mvm">
        <b style={v({ width: `${Math.max(0, Math.min(100, (n / (max || 1)) * 100))}%`, "--c": c })} />
        {mark != null ? <u style={{ left: `${(mark / (max || 1)) * 100}%` }} /> : null}
      </div>
      <div className="mvl sp">
        <span>{lo}</span>
        {markTxt ? <span className="mk">{markTxt}</span> : null}
        <span>{hi}</span>
      </div>
    </div>
  );
}

/** How many of a few: one dot each. */
export function Dots({ n, total, c, lo, hi }: { n: number; total: number; c: string; lo: string; hi: string }) {
  return (
    <div className="mv">
      <div className="mvd">
        {Array.from({ length: Math.min(total, 40) }, (_, k) => (
          <i key={k} className={k < n ? "on" : ""} style={v({ "--c": c })} />
        ))}
      </div>
      <div className="mvl sp">
        <span>{lo}</span>
        <span>{hi}</span>
      </div>
    </div>
  );
}

/** A panel with its own accent. */
export function Pnl({ title, sub, a = PAL.gold, cls = "", right, children }: { title: string; sub?: string; a?: string; cls?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className={`cd ${cls}`} style={v({ "--a": a })}>
      <i className="gw" />
      <header>
        <div>
          <h3>
            <i />
            {title}
          </h3>
          {sub ? <p>{sub}</p> : null}
        </div>
        {right}
      </header>
      {children}
    </section>
  );
}

export const Row2 = ({ children, cls = "" }: { children: ReactNode; cls?: string }) => <div className={`row2 ${cls}`}>{children}</div>;
export const Row3 = ({ children }: { children: ReactNode }) => <div className="row3">{children}</div>;

export function Legend({ items }: { items: [string, string][] }) {
  return (
    <div className="lgd">
      {items.map(([c, n]) => (
        <span key={n}>
          <i style={{ background: c }} />
          {n}
        </span>
      ))}
    </div>
  );
}

const PILL: Record<string, [string, string]> = {
  ok: [PAL.gold, "Flowing"], pass: [PAL.gold, "Passing"], late: [PAL.amber, "Late"], part: [PAL.amber, "Passing, with gaps"], leak: [RED, "Broken"], fail: [RED, "Failing"],
  off: ["#6d675f", "Turned off"], wait: ["#8d867a", "Waiting"], dry: ["#6d675f", "Not connected"], shut: [PAL.amber, "Valve shut"],
};
export function Pill({ s, label }: { s: string; label?: string }) {
  const [c, w] = PILL[s] ?? ["#8d867a", s];
  return (
    <span className="pl" style={v({ "--c": c })}>
      <i />
      {label ?? w}
    </span>
  );
}

/** The hero row: a tick gauge, then two panels beside it. */
export function HeroRow({ c, title, value, label, sub, note, children }: { c: string; title: string; value: number; label: string; sub?: string; note: string; children: ReactNode }) {
  return (
    <div className="row4">
      <div className="hero3" style={v({ "--c": c })}>
        <i className="gw" />
        <div className="kit-h">
          <span>{title}</span>
        </div>
        <Gauge value={value} label={label} sub={sub} c={c} />
        <p>{note}</p>
      </div>
      {children}
    </div>
  );
}

/** The tick gauge: the arc, the knob and the ticks follow one tweened value (0..100). */
export function Gauge({ value, label, sub, c }: { value: number; label: string; sub?: string; c: string }) {
  const [x, setX] = useState(0);
  const id = useRef(`gg${Math.random().toString(36).slice(2, 9)}`).current;
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setX(value);
      return;
    }
    let raf = 0;
    const t0 = performance.now() + 350;
    const step = (now: number) => {
      const q = Math.min(1, Math.max(0, (now - t0) / 1700));
      const e = q < 0.5 ? 4 * q * q * q : 1 - Math.pow(-2 * q + 2, 3) / 2;
      setX(value * e);
      if (q < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  const T = 41;
  const lit = Math.round((x / 100) * (T - 1));
  const a = Math.PI - (x / 100) * Math.PI;
  const kx = 120 + 90 * Math.cos(a), ky = 125 - 90 * Math.sin(a);
  return (
    <div className="gauge3" style={v({ "--g": c })}>
      <svg viewBox="0 0 240 138">
        <defs>
          <linearGradient id={id} x1="0" x2="1">
            <stop offset="0" stopColor={c} stopOpacity=".35" />
            <stop offset="1" stopColor={c} />
          </linearGradient>
        </defs>
        <g className="gt">
          {Array.from({ length: T }, (_, k) => {
            const an = Math.PI - (k / (T - 1)) * Math.PI, r1 = 104, r2 = k % 5 === 0 ? 114 : 109;
            return <line key={k} className={x > 0.5 && k <= lit ? "on" : ""} x1={120 + r1 * Math.cos(an)} y1={125 - r1 * Math.sin(an)} x2={120 + r2 * Math.cos(an)} y2={125 - r2 * Math.sin(an)} />;
          })}
        </g>
        <path d="M30 125 A90 90 0 0 1 210 125" className="gw" />
        <path d="M30 125 A90 90 0 0 1 210 125" className="ga" pathLength={100} strokeDasharray={`${x} 100`} stroke={`url(#${id})`} />
        <circle className="gk" r="9" cx={kx} cy={ky} />
        <circle className="gk2" r="3.5" cx={kx} cy={ky} />
      </svg>
      <div className="gv">
        <b>{Math.round(x)}</b>
        <small>{label}</small>
        {sub ? <em>{sub}</em> : null}
      </div>
    </div>
  );
}

/** Concentric progress rings: [name, share 0..1, colour, note]. */
export function Rings({ items, center, sub }: { items: [string, number, string, string][]; center: string; sub: string }) {
  const S = 220, c = S / 2;
  const [on, setOn] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => setOn(true));
    return () => cancelAnimationFrame(r);
  }, []);
  return (
    <div className="rg">
      <svg viewBox={`0 0 ${S} ${S}`}>
        {items.map(([n, share, col, note], k) => {
          const r = 96 - k * 17, C2 = 2 * Math.PI * r;
          return (
            <g key={n}>
              <circle cx={c} cy={c} r={r} className="rbg" />
              <circle cx={c} cy={c} r={r} fill="none" stroke={col} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${on ? C2 * Math.max(0, Math.min(1, share)) : 0} ${C2}`} transform={`rotate(-90 ${c} ${c})`} className="rv" style={{ transition: `stroke-dasharray 1.5s cubic-bezier(0.16,1,0.3,1) ${0.2 + k * 0.1}s` }} {...tip({ t: n, foot: note })} />
            </g>
          );
        })}
        <text x={c} y={c + 4} textAnchor="middle" className="dv">
          {center}
        </text>
        <text x={c} y={c + 24} textAnchor="middle" className="ds2">
          {sub}
        </text>
      </svg>
      <div className="lg">
        {items.map(([n, share, col, note]) => (
          <div key={n} {...tip({ t: n, foot: note })}>
            <i style={{ background: col }} />
            <span>{n}</span>
            <b>{Math.round(share * 100)}%</b>
            <em>{note}</em>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Capsules: one tube per item, filled to its share. [name, share 0..1, colour, note] */
export function Capsule({ items }: { items: [string, number, string, string][] }) {
  return (
    <div className="cps">
      {items.map(([n, share, c, note]) => (
        <div key={n} {...tip({ t: n, foot: note })}>
          <div className="cpt">
            <b style={v({ height: `${Math.max(6, Math.min(1, share) * 100)}%`, "--c": c })} />
          </div>
          <span>{n}</span>
          <small>{note}</small>
        </div>
      ))}
    </div>
  );
}

/** Horizontal bars, scaled to the largest. [name, value, colour, note] */
export function HBars({ items, fmt = (n: number) => n.toLocaleString(), max }: { items: [string, number, string?, string?][]; fmt?: (n: number) => string; max?: number }) {
  const mx = max ?? Math.max(1e-9, ...items.map((x) => x[1]));
  return (
    <div className="hb">
      {items.map(([n, val, c, note]) => (
        <div key={n} {...tip({ t: n, foot: `${fmt(val)}${note ? ` · ${note}` : ""}` })}>
          <span>{n}</span>
          <em>
            <b style={v({ width: `${Math.max(0, Math.min(100, (val / mx) * 100))}%`, "--c": c ?? PAL.gold })} />
          </em>
          <small>{fmt(val)}</small>
        </div>
      ))}
    </div>
  );
}

const TICK_WORD: Record<string, string> = { ok: "Flowing", late: "Late", leak: "Broken", off: "Off" };
/** A row of ticks, one per item, coloured by state. */
export function Ticks({ states, labels }: { states: ("ok" | "late" | "leak" | "off")[]; labels?: string[] }) {
  return (
    <div className="tk">
      {states.map((s, k) => (
        <i key={k} className={s} {...tip({ t: labels?.[k] ?? "", foot: TICK_WORD[s] })} />
      ))}
    </div>
  );
}

/** A donut with a centre figure and a legend. [name, value, colour] */
export function Donut({ parts, center, sub, fmt = (n: number) => n.toLocaleString() }: { parts: [string, number, string][]; center: string; sub: string; fmt?: (n: number) => string }) {
  const tot = parts.reduce((s, p) => s + p[1], 0) || 1;
  const R = 82, r = 58, S = 200;
  let a = -Math.PI / 2;
  const P = (ang: number, rr: number) => `${S / 2 + Math.cos(ang) * rr},${S / 2 + Math.sin(ang) * rr}`;
  const live = parts.filter((p) => p[1] > 0);
  return (
    <div className="dn3">
      <svg viewBox={`0 0 ${S} ${S}`}>
        <circle cx="100" cy="100" r={R + 8} className="dring" />
        {live.map(([n, val, c]) => {
          const gap = live.length > 1 ? 0.025 : 0;
          const span = Math.min((val / tot) * Math.PI * 2, Math.PI * 2 - 0.001);
          const a1 = a + span - gap;
          const Lg = a1 - a > Math.PI ? 1 : 0;
          const d = `M${P(a, R)} A${R},${R} 0 ${Lg} 1 ${P(a1, R)} L${P(a1, r)} A${r},${r} 0 ${Lg} 0 ${P(a, r)} Z`;
          const mid = (a + a1) / 2;
          a = a1 + gap;
          return <path key={n} d={d} fill={c} style={v({ "--tx": `${Math.cos(mid) * 5}px`, "--ty": `${Math.sin(mid) * 5}px` })} {...tip({ t: n, rows: [[c, fmt(val), `${Math.round((val / tot) * 100)}%`]] })} />;
        })}
        <text x="100" y="100" textAnchor="middle" className="dv">
          {center}
        </text>
        <text x="100" y="121" textAnchor="middle" className="ds2">
          {sub}
        </text>
      </svg>
      <div className="lg">
        {parts.map(([n, val, c]) => (
          <div key={n}>
            <i style={{ background: c }} />
            <span>{n}</span>
            <b>{fmt(val)}</b>
            <em>{Math.round((val / tot) * 100)}%</em>
          </div>
        ))}
      </div>
    </div>
  );
}

/** A plain table in the concept's style. */
export function Table({ cols, rows }: { cols: string[]; rows: { k: string; c: ReactNode[] }[] }) {
  return (
    <div className="tb">
      <table>
        <thead>
          <tr>
            {cols.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.k}>
              {r.c.map((x, k) => (
                <td key={k} data-l={k ? cols[k] : undefined}>
                  {x}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** A quiet list row: a dot, a title, a mono line, something on the right. */
export function Al({ c, title, line, right, href }: { c: string; title: string; line?: string; right?: ReactNode; href?: string | null }) {
  const body = (
    <>
      <i style={{ background: c, color: c }} />
      <div>
        <b>{title}</b>
        {line ? <small>{line}</small> : null}
      </div>
      {right ?? <span />}
    </>
  );
  return href ? (
    <a className="al" href={href} target="_blank" rel="noreferrer">
      {body}
    </a>
  ) : (
    <div className="al">{body}</div>
  );
}

/** Stacked day bars (the ledger's days): each column a day, each band a provider. */
export function DayBars({ days, bands, fmt, axis, h = 220 }: { days: { label: string; parts: number[] }[]; bands: [string, string][]; fmt: (n: number) => string; axis?: (n: number) => string; h?: number }) {
  // Drawn at the size it shows, so its labels never stretch or squash.
  const el = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(1000);
  useEffect(() => {
    if (!el.current) return;
    const ro = new ResizeObserver(([e]) => e && e.contentRect.width > 0 && setW(Math.round(e.contentRect.width)));
    ro.observe(el.current);
    return () => ro.disconnect();
  }, []);
  const L = 56, B = 22, T = 10, n = Math.max(1, days.length);
  const step4 = niceStep(Math.max(1e-9, ...days.map((d) => d.parts.reduce((s, x) => s + x, 0))) / 4);
  const top = step4 * 4 * 1.04;
  const Y = (val: number) => T + (1 - val / top) * (h - T - B);
  const bw = (W - L) / n;
  const step = Math.ceil(n / Math.max(2, Math.min(8, Math.floor((W - L) / 56))));
  return (
    <svg ref={el} className="ch3" viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={{ height: h }}>
      {[0, 1, 2, 3, 4].map((f) => (
        <g key={f}>
          <line x1={L} x2={W} y1={Y(step4 * f)} y2={Y(step4 * f)} className="gl" />
          <text x={L - 8} y={Y(step4 * f) + 3} className="axis" textAnchor="end">
            {(axis ?? fmt)(step4 * f)}
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        let acc = 0;
        return (
          <g key={d.label} className="gb" style={{ animationDelay: `${Math.round((i / n) * 420)}ms` }} {...tip({ t: d.label, rows: bands.map(([c, nm], k) => [c, nm, fmt(d.parts[k] ?? 0)] as [string, string, string]) })}>
            {d.parts.map((val, k) => {
              const y1 = Y(acc + val), y0 = Y(acc);
              acc += val;
              return <rect key={k} x={L + i * bw + bw * 0.2} y={y1} width={bw * 0.6} height={Math.max(0, y0 - y1)} rx={k === d.parts.length - 1 ? 3 : 0} fill={bands[k]?.[0] ?? PAL.gold} fillOpacity={0.85} />;
            })}
            <rect x={L + i * bw} y={T} width={bw} height={h - T - B} fill="transparent" />
          </g>
        );
      })}
      {days.map((d, i) =>
        (i % step === 0 && n - 1 - i >= step * 0.8) || i === n - 1 ? (
          <text key={d.label} x={i === n - 1 && n > 8 ? W : L + i * bw + bw / 2} y={h - 4} className="axis" textAnchor={i === n - 1 && n > 8 ? "end" : "middle"}>
            {d.label}
          </text>
        ) : null,
      )}
    </svg>
  );
}

/** The round step (1, 2, 2.5 or 5 times a power of ten) at or above a number, so an axis reads in plain figures. */
export function niceStep(x: number): number {
  const p = 10 ** Math.floor(Math.log10(x));
  return ([1, 2, 2.5, 5].find((m) => m * p >= x * 0.999) ?? 10) * p;
}

const still = () => isLite() || matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A number that counts up to its value when it first shows, and moves to a new one when it changes. */
export function useCount(to: number): number {
  const [x, setX] = useState(() => (still() ? to : 0));
  const from = useRef(0);
  useEffect(() => {
    if (still()) {
      from.current = to;
      setX(to);
      return;
    }
    const a = from.current;
    const t0 = performance.now();
    let raf = 0;
    const step = (now: number) => {
      const q = Math.min(1, Math.max(0, (now - t0) / 1100));
      from.current = a + (to - a) * (1 - (1 - q) ** 4);
      setX(from.current);
      if (q < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return x;
}

/**
 * A plan's period as a line running down: full at its start, a dot for each reading, the pace carried on in dots, and
 * a dashed line where an even pace would be. Percent left up the side, days along the bottom.
 */
export function Burn({ start, end, now, points, out, c, h = 190 }: { start: number; end: number; now: number; points: { at: number; left: number }[]; out: number | null; c: string; h?: number }) {
  const el = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(1000);
  useEffect(() => {
    if (!el.current) return;
    const ro = new ResizeObserver(([e]) => e && e.contentRect.width > 0 && setW(Math.round(e.contentRect.width)));
    ro.observe(el.current);
    return () => ro.disconnect();
  }, []);
  const L = 42, B = 22, T = 10, R = 8;
  const X = (at: number) => L + ((at - start) / (end - start)) * (W - L - R);
  const Y = (left: number) => T + (1 - left / 100) * (h - T - B);
  const line = [{ at: start, left: 100 }, ...points];
  const last = line[line.length - 1]!;
  // Where the pace leads: empty at `out`, or whatever is left by the reset.
  const gone = last.at - start;
  const to = out !== null ? { at: Math.max(out, last.at), left: 0 } : { at: end, left: gone > 0 ? Math.max(0, 100 - ((100 - last.left) * (end - start)) / gone) : 100 };
  const days: number[] = [];
  for (let d = new Date(start).setHours(24, 0, 0, 0); d < end; d = new Date(d).setHours(24, 0, 0, 0)) days.push(d);
  const d = (ps: { at: number; left: number }[]) => ps.map((p, i) => `${i ? "L" : "M"}${X(p.at).toFixed(1)} ${Y(p.left).toFixed(1)}`).join(" ");
  const when = (at: number) => new Date(at).toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" });
  return (
    <svg ref={el} className="ch3 brn" viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" style={v({ height: h, "--c": c })} role="img" aria-label={`${Math.round(last.left)}% left at the last reading, ${when(last.at)}`}>
      {[0, 50, 100].map((p) => (
        <g key={p}>
          <line x1={L} x2={W - R} y1={Y(p)} y2={Y(p)} className="gl" />
          <text x={L - 8} y={Y(p) + 4} className="axis" textAnchor="end">
            {p}%
          </text>
        </g>
      ))}
      {days.map((at, i) => {
        const mid = (X(at) + X(Math.min(end, days[i + 1] ?? end))) / 2;
        return (
          <g key={at}>
            <line x1={X(at)} x2={X(at)} y1={T} y2={h - B} className="gv2" />
            {(days[i + 1] ?? end) - at > 43_200_000 ? (
              <text x={mid} y={h - 5} className="axis" textAnchor="middle">
                {new Date(at).toLocaleDateString("en-US", { weekday: "short" })}
              </text>
            ) : null}
          </g>
        );
      })}
      <path d={d([{ at: start, left: 100 }, { at: end, left: 0 }])} className="bev" />
      <path d={`${d(line)} L${X(last.at).toFixed(1)} ${Y(0)} L${X(start)} ${Y(0)} Z`} className="bfl" />
      <path d={d([last, to])} className="bpr" />
      <path d={d(line)} className="bln" pathLength={1} />
      {now > start && now < end ? <line x1={X(now)} x2={X(now)} y1={T} y2={h - B} className="bnw" /> : null}
      {points.map((p, i) => (
        <g key={p.at} {...tip({ t: when(p.at), rows: [[c, "Left", `${Math.round(p.left)}%`], ["", "Used", `${Math.round(100 - p.left)}%`]] })}>
          <circle cx={X(p.at)} cy={Y(p.left)} r={i === points.length - 1 ? 5 : 3.5} className={i === points.length - 1 ? "bdt on" : "bdt"} />
          <circle cx={X(p.at)} cy={Y(p.left)} r="18" fill="transparent" />
        </g>
      ))}
    </svg>
  );
}

/** A small figure with a label, for a row of plain numbers inside a panel. */
export function Fig({ n, label, c }: { n: string; label: string; c?: string }) {
  return (
    <div className="b3fig" style={c ? v({ "--c": c }) : undefined}>
      <b>{n}</b>
      <span>{label}</span>
    </div>
  );
}

export const ago = (t: number | null | undefined, now: number) => {
  if (!t) return "never";
  const m = Math.round((now - t) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
};
