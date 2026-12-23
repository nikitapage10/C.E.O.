import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { useIsPhone } from "@ceo/engine/web/phone.ts";

/**
 * A two-column thread graph in the Map's language (#1341): each link is a loose bundle of hairlines, colour meaning
 * health only. Touch a thread and it resonates like the Map's chosen pull style: its strands hum as a plucked string
 * (each strand one harmonic, strongest where you touched), light runs from the touch to both dots, the dots ring,
 * and every thread sharing those dots hums faintly. Labels rise as the cursor nears them.
 */

export interface RNode {
  id: string;
  label: string;
  sub?: string;
}
export interface RLink {
  a: string;
  b: string;
  st: "ok" | "late" | "leak" | "off";
  note?: string;
}

const COL: Record<RLink["st"], string> = { ok: "232,196,128", late: "246,162,60", leak: "255,90,70", off: "120,116,108" };
const STRANDS = 5, SEG = 28;

interface GraphProps {
  left: RNode[];
  right: RNode[];
  links: RLink[];
  row?: number;
  rowR?: number;
  labelW?: number;
  leftTitle: string;
  rightTitle: string;
}

const WORD: Record<RLink["st"], string> = { ok: "flowing", late: "late", leak: "broken", off: "off" };
const worst = (ls: RLink[]): RLink["st"] => (ls.some((l) => l.st === "leak") ? "leak" : ls.some((l) => l.st === "late") ? "late" : ls.every((l) => l.st === "off") ? "off" : "ok");

/** The graph, or on a phone the same threads as a list: two columns of names don't fit there (#1380). */
export function ResonateGraph(p: GraphProps) {
  return useIsPhone() ? <ThreadList {...p} /> : <ThreadGraph {...p} />;
}

/** One row per left-hand node. Tap it and its threads hang below it, the ones that need a look first. */
function ThreadList({ left, right, links, rightTitle }: GraphProps) {
  const rows = left.map((n) => ({ n, ls: links.filter((l) => l.a === n.id && right.some((r) => r.id === l.b)) }));
  const needy = rows.find((r) => r.ls.some((l) => l.st === "leak" || l.st === "late")) ?? rows.find((r) => r.ls.length && r.ls.length <= 6); // a short one shows what a tap does
  const [pick, setPick] = useState<string | null | undefined>(undefined);
  const open = pick === undefined ? needy?.n.id : pick;
  const rank = { leak: 0, late: 1, ok: 2, off: 3 };
  return (
    <ul className="rsl">
      {rows.map(({ n, ls }) => {
        const on = open === n.id && ls.length > 0;
        const st = worst(ls);
        return (
          <li key={n.id} style={{ "--c": `rgb(${COL[st]})` } as CSSProperties}>
            <button type="button" aria-expanded={on} disabled={!ls.length} onClick={() => setPick(on ? null : n.id)}>
              <i />
              <span>
                <b>{n.label}</b>
                {n.sub ? <small>{n.sub}</small> : null}
              </span>
              <em aria-label={`${ls.length} ${rightTitle.toLowerCase()}`}>{ls.length}</em>
            </button>
            {on ? (
              <ul aria-label={`${n.label}: ${rightTitle}`}>
                {[...ls].sort((a, b) => rank[a.st] - rank[b.st]).map((l) => {
                  const r = right.find((x) => x.id === l.b);
                  return (
                    <li key={l.b} style={{ "--c": `rgb(${COL[l.st]})` } as CSSProperties}>
                      <b>{r?.label ?? l.b}</b>
                      {r?.sub ? <small>{r.sub}</small> : null}
                      {l.st === "ok" ? null : <em>{WORD[l.st]}</em>}
                    </li>
                  );
                })}
              </ul>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function ThreadGraph({ left, right, links, row = 34, rowR = row, labelW = 210, leftTitle, rightTitle }: GraphProps) {
  const host = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [W, setW] = useState(900);
  const H = Math.max(left.length * row, right.length * rowR) + 40;
  useEffect(() => {
    const el = host.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.max(420, el.clientWidth)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const narrow = W < 640;
  const lw = narrow ? 120 : labelW;
  const x0 = lw, x1 = W - lw;
  const ly = useMemo(() => {
    const off = (H - 40 - left.length * row) / 2 + 30;
    return Object.fromEntries(left.map((n, i) => [n.id, off + i * row + row / 2]));
  }, [left, row, H]);
  const ry = useMemo(() => {
    const off = (H - 40 - right.length * rowR) / 2 + 30;
    return Object.fromEntries(right.map((n, i) => [n.id, off + i * rowR + rowR / 2]));
  }, [right, rowR, H]);
  const live = useMemo(() => links.filter((l) => ly[l.a] != null && ry[l.b] != null), [links, ly, ry]);

  // Each strand's resting shape: a cubic from dot to dot, loosened in the middle by its own small offset.
  const geo = useMemo(
    () =>
      live.map((l, li) => {
        const ya = ly[l.a] ?? 0, yb = ry[l.b] ?? 0;
        const strands = Array.from({ length: STRANDS }, (_, k) => {
          const spread = (k - (STRANDS - 1) / 2) * (2.2 + ((li * 7 + k * 3) % 5) * 0.5);
          const pts: [number, number][] = [];
          for (let s = 0; s <= SEG; s++) {
            const t = s / SEG, u = 1 - t;
            const cx0 = x0 + (x1 - x0) * 0.42, cx1 = x0 + (x1 - x0) * 0.58;
            const x = u * u * u * x0 + 3 * u * u * t * cx0 + 3 * u * t * t * cx1 + t * t * t * x1;
            const y = u * u * u * ya + 3 * u * u * t * ya + 3 * u * t * t * yb + t * t * t * yb;
            pts.push([x, y + spread * Math.sin(Math.PI * t)]);
          }
          return pts;
        });
        return { l, strands, ya, yb };
      }),
    [live, ly, ry, x0, x1],
  );

  const st = useRef({ mx: -1e4, my: -1e4, hot: -1, t0: 0.5, e: 0, ring: 0, raf: 0, time: 0 });
  const paths = useRef<(SVGPathElement | null)[][]>([]);
  const beads = useRef<(SVGCircleElement | null)[]>([]);
  const rings = useRef<(SVGCircleElement | null)[]>([]);
  const labels = useRef<Map<string, SVGGElement>>(new Map());
  const [hot, setHot] = useState(-1);

  useEffect(() => {
    const el = svg.current;
    if (!el) return;
    const S = st.current;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const d = (pts: [number, number][]) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("");
    const shares = (i: number, j: number) => i !== j && (geo[i]?.l.a === geo[j]?.l.a || geo[i]?.l.b === geo[j]?.l.b);
    const frame = (now: number) => {
      S.raf = 0;
      S.time = now / 1000;
      const want = S.hot >= 0 ? 1 : 0;
      S.e += (want - S.e) * 0.08;
      S.ring *= 0.94;
      geo.forEach((g, i) => {
        const self = i === S.hot;
        const amp = reduce ? 0 : S.e * (self ? 7 : S.hot >= 0 && shares(i, S.hot) ? 1.6 : 0);
        const ps = paths.current[i];
        if (!ps) return;
        g.strands.forEach((pts, k) => {
          const p = ps[k];
          if (!p) return;
          if (amp > 0.02) {
            const n = k + 1, w = 5 + n * 2.3;
            const out = pts.map(([x, y], s) => {
              const t = s / SEG;
              const near = Math.exp(-(((t - S.t0) / 0.38) ** 2));
              const loose = k % 2 === 1 ? Math.sin(Math.PI * t) ** 0.6 : 1;
              return [x, y + (amp / n) * 2.2 * Math.sin(n * Math.PI * t) * Math.sin(w * S.time + k) * (0.35 + 0.65 * near) * loose] as [number, number];
            });
            p.setAttribute("d", d(out));
          } else if (p.dataset.rest !== "1") {
            p.setAttribute("d", d(pts));
          }
          p.dataset.rest = amp > 0.02 ? "0" : "1";
          const base = g.l.st === "off" ? 0.16 : 0.26;
          const op = S.hot < 0 ? base : self ? 0.55 + 0.35 * S.e : shares(i, S.hot) ? base + 0.08 : base * (1 - 0.7 * S.e);
          p.setAttribute("stroke-opacity", op.toFixed(3));
        });
        // Light runs from the touch to both dots.
        const bd = beads.current[i];
        if (bd) {
          if (self && S.e > 0.1 && !reduce) {
            const run = (S.time * 0.55) % 1;
            const side = Math.floor(S.time * 0.55) % 2 === 0;
            const t = side ? S.t0 + (1 - S.t0) * run : S.t0 * (1 - run);
            const pts = g.strands[2] ?? g.strands[0];
            const idx = Math.max(0, Math.min(SEG, Math.round(t * SEG)));
            const q = pts?.[idx];
            if (q) {
              bd.setAttribute("cx", String(q[0]));
              bd.setAttribute("cy", String(q[1]));
              bd.setAttribute("opacity", String(S.e * Math.sin(Math.PI * run)));
            }
          } else bd.setAttribute("opacity", "0");
        }
      });
      // The touched thread's dots ring.
      const g = geo[S.hot];
      rings.current.forEach((r, k) => {
        if (!r) return;
        if (!g || reduce) return void r.setAttribute("opacity", "0");
        const ph = (S.time * 0.9 + k * 0.5) % 1;
        r.setAttribute("cx", String(k ? x1 : x0));
        r.setAttribute("cy", String(k ? g.yb : g.ya));
        r.setAttribute("r", String(4 + ph * 14));
        r.setAttribute("opacity", String(S.e * (1 - ph) * 0.8));
      });
      // Labels rise near the cursor and settle with distance.
      labels.current.forEach((lab) => {
        const y = Number(lab.dataset.y), x = Number(lab.dataset.x);
        const dist = Math.hypot(S.mx - x, (S.my - y) * 1.6);
        const k = Math.max(0, 1 - dist / 220);
        const lit = lab.dataset.lit === "1";
        lab.style.opacity = String(lit ? 1 : 0.42 + 0.58 * k);
        lab.style.transform = `translateY(${(-3 * k).toFixed(2)}px)`;
      });
      if (S.e > 0.01 || S.hot >= 0) S.raf = requestAnimationFrame(frame);
    };
    const kick = () => {
      if (!S.raf) S.raf = requestAnimationFrame(frame);
    };
    const move = (ev: PointerEvent) => {
      const r = el.getBoundingClientRect();
      S.mx = ((ev.clientX - r.left) / r.width) * W;
      S.my = ((ev.clientY - r.top) / r.height) * H;
      // Nearest thread to the cursor, ends included; nodes count as touching all their threads (the first one).
      let best = -1, bd = 18, bt = 0.5;
      geo.forEach((g, i) => {
        const pts = g.strands[2] ?? [];
        for (let s = 0; s <= SEG; s += 1) {
          const p = pts[s];
          if (!p) continue;
          const dd = Math.hypot(p[0] - S.mx, p[1] - S.my);
          if (dd < bd) {
            bd = dd;
            best = i;
            bt = s / SEG;
          }
        }
      });
      if (best !== S.hot) {
        S.hot = best;
        if (best >= 0) S.ring = 1;
        setHot(best);
      }
      if (best >= 0) S.t0 += (bt - S.t0) * 0.3;
      kick();
    };
    const leave = () => {
      S.mx = S.my = -1e4;
      S.hot = -1;
      setHot(-1);
      kick();
    };
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", leave);
    kick();
    return () => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      cancelAnimationFrame(S.raf);
      S.raf = 0;
    };
  }, [geo, W, H, x0, x1]);

  const g = hot >= 0 ? geo[hot] : null;
  const litL = g?.l.a, litR = g?.l.b;
  const name = (list: RNode[], id: string) => list.find((n) => n.id === id)?.label ?? id;
  const counts = (id: string, side: "a" | "b") => live.filter((l) => l[side] === id);

  return (
    <div className="rsg" ref={host}>
      <svg ref={svg} viewBox={`0 0 ${W} ${H}`} width="100%" height={H} style={{ display: "block", touchAction: "pan-y" }}>
        <text x={x0} y={14} className="rsg-h" textAnchor="end">
          {leftTitle}
        </text>
        <text x={x1} y={14} className="rsg-h">
          {rightTitle}
        </text>
        <g fill="none" strokeLinecap="round">
          {geo.map((gg, i) => (
            <g key={`${gg.l.a}>${gg.l.b}`} stroke={`rgb(${COL[gg.l.st]})`} strokeDasharray={gg.l.st === "leak" ? "6 5" : gg.l.st === "off" ? "2 5" : undefined}>
              {gg.strands.map((pts, k) => (
                <path
                  key={k}
                  ref={(p) => {
                    (paths.current[i] ??= [])[k] = p;
                  }}
                  d={pts.map((p, s) => `${s ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join("")}
                  strokeWidth={k === 2 ? 0.9 : 0.55}
                  strokeOpacity={gg.l.st === "off" ? 0.16 : 0.26}
                />
              ))}
            </g>
          ))}
        </g>
        {geo.map((gg, i) => (
          <circle key={i} ref={(c) => void (beads.current[i] = c)} r={2.6} fill="#fff4dc" opacity={0} style={{ filter: "drop-shadow(0 0 4px rgba(255,220,160,.9))" }} />
        ))}
        {[0, 1].map((k) => (
          <circle key={k} ref={(c) => void (rings.current[k] = c)} fill="none" stroke="rgb(255,226,170)" strokeWidth={0.8} opacity={0} />
        ))}
        {left.map((n) => {
          const y = ly[n.id] ?? 0, ls = counts(n.id, "a"), w = worst(ls);
          return (
            <g key={n.id} className="rsg-l" data-x={x0} data-y={y} data-lit={litL === n.id ? "1" : "0"} ref={(el) => void (el ? labels.current.set(`l:${n.id}`, el) : labels.current.delete(`l:${n.id}`))}>
              <circle cx={x0} cy={y} r={litL === n.id ? 4.5 : 3} fill={`rgb(${COL[w]})`} />
              <text x={x0 - 12} y={y + 4} textAnchor="end" className="rsg-n">
                {n.label}
              </text>
              {n.sub && !narrow ? (
                <text x={x0 - 12} y={y + 16} textAnchor="end" className="rsg-s">
                  {n.sub}
                </text>
              ) : null}
            </g>
          );
        })}
        {right.map((n) => {
          const y = ry[n.id] ?? 0, ls = counts(n.id, "b"), w = worst(ls);
          return (
            <g key={n.id} className="rsg-l" data-x={x1} data-y={y} data-lit={litR === n.id ? "1" : "0"} ref={(el) => void (el ? labels.current.set(`r:${n.id}`, el) : labels.current.delete(`r:${n.id}`))}>
              <circle cx={x1} cy={y} r={litR === n.id ? 4.5 : 3} fill={`rgb(${COL[w]})`} />
              <text x={x1 + 12} y={y + 4} className="rsg-n">
                {n.label}
              </text>
              {n.sub && !narrow && rowR >= 30 ? (
                <text x={x1 + 12} y={y + 16} className="rsg-s">
                  {n.sub.length > 34 ? `${n.sub.slice(0, 34).trimEnd()}…` : n.sub}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <div className="rsg-cap" aria-live="polite">
        {g ? (
          <>
            <b>{name(left, g.l.a)}</b> → <b>{name(right, g.l.b)}</b>
            <span className={`rsg-st is-${g.l.st}`}>{WORD[g.l.st]}</span>
            {g.l.note ? <small>{g.l.note}</small> : null}
          </>
        ) : (
          <small>Touch a thread to hear it: it hums, light runs to both ends, and the threads that share its ends hum with it.</small>
        )}
      </div>
    </div>
  );
}
