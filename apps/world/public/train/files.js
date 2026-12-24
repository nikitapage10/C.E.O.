// The figures' files. They come from the Desk's private store, once: the phone keeps them, by the hash in their name
import { call, halt } from './store.js';
const FILES = { body: ['eb9d4f37f166', 1393083], bongo: ['d2179de15241', 781282], 'bongo-head': ['ba904d0cc107', 1045627], 'bongo-hair': ['08e6fe385564', 1704283], 'bongo-scalp': ['8b1fea5c6046', 762959], 'bonga-shape': ['97582e620a10', 714029], 'bonga-scalp': ['4778f7c96f7c', 793498], 'pics-bongo': ['56846ed1e908', 1097361], 'pics-human': ['f6df1dd1ffe6', 991858], 'bongo-paint': ['68ecc1e4aea8', 276625], 'bongo-bumps': ['1071eaeaa5a1', 580465] };
const box = await caches.open('monkey-bars').catch(() => null);
// an older one of the same file: it goes once the new one is here, and does the job until then
const older = async (name, v) => (await box?.keys() || []).filter(r => { const f = new URL(r.url).pathname.replace('/train/kept/', ''), [n, was] = f.split('.'); return n === name && was !== v; });
let want = 0, have = 0;
// what is still to come, shown as the rungs of the monkey bars on the opening
const show = () => { const e = document.querySelector('#loading:not(.act)'); if (!e || !want) return; const k = have / want; [...e.querySelectorAll('#rungs i')].forEach((r, i, all) => r.classList.toggle('on', i < Math.floor(k * all.length))); e.querySelector('#wake').textContent = `${k < .3 ? 'Waking the monkey' : k < .65 ? 'Five more minutes' : k < .9 ? 'Combing the fur' : 'Hiding the bananas'}, ${Math.min(99, Math.round(k * 100))}%`; };
async function bytes(name) {
  const [v, size] = FILES[name], key = `/train/kept/${name}.${v}`, kept = await box?.match(key).catch(() => null); if (kept) return kept.blob();
  want += size; let got = 0;
  for (let go = 0; ; go++) try {
    have -= got; got = 0; const r = await call(`?file=${name}&v=${v}`); if (!r.ok) throw new Error('file ' + r.status);
    const parts = []; for (let rd = r.body.getReader(), x; !(x = await rd.read()).done;) { parts.push(x.value); got += x.value.length; have += x.value.length; show(); }
    const b = new Blob(parts, { type: /paint|bumps/.test(name) ? 'image/jpeg' : 'application/octet-stream' }); await box?.put(key, new Response(b)).catch(() => {}); for (const r of await older(name, v)) await box.delete(r); return b;
  } catch (e) { if (go < 3) { await new Promise(f => setTimeout(f, 700 * 2 ** go)); continue; } const was = (await older(name, v).catch(() => []))[0]; if (was) return (await box.match(was)).blob(); if (/^pics/.test(name)) throw e; halt('The coach didn’t load', 'The signal may be too weak. Try again in a moment.', ['Try again', '/train' + location.hash]); throw e; }
}
/** One figure file, unpacked. It is only ever data. */
export async function figure(name) { return new Response((await bytes(name)).stream().pipeThrough(new DecompressionStream('gzip'))).json(); }
export async function picture(file) { return URL.createObjectURL(await bytes(file.replace('.jpg', ''))); }
/** The small stills for lists: pictures only, whatever the file says. */
export async function stillsOf(who) { const { pics } = await figure('pics-' + who); return Object.fromEntries(Object.entries(pics).filter(([, v]) => /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v))); }
