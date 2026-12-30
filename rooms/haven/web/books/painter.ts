import { work, wordy, type Job } from "./paint.ts";
import jost from "@fontsource-variable/jost/files/jost-latin-wght-normal.woff2?url";

/** Paints felt beside the page (paint.ts) and hands the dots over without copying them. */
const me = self as unknown as { fonts?: FontFaceSet; onmessage: ((e: MessageEvent<{ id: number; job: Job }>) => void) | null; postMessage(m: unknown, over?: Transferable[]): void };
// The page's own face, for the words on signs. A worker has none until it is given one.
let face: Promise<unknown> | null = null;
const lettered = () => (face ??= me.fonts ? new FontFace("Jost Variable", `url(${jost})`, { weight: "100 900" }).load().then((f) => me.fonts!.add(f)) : Promise.reject(new Error("no fonts here")));
me.onmessage = (e) => {
  const { id, job } = e.data;
  void (wordy(job) ? lettered() : Promise.resolve()).then(() => work(job, () => undefined)).then(
    (got) => me.postMessage({ id, got }, got.map((p) => p.cloth.dots.buffer)),
    // The page paints it itself.
    () => me.postMessage({ id, got: null }),
  );
};
