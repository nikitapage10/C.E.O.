import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { loadLibrary, type Book, type LibraryLoad } from "@ceo/desk/library.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import type { BooksScene } from "./booksScene.ts";
import { LOOKS, type Look } from "./looks.ts";
import { findIn, listenAt, orderOf, seriesText, SORTS, startAt, stateText, type Sort } from "./shelf.ts";
import "./books.css";

/**
 * The bookcase (#1393): his audiobooks from Audible and GraphicAudio, every cover facing him, in a look he picks. The
 * scene (booksScene.ts) turns and chooses; this says which one it is and holds the few things to press. The list for
 * finding a book is also the way in for a keyboard and a screen reader.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const NO_HUES: number[] = [];
const KEPT = "ceo.haven.books";
const isLook = (v: unknown): v is Look => LOOKS.some((l) => l.id === v);
const isSort = (v: unknown): v is Sort => SORTS.some((s) => s.id === v);
function kept(): { look: Look; sort: Sort } {
  try {
    const k = JSON.parse(localStorage.getItem(KEPT) ?? "{}") as { look?: unknown; sort?: unknown };
    return { look: isLook(k.look) ? k.look : "tower", sort: isSort(k.sort) ? k.sort : "series" };
  } catch {
    return { look: "tower", sort: "series" };
  }
}

const NOTE: Partial<Record<LibraryLoad["state"], string>> = {
  idle: "Bringing out your books…",
  out: "Your Desk session ended. Sign in with your passkey to see your books.",
  off: "The library isn't answering here yet.",
  failed: "Your books didn't load. Open this page again in a minute.",
};

export function BooksTab() {
  const canvas = useRef<HTMLCanvasElement>(null), scene = useRef<BooksScene | null>(null), words = useRef<HTMLDivElement>(null), field = useRef<HTMLInputElement>(null);
  const [load, setLoad] = useState<LibraryLoad>({ state: "idle" });
  const [gl, setGl] = useState<"idle" | "on" | "none">("idle");
  const [{ look, sort }, setPrefs] = useState(kept);
  const [hues, setHues] = useState<number[]>([]);
  const [slot, setSlot] = useState(0);
  const [far, setFar] = useState(false);
  const [finding, setFinding] = useState(false);
  const [said, setSaid] = useState("");
  const shown = useRoomShown(), phone = useIsPhone();
  const books = useMemo(() => (load.state === "ready" ? load.view.books : []), [load]);
  // The colours change the order only when that is the order asked for.
  const byColor = sort === "color" ? hues : NO_HUES;
  const order = useMemo(() => orderOf(books, sort, byColor), [books, sort, byColor]);
  const book: Book | undefined = books[order[slot] ?? -1];
  const first = useRef({ look, order });
  first.current = { look, order };

  useEffect(() => void loadLibrary().then(setLoad), []);
  useEffect(() => {
    try {
      localStorage.setItem(KEPT, JSON.stringify({ look, sort }));
    } catch {
      // private window
    }
  }, [look, sort]);

  useEffect(() => {
    if (!books.length) return;
    let gone = false;
    void import("./booksScene.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const s = new m.BooksScene(canvas.current, { still: reduce(), look: first.current.look, onPick: setSlot, onLost: () => setGl("none") });
        s.setBooks(books, first.current.order, startAt(books, first.current.order), setHues);
        scene.current = s;
        setGl("on");
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [books]);
  useEffect(() => scene.current?.setShown(shown), [shown, gl]);
  useEffect(() => scene.current?.setLook(look), [look, gl]);
  useEffect(() => scene.current?.setFar(far), [far, gl]);
  const laid = useRef(order);
  useEffect(() => {
    if (laid.current === order) return;
    laid.current = order;
    scene.current?.setOrder(order);
  }, [order]);
  // The words keep their own part of the page: beside the books on a computer, under them on a phone.
  useEffect(() => {
    const el = words.current;
    if (!el) return;
    const fit = () => scene.current?.setInset(phone ? 0 : 380, phone ? el.offsetHeight : 0);
    const w = new ResizeObserver(fit);
    w.observe(el);
    fit();
    return () => w.disconnect();
  }, [gl, phone]);
  useEffect(() => void (finding && field.current?.focus()), [finding]);

  const found = useMemo(() => (said.trim() ? findIn(books, order, said) : order.map((_, i) => i)), [books, order, said]);
  const goTo = useCallback((at: number) => {
    scene.current?.go(at);
    if (!scene.current) setSlot(at);
    setFinding(false);
    setSaid("");
  }, []);
  const keys = (e: KeyboardEvent) => {
    const s = scene.current, go: Record<string, () => void> = { ArrowRight: () => s?.step(1), ArrowLeft: () => s?.step(-1), ArrowDown: () => s?.hop(1), ArrowUp: () => s?.hop(-1), Home: () => s?.go(0), End: () => s?.go(books.length - 1) };
    if (!go[e.key]) return;
    // The arrows turn the camera everywhere else on the page.
    e.preventDefault();
    e.stopPropagation();
    go[e.key]!();
  };
  const done = books.filter((b) => b.finished).length, play = book && listenAt(book), series = book && seriesText(book);

  return (
    <div className="bks" data-gl={gl} data-look={look}>
      <canvas ref={canvas} className="bks-gl" tabIndex={0} role="application" aria-label="Your bookcase. The arrow keys move from book to book." onKeyDown={keys} />
      <header className="bks-head">
        <h2>Bookcase</h2>
        {books.length > 0 && (
          <p>
            {books.length} audiobooks, {done} finished
          </p>
        )}
      </header>
      {(!books.length || gl === "none") && <p className="bks-note">{load.state === "ready" ? (books.length ? "This browser can't draw the bookcase in 3D. Your books are in the list." : "No books yet. Connect Audible in the Boiler Room, under Controls.") : NOTE[load.state]}</p>}
      <div className="bks-side" ref={words}>
        {book && (
          <section className="bks-book" aria-live="polite">
            <div key={book.id} className="bks-in">
              {series && <p className="bks-series">{series}</p>}
              <h3>{book.title}</h3>
              <p className="bks-by">{book.authors.slice(0, 2).join(" and ")}</p>
              {book.narrators.length > 0 && <p className="bks-voice">Narrated by {book.narrators.slice(0, 2).join(" and ")}{book.narrators.length > 2 ? " and others" : ""}</p>}
              <p className="bks-state" data-done={book.finished || undefined}>
                {!book.finished && (book.percent ?? 0) > 0 && (
                  <i aria-hidden>
                    <b style={{ width: `${book.percent}%` }} />
                  </i>
                )}
                {stateText(book)}
                <span>{book.source === "graphic" ? "GraphicAudio" : "Audible"}</span>
              </p>
            </div>
          </section>
        )}
        {books.length > 0 && (
          <div className="bks-does">
            <div className="bks-looks" role="group" aria-label="The look">
              {LOOKS.map((l) => (
                <button key={l.id} type="button" aria-pressed={look === l.id} title={l.says} onClick={() => setPrefs((p) => ({ ...p, look: l.id }))}>
                  {l.name}
                </button>
              ))}
            </div>
            <div className="bks-more">
              {play && (
                <a href={play} target="_blank" rel="noreferrer">
                  {book.finished ? "Listen again" : (book.percent ?? 0) > 0 ? "Keep listening" : "Listen"}
                </a>
              )}
              <button type="button" aria-pressed={far} onClick={() => setFar((v) => !v)}>
                See all
              </button>
              <button type="button" aria-expanded={finding} onClick={() => setFinding((v) => !v)}>
                Find
              </button>
              <button type="button" onClick={() => goTo(Math.floor(Math.random() * books.length))}>
                Surprise me
              </button>
              <label>
                <span>Sort</span>
                <select value={sort} onChange={(e) => setPrefs((p) => ({ ...p, sort: e.target.value as Sort }))}>
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}
      </div>
      {(finding || (gl === "none" && books.length > 0)) && (
        <div className="bks-find" role="dialog" aria-label="Find a book" onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setFinding(false))}>
          <div className="bks-ask">
            <input ref={field} type="search" value={said} placeholder="Title, series, author or narrator" aria-label="Find a book" onChange={(e) => setSaid(e.target.value)} onKeyDown={(e) => e.key === "Enter" && found[0] !== undefined && goTo(found[0])} />
            <button type="button" onClick={() => setFinding(false)}>
              Close
            </button>
          </div>
          <ul>
            {found.map((at) => {
              const b = books[order[at]!]!;
              return (
                <li key={b.id}>
                  <button type="button" onClick={() => goTo(at)}>
                    {b.cover ? <img src={b.cover} alt="" loading="lazy" decoding="async" /> : <span className="bks-none" aria-hidden />}
                    <span>
                      <strong>{b.title}</strong>
                      <em>{[seriesText(b), b.authors[0]].filter(Boolean).join(" · ")}</em>
                    </span>
                  </button>
                </li>
              );
            })}
            {!found.length && <li className="bks-nothing">None of your books say that.</li>}
          </ul>
        </div>
      )}
    </div>
  );
}
