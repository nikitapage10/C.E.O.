/**
 * How the Listen page is heard (Nikita, 2026-12-23: "it should respond in voice"). An iPhone holds back any sound that no
 * tap asked for, and the Action Button opens the page without one. So:
 *
 *   After any tap on the page   the page's one audio element is free for good, and every answer plays through it. It is
 *                               the steadiest way an iPhone plays sound, and it is heard with the phone on silent.
 *   Before any tap              Web Audio, where the browser lets it start by itself (it is tried while his words are
 *                               still coming, when the microphone is live). Where it won't, the answer shows with a
 *                               "Hear that answer" button, and that one tap frees the rest.
 *
 * The page never opens the microphone itself for this: on an iPhone a second microphone stream beside the speech
 * recognition left the recognition deaf until the page was reloaded (his report, 2026-12-23). And nothing here may hold
 * the page: every wait has an end, so a sound that never says it finished is let go and the page listens again.
 */

import { silentWav } from "../roomvoice/roomVoice.ts";

let ctx: AudioContext | null = null;
let meter: AnalyserNode | null = null;
/** Where a louder answer goes in: turned up, then held under the ceiling so it doesn't crackle. */
let louder: GainNode | null = null;
/** How far a louder answer is turned up: an iPhone with its microphone open plays at about half. */
const LOUD = 2.4;
let samples: Uint8Array<ArrayBuffer> | null = null;
let now: { end: () => void; tag?: true } | null = null;
let tag: HTMLAudioElement | null = null;
/** A tap has played the audio element once, so it may play again by itself. */
let free = false;

const context = (): AudioContext | null => {
  if (ctx || typeof AudioContext === "undefined") return ctx;
  ctx = new AudioContext();
  meter = ctx.createAnalyser();
  meter.fftSize = 512;
  samples = new Uint8Array(meter.fftSize);
  meter.connect(ctx.destination);
  louder = ctx.createGain();
  louder.gain.value = LOUD;
  const hold = ctx.createDynamicsCompressor();
  hold.threshold.value = -9;
  hold.knee.value = 6;
  hold.ratio.value = 14;
  hold.attack.value = 0.003;
  hold.release.value = 0.12;
  louder.connect(hold);
  hold.connect(meter);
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
  if (free || !tag.paused) return;
  tag.src = silentWav();
  tag.play().then(() => void (free = true), () => undefined);
}

/** With no tap: starts the sound if the browser will let it, and never waits long to find out. */
export async function wake(): Promise<void> {
  if (!free) await resume(150);
}

/**
 * Plays an answer (base64 MP3); resolves when it ends or is hushed, rejects when the browser holds it back. `loud` turns
 * it up, which only Web Audio can do, so a loud answer goes that way whenever the sound is running.
 */
export async function play(data: string, loud = false): Promise<void> {
  if ((loud || !free) && (await resume(300))) {
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const sound = await Promise.race([ctx!.decodeAudioData(bytes.buffer).catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 4_000))]);
    if (sound && running()) return await playBuffer(sound, loud);
  }
  await playTag(data);
}

const playBuffer = (sound: AudioBuffer, loud: boolean) =>
  new Promise<void>((resolve) => {
    const src = ctx!.createBufferSource();
    src.buffer = sound;
    src.connect(loud && louder ? louder : meter!);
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
    // The phone can stop the sound without a word (a call, the lock screen): its own length is the longest it waits.
    setTimeout(end, sound.duration * 1_000 + 1_500);
  });

/** The plain player, where Web Audio can't: it rejects when the browser wants a tap. */
const playTag = (data: string) =>
  new Promise<void>((resolve, reject) => {
    const a = (tag ??= new Audio());
    let over: ReturnType<typeof setInterval> | null = null;
    const end = () => {
      if (now?.end === end) now = null;
      if (over) clearInterval(over);
      a.onended = a.onerror = null;
      a.pause();
      resolve();
    };
    a.src = `data:audio/mpeg;base64,${data}`;
    a.play().then(() => {
      free = true;
      now = { end, tag: true };
      a.onended = a.onerror = end;
      // An ending the phone never reports: once the sound has stopped moving for two seconds, it is over.
      let at = -1;
      let still = 0;
      over = setInterval(() => {
        still = a.currentTime === at ? still + 1 : 0;
        at = a.currentTime;
        if (a.ended || still >= 4) end();
      }, 500);
    }, reject);
  });

export const hush = (): void => now?.end();

/** How loud the answer is right now, 0 to 1, for his mouth. */
export function level(): number {
  // The audio element has no meter: his mouth keeps a talking rhythm instead.
  if (now?.tag) return 0.3 + 0.3 * Math.abs(Math.sin(performance.now() / 110)) * Math.abs(Math.sin(performance.now() / 370));
  if (!now || !meter || !samples) return 0;
  meter.getByteTimeDomainData(samples);
  let sum = 0;
  for (const s of samples) sum += ((s - 128) / 128) ** 2;
  return Math.min(1, Math.sqrt(sum / samples.length) * 3.2);
}
