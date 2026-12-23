/**
 * How the Listen page is heard (Nikita, 2026-12-23: "it should respond in voice"). An iPhone holds back any sound that no
 * tap asked for, and the Action Button opens the page without one. Safari makes one exception, for a page whose
 * microphone is live: its Web Audio may start. So while his words are on their way, the page opens the microphone for a
 * moment, starts its sound, and lets the microphone go; every answer after that just plays. With the site's Microphone
 * set to Allow that asks nothing. Any tap on the page does the same job.
 *
 * Between answers the phone's audio is left as the browser wants it (listening needs that); for an answer it is set to
 * play like a video does, so it is heard at full volume and with the phone on silent.
 */

import { silentWav } from "../roomvoice/roomVoice.ts";

type Session = { type: string };
const session = (type: "auto" | "playback") => {
  const s = (navigator as Navigator & { audioSession?: Session }).audioSession;
  if (s) s.type = type;
};

let ctx: AudioContext | null = null;
let meter: AnalyserNode | null = null;
let samples: Uint8Array<ArrayBuffer> | null = null;
let now: { end: () => void } | null = null;
let tag: HTMLAudioElement | null = null;

const context = (): AudioContext | null => {
  if (ctx || typeof AudioContext === "undefined") return ctx;
  ctx = new AudioContext();
  meter = ctx.createAnalyser();
  meter.fftSize = 512;
  samples = new Uint8Array(meter.fftSize);
  meter.connect(ctx.destination);
  return ctx;
};
const running = () => ctx?.state === "running";

/** Resumes the sound, giving up after a moment: a held-back resume never settles on its own. */
async function resume(ms: number): Promise<boolean> {
  const c = context();
  if (!c) return false;
  if (!running()) await Promise.race([c.resume().catch(() => undefined), new Promise((r) => setTimeout(r, ms))]);
  return running();
}

/** Inside a tap: the sound is free from here on. */
export function unlock(): void {
  void context()?.resume().catch(() => undefined);
  tag ??= new Audio();
  if (!tag.paused) return;
  tag.src = silentWav();
  tag.play().catch(() => undefined);
}

let waking: Promise<void> | null = null;
/** With no tap: starts the sound under a live microphone. Never asks where the microphone was refused. */
export function wake(): Promise<void> {
  return (waking ??= (async () => {
    if (await resume(150)) return;
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia || !context()) return;
    const asked = await navigator.permissions?.query({ name: "microphone" as PermissionName }).catch(() => null);
    if (asked?.state === "denied") return;
    const mic = await media.getUserMedia({ audio: true }).catch(() => null);
    if (!mic) return;
    await resume(700);
    for (const t of mic.getTracks()) t.stop();
  })().finally(() => (waking = null)));
}

/** Plays an answer (base64 MP3); resolves when it ends or is hushed, rejects when the browser holds it back. */
export async function play(data: string): Promise<void> {
  await waking;
  session("playback");
  try {
    if (await resume(400)) {
      const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
      const sound = await ctx!.decodeAudioData(bytes.buffer).catch(() => null);
      if (sound) return await playBuffer(sound);
    }
    await playTag(data);
  } finally {
    session("auto");
  }
}

const playBuffer = (sound: AudioBuffer) =>
  new Promise<void>((resolve) => {
    const src = ctx!.createBufferSource();
    src.buffer = sound;
    src.connect(meter!);
    const end = () => {
      if (now?.end === end) now = null;
      src.onended = null;
      try {
        src.stop();
      } catch {
        /* already over */
      }
      src.disconnect();
      resolve();
    };
    src.onended = end;
    now = { end };
    src.start();
  });

/** The plain player, where Web Audio can't: it rejects when the browser wants a tap. */
const playTag = (data: string) =>
  new Promise<void>((resolve, reject) => {
    const a = (tag ??= new Audio());
    const end = () => {
      if (now?.end === end) now = null;
      a.onended = a.onpause = a.onerror = null;
      a.pause();
      resolve();
    };
    a.src = `data:audio/mpeg;base64,${data}`;
    a.play().then(() => {
      now = { end };
      a.onended = a.onpause = a.onerror = end;
    }, reject);
  });

export const hush = (): void => now?.end();

/** How loud the answer is right now, 0 to 1, for his mouth. */
export function level(): number {
  if (!now || !meter || !samples) return 0;
  meter.getByteTimeDomainData(samples);
  let sum = 0;
  for (const s of samples) sum += ((s - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / samples.length) * 3.2);
}
