import { useEffect, useRef, useState } from "react";
import type { ListView } from "@ceo/desk/haven.ts";
import { rowsOf } from "./amounts.ts";
import { addTo, clearAll, clearTicked, drop, make, openOf, useLists } from "./lists.ts";
import { ListName, ListRow } from "./ListsPanel.tsx";
import { AddLine, Card, Title } from "./parts.tsx";

/** Lists: every list side by side, the same ones the Haven and Skippy use (lists.ts). */

/** A button that asks on the page first, and falls back by itself. */
function Ask({ word, on }: { word: string; on: () => void }) {
  const [sure, set] = useState(false), timer = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <button
      type="button"
      className="go"
      onClick={() => {
        window.clearTimeout(timer.current);
        set(!sure);
        if (sure) return on();
        timer.current = window.setTimeout(() => set(false), 5000);
      }}
    >
      {sure ? `${word} for sure?` : word}
    </button>
  );
}

function One({ l }: { l: ListView }) {
  const left = openOf(l), done = rowsOf(l.items.filter((i) => i.done));
  return (
    <Card k={`ls-${l.id}`} cls="lsc">
      <div className="hd">
        <h2>
          <ListName l={l} />
        </h2>
        <span className="num">{left.length}</span>
      </div>
      <AddLine hint={`Add to ${l.name}`} label={`Add to ${l.name}`} on={(v) => void addTo(l, v)} />
      <div>
        {[...left, ...done].map((i) => (
          <ListRow key={i.all[0]!.id} l={l} i={i} />
        ))}
        {!l.items.length && <p className="mu">Nothing on it.</p>}
      </div>
      {(l.items.length > 0 || l.custom) && (
        <div className="lsa">
          {done.length > 0 && (
            <button type="button" className="go" onClick={() => clearTicked(l)}>
              {`Clear ${done.length} ticked`}
            </button>
          )}
          {l.items.length > 0 && <Ask word="Clear all" on={() => void clearAll(l)} />}
          {l.custom && <Ask word="Delete list" on={() => void drop(l)} />}
        </div>
      )}
    </Card>
  );
}

export function ListsPage() {
  const lists = useLists((s) => s.lists);
  const n = (lists ?? []).reduce((a, l) => a + openOf(l).length, 0);
  return (
    <div className="pg">
      <Title t="Lists" sub={lists ? `${n} ${n === 1 ? "thing" : "things"} to get. The same lists the kitchen and Skippy use.` : "Reading your lists."}>
        <AddLine sm hint="Name a new list" label="Name a new list" on={(v) => void make(v)} />
      </Title>
      <div className="lsg s12">
        {(lists ?? []).map((l) => (
          <One key={l.id} l={l} />
        ))}
      </div>
    </div>
  );
}
