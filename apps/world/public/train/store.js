// Who is here, and what is kept. The owner's page keeps its state on the Desk. A guest's page keeps only its own weights, on their phone
export const guest = /^#(tg1\.[A-Za-z0-9_.-]{20,90})$/.exec(location.hash)?.[1] || null;
const PATH = guest ? '/api/train-guest' : '/api/haven-train';
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Puts a plain message over everything and stops there. */
export function halt(title, text, link) { const e = document.querySelector('#stop'); e.querySelector('h2').textContent = title; e.querySelector('p').textContent = text; const a = e.querySelector('a'); a.hidden = !link; if (link) { a.textContent = link[0]; a.href = link[1]; } e.hidden = false; document.querySelector('#loading')?.remove(); }
export const stopped = () => !document.querySelector('#stop').hidden;

// on a bad signal an answer that doesn't come is worse than none, so it is given up after a while
const soon = ms => AbortSignal.timeout?.(ms);
export const call = (query = '', body, ms) => fetch(PATH + query, { ...(ms && { signal: soon(ms) }), method: body ? 'POST' : 'GET', headers: { ...(guest && { 'x-train-guest': guest }), ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) });
/** The answer as JSON. Null when there's no connection, and the page stops when the link or the sign-in is over. */
export async function ask(query, body, ms = 12e3) {
  let r; try { r = await call(query, body, ms); } catch { return null; }
  if (guest ? r.status === 403 || r.status === 401 : r.status === 401) { if (guest) halt('This link is off', 'Links stop after a while, or when they’re turned off. Ask for a new one.'); else halt('Sign in first', 'The Desk needs your passkey before it opens the gym.', ['Sign in', '/api/site-login?next=' + (window.top !== window ? '/haven/gym' : '/train')]); return null; }
  const got = await r.json().catch(() => null); return got && { ...got, status: r.status };
}

const local = { get(k) { try { return JSON.parse(localStorage.getItem('bars.' + k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem('bars.' + k, JSON.stringify(v)); } catch { /* private window */ } } };
const sentAt = Date.now(), kept = guest ? null : local.get('keep'), first = await ask('', undefined, kept ? 3500 : 25e3), gotAt = Date.now();
export const boot = first && { ...first, sentAt, gotAt };
// With no signal his page still opens, on what this phone kept last time
let waiting = guest ? {} : local.get('waiting') || {}, own = guest ? local.get('guest') || {} : { ...(first?.keep || kept || {}), ...waiting }, timer = 0, busy = false;
for (const k in own) if (own[k] === null) delete own[k];
async function flush() {
  if (busy || !Object.keys(waiting).length) return; busy = true; const patch = waiting; waiting = {};
  const r = await ask('', { action: 'save', patch }); if (!r?.ok) waiting = { ...patch, ...waiting }; local.set('waiting', waiting); busy = false; if (!r?.ok) timer = setTimeout(flush, 8000); else if (Object.keys(waiting).length) flush(); }
export const keep = {
  get: (k, d) => own[k] ?? d,
  set(k, v) { if (v === null) delete own[k]; else own[k] = v; if (guest) return local.set('guest', own); waiting[k] = v; local.set('keep', own); local.set('waiting', waiting); clearTimeout(timer); timer = setTimeout(flush, 600); } };
// a copy for the day there's no signal
if (first?.keep && !guest) local.set('keep', own);
export const alone = !first && !stopped();
if (guest) document.querySelector('link[rel=manifest]')?.remove(); // so a guest's Home Screen keeps their link
if (!guest) { flush(); addEventListener('online', flush); }
