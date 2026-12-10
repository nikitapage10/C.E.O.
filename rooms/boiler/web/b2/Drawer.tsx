import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { entityOf, type GraphCtx, type Item, type Ref } from "../../data/graph.ts";
import { useInspect } from "./inspect.ts";
import { useScrub, useShowcase } from "./showcase.ts";

/**
 * The shared detail drawer (#1341): whatever entity is open on any Boiler page, with its facts, then each relation as
 * a row you can follow (agent → tool → integration → boundary → threat → control → evidence). The breadcrumb keeps
 * the trail, Back steps out, Esc closes, and focus goes into the drawer and back to where it came from. In showcase
 * mode residual-risk lines fold away and the home's brands read as generic devices.
 */

const SENSITIVE = new Set(["Residual risk", "What crosses it"]);

export function Drawer({ ctx }: { ctx: GraphCtx }) {
  const stack = useInspect((s) => s.stack);
  const follow = useInspect((s) => s.follow);
  const back = useInspect((s) => s.back);
  const close = useInspect((s) => s.close);
  const showcase = useShowcase((s) => s.on);
  const sc = useScrub();
  const panel = useRef<HTMLDivElement>(null);
  const returnTo = useRef<Element | null>(null);
  const top = stack[stack.length - 1];
  const open = !!top;

  useEffect(() => {
    if (!open) return;
    returnTo.current = document.activeElement;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => {
      window.removeEventListener("keydown", onKey, true);
      const el = returnTo.current as HTMLElement | null;
      el?.focus?.();
    };
  }, [open, close]);
  useEffect(() => {
    panel.current?.querySelector<HTMLElement>(".b2-drawer-body")?.scrollTo?.(0, 0);
    panel.current?.focus();
  }, [top]);

  if (!top) return null;
  const e = entityOf(top, ctx);
  const titleOf = (r: Ref) => sc(entityOf(r, ctx)?.title ?? r.id);

  return createPortal(
    <>
      <div className="b2-drawer-scrim" onClick={close} aria-hidden="true" />
      <div className="b2-drawer b2" role="dialog" aria-modal="true" aria-label={e ? sc(e.title) : "Detail"} ref={panel} tabIndex={-1}>
        <div className="b2-drawer-top">
          {stack.length > 1 ? (
            <button type="button" className="b2-iconbtn" onClick={back} aria-label="Back">
              <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </button>
          ) : null}
          <nav className="b2-crumbs" aria-label="Trail">
            {stack.map((r, i) => (
              <span key={i} style={{ display: "contents" }}>
                {i > 0 && <span aria-hidden="true">›</span>}
                {i < stack.length - 1 ? (
                  <button type="button" onClick={() => useInspect.setState({ stack: stack.slice(0, i + 1) })} title={titleOf(r)}>
                    {titleOf(r)}
                  </button>
                ) : (
                  <span aria-current="true" style={{ color: "var(--b2-fg2)", overflow: "hidden", textOverflow: "ellipsis" }}>{titleOf(r)}</span>
                )}
              </span>
            ))}
          </nav>
          <button type="button" className="b2-iconbtn" onClick={close} aria-label="Close">
            <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
          </button>
        </div>
        <div className="b2-drawer-body">
          {!e ? (
            <p className="b2-dsum">This item isn't loaded yet.</p>
          ) : (
            <div key={`${top.kind}:${top.id}`} className="b2-rise">
              <p className="b2-kicker" style={{ margin: 0 }}>{e.kicker}</p>
              <h2 className="b2-dtitle">{sc(e.title)}</h2>
              <p className="b2-dsum">{sc(e.summary)}</p>
              {e.facts.length ? (
                <dl className="b2-facts">
                  {e.facts.map((f) => (
                    <div key={f.k}>
                      <dt>{f.k}</dt>
                      <dd className={f.mono ? "b2-mono" : undefined}>{sc(f.v)}</dd>
                    </div>
                  ))}
                </dl>
              ) : null}
              {e.sections
                .filter((s) => s.items.length)
                .map((s) =>
                  showcase && SENSITIVE.has(s.title) ? (
                    <section key={s.title} className="b2-dsec">
                      <h4>{s.title}</h4>
                      <p className="b2-link">
                        <span className="b2-dot" />
                        <span>Folded away in showcase mode.</span>
                      </p>
                    </section>
                  ) : (
                    <section key={s.title} className="b2-dsec">
                      <h4>{s.title}</h4>
                      {s.items.map((it, i) => (
                        <Row key={i} it={it} sc={sc} onFollow={follow} />
                      ))}
                    </section>
                  ),
                )}
            </div>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}

function Row({ it, sc, onFollow }: { it: Item; sc: (t: string) => string; onFollow: (r: Ref) => void }) {
  const inner = (
    <>
      <span className={`b2-dot${it.tone ? ` is-${it.tone}` : ""}`} style={it.tone ? undefined : { background: "var(--b2-line2)" }} />
      <span className={it.mono ? "b2-mono" : undefined}>
        {sc(it.label)}
        {it.sub ? <small>{sc(it.sub)}</small> : null}
      </span>
      {it.ref ? <em aria-hidden="true">›</em> : it.href ? <em aria-hidden="true">↗</em> : null}
    </>
  );
  if (it.ref) {
    const r = it.ref;
    return (
      <button type="button" className="b2-link" onClick={() => onFollow(r)}>
        {inner}
      </button>
    );
  }
  if (it.href)
    return (
      <a className="b2-link" href={it.href} target="_blank" rel="noopener noreferrer">
        {inner}
      </a>
    );
  return <div className="b2-link">{inner}</div>;
}
