import { useState } from "react";
import type { HallRead } from "../../../api/_foundry/line.ts";
import { modelWords, usd, type Job } from "../data/hall.ts";
import { when } from "./JobPanel.tsx";

/** What the threads used: a bar a day (one tap for that day's threads), then the jobs in the hall by how much they took. */
export function UsagePanel({ read, jobs, now, onOpen }: { read: HallRead; jobs: readonly Job[]; now: number; onOpen: (id: string) => void }) {
  const { days } = read, top = Math.max(...days.map((d) => d.usd), 1);
  const [at, setAt] = useState<string | null>(null);
  const day = days.find((d) => d.day === at) ?? days.at(-1);
  const label = (d: string, o: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
  const by = jobs.filter((j) => j.usd !== null).sort((a, b) => b.usd! - a.usd!), most = by[0]?.usd ?? 1;
  return (
    <>
      <h2>Usage</h2>
      <p className="fh-lead">What the threads&apos; tokens would cost at list price. Your plan isn&apos;t billed for it.</p>
      {day ? (
        <section className="fh-days" aria-label="By day">
          <p className="fh-day">
            <strong>{usd(day.usd)}</strong>
            <span>{label(day.day, { weekday: "long", month: "long", day: "numeric" })}</span>
          </p>
          {days.length > 1 && (
            <div className="fh-bars">
              {days.map((d) => (
                <button key={d.day} type="button" aria-pressed={d === day} aria-label={`${label(d.day)}, ${usd(d.usd)}`} title={`${label(d.day)}: ${usd(d.usd)}`} onClick={() => setAt(d.day)}>
                  <i style={{ height: `${Math.max(1.5, (d.usd / top) * 100)}%` }} />
                  <span>{label(d.day, { day: "numeric" })}</span>
                </button>
              ))}
            </div>
          )}
          <ul className="fh-rows">
            {day.by.slice(0, 6).map((b) => (
              <li key={b.id}>
                <span>{b.title}</span>
                <b>{usd(b.usd)}</b>
              </li>
            ))}
          </ul>
          {days.length === 1 && <p className="fh-small">Days are counted from {label(day.day)}. A chart grows here as they add up.</p>}
        </section>
      ) : (
        <p className="fh-small">No day has been counted yet.</p>
      )}
      {by.length > 0 && (
        <section aria-label="By job">
          <h3>Jobs in the hall</h3>
          <ul className="fh-rows is-jobs">
            {by.map((j) => (
              <li key={j.id}>
                <button type="button" onClick={() => onOpen(j.id)}>
                  <span>
                    {j.name}
                    <small>{modelWords(j.model)}</small>
                  </span>
                  <b>{usd(j.usd!)}</b>
                  <i style={{ transform: `scaleX(${j.usd! / most})` }} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {read.usageAt && <p className="fh-small">Last read {when(read.usageAt, now)}. A thread&apos;s usage covers everything it did, not one job alone.</p>}
      <a className="fh-btn" href="/boiler/tokenomics">
        All usage in Tokenomics
      </a>
    </>
  );
}
