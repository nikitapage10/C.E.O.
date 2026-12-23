/**
 * One look at the printer over Bambu Lab's message line (#1366): MQTT 3.1.1 over TLS, just the five packets it takes.
 * Signs in, listens to the one printer, asks it to say everything once ("pushall", the ask the maker's own app sends
 * when it opens), takes the first full answer and hangs up. It asks nothing else: no print, stop, heat or light.
 * Layers, heat and the feeder's spools are only said here; the web calls (./bambu.ts) don't have them.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { connect as tlsConnect } from "node:tls";
import type { Duplex } from "node:stream";

export const LINE_HOST = "us.mqtt.bambulab.com";
const LINE_PORT = 8883;
const PACKET_MAX = 1024 * 1024;

const str = (s: string) => {
  const b = Buffer.from(s, "utf8");
  return Buffer.concat([Buffer.from([b.length >> 8, b.length & 255]), b]);
};
function packet(head: number, ...parts: Buffer[]): Buffer {
  const body = Buffer.concat(parts);
  const len: number[] = [];
  let n = body.length;
  do {
    len.push((n % 128) | (n >= 128 ? 128 : 0));
    n = Math.floor(n / 128);
  } while (n);
  return Buffer.concat([Buffer.from([head, ...len]), body]);
}

/** Takes the whole packets off the front of what has come in; what is left is the start of the next. */
export function unpack(buf: Buffer): { packets: { type: number; flags: number; body: Buffer }[]; rest: Buffer } {
  const packets: { type: number; flags: number; body: Buffer }[] = [];
  let at = 0;
  for (;;) {
    let len = 0, mul = 1, i = at + 1, ok = false;
    for (; i < buf.length && i < at + 5; i++) {
      len += (buf[i]! & 127) * mul;
      mul *= 128;
      if (!(buf[i]! & 128)) {
        ok = true;
        i++;
        break;
      }
    }
    if (len > PACKET_MAX || (!ok && i >= at + 5)) throw new Error("line packet");
    if (!ok || i + len > buf.length) return { packets, rest: buf.subarray(at) };
    packets.push({ type: buf[at]! >> 4, flags: buf[at]! & 15, body: buf.subarray(i, i + len) });
    at = i + len;
  }
}

export interface LineAsk {
  uid: string;
  token: string;
  serial: string;
}
export type Dial = () => Duplex;
const dial: Dial = () => tlsConnect({ host: LINE_HOST, port: LINE_PORT, servername: LINE_HOST });

/** The printer's full report, or null when it didn't answer in time (switched off, or the line is down). Never throws. */
export function askPrinter(ask: LineAsk, ms = 9_000, open: Dial = dial): Promise<unknown> {
  return new Promise((done) => {
    let buf: Buffer = Buffer.alloc(0);
    let sock: Duplex;
    const end = (v: unknown) => {
      clearTimeout(timer);
      sock?.destroy();
      done(v);
    };
    const timer = setTimeout(() => end(null), ms);
    try {
      sock = open();
    } catch {
      return end(null);
    }
    sock.on("error", () => end(null));
    sock.on("close", () => end(null));
    // Name and password, a clean session, a minute's patience.
    sock.write(packet(0x10, str("MQTT"), Buffer.from([4, 0xc2, 0, 60]), str(`ceo-desk-${Math.random().toString(36).slice(2, 10)}`), str(`u_${ask.uid}`), str(ask.token)));
    sock.on("data", (chunk: Buffer) => {
      try {
        const got = unpack(Buffer.concat([buf, chunk]));
        buf = got.rest;
        for (const p of got.packets) {
          if (p.type === 2) {
            if (p.body[1] !== 0) return end(null);
            sock.write(packet(0x82, Buffer.from([0, 1]), str(`device/${ask.serial}/report`), Buffer.from([0])));
          } else if (p.type === 9) {
            if (p.body[2] === 0x80) return end(null);
            sock.write(packet(0x30, str(`device/${ask.serial}/request`), Buffer.from(JSON.stringify({ pushing: { sequence_id: "0", command: "pushall", version: 1, push_target: 1 } }))));
          } else if (p.type === 3) {
            const skip = 2 + p.body.readUInt16BE(0) + (p.flags & 6 ? 2 : 0);
            const said = JSON.parse(p.body.subarray(skip).toString("utf8")) as { print?: { command?: unknown; gcode_state?: unknown; ams?: unknown } } | null;
            // In between, the printer sends small changes: the full one has its state and its spools.
            if (said?.print?.command === "push_status" && said.print.gcode_state !== undefined && (said.print.ams !== undefined || "vt_tray" in said.print)) {
              sock.write(packet(0xe0));
              return end(said);
            }
          }
        }
      } catch {
        end(null);
      }
    });
  });
}
