// The light version, for a Mac whose graphics can't fill its own screen: the same coach and the same moves, on a smaller
// picture, 30 times a second. It goes by the Desk's own rule and switch (packages/engine/src/web/lite.ts). Never by itself on Windows.
const read = k => { try { return localStorage.getItem(k); } catch { return null; } };
export const mac = /^mac/i.test(navigator.platform || '') && !matchMedia('(pointer:coarse)').matches;
/** Apple's own chips have a texture format that an Intel Mac's graphics doesn't. */
const intel = gl => mac && !gl.getExtension('WEBGL_compressed_texture_astc') && !gl.getExtension('WEBGL_compressed_texture_etc');
export function isLite(gl) { const q = new URLSearchParams(location.search).get('lite') || read('ceo.lite'); return q === 'on' || q !== 'off' && mac && (read('ceo.lite.slow') === '1' || intel(gl)); }
/** It couldn't keep up here: remembered for the whole Desk, as the Desk itself does. */
export const tired = () => { if (!mac || read('ceo.lite') === 'off') return false; try { localStorage.setItem('ceo.lite.slow', '1'); } catch { /* private window: for this visit */ } return true; };
