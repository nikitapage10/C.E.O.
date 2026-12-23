import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { yieldNow } from "@ceo/engine/web/roomReady.ts";
import { bestTurn, boxOf, findings, gramsOf, looseEdges, measure, QUARTER, setDown, sizeText, stlOf, times, UPRIGHT, type Finding, type Mat3, type Measure } from "./check.ts";
import { MODEL_FILES, ModelError, readModel } from "./readModel.ts";
import type { CheckedModel } from "./benchScene.ts";
import type { Make, Sizes } from "./make.ts";
import type { PrinterModel, Spool } from "./bench.ts";
import { enough, spoolName } from "./words.ts";

/** Drop a file, or make a simple thing to size; see it as big as it is on his plate, and hear what would go wrong (#1366). It all stays in the browser. */

export interface Opened {
  name: string;
  soup: Float32Array;
}
export interface Stood extends CheckedModel {
  name: string;
  measure: Measure;
  findings: Finding[];
  grams: (type: string) => number;
}

const TYPES = ["PLA", "PETG", "ABS", "ASA", "TPU"];

/** The open file and how it stands: turned, scaled, measured, off the main thread's back where it can be. */
export function useChecked(printer: PrinterModel) {
  const [open, setOpen] = useState<Opened | null>(null);
  const [turn, setTurn] = useState<Mat3>(UPRIGHT);
  const [scale, setScale] = useState(1);
  const [stood, setStood] = useState<Stood | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ make: Make; sizes: Sizes } | null>(null);
  const loose = useMemo(() => (open ? looseEdges(open.soup) : null), [open]);

  useEffect(() => {
    if (!open) return setStood(null);
    let gone = false;
    void yieldNow().then(() => {
      if (gone) return;
      const soup = setDown(open.soup, turn, scale), kinds = new Uint8Array(soup.length / 9), m = measure(soup, kinds), list = findings(m, loose, printer.plate, printer.name);
      setStood({ name: open.name, soup, kinds, measure: m, findings: list, fits: list.find((f) => f.id === "fit")!.ok, grams: (t) => gramsOf(m, t) });
      setBusy(false);
    });
    return () => {
      gone = true;
    };
  }, [open, turn, scale, loose, printer]);

  const take = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    await yieldNow();
    try {
      const got = await readModel(file);
      setTurn(UPRIGHT);
      setScale(1);
      setMade(null);
      setOpen(got);
    } catch (e) {
      setBusy(false);
      setError(e instanceof ModelError ? e.message : "That file couldn't be read.");
    }
  };
  const make = (m: Make, sizes: Sizes) => {
    if (made?.make !== m) setTurn(UPRIGHT);
    setScale(1);
    setError(null);
    setMade({ make: m, sizes });
    setOpen({ name: m.name, soup: m.build(sizes) });
  };
  return {
    made,
    make,
    stood,
    busy,
    error,
    scale,
    take,
    clear: () => (setOpen(null), setMade(null), setError(null)),
    turnBy: (axis: "x" | "y" | "z") => setTurn((t) => times(QUARTER[axis], t)),
    best: () => open && (setBusy(true), void yieldNow().then(() => (setTurn((t) => bestTurn(open.soup, t)), setBusy(false)))),
    setScale,
    /** The biggest scale that stays on the plate, with a little air round it. */
    fit: () => {
      if (!open) return;
      const s = boxOf(setDown(open.soup, turn, 1)).size, p = printer.plate;
      setScale(Math.floor(Math.min(p.x / s[0], p.y / s[1], p.z / s[2]) * 0.96 * 1000) / 1000);
    },
  };
}
export type Checker = ReturnType<typeof useChecked>;

/** The simple things, loaded when the panel is: they are built with three's own triangles. */
function useMakes() {
  const [m, setM] = useState<typeof import("./make.ts") | null>(null);
  useEffect(() => {
    let gone = false;
    void import("./make.ts").then((q) => !gone && setM(q), () => undefined);
    return () => {
      gone = true;
    };
  }, []);
  return m;
}

const slug = (s: string) => s.replace(/[^\w -]+/g, "").trim().replace(/\s+/g, "-") || "model";

export function CheckPanel({ c, printer, spools, signedIn, onAdd }: { c: Checker; printer: PrinterModel; spools: Spool[]; signedIn: boolean; onAdd: (title: string, grams: number) => Promise<boolean> }): ReactNode {
  const file = useRef<HTMLInputElement>(null);
  const [type, setType] = useState("PLA");
  const [added, setAdded] = useState<string | null>(null);
  const s = c.stood, kit = useMakes(), made = c.made;
  useEffect(() => setAdded(null), [s?.name]);
  const input = (
    <input
      ref={file}
      type="file"
      accept={MODEL_FILES}
      hidden
      onChange={(e) => {
        void c.take(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );
  if (!s) {
    return (
      <>
        <h2>Check a model</h2>
        <p>See it at its real size on your {printer.name}'s plate, and what would go wrong, before you slice it.</p>
        <button type="button" className="ws-drop" disabled={c.busy} onClick={() => file.current?.click()}>
          <b>{c.busy ? "Reading it…" : "Choose a file"}</b>
          <span>or drop one anywhere. STL, 3MF, OBJ or GLB.</span>
        </button>
        {input}
        {c.error && (
          <p role="alert" className="ws-bad">
            {c.error}
          </p>
        )}
        <p className="ws-small">The file stays on this device.</p>
        {kit && (
          <>
            <h3>Or make one to size</h3>
            <div className="ws-acts" role="group" aria-label="Make one to size">
              {kit.MAKES.map((m) => (
                <button key={m.id} type="button" className="ws-chip" onClick={() => c.make(m, kit.startOf(m))}>
                  {m.name}
                </button>
              ))}
            </div>
          </>
        )}
      </>
    );
  }
  const grams = s.grams(type), can = enough(spools, type, grams), grave = s.findings.some((f) => f.grave), notes = s.findings.filter((f) => !f.ok).length;
  const [w, d, h] = s.measure.size;
  const save = () => {
    const url = URL.createObjectURL(new Blob([stlOf(s.soup)], { type: "model/stl" })), a = document.createElement("a");
    a.href = url;
    a.download = `${slug(s.name)}.stl`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  };
  return (
    <>
      <p className="ws-over">{s.name}</p>
      <h2>{grave ? "Not ready yet" : notes ? "Printable, with care" : "Ready to slice"}</h2>
      <p>{sizeText([w, d, h])}</p>
      {made && kit && (
        <>
          <div className="ws-sizes" role="group" aria-label={`${made.make.name} sizes`}>
            {made.make.fields.map((q) => (
              <label key={q.id} className="ws-num">
                <span>{q.name}</span>
                <input
                  key={`${made.make.id}${made.sizes[q.id]}`}
                  type="number"
                  inputMode="decimal"
                  min={q.min}
                  max={q.max}
                  step="any"
                  defaultValue={made.sizes[q.id]}
                  onBlur={(e) => {
                    const v = kit.sizeFor(q, e.target.value.trim() ? Number(e.target.value) : Number.NaN);
                    e.target.value = String(v);
                    if (v !== made.sizes[q.id]) c.make(made.make, { ...made.sizes, [q.id]: v });
                  }}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
                <span>{q.unit}</span>
              </label>
            ))}
          </div>
          <p className="ws-small">{made.make.note}</p>
        </>
      )}
      <ul className="ws-finds">
        {s.findings.map((f) => (
          <li key={f.id} data-tone={f.ok ? "ok" : f.grave ? "bad" : "warn"}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              {f.ok ? <path d="M4 10.5l4 4 8-9" /> : f.grave ? <path d="M5 5l10 10M15 5L5 15" /> : <path d="M10 3v9M10 16v.6" />}
            </svg>
            <div>
              <b>{f.title}</b>
              {f.text && <span>{f.text}</span>}
            </div>
          </li>
        ))}
      </ul>

      <h3>Which way up</h3>
      <div className="ws-acts">
        <button type="button" className="ws-btn" disabled={c.busy} onClick={() => c.best()}>
          {c.busy ? "Working…" : "Best way up"}
        </button>
        <button type="button" className="ws-btn is-quiet" onClick={() => c.turnBy("x")}>
          Tip
        </button>
        <button type="button" className="ws-btn is-quiet" onClick={() => c.turnBy("y")}>
          Roll
        </button>
        <button type="button" className="ws-btn is-quiet" onClick={() => c.turnBy("z")}>
          Turn
        </button>
      </div>

      {!made && <h3>Size</h3>}
      {!made && (
      <div className="ws-acts">
        <label className="ws-num">
          Height
          <input
            key={`${h}`}
            type="number"
            inputMode="decimal"
            min="0.1"
            step="any"
            defaultValue={Math.round(h * 10) / 10}
            onBlur={(e) => {
              const v = Number(e.target.value);
              if (v > 0 && Math.abs(v - h) > 0.05) c.setScale((c.scale * v) / h);
            }}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
          mm
        </label>
        {!s.fits && (
          <button type="button" className="ws-btn is-quiet" onClick={c.fit}>
            Shrink to fit
          </button>
        )}
        {Math.max(w, d, h) < 13 && (
          <button type="button" className="ws-btn is-quiet" onClick={() => c.setScale(c.scale * 25.4)}>
            It was in inches
          </button>
        )}
        {Math.abs(c.scale - 1) > 0.001 && (
          <button type="button" className="ws-btn is-quiet" onClick={() => c.setScale(1)}>
            As drawn
          </button>
        )}
      </div>
      )}

      <h3>Filament</h3>
      <div className="ws-acts" role="group" aria-label="Filament type">
        {TYPES.map((t) => (
          <button key={t} type="button" className="ws-chip" aria-pressed={t === type} onClick={() => setType(t)}>
            {t}
          </button>
        ))}
      </div>
      <p>
        About {Math.max(1, Math.round(grams))} g of {type}, before supports.{" "}
        {can.length ? `Your ${spoolName(can[0]!)} has ${Math.round(can[0]!.left)} g left.` : spools.length ? `None of your ${type} spools shows enough left.` : ""}
      </p>

      <div className="ws-acts ws-end">
        <button type="button" className="ws-btn is-main" onClick={save}>
          Save for Bambu Studio
        </button>
        {signedIn && (
          <button type="button" className="ws-btn" disabled={added !== null} onClick={() => void onAdd(s.name, Math.round(grams)).then((ok) => setAdded(ok ? "On the list" : null))}>
            {added ?? "Add to the list"}
          </button>
        )}
        <button type="button" className="ws-btn is-quiet" onClick={() => file.current?.click()}>
          Another file
        </button>
        <button type="button" className="ws-btn is-quiet" onClick={c.clear}>
          Clear
        </button>
      </div>
      {c.error && (
        <p role="alert" className="ws-bad">
          {c.error}
        </p>
      )}
      <p className="ws-small">Green sits on the plate, red needs supports. Drag to turn it. The slicer has the last word on weight and time.</p>
      {input}
    </>
  );
}
