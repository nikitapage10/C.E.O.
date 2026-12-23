/**
 * The line a nozzle would follow (#1366): a shape cut across at one height, as closed loops, one after the other. The
 * printer's head goes round it, so what it draws is the print that is there.
 */

/** `p`: corners, three numbers each, up along y; `ix`: which corners make each triangle, or null when they come in order. */
export function outlineAt(p: ArrayLike<number>, ix: ArrayLike<number> | null, y: number): Float32Array {
  const next = new Map<string, { x: number; z: number; to: string }>(), name = (x: number, z: number) => `${Math.round(x * 2e4)},${Math.round(z * 2e4)}`;
  const n = ix ? ix.length : p.length / 3;
  for (let f = 0; f < n; f += 3) {
    const on: { x: number; z: number; up: boolean }[] = [];
    for (let k = 0; k < 3; k++) {
      const a = (ix ? ix[f + k]! : f + k) * 3, b = (ix ? ix[f + ((k + 1) % 3)]! : f + ((k + 1) % 3)) * 3, ya = p[a + 1]!, yb = p[b + 1]!;
      if (ya < y === yb < y) continue;
      const t = (y - ya) / (yb - ya);
      on.push({ x: p[a]! + (p[b]! - p[a]!) * t, z: p[a + 2]! + (p[b + 2]! - p[a + 2]!) * t, up: yb > ya });
    }
    if (on.length !== 2) continue;
    // Faces are wound the same way, so every piece runs the same way round.
    const [s, e] = on[0]!.up ? [on[0]!, on[1]!] : [on[1]!, on[0]!], from = name(s.x, s.z), to = name(e.x, e.z);
    if (from !== to) next.set(from, { x: s.x, z: s.z, to });
  }
  const out: number[] = [];
  while (next.size) {
    const start = next.keys().next().value!, first = next.get(start)!;
    let at: string | undefined = start;
    while (at !== undefined) {
      const q = next.get(at);
      if (!q) break;
      out.push(q.x, q.z);
      next.delete(at);
      at = q.to;
    }
    out.push(first.x, first.z);
  }
  return Float32Array.from(out);
}

/** Somewhere along the line, `far` from its start, going round again at the end. */
export function along(line: Float32Array, far: number, into: { x: number; z: number }): void {
  const n = line.length / 2;
  let long = 0;
  for (let i = 1; i < n; i++) long += Math.hypot(line[i * 2]! - line[i * 2 - 2]!, line[i * 2 + 1]! - line[i * 2 - 1]!);
  if (!long) return;
  let left = far % long;
  for (let i = 1; i < n; i++) {
    const ax = line[i * 2 - 2]!, az = line[i * 2 - 1]!, dx = line[i * 2]! - ax, dz = line[i * 2 + 1]! - az, l = Math.hypot(dx, dz);
    if (left <= l && l > 0) return void Object.assign(into, { x: ax + (dx * left) / l, z: az + (dz * left) / l });
    left -= l;
  }
}
