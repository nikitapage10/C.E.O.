import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { bookPreview, loadLibrary, type Book, type LibraryLoad } from "@ceo/desk/library.ts";
import { hush, play as say, unlock } from "@ceo/desk/listen/player.ts";
import { useHomeSky } from "@ceo/engine/web/home/outside.ts";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { useRoomShown } from "@ceo/engine/web/roomReady.ts";
import { elementOf } from "./element.ts";
import { faceOf, facesReady } from "./faces.ts";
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
function kept(): { sort: Sort; quiet: boolean } {
  try {
    const { sort, quiet } = JSON.parse(localStorage.getItem(KEPT) ?? "{}") as { sort?: unknown; quiet?: unknown };
    return { sort: isSort(sort) ? sort : "series", quiet: quiet === true };
  } catch {
    return { sort: "series", quiet: false };
  }
}

/** The small drawings on the buttons, all in one line weight. */
const MARK = {
  open: "M12 6.6C9.6 4.9 6.6 4.4 3.5 4.8v13.4c3.1-.4 6.1.1 8.5 1.8 2.4-1.7 5.4-2.2 8.5-1.8V4.8C17.4 4.4 14.4 4.9 12 6.6Zm0 0V20",
  close: "M6 4.5h11.5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H7.5A2 2 0 0 1 5.5 17.5V5M5.5 17.5a2 2 0 0 1 2-2h11",
  play: "M8 5.2v13.6a.6.6 0 0 0 .9.5l11-6.8a.6.6 0 0 0 0-1L8.9 4.7a.6.6 0 0 0-.9.5Z",
  find: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13ZM15.3 15.3 20.5 20.5",
  far: "M4 4.5h16v15H4zM4 12h16M8 5v7M11.5 5v7M15 12v7M18 12v7M7 12v7",
  near: "M4 9V4.5h4.5M20 9V4.5h-4.5M4 15v4.5h4.5M20 15v4.5h-4.5M9.5 8h5v8h-5z",
  chance: "M4 7h3.5c5 0 4 10 9 10H20M4 17h3.5c1.7 0 2.7-1.1 3.4-2.6M13.3 9.5C14 8 15 7 16.5 7H20M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5",
  loud: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM15.5 9a4.2 4.2 0 0 1 0 6M18 6.5a7.8 7.8 0 0 1 0 11",
  hush: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5ZM16 9.5l5 5M21 9.5l-5 5",
} as const;
const Mark = ({ of }: { of: keyof typeof MARK }) => (
  <svg viewBox="0 0 24 24" aria-hidden focusable="false">
    <path d={MARK[of]} />
  </svg>
);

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
  const [sort, setSort] = useState(() => kept().sort);
  const [quiet, setQuiet] = useState(() => kept().quiet);
  const [line, setLine] = useState<{ id: string; say: string } | null>(null);
  const [hues, setHues] = useState<number[]>([]);
  const [slot, setSlot] = useState(0);
  const [far, setFar] = useState(true);
  const [taken, setTaken] = useState(true);
  const [reading, setReading] = useState(false);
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
  const firstSort = useRef(sort);
  firstSort.current = sort;

  useEffect(() => {
    void facesReady();
    void loadLibrary().then(setLoad);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(KEPT, JSON.stringify({ sort, quiet }));
    } catch {
      // private window
    }
  }, [sort, quiet]);

  useEffect(() => {
    if (!books.length) return;
    let gone = false;
    void import("./booksScene.ts")
      .then((m) => {
        if (gone || !canvas.current) return;
        const s = new m.BooksScene(canvas.current, { still: reduce(), onPick: setSlot, onFar: setFar, onTake: setTaken, onRead: (on) => {
            // Still inside his tap, which is when a phone lets sound start.
            if (on && !kept().quiet) unlock();
            setReading(on);
          }, onAsk: () => void (!kept().quiet && unlock()), onLost: () => setGl("none") });
        s.setBooks(books, first.current, firstSort.current === "series", startAt(books, first.current), setHues);
        scene.current = s;
        return s.ready.then(() => !gone && setGl("on"));
      })
      .catch(() => !gone && setGl("none"));
    return () => {
      gone = true;
      scene.current?.dispose();
      scene.current = null;
    };
  }, [books]);
  useEffect(() => scene.current?.setShown(shown), [shown, gl]);
  // Skippy introduces the book that was opened, aloud unless he was told to hush.
  const opened = reading ? book?.id : undefined, hushed = useRef(quiet);
  hushed.current = quiet;
  useEffect(() => {
    if (!opened) return;
    let gone = false;
    void bookPreview(opened).then((got) => {
      if (gone || !got) return;
      setLine({ id: opened, say: got.say });
      if (got.audio && !hushed.current) void say(got.audio).catch(() => undefined);
    });
    return () => {
      gone = true;
      hush();
    };
  }, [opened]);
  useEffect(() => {
    if (quiet || !shown) hush();
  }, [quiet, shown]);
  const { look: outside } = useHomeSky(shown);
  useEffect(() => scene.current?.setWeather(outside), [outside, gl]);
  const laid = useRef(order);
  useEffect(() => {
    if (laid.current === order) return;
    laid.current = order;
    scene.current?.setOrder(order, firstSort.current === "series");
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
  const openIt = (on: boolean) => {
    // A book on the shelf comes out before it opens, and by then a phone would no longer let sound start.
    if (on && !kept().quiet) unlock();
    scene.current?.setRead(on);
  };
  const keys = (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " " || (e.key === "Escape" && reading)) {
      e.preventDefault();
      e.stopPropagation();
      return openIt(e.key !== "Escape" && !reading);
    }
    const s = scene.current, go: Record<string, () => void> = { ArrowRight: () => s?.step(1), ArrowLeft: () => s?.step(-1), ArrowDown: () => s?.hop(1), ArrowUp: () => s?.hop(-1), Home: () => s?.go(0), End: () => s?.go(books.length - 1) };
    if (!go[e.key]) return;
    // The arrows turn the camera everywhere else on the page.
    e.preventDefault();
    e.stopPropagation();
    go[e.key]!();
  };
  const done = books.filter((b) => b.finished).length, play = book && listenAt(book), series = book && seriesText(book);
  // The rest of its series, in order, each a way to that book.
  const saga = book?.series ? order.flatMap((id, at) => (books[id]!.series?.name === book.series!.name ? [{ at, b: books[id]! }] : [])).sort((p, q) => Number.parseFloat(p.b.series!.at ?? "0") - Number.parseFloat(q.b.series!.at ?? "0")) : [];
  const rows: [string, string][] = book ? [["Narrated by", book.narrators.slice(0, 2).join(" and ") + (book.narrators.length > 2 ? " and others" : "")], ["Length", book.minutes ? hoursText(book.minutes) : ""], ["From", book.source === "graphic" ? "GraphicAudio" : "Audible"]] : [];

  return (
    <div className="bks" data-gl={gl} data-reading={reading || undefined} data-out={(taken && !far) || undefined}>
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
      {(!books.length || gl !== "on") && <p className="bks-note">{load.state === "ready" ? (books.length ? gl === "idle" ? NOTE.idle : "This browser can't draw the bookcase in 3D. Your books are in the list." : "No books yet. Connect Audible in the Boiler Room, under Controls.") : NOTE[load.state]}</p>}
      <div className="bks-side" ref={words}>
        {gl === "on" && !far && !taken && !reading && <p className="bks-hint">{phone ? "Pull it down to open it" : "Click a book, or drag it down, to open it"}</p>}
        {book && (
          <section className="bks-book" aria-live="polite">
            <div key={book.id} className="bks-in">
              <h3 style={{ fontFamily: `"${faceOf(book, elementOf(book))}", "Cormorant Garamond", Georgia, serif` }}>{book.title}</h3>
              {series && <p className="bks-series">{series}</p>}
              <p className="bks-by">{book.authors.slice(0, 2).join(" and ")}</p>
              <p className="bks-state" data-done={book.finished || undefined}>
                {stateText(book)}
                <i aria-hidden>
                  <b style={{ width: `${book.finished ? 100 : (book.percent ?? 0)}%` }} />
                </i>
              </p>
              {book.about && <p className="bks-about">{book.about}</p>}
              <dl>
                {rows.map(([k, v]) => v && (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              {saga.length > 1 && (
                <ol className="bks-saga" aria-label={`Your ${book.series!.name} books`}>
                  {saga.map(({ at, b }) => (
                    <li key={b.id}>
                      <button type="button" aria-current={at === slot || undefined} title={b.title} onClick={() => goTo(at)}>
                        {b.jacket || b.cover ? <img src={b.jacket ?? b.cover!} alt={b.title} loading="lazy" /> : <span>{b.title}</span>}
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        )}
        {books.length > 0 && (
          <div className="bks-does">
            <div className="bks-do">
              {gl === "on" && (
                <button type="button" className="is-main" aria-pressed={reading} onClick={() => openIt(!reading)}>
                  <Mark of={reading ? "close" : "open"} />
                  {reading ? "Close the book" : "Open the book"}
                </button>
              )}
              {play && (
                <a href={play} target="_blank" rel="noreferrer">
                  <Mark of="play" />
                  {book.finished ? "Listen again" : (book.percent ?? 0) > 0 ? "Keep listening" : "Listen"}
                </a>
              )}
            </div>
            <div className="bks-more" hidden={reading}>
              <button type="button" aria-expanded={finding} onClick={() => setFinding((v) => !v)}>
                <Mark of="find" />
                Find
              </button>
              <button type="button" aria-pressed={far} onClick={() => scene.current?.setFar(!far)}>
                <Mark of={far ? "near" : "far"} />
                {far ? "Come close" : "Whole case"}
              </button>
              <button type="button" onClick={() => goTo(Math.floor(Math.random() * books.length))}>
                <Mark of="chance" />
                Surprise me
              </button>
            </div>
          </div>
        )}
        {reading && line && line.id === book?.id && (
          <figure className="bks-says" aria-live="polite">
            <figcaption>
              {/expeditionary force/i.test(book.series?.name ?? "") ? "Skippy, who was there" : "Skippy"}
              <button type="button" aria-pressed={quiet} onClick={() => setQuiet((v) => !v)}>
                <Mark of={quiet ? "loud" : "hush"} />
                {quiet ? "Let him talk" : "Hush"}
              </button>
            </figcaption>
            <blockquote>{line.say}</blockquote>
          </figure>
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
