/**
 * A small QR code, for handing a route to a phone that has no pings on (#1381): its camera reads the maps address straight
 * off the screen, and nothing is sent anywhere. Bytes only, the lowest error correction, versions 1 to 5 (106 characters):
 * a maps address with a point in it is about 65.
 */

const SIZES = [[19, 7], [34, 10], [55, 15], [80, 20], [108, 26]] as const;
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 128 ? 0x11d : 0);
}
const times = (a: number, b: number) => (a && b ? EXP[LOG[a]! + LOG[b]!]! : 0);
function correction(data: readonly number[], n: number): number[] {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((c, j) => c ^ (j ? times(gen[j - 1]!, EXP[i]!) : 0));
  const rest = [...data, ...Array<number>(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const k = rest[i]!;
    if (k) gen.forEach((g, j) => (rest[i + j]! ^= times(g, k)));
  }
  return rest.slice(data.length);
}
const MASKS: Array<(x: number, y: number) => boolean> = [(x, y) => (x + y) % 2 === 0, (_, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => ((y >> 1) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];

/** Rows of dark (true) and light squares, or null when it is too long. */
export function qr(words: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(words)], v = SIZES.findIndex(([n]) => bytes.length + 2 <= n);
  if (v < 0) return null;
  const [room, ecc] = SIZES[v]!, size = 21 + v * 4;
  const bits = [0, 1, 0, 0, ...Array.from({ length: 8 }, (_, i) => (bytes.length >> (7 - i)) & 1), ...bytes.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1)), 0, 0, 0, 0];
  const data = Array.from({ length: bits.length / 8 }, (_, i) => bits.slice(i * 8, i * 8 + 8).reduce((s, b) => s * 2 + b, 0));
  for (let i = 0; data.length < room; i++) data.push(i % 2 ? 0x11 : 0xec);
  const all = [...data, ...correction(data, ecc)];
  const grid: Array<Array<boolean | null>> = Array.from({ length: size }, () => Array<boolean | null>(size).fill(null));
  const set = (x: number, y: number, on: boolean) => {
    if (x >= 0 && y >= 0 && x < size && y < size) grid[y]![x] = on;
  };
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]] as const)
    for (let y = -4; y <= 4; y++)
      for (let x = -4; x <= 4; x++) {
        const r = Math.max(Math.abs(x), Math.abs(y));
        set(cx + x, cy + y, r !== 2 && r !== 4);
      }
  if (v) for (let y = -2; y <= 2; y++) for (let x = -2; x <= 2; x++) set(size - 7 + x, size - 7 + y, Math.max(Math.abs(x), Math.abs(y)) !== 1);
  for (let i = 8; i < size - 8; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  const format = (mask: number, to: (x: number, y: number, on: boolean) => void) => {
    const d = (1 << 3) | mask;
    let r = d;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >> 9) * 0x537);
    const f = ((d << 10) | r) ^ 0x5412, bit = (i: number) => ((f >> i) & 1) === 1;
    for (let i = 0; i < 6; i++) to(8, i, bit(i));
    to(8, 7, bit(6));
    to(8, 8, bit(7));
    to(7, 8, bit(8));
    for (let i = 9; i < 15; i++) to(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) to(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) to(8, size - 15 + i, bit(i));
    to(8, size - 8, true);
  };
  format(0, set);
  const free = grid.map((row) => row.map((x) => x === null)), flow = all.flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));
  let n = 0;
  for (let right = size - 1; right > 0; right -= 2) {
    if (right === 6) right = 5;
    for (let i = 0; i < size; i++)
      for (const x of [right, right - 1]) {
        const y = ((right + 1) & 2) === 0 ? size - 1 - i : i;
        if (free[y]![x]) grid[y]![x] = flow[n++] === 1;
      }
  }
  let best: boolean[][] | null = null, least = Infinity;
  MASKS.forEach((m, k) => {
    const g = grid.map((row, y) => row.map((on, x) => (free[y]![x] && m(x, y) ? !on : on === true)));
    format(k, (x, y, on) => (g[y]![x] = on));
    const cost = roughness(g);
    if (cost < least) [best, least] = [g, cost];
  });
  return best;
}
/** How hard it would be to read: long runs, blocks, and more dark than light. */
function roughness(g: boolean[][]): number {
  const n = g.length;
  let cost = 0, dark = 0;
  for (const at of [(i: number, j: number) => g[i]![j]!, (i: number, j: number) => g[j]![i]!])
    for (let i = 0; i < n; i++) {
      let line = "";
      for (let j = 0; j < n; j++) line += at(i, j) ? "1" : "0";
      for (const run of line.match(/1{5,}|0{5,}/g) ?? []) cost += run.length - 2;
      cost += 40 * (line.match(/(?=10111010000|00001011101)/g)?.length ?? 0);
    }
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      if (g[y]![x]) dark++;
      if (x && y && g[y]![x] === g[y - 1]![x] && g[y]![x] === g[y]![x - 1] && g[y]![x] === g[y - 1]![x - 1]) cost += 3;
    }
  return cost + 10 * Math.floor(Math.abs((dark / n / n) * 20 - 10));
}
