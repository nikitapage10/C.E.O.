import { useState } from "react";
import { useIsPhone } from "@ceo/engine/web/phone.ts";
import { Private } from "@ceo/engine/web/Private.tsx";
import type { ListView } from "@ceo/desk/haven.ts";
import { Icon } from "./icons.tsx";
import { addTo, openOf, takeOut, tick, useLists, type ListRowOf } from "./lists.ts";
import { AddLine, Card, css, Go, Head } from "./parts.tsx";
import { pathOf, pick, useUi } from "./ui.ts";

export const ListName = ({ l }: { l: ListView }) => (l.custom ? <Private>{l.name}</Private> : l.name);

export function ListRow({ l, i }: { l: ListView; i: ListRowOf }) {
  const done = i.all[0]!.done;
  return (
    <div className="lir">
      <button type="button" style={css({ "--c": "var(--g)" })} className={`tk ${done ? "done" : ""}`} aria-pressed={done} aria-label={`${done ? "Not done" : "Done"}: ${i.name}`} onClick={() => void tick(l, i, !done)}>
        <i className="hm-bx">
          <Icon n="check" />
        </i>
        <span>
          <Private>{i.name}</Private>
        </span>
      </button>
      <button type="button" className="rmx" aria-label={`Take ${i.name} off ${l.name}`} onClick={() => void takeOut(l, i)}>
        <Icon n="x" />
      </button>
    </div>
  );
}

/** One list at a time on Home, with the others a tap away. A ticked thing stays, crossed out, until he clears it. */
export function ListsPanel({ cls }: { cls: string }) {
  const lists = useLists((s) => s.lists) ?? [], picked = useUi((s) => s.list);
  const phone = useIsPhone(), [all, setAll] = useState(false);
  // A phone's quick row has the groceries already: another list opens first there, and a long one shows its top.
  const l = lists.find((x) => x.id === picked) ?? lists.find((x) => openOf(x).length && !(phone && x.id === "groceries")) ?? lists[0];
  if (!l) return null;
  const items = openOf(l), some = phone && !all && items.length > 6 ? items.slice(0, 5) : items;
  return (
    <Card k="list" cls={`${cls} lsp`}>
      <Head t="Lists">
        <Go to={pathOf("lists")}>All</Go>
      </Head>
      <div className="lst" role="group" aria-label="Which list">
        {lists.map((x) => (
          <button key={x.id} type="button" className="chp" aria-pressed={x.id === l.id} onClick={() => pick({ list: x.id })}>
            <ListName l={x} />
            <b className="num">{openOf(x).length}</b>
          </button>
        ))}
      </div>
      <div className="lsi">
        {some.map((i) => (
          <ListRow key={i.all[0]!.id} l={l} i={i} />
        ))}
        {some.length < items.length && (
          <button type="button" className="go lmo" onClick={() => setAll(true)}>
            {`${items.length - some.length} more`}
          </button>
        )}
        {!items.length && <p className="mu">{l.items.length ? "All ticked off." : "Nothing on it."}</p>}
      </div>
      <AddLine key={l.id} hint={`Add to ${l.name}`} label={`Add to ${l.name}`} on={(v) => void addTo(l, v)} />
    </Card>
  );
}
