import { useEffect, useState } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { useDeskAuth } from "@ceo/engine/web/signin.ts";
import { emailLine, LATE_MS, startEmail, takeGmailReturn, useEmail, type EmailItem, type EmailStatus } from "../data/email.ts";
import "./email.css";

/**
 * The Relay page's Email section (#263), drawn as the receiver's log since #386: the mail Dialtone sorted as needing Nikita, each with its one-line summary,
 * the suggested step, Blasto's advice and a draft to copy; then FYI, folded. Private: the list is served only to the
 * passkey session, and every subject, sender, summary, advice and draft is wrapped in <Private> for Hide mode. Every
 * word in it came from someone's email or a model reading it, so it is drawn as text only, never as HTML or a link.
 * Nothing is ever sent, archived or deleted from here: the agent's Gmail access is read-only.
 */

const RETURN_TEXT: Record<string, string> = {
  connected: "Gmail is connected. Dialtone catches up on unread mail from the last two days, then watches new mail.",
  cancelled: "Connect Gmail was cancelled at Google. Nothing was connected.",
  refused: "That Connect Gmail link didn't match this session. Try again from here.",
  failed: "Google didn't hand over access. Try Connect Gmail again.",
};

export const ago = (at: number, now: number) => {
  const m = Math.max(0, Math.round((now - at) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
};

export function gmailHref(id: string) {
  return `https://mail.google.com/mail/u/0/#inbox/${id}`;
}

function CopyDraft({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="wv-btn is-sm"
      onClick={() => {
        void navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
          })
          .catch(() => undefined);
      }}
    >
      {copied ? "Copied" : "Copy draft"}
    </button>
  );
}

export function NeedsYou({ item, now, index }: { item: EmailItem; now: number; index: number }) {
  const done = useEmail((s) => s.done);
  const sealed = !!(item.advice || item.draft);
  return (
    <li className="em-item" data-sealed={sealed ? "" : undefined} style={{ "--i": Math.min(index, 8) } as React.CSSProperties}>
      <div className="em-stamp">
        <i className="rl-lamp" aria-hidden="true" />
        <time>{ago(item.at, now)}</time>
      </div>
      <div className="em-call">
        <b className="em-from">
          <Private>{item.from}</Private>
        </b>
        <p className="em-subject">
          <Private>{item.subject}</Private>
        </p>
        {item.summary && (
          <p className="em-summary">
            <Private>{item.summary}</Private>
          </p>
        )}
        {item.action && (
          <p className="em-action">
            <Private>{item.action}</Private>
          </p>
        )}
        {item.kind === "unsorted" && <p className="em-note">Came in while the agent was paused: not read by a model.</p>}
      </div>
      {sealed && (
        <div className="em-sealed">
          {item.advice && (
            <div className="em-advice">
              <span className="em-label">Blasto's advice</span>
              <p>
                <Private>{item.advice}</Private>
              </p>
            </div>
          )}
          {item.draft && (
            <div className="em-draft">
              <span className="em-label">A draft, to send yourself</span>
              <Private block as="p">
                {item.draft}
              </Private>
            </div>
          )}
        </div>
      )}
      <div className="em-do">
        {item.draft && <CopyDraft text={item.draft} />}
        <a className="wv-btn is-sm" href={gmailHref(item.id)} target="_blank" rel="noopener noreferrer">
          Open in Gmail
        </a>
        <button type="button" className="wv-btn is-sm" onClick={() => void done(item.id)}>
          Done
        </button>
      </div>
    </li>
  );
}

function StateLine({ status, now }: { status: EmailStatus; now: number }) {
  if (status.agent === "paused") return <p className="em-state is-warn">Email agent paused: monthly cap reached. New mail is still counted ({status.unsorted} so far) and waits for next month.</p>;
  if (status.gmail === "refused") return <p className="em-state is-bad">Google stopped accepting the connection. Connect Gmail again to carry on.</p>;
  if (status.agent === "error") return <p className="em-state is-bad">The last check didn't go through. Dialtone tries again every minute.</p>;
  // The check's time shows only when it's late (Nikita, 2026-10-24: "unless there's a syncing issue").
  const late = status.agent === "listening" && status.lastCheck !== null && now - status.lastCheck > LATE_MS;
  return (
    <p className={`em-state em-tallyline${late ? " is-warn" : ""}`}>
      {late && status.lastCheck ? `Sync is late: the last check was ${ago(status.lastCheck, now)}. ` : ""}
      {status.newToday} calls taken today, {status.noise} of them handled without you.
    </p>
  );
}

export function EmailSection({ now }: { now: number }) {
  const load = useEmail((s) => s.load);
  const status = useEmail((s) => s.status);
  const view = useEmail((s) => s.view);
  const busy = useEmail((s) => s.busy);
  const error = useEmail((s) => s.error);
  const privateFail = useEmail((s) => s.privateFail);
  const connect = useEmail((s) => s.connect);
  const disconnect = useEmail((s) => s.disconnect);
  const auth = useDeskAuth((s) => s.auth.status);
  const signIn = useDeskAuth((s) => s.signIn);
  const [back] = useState(() => takeGmailReturn());

  useEffect(() => startEmail(), []);
  useEffect(() => {
    if (back) void useEmail.getState().refresh();
  }, [back]);

  const items = view?.items ?? [];
  const needs = items.filter((i) => !i.done && (i.kind === "needs-you" || i.kind === "unsorted"));
  const fyi = items.filter((i) => !i.done && i.kind === "fyi");
  const connected = status?.gmail === "connected";

  return (
    <section className="em-root" aria-label="Email: what came in" data-room="relay">
      <header className="em-top">
        <div>
          <p className="em-eyb">Received · channel 1, email</p>
          <h2 className="em-title">{emailLine(load, status)}</h2>
        </div>
        {view && (
          <span className="em-spend" title="This month's Claude spend for the email agent, against its own cap">
            ${view.spend.usd.toFixed(2)} of ${view.spend.budget.toFixed(0)}
          </span>
        )}
      </header>

      {back && <p className={`em-state${back === "connected" ? "" : " is-warn"}`}>{RETURN_TEXT[back]}</p>}
      {error && <p className="em-state is-bad">{error}</p>}

      {load === "off" ? (
        <p className="em-state">The email agent runs on the Azure copy, where its keys are. Open the Desk there to connect Gmail and see your mail.</p>
      ) : auth !== "in" ? (
        <div className="em-gate is-sealed">
          <p className="em-state">
            {status ? `${status.needsYou} need you and ${status.fyi} can wait. Sign in to read them.` : "Sign in to read your mail."}
          </p>
          <button type="button" className="wv-btn is-pri" onClick={() => void signIn()}>
            Sign in
          </button>
        </div>
      ) : !view ? (
        <p className={`em-state${privateFail ? " is-warn" : ""}`}>{privateFail ? `Couldn't read your mail just now (${privateFail}). Trying again at the next check.` : "Reading…"}</p>
      ) : !connected ? (
        <div className="em-gate">
          <p className="em-state">
            Connect Gmail and Dialtone sorts each new inbox mail, and Blasto drafts advice for the ones that need you.
          </p>
          <button type="button" className="wv-btn is-pri" disabled={!view.canConnect || busy} onClick={() => void connect()} title={view.canConnect ? "Opens Google's consent page" : "Waiting for the Gmail keys on Azure (docs/GMAIL.md)"}>
            {busy ? "Opening Google…" : status?.gmail === "refused" ? "Reconnect Gmail" : "Connect Gmail"}
          </button>
          {!view.canConnect && <p className="em-note">Waiting for the Gmail keys on the Azure copy.</p>}
        </div>
      ) : (
        <>
          {status && <StateLine status={status} now={now} />}
          {needs.length ? (
            <ul className="em-list" aria-label="Mail that needs you">
              {needs.map((i, n) => (
                <NeedsYou key={i.id} item={i} now={now} index={n} />
              ))}
            </ul>
          ) : (
            <p className="em-empty">No entries that need you. Dialtone watches mail that arrives after you connect, plus unread mail from the two days before.</p>
          )}
          {fyi.length > 0 && (
            <details className="em-fyi">
              <summary>Can wait · {fyi.length}</summary>
              <ul>
                {fyi.map((i) => (
                  <li key={i.id}>
                    <b>
                      <Private>{i.from}</Private>
                    </b>
                    <span>
                      <Private>{i.summary || i.subject}</Private>
                    </span>
                    <time>{ago(i.at, now)}</time>
                  </li>
                ))}
              </ul>
            </details>
          )}
          {view.applied > 0 && (
            <p className="em-note" role="status">
              {view.applied === 1 ? "1 application confirmed" : `${view.applied} applications confirmed`} this month
            </p>
          )}
          <div className="em-foot">
            <button type="button" className="wv-btn is-sm" disabled={busy} onClick={() => void disconnect()}>
              Disconnect Gmail
            </button>
          </div>
        </>
      )}
    </section>
  );
}
