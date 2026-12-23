// The workout two phones share: what the server last said, and asking it again
import { ask, boot, guest } from './store.js';
export const share = { on: false, v: 0, live: null, here: [], lost: 0, done: false, changed: null };
let skew = 0, best = 1e9, timer = 0;
/** The server's clock, as well as this phone can tell. The quickest answer so far sets it. */
export const now = () => Date.now() + skew;
function take(r, t0, t1) {
  if (!r || r.now === undefined) { share.lost++; return false; } share.lost = 0;
  const trip = t1 - t0; if (trip < best) { best = trip; skew = r.now - (t0 + t1) / 2; } else best += 5; // forgets slowly, in case the clock drifts
  if (r.here) share.here = r.here; if (r.same || r.v < share.v) return true; const was = share.live; share.done = !!r.done; share.v = r.v; share.live = r.live; if (!was !== !r.live) share.changed?.(); return true; }
const go = async (q, body) => { const t0 = Date.now(), r = await ask(q, body), ok = take(r, t0, Date.now()); return ok ? r : null; };
if (boot) take(boot, boot.sentAt, boot.gotAt);
export const pull = () => go(share.live ? '?since=' + share.v : '?since=0');
export const send = tap => go('', guest ? { tap } : { action: 'tap', tap });
export const begin = (name, steps, rude) => go('', { action: 'start', name, steps, rude });
export const change = steps => go('', { action: 'steps', steps });
export const end = () => go('', { action: 'end' });
/** Asks again and again while it matters, and not while the phone is in a pocket. */
export function watch() { clearTimeout(timer); const need = guest || share.on; if (!need) return; timer = setTimeout(async () => { if (!document.hidden) await pull(); watch(); }, share.on ? 1200 : 2500); }
document.addEventListener('visibilitychange', () => { if (!document.hidden && (guest || share.on)) pull().then(watch); });
