import { useMemo, useState } from "react";
import { Private } from "@ceo/engine/web/Private.tsx";
import { STATE_WORD, checkForm, formTotal, owed, useInvoices, type DraftForm, type InvoiceItem, type LineInput } from "../data/invoices.ts";
import "./invoices.css";

/**
 * The words on the Spire's Invoices floor (#279, docs/PAYPAL.md; one panel of the tower since #1374). Fill in a client, lines, a due date and a note, and it makes
 * a PayPal DRAFT: nothing reaches the client. Each draft has a Send button that asks again in the page ("Send to the
 * client?" with Yes, send it / Not yet) before it goes. Open invoices can be cancelled the same way. The list shows
 * where each one stands (draft, sent and unpaid, viewed, paid, overdue, cancelled). Private: served only to the
 * passkey session, and every client, email and amount is wrapped in <Private> for Hide mode. Drawn as text only.
 */

const CURRENCIES = ["USD", "CAD", "EUR", "GBP", "AUD"];
const emptyLine = (): LineInput => ({ name: "", description: "", quantity: "1", unitAmount: "" });

function today(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

function inDays(days: number): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() + days * 86_400_000));
}

const blankForm = (): DraftForm => ({ clientName: "", clientEmail: "", currency: "USD", dueDate: inDays(14), note: "", items: [emptyLine()] });

export function money(value: string | number, currency: string): string {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return "";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency: currency || "USD" }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}

const PILE: Record<string, { name: string; of: readonly string[] }> = {
  drafts: { name: "Drafts", of: ["draft"] },
  open: { name: "Open", of: ["unpaid"] },
  overdue: { name: "Late", of: ["overdue"] },
  paid: { name: "Paid", of: ["paid"] },
};

function NewInvoice({ onDone, onClose }: { onDone: () => void; onClose: () => void }) {
  const [form, setForm] = useState<DraftForm>(blankForm);
  const [problem, setProblem] = useState<string | null>(null);
  const busy = useInvoices((s) => s.busy);
  const createDraft = useInvoices((s) => s.createDraft);
  const total = formTotal(form);
  const set = (patch: Partial<DraftForm>) => setForm((f) => ({ ...f, ...patch }));
  const setLine = (i: number, patch: Partial<LineInput>) => setForm((f) => ({ ...f, items: f.items.map((l, j) => (j === i ? { ...l, ...patch } : l)) }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const wrong = checkForm(form, today());
    setProblem(wrong);
    if (wrong) return;
    if (await createDraft(form)) {
      setForm(blankForm());
      onDone();
    }
  };

  return (
    <form className="iv-form" onSubmit={(e) => void submit(e)} noValidate data-private="">
      <div className="iv-row">
        <label>
          <span>Client name</span>
          <input value={form.clientName} onChange={(e) => set({ clientName: e.target.value })} maxLength={120} autoComplete="off" required />
        </label>
        <label>
          <span>Client email</span>
          <input type="email" value={form.clientEmail} onChange={(e) => set({ clientEmail: e.target.value })} maxLength={254} autoComplete="off" required />
        </label>
      </div>
      <fieldset className="iv-lines">
        <legend>Lines</legend>
        {form.items.map((l, i) => (
          <div className="iv-line" key={i}>
            <input className="iv-l-name" placeholder="What it's for" aria-label={`Line ${i + 1}: name`} value={l.name} onChange={(e) => setLine(i, { name: e.target.value })} maxLength={120} />
            <input className="iv-l-desc" placeholder="Details (optional)" aria-label={`Line ${i + 1}: details`} value={l.description} onChange={(e) => setLine(i, { description: e.target.value })} maxLength={300} />
            <input className="iv-l-qty" inputMode="decimal" aria-label={`Line ${i + 1}: quantity`} value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} maxLength={8} />
            <input className="iv-l-amt" inputMode="decimal" placeholder="0.00" aria-label={`Line ${i + 1}: price each`} value={l.unitAmount} onChange={(e) => setLine(i, { unitAmount: e.target.value })} maxLength={10} />
            {form.items.length > 1 && (
              <button type="button" className="sp-btn" aria-label={`Remove line ${i + 1}`} onClick={() => setForm((f) => ({ ...f, items: f.items.filter((_, j) => j !== i) }))}>
                Remove
              </button>
            )}
          </div>
        ))}
        {form.items.length < 20 && (
          <button type="button" className="sp-btn" onClick={() => setForm((f) => ({ ...f, items: [...f.items, emptyLine()] }))}>
            Add a line
          </button>
        )}
      </fieldset>
      <div className="iv-row">
        <label>
          <span>Due</span>
          <input type="date" value={form.dueDate} min={today()} max={inDays(366)} onChange={(e) => set({ dueDate: e.target.value })} />
        </label>
        <label>
          <span>Currency</span>
          <select value={form.currency} onChange={(e) => set({ currency: e.target.value })}>
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="iv-note">
        <span>Note to the client (optional)</span>
        <textarea rows={2} value={form.note} onChange={(e) => set({ note: e.target.value })} maxLength={1000} />
      </label>
      {problem && <p className="sp-bad">{problem}</p>}
      <div className="iv-do">
        <span className="iv-total">
          Total <Private>{money(total / 100, form.currency)}</Private>
        </span>
        <button type="submit" className="sp-btn is-main" disabled={busy}>
          {busy ? "Making the draft…" : "Make a draft"}
        </button>
        <button type="button" className="sp-btn is-quiet" disabled={busy} onClick={onClose}>
          Close
        </button>
      </div>
      <p className="sp-small">A draft stays in PayPal until you press Send on it. Nothing goes to the client from this button.</p>
    </form>
  );
}

function Invoice({ item }: { item: InvoiceItem }) {
  const busy = useInvoices((s) => s.busy);
  const act = useInvoices((s) => s.act);
  const [asking, setAsking] = useState<"send" | "cancel" | null>(null);
  const word = item.state === "unpaid" && item.viewed ? "Sent, viewed" : item.partial ? "Part paid" : STATE_WORD[item.state];
  return (
    <li className="iv-item" data-state={item.state}>
      <div className="iv-head">
        <b>
          <Private>{item.clientName || "No name"}</Private>
        </b>
        <span className="iv-badge">{word}</span>
      </div>
      <p className="iv-meta">
        <Private>{item.clientEmail}</Private>
        {item.number && <> · No. <Private>{item.number}</Private></>}
        {item.dueDate && <> · due {item.dueDate}</>}
      </p>
      <p className="iv-amount">
        <Private>{money(item.total, item.currency)}</Private>
        {item.partial && item.due && (
          <span className="iv-due">
            {" "}
            · <Private>{money(item.due, item.currency)}</Private> still due
          </span>
        )}
      </p>
      {asking ? (
        <div className="iv-confirm" role="alertdialog" aria-label={asking === "send" ? "Send this invoice?" : "Cancel this invoice?"}>
          <p>
            {asking === "send" ? "Send this invoice to " : "Cancel this invoice? PayPal will tell "}
            <Private>{item.clientEmail || "the client"}</Private>
            {asking === "send" ? "? PayPal emails it to them now." : "."}
          </p>
          <button
            type="button"
            className="sp-btn is-main"
            disabled={busy}
            onClick={() => {
              void act(asking, item.id, true).then(() => setAsking(null));
            }}
          >
            {asking === "send" ? "Yes, send it" : "Yes, cancel it"}
          </button>
          <button type="button" className="sp-btn" disabled={busy} onClick={() => setAsking(null)}>
            Not yet
          </button>
        </div>
      ) : (
        <div className="iv-acts">
          {item.state === "draft" && (
            <button type="button" className="sp-btn is-main" disabled={busy} onClick={() => setAsking("send")}>
              Send
            </button>
          )}
          {(item.state === "unpaid" || item.state === "overdue") && (
            <button type="button" className="sp-btn" disabled={busy} onClick={() => setAsking("cancel")}>
              Cancel invoice
            </button>
          )}
          {item.link && (
            <a className="sp-btn" href={item.link} target="_blank" rel="noopener noreferrer">
              Open in PayPal
            </a>
          )}
        </div>
      )}
    </li>
  );
}

/** `pile` is the pile he tapped in the tower: only those, until he asks for all of them. */
export function InvoicesSection({ line, pile, onAll }: { line: string; pile: string | null; onAll: () => void }) {
  const load = useInvoices((s) => s.load);
  const status = useInvoices((s) => s.status);
  const view = useInvoices((s) => s.view);
  const error = useInvoices((s) => s.error);
  const notice = useInvoices((s) => s.notice);
  const [making, setMaking] = useState(false);

  const items = useMemo(() => {
    const order: Record<string, number> = { overdue: 0, draft: 1, unpaid: 2, paid: 3, refunded: 4, cancelled: 5 };
    return [...(view?.items ?? [])].sort((a, b) => (order[a.state] ?? 9) - (order[b.state] ?? 9));
  }, [view]);
  const picked = pile && PILE[pile] ? PILE[pile]! : null;
  const due = owed(items);
  const list = picked ? items.filter((i) => picked.of.includes(i.state)) : items;

  return (
    <>
      <h2>{line.replace(" (test money)", "")}</h2>
      {view?.env === "sandbox" && <p className="sp-small">This is PayPal's sandbox: test money only.</p>}
      {due.length > 0 && (
        <dl className="sp-facts">
          <div>
            <dt>Owed to you</dt>
            <dd>
              <Private>{due.map((d) => money(d.sum, d.currency)).join(" and ")}</Private>
            </dd>
          </div>
        </dl>
      )}
      {notice && <p role="status">{notice}</p>}
      {error && (
        <p role="alert" className="sp-bad">
          {error}
        </p>
      )}
      {load === "off" ? (
        <p>Invoicing runs on the live Desk, where the PayPal keys are.</p>
      ) : !view ? (
        <p>{load === "failed" ? "PayPal didn't answer. It tries again by itself in a minute." : "Reading…"}</p>
      ) : status?.paypal === "waiting" ? (
        <p>Waiting for the PayPal keys.</p>
      ) : (
        <>
          {making ? (
            <NewInvoice onDone={() => setMaking(false)} onClose={() => setMaking(false)} />
          ) : (
            <button type="button" className="sp-btn is-main" onClick={() => setMaking(true)}>
              New invoice
            </button>
          )}
          {picked && (
            <div className="sp-row">
              <h3>{picked.name}</h3>
              <button type="button" className="sp-link" onClick={onAll}>
                Show all
              </button>
            </div>
          )}
          {list.length ? (
            <ul className="sp-rows">
              {list.map((i) => (
                <Invoice key={i.id} item={i} />
              ))}
            </ul>
          ) : (
            <p>{picked ? "None right now." : "No invoices yet."}</p>
          )}
          {items.length > 0 && <p className="sp-small">The newest 50, read from PayPal each minute.</p>}
        </>
      )}
    </>
  );
}
