import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { loadLibrary, type Book, type LibraryLoad } from "@ceo/desk/library.ts";
import { useHomeSky } from "@ceo/engine/web/home/outside.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import type { BooksScene } from "./booksScene.ts";
import { findIn, hoursText, listenAt, orderOf, seriesText, SORTS, startAt, stateText, type Sort } from "./shelf.ts";
import "./books.css";

/**
 * The bookcase (#1393): his audiobooks from Audible and GraphicAudio, standing in a case in the plants' own room. The
 * scene (booksScene.ts) moves along the shelves and brings one forward; this says which one it is and holds the few
 * things to press. The list for finding a book is also the way in for a keyboard and a screen reader.
 */

const reduce = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
const NO_HUES: number[] = [];
const KEPT = "ceo.haven.books";
const isSort = (v: unknown): v is Sort => SORTS.some((s) => s.id === v);
function kept(): Sort {
  try {
    const { sort } = JSON.parse(localStorage.getItem(KEPT) ?? "{}") as { sort?: unknown };
    return isSort(sort) ? sort : "series";
  } catch {
    return "series";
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
  const [sort, setSort] = useState(kept);
  const [hues, setHues] = useState<number[]>([]);
  const [slot, setSlot] = useState(0);
  const [far, setFar] = useState(true);
  const [finding, setFinding] = useState(false);
  const [said, setSaid] = useState("");
  const shown = useRoomShown(), phone = useIsPhone();
  const books = useMemo(() => (load.state === "ready" ? load.view.books : []), [load]);
  // The colours change the order only when that is the order asked for.
  const byColor = sort === "color" ? hues : NO_HUES;
  const order = useMemo(() => orderOf(books, sort, byColor), [books, sort, byColor]);
  const book: Book | undefined = books[order[slot] ?? -1];
  const first = useRef(order);
  first.current = order;

  useEffect(() => void loadLibrary().then(setLoad), []);
  useEffect(() => {
    try {
      localStorage.setItem(KEPT, JSON.stringify({ sort }));
    } catch {
      // private window
    }
  }, [sort]);

  useEffect(() => {
    if (!books.length) return;
    let gone = false;
    void import("./booksScene.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const s = new m.BooksScene(canvas.current, { still: reduce(), onPick: setSlot, onFar: setFar, onLost: () => setGl("none") });
        s.setBooks(books, first.current, startAt(books, first.current), setHues);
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
  const { look: outside } = useHomeSky(shown);
  useEffect(() => scene.current?.setWeather(outside), [outside, gl]);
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
    const fit = () => scene.current?.setInset(phone ? 0 : 210, phone ? 0 : 400, phone ? el.offsetHeight - 26 : 0);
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
  const rows: [string, string][] = book ? [["Narrated by", book.narrators.slice(0, 2).join(" and ") + (book.narrators.length > 2 ? " and others" : "")], ["Length", book.minutes ? hoursText(book.minutes) : ""], ["From", book.source === "graphic" ? "GraphicAudio" : "Audible"]] : [];

  return (
    <div className="bks" data-gl={gl}>
      <canvas ref={canvas} className="bks-gl" tabIndex={0} role="application" aria-label="Your bookcase. The arrow keys move from book to book and from shelf to shelf." onKeyDown={keys} />
      <header className="bks-head">
        <h2>Books</h2>
        {books.length > 0 && (
          <>
            <p className="bks-sum">
              {books.length} audiobooks, {done} listened to the end
            </p>
            <div className="bks-tabs" role="group" aria-label="The order they stand in">
              {SORTS.map((s) => (
                <button key={s.id} type="button" aria-pressed={sort === s.id} onClick={() => setSort(s.id)}>
                  {s.name}
                </button>
              ))}
            </div>
          </>
        )}
      </header>
      {(!books.length || gl === "none") && <p className="bks-note">{load.state === "ready" ? (books.length ? "This browser can't draw the bookcase in 3D. Your books are in the list." : "No books yet. Connect Audible in the Boiler Room, under Controls.") : NOTE[load.state]}</p>}
      <div className="bks-side" ref={words}>
        {book && (
          <section className="bks-book" aria-live="polite">
            <div key={book.id} className="bks-in">
              <h3>{book.title}</h3>
              {series && <p className="bks-series">{series}</p>}
              <p className="bks-by">{book.authors.slice(0, 2).join(" and ")}</p>
              <p className="bks-state" data-done={book.finished || undefined}>
                {stateText(book)}
                <i aria-hidden>
                  <b style={{ width: `${book.finished ? 100 : (book.percent ?? 0)}%` }} />
                </i>
              </p>
              <dl>
                {rows.map(([k, v]) => v && (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>
        )}
        {books.length > 0 && (
          <div className="bks-does">
            {play && (
              <a href={play} target="_blank" rel="noreferrer">
                {book.finished ? "Listen again" : (book.percent ?? 0) > 0 ? "Keep listening" : "Listen"}
              </a>
            )}
            <button type="button" aria-expanded={finding} onClick={() => setFinding((v) => !v)}>
              Find
            </button>
            <button type="button" aria-pressed={far} onClick={() => scene.current?.setFar(!far)}>
              {far ? "Come close" : "Whole case"}
            </button>
            <button type="button" onClick={() => goTo(Math.floor(Math.random() * books.length))}>
              Surprise me
            </button>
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
                    {b.jacket || b.cover ? <img src={b.jacket ?? b.cover!} alt="" loading="lazy" decoding="async" /> : <span className="bks-none" aria-hidden />}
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
