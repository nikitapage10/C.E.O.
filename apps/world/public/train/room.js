// A workout two phones share. Both work out where it is from the same few numbers, so nobody has to send a clock.
// The server runs the same rules (api/_haven/trainRoom.ts), and a test keeps the two in step.

/** Where the workout is, `sec` seconds after `p` was written down. */
export function seek(steps, p, sec) {
  const q = { ...p };
  let d = Math.max(0, sec);
  if (q.paused || q.done) return q;
  for (const k of ['hold', 'lead']) { const a = Math.min(q[k], d); q[k] -= a; d -= a; if (q[k] > 0) return q; }
  while (d > 0 || q.rest <= 0 && q.t >= steps[q.i].len) {
    if (q.rest > 0) { const a = Math.min(q.rest, d); q.rest -= a; d -= a; if (q.rest > 0) return q; }
    const left = (steps[q.i].len - q.t) / q.pace;
    if (d < left) { q.t += d * q.pace; return q; }
    d -= Math.max(0, left);
    if (q.i + 1 >= steps.length) { q.t = steps[q.i].len; q.done = true; return q; }
    q.rest = q.restOf = steps[q.i].rest; q.i += 1; q.t = 0;
  }
  return q;
}
