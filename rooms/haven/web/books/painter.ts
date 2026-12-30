import { work, type Job } from "./paint.ts";

/** Paints felt beside the page (paint.ts) and hands the dots over without copying them. */
const me = self as unknown as { onmessage: ((e: MessageEvent<{ id: number; job: Job }>) => void) | null; postMessage(m: unknown, over?: Transferable[]): void };
me.onmessage = (e) => {
  const { id, job } = e.data;
  void work(job, () => undefined).then(
    (got) => me.postMessage({ id, got }, got.map((p) => p.cloth.dots.buffer)),
    () => me.postMessage({ id, got: null }),
  );
};
