import { createContext, useContext, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { navigateTo } from "../../../apps/world/src/route.ts";
import { Icon, type IconName } from "./icons.tsx";

/** The small pieces Home's pages are made of. */

/** A CSS custom property on an element, typed. */
export const css = (v: Record<`--${string}` | string, string | number | undefined>): CSSProperties => v as CSSProperties;

/** A ring that fills. */
export function Ring({ v, s = 36, w = 2.4 }: { v: number; s?: number; w?: number }) {
  const r = s / 2 - w, c = 2 * Math.PI * r;
  return (
    <svg className="r" viewBox={`0 0 ${s} ${s}`} width={s} height={s} fill="none" strokeWidth={w} aria-hidden="true">
      <circle cx={s / 2} cy={s / 2} r={r} stroke="#ffffff22" />
      <circle cx={s / 2} cy={s / 2} r={r} stroke="var(--c,var(--g))" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(1, Math.max(0, v)))} />
    </svg>
  );
}

/** What stands at the right of a panel's title on Home (its snooze); nothing elsewhere. */
export const PanelExtra = createContext<ReactNode>(null);

export function Card({ k, cls = "", a, children }: { k?: string; cls?: string; a?: string; children: ReactNode }) {
  return (
    <section className={`c hm-gl ${cls}`} data-c={k} style={a ? css({ "--a": a }) : undefined}>
      {children}
    </section>
  );
}
export function Head({ t, children }: { t: ReactNode; children?: ReactNode }) {
  const extra = useContext(PanelExtra);
  return (
    <div className="hd">
      <h2>{t}</h2>
      <span className="hdr">
        {children}
        {extra}
      </span>
    </div>
  );
}
/** The same line with a tag in place of the title. */
export function TagHead({ c, t, icon, children }: { c: string; t: string; icon?: IconName; children?: ReactNode }) {
  const extra = useContext(PanelExtra);
  return (
    <div className="hd">
      <span className="hm-tag" style={css({ "--c": c })}>
        {icon ? <Icon n={icon} /> : <i />}
        {t}
      </span>
      <span className="hdr">
        {children}
        {extra}
      </span>
    </div>
  );
}

const plain = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
/** A link inside the Desk. */
export function Go({ to, children, cls = "go", icon = "go", title }: { to: string; children?: ReactNode; cls?: string; icon?: IconName | null; title?: string }) {
  return (
    <a
      className={cls}
      href={to}
      title={title}
      onClick={(e) => {
        if (!plain(e)) return;
        e.preventDefault();
        navigateTo(to);
      }}
    >
      {children}
      {icon && <Icon n={icon} />}
    </a>
  );
}
export const GoBtn = ({ on, children, icon = "go" }: { on: () => void; children: ReactNode; icon?: IconName }) => (
  <button type="button" className="go" onClick={on}>
    {children}
    <Icon n={icon} />
  </button>
);

export function Seg<T extends string>({ v, opts, on, sm, label }: { v: T; opts: ReadonlyArray<readonly [T, string]>; on: (v: T) => void; sm?: boolean; label: string }) {
  return (
    <div className={`seg ${sm ? "sm" : ""}`} role="group" aria-label={label}>
      {opts.map(([k, n]) => (
        <button key={k} type="button" aria-pressed={v === k} onClick={() => on(k)}>
          {n}
        </button>
      ))}
    </div>
  );
}
export function Chp({ on, act, c, icon, children }: { on?: boolean; act: () => void; c?: string; icon?: IconName; children: ReactNode }) {
  return (
    <button type="button" className="chp" aria-pressed={on} style={c ? css({ "--c": c }) : undefined} onClick={act}>
      {icon ? <Icon n={icon} /> : c && <i />}
      {children}
    </button>
  );
}
export function Stp({ less, more, children, names = ["Less", "More"], icons = ["minus", "plus"] }: { less: () => void; more: () => void; children: ReactNode; names?: [string, string]; icons?: [IconName, IconName] }) {
  return (
    <div className="stp">
      <button type="button" aria-label={names[0]} onClick={less}>
        <Icon n={icons[0]} />
      </button>
      {typeof children === "string" ? <b>{children}</b> : children}
      <button type="button" aria-label={names[1]} onClick={more}>
        <Icon n={icons[1]} />
      </button>
    </div>
  );
}
export const Row = ({ t, children }: { t: string; children: ReactNode }) => (
  <div className="rw">
    <span>{t}</span>
    {children}
  </div>
);
/** A step to tick. */
export function Step({ done, on, c, off, children }: { done: boolean; on: () => void; c?: string; off?: () => void; children: ReactNode }) {
  return (
    <div className="msw">
      <button type="button" className={`ms ${done ? "done" : ""}`} aria-pressed={done} style={c ? css({ "--c": c }) : undefined} onClick={on}>
        <span className="hm-bx">
          <Icon n="check" />
        </span>
        <span>{children}</span>
      </button>
      {off && (
        <button type="button" className="rmx" aria-label="Take it off" onClick={off}>
          <Icon n="x" />
        </button>
      )}
    </div>
  );
}
/** One line to type in. `read` shows what it understood, under the box. */
export function AddLine({ hint, label, on, read, sm, start = "" }: { hint: string; label: string; on: (v: string) => void; read?: (v: string) => ReactNode; sm?: boolean; start?: string }) {
  const [v, set] = useState(start);
  return (
    <form
      className={`add ${sm ? "sm" : ""} ${read ? "nlf" : ""}`}
      onSubmit={(e) => {
        e.preventDefault();
        if (!v.trim()) return;
        on(v.trim());
        set("");
      }}
    >
      <input value={v} placeholder={hint} aria-label={label} maxLength={200} onChange={(e) => set(e.target.value)} />
      {read && <div className="nlp">{v.trim() ? read(v) : null}</div>}
      <button type="submit" aria-label="Add">
        <Icon n="plus" />
      </button>
    </form>
  );
}
export const Bar = ({ v }: { v: number }) => (
  <div className="pb">
    <i style={css({ "--v": Math.round(Math.min(1, Math.max(0, v)) * 100) })} />
  </div>
);
export const Title = ({ t, sub, children }: { t: ReactNode; sub?: ReactNode; children?: ReactNode }) => (
  <div className="hm-pt cp">
    <div>
      <h1>{t}</h1>
      {sub && <p>{sub}</p>}
    </div>
    {children && <div className="acts">{children}</div>}
  </div>
);
/** Any field that is saved when he leaves it. */
export function Field({ v, on, label, hint, big, type = "text" }: { v: string; on: (v: string) => void; label: string; hint?: string; big?: boolean; type?: string }) {
  return (
    <input
      key={v}
      className={big ? "fld big1" : "fld"}
      type={type}
      defaultValue={v}
      placeholder={hint}
      aria-label={label}
      maxLength={300}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => e.target.value.trim() !== v && on(e.target.value.trim())}
      onChange={type === "date" || type === "datetime-local" ? (e) => e.target.value && on(e.target.value) : undefined}
    />
  );
}
