/**
 * The Desk's service worker (#135): what lets the Desk sit on a phone's home screen like an app, and show a ping.
 *
 * It keeps nothing. No cache, no copy of the Lattice, no private data: every request goes to the network as usual.
 * Only a page load that can't reach the network gets a short "you're offline" page instead of the browser's error.
 *
 * A ping (api/desk-pings.ts) arrives as a push with { title, body, url }: short, lock-screen-safe words written by
 * the server (counts, never issue text). Tapping it opens the Desk at that tab, or brings an open Desk forward there.
 * A ping that asks about packages (#1353) carries their opaque ids and, where the phone shows buttons, Got it and Not
 * yet: Got it clears them with the Desk's own session, and opens the shelf when that has run out.
 */

/** The Desk's tabs: the only places a ping may open. Anything else opens the Desk's front page. */
const PACKAGES = "/haven/packages";
const TABS = ["/", "/relay", "/foundry", "/systems", "/chronicle", "/workshop", "/boiler/compliance", "/boiler/governance", "/boiler/security", PACKAGES];
/** A place on Frontier he sent to this phone (api/_frontier/phone.ts), by its own opaque id. */
const ROUTE = /^\/frontier\?go=(?:place|memory)\.[A-Za-z0-9_-]{1,48}$/;
const openable = (url) => TABS.includes(url) || (typeof url === "string" && ROUTE.test(url));

const OFFLINE = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Offline · C.E.O.</title>
<style>
  html, body { margin: 0; height: 100%; background: #04060b; color: #e8f1ff; font: 15px/1.5 system-ui, sans-serif; }
  main { display: grid; place-content: center; gap: 10px; height: 100%; padding: 24px; text-align: center; }
  h1 { margin: 0; font: 300 26px Georgia, serif; letter-spacing: 0.3em; color: #8fe8ff; }
  p { margin: 0; color: #8a93a6; }
</style></head>
<body><main><h1>C.E.O.</h1><p>The Desk is offline. It comes back as soon as this device does.</p></main></body></html>`;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  // Page loads only, straight from the network; everything else isn't touched at all.
  if (event.request.mode !== "navigate") return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(OFFLINE, {
          status: 503,
          headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'" },
        }),
    ),
  );
});

/** A ping's words, kept short and plain whatever arrives. */
function readPing(data) {
  let got;
  try {
    got = data ? data.json() : {};
  } catch {
    got = {};
  }
  const line = (v, max, fallback) => (typeof v === "string" && v.trim() ? v.replace(/\s+/g, " ").trim().slice(0, max) : fallback);
  return {
    title: line(got.title, 60, "C.E.O. Desk"),
    body: line(got.body, 160, "Something needs your call."),
    url: openable(got.url) ? got.url : "/",
    ask: Array.isArray(got.ask) ? got.ask.filter((id) => typeof id === "string" && /^[0-9a-f]{12}$/.test(id)).slice(0, 60) : [],
  };
}

self.addEventListener("push", (event) => {
  const ping = readPing(event.data);
  event.waitUntil(
    self.registration.showNotification(ping.title, {
      body: ping.body,
      // One ping on the screen at a time: a new one replaces the last instead of stacking up. Packages and a route keep their own.
      tag: ping.url === PACKAGES ? "ceo-packages" : ROUTE.test(ping.url) ? "ceo-route" : "ceo-desk",
      renotify: true,
      icon: "/desk/icon-192.png?v=648",
      badge: "/desk/badge-96.png?v=648",
      data: { url: ping.url, ...(ping.ask.length && { ask: ping.ask }) },
      ...(ping.ask.length && { actions: [{ action: "got", title: "Got it" }, { action: "later", title: "Not yet" }] }),
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = openable(event.notification.data && event.notification.data.url) ? event.notification.data.url : "/";
  const ask = event.notification.data && event.notification.data.ask;
  if (event.action === "later") return;
  event.waitUntil(
    (async () => {
      if (event.action === "got" && ask) {
        const done = await fetch("/api/haven-packages", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "picked", ids: ask }),
        }).catch(() => null);
        if (done && done.ok) return;
      }
      const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const desk = open.find((c) => new URL(c.url).origin === self.location.origin);
      if (desk) {
        // The Desk moves itself to the tab (apps/desk/src/pings.ts), without a reload.
        desk.postMessage({ type: "ceo-desk-open", url });
        if ("focus" in desk) await desk.focus();
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});
