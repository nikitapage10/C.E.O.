/**
 * Monkey Bars without a signal (#1379). Keeps the page's own files on the phone, as one matching set, so the gym opens
 * in a basement. Only what /train/shell.json lists: public files, the same for everyone. Nothing from /api is kept or
 * touched here. Its scope is /train alone; the rest of the Desk keeps /sw.js.
 *
 * Every opening asks for the list first. Same version: everything comes from the phone, at once. A new one: only the
 * files that changed are fetched, each checked against its hash, and the page gets the new set whole or the old one
 * whole, never a mix. No answer in time: the set the phone has.
 */
const LIST = "/train/shell.json", NOTE = "mb-shell", NAME = (v) => `mb-shell-${v}`, ASK_MS = 1800, GET_MS = 9000;
const PAGE = "/train";
const using = new Map(); // which set each open page was given

const hash = async (buf) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", buf))].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
const note = async () => (await (await caches.open(NOTE)).match("/train/now"))?.json().catch(() => null) ?? null;
const within = (p, ms) => Promise.race([p, new Promise((f) => setTimeout(() => f(null), ms))]);

async function asked() {
  try {
    const r = await fetch(LIST, { cache: "no-store" });
    const l = r.ok ? await r.json() : null;
    return l && typeof l.v === "string" && l.files && l.files[PAGE] ? l : null;
  } catch {
    return null;
  }
}

let filling = null;
/** Makes the set of `list` complete on this phone. Resolves to true once it is the one to use. */
function fill(list) {
  if (filling?.v === list.v) return filling.done;
  const done = (async () => {
    const was = await note(), old = was && (await caches.open(NAME(was.v))), next = await caches.open(NAME(list.v));
    await Promise.all(
      Object.entries(list.files).map(async ([path, h]) => {
        if (await next.match(path)) return;
        const same = was?.files[path] === h ? await old.match(path) : null;
        if (same) return next.put(path, same);
        const r = await fetch(path, { cache: "no-cache" });
        if (!r.ok || r.redirected || (await hash(await r.clone().arrayBuffer())) !== h) throw new Error(path);
        await next.put(path, r);
      }),
    );
    await (await caches.open(NOTE)).put("/train/now", new Response(JSON.stringify(list)));
    const keep = new Set([NOTE, NAME(list.v), was && NAME(was.v)]);
    for (const k of await caches.keys()) if (k.startsWith("mb-shell") && !keep.has(k)) await caches.delete(k);
    return true;
  })().catch(() => false);
  filling = { v: list.v, done };
  void done.then(() => (filling = null));
  return done;
}

async function page(event) {
  const now = await note(), list = now ? await within(asked(), ASK_MS) : null;
  let v = now?.v ?? null;
  if (now && list && list.v !== v) {
    const job = fill(list);
    event.waitUntil(job);
    if (await within(job, GET_MS)) v = list.v;
  }
  const kept = v && (await (await caches.open(NAME(v))).match(PAGE));
  if (kept) {
    if (event.resultingClientId) using.set(event.resultingClientId, v);
    return kept;
  }
  event.waitUntil(asked().then((l) => l && fill(l)));
  return fetch(event.request);
}

async function part(event, path) {
  const v = using.get(event.clientId) ?? (await note())?.v;
  const kept = v && (await (await caches.open(NAME(v))).match(path));
  return kept || fetch(event.request);
}

self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(asked().then((l) => l && fill(l)));
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (event) => {
  const { request } = event, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  if (request.mode === "navigate") {
    if (url.pathname === PAGE) event.respondWith(page(event));
  } else if (url.pathname.startsWith("/train/") && url.pathname !== LIST && url.pathname !== "/train/sw.js") event.respondWith(part(event, url.pathname));
});
