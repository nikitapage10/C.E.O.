import { useState } from "react";
import { removeItem, useHome } from "./data.ts";
import { newId, put } from "./homeStore.ts";
import { Icon } from "./icons.tsx";
import { colorOf, folderOf, FOLDERS, nameOfUrl, safeUrl, sourceOf, type Paper } from "./model.ts";
import { FileRow } from "./panels.tsx";
import { AddLine, Card, Chp, css, Field, Head, Seg, Title } from "./parts.tsx";
import { PinButton } from "./PinButton.tsx";
import { pick, say, useUi } from "./ui.ts";

/**
 * Papers: links to documents that stay where they are (Google Drive, GitHub, anywhere on https), sorted into folders.
 * Only a name and an address are kept; nothing is copied or read. Reading his Drive itself waits for its own sign-in.
 */
const save = (p: Paper) => put(`paper:${p.id}`, { n: p.n, url: p.url, f: p.f, at: p.at, star: p.star ? 1 : 0 });

export function PapersPage() {
  const h = useHome();
  const folder = useUi((s) => s.folder);
  const [q, setQ] = useState(""), [from, setFrom] = useState<"all" | "star" | "drive" | "github">("all"), [order, setOrder] = useState<"new" | "az">("new");
  const [editing, setEditing] = useState<string | null>(null);
  const words = q.trim().toLowerCase();
  const list = h.papers
    .filter((p) => (!folder || p.f === folder) && (!words || `${p.n} ${p.f ?? ""}`.toLowerCase().includes(words)) && (from === "all" || (from === "star" ? p.star : from === "github" ? sourceOf(p.url) === "GitHub" : /^Google/.test(sourceOf(p.url)))))
    .sort((a, b) => (order === "az" ? a.n.localeCompare(b.n) : b.at - a.at));
  const loose = h.papers.filter((p) => !p.f);
  const add = (v: string) => {
    // "Lease https://..." or just the address.
    const m = /https:\/\/\S+/.exec(v), url = safeUrl(m?.[0]);
    if (!url) return say("Paste a link that starts with https://");
    const n = v.replace(m![0], "").trim() || nameOfUrl(url), f = folder ?? folderOf(n, url);
    const id = newId();
    put(`paper:${id}`, { n, url, f, at: Date.now(), star: 0 });
    say(f ? `${n} is in ${f}` : `${n} is waiting to be sorted`, () => put(`paper:${id}`, null));
  };
  return (
    <div className="pg">
      <Title t="Papers" sub="Links to your documents, sorted. The files stay where they are.">
        <label className="fnd lg2">
          <Icon n="find" />
          <input value={q} placeholder="Find a document" aria-label="Find a document" onChange={(e) => setQ(e.target.value)} />
        </label>
      </Title>
      <div className="fds s12">
        {FOLDERS.map(([n, a, i]) => {
          const c = h.papers.filter((p) => p.f === n).length;
          return (
            <button key={n} type="button" className={folder === n ? "on" : ""} style={css({ "--c": colorOf(a) })} onClick={() => pick({ folder: folder === n ? null : n })}>
              <Icon n={i} />
              <b>{n}</b>
              <span>{`${c} ${c === 1 ? "file" : "files"}`}</span>
            </button>
          );
        })}
      </div>
      <Card k="fl" cls="s8">
        <div className="hd">
          <h2>{folder ?? "All files"}</h2>
          <div className="acts">
            {folder && <PinButton k={`f:${folder}`} name={folder} />}
            <Seg sm label="From" v={from} opts={[["all", "All"], ["drive", "Google"], ["github", "GitHub"], ["star", "Starred"]]} on={setFrom} />
            <Seg sm label="Order" v={order} opts={[["new", "Newest"], ["az", "A to Z"]]} on={setOrder} />
          </div>
        </div>
        <AddLine hint="Paste a link, with a name if you like" label="Add a link" on={add} />
        <div>
          {list.map((p) => (
            <div key={p.id} className="fwr">
              <FileRow p={p} />
              <button type="button" className="rmx" aria-label={`Change ${p.n}`} aria-expanded={editing === p.id} onClick={() => setEditing(editing === p.id ? null : p.id)}>
                <Icon n="tune" />
              </button>
              {editing === p.id && (
                <div className="fed">
                  <Field v={p.n} label="Name" on={(n) => n && save({ ...p, n })} />
                  <div className="fls">
                    {FOLDERS.map(([n, a]) => (
                      <Chp key={n} c={colorOf(a)} on={p.f === n} act={() => save({ ...p, f: n })}>
                        {n}
                      </Chp>
                    ))}
                    <Chp icon="x" act={() => removeItem(`paper:${p.id}`, p.n)}>
                      Remove
                    </Chp>
                  </div>
                </div>
              )}
            </div>
          ))}
          {!list.length && <p className="mu emp">{h.papers.length ? "Nothing here." : "Paste your first link above."}</p>}
        </div>
      </Card>
      <div className="s4 colm">
        <Card k="inb" cls="s12" a="#e8c480">
          <Head t="To sort" />
          {loose.map((p) => (
            <div key={p.id} className="ibr">
              <div>
                <b>{p.n}</b>
                <small>{sourceOf(p.url)}</small>
              </div>
              <select className="fld" aria-label={`Folder for ${p.n}`} value="" onChange={(e) => save({ ...p, f: e.target.value })}>
                <option value="">Folder</option>
                {FOLDERS.map(([n]) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </div>
          ))}
          {!loose.length && <p className="mu">All sorted. A link lands here when its folder isn’t clear.</p>}
        </Card>
        <Card k="gdr" cls="s12">
          <Head t="Google Drive" />
          <p className="mu">Drive isn’t connected yet, so new files don’t arrive by themselves. Until then, paste links here.</p>
        </Card>
      </div>
    </div>
  );
}
