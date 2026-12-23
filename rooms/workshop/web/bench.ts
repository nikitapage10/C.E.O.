import type { BenchView, Job, Spool } from "../../../api/_workshop/shape.ts";

export * from "../../../api/_workshop/shape.ts";

/** The Workshop's bench, browser side (#1366; api/_workshop/workshop.ts), on the passkey session. Nothing is kept in the browser. */

const PATH = "/api/workshop";
const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");

export type BenchLoad = { state: "idle" } | { state: "ready"; view: BenchView } | { state: "out" } | { state: "off" } | { state: "failed" };
export type JobFields = Partial<Pick<Job, "title" | "stage" | "link" | "note" | "grams">>;
export type SpoolFields = Pick<Spool, "brand" | "type" | "name" | "color" | "left" | "full">;
export type BenchAct =
  | { action: "code"; email: string }
  | { action: "signin"; code: string }
  | { action: "signout" }
  | { action: "refresh" }
  | { action: "printer"; model: string }
  | { action: "job-add"; job: JobFields; picture?: string }
  | { action: "job-edit"; id: string; job: JobFields }
  | { action: "job-picture"; id: string; picture: string }
  | { action: "job-remove"; id: string }
  | { action: "spool-add"; spool: SpoolFields }
  | { action: "spool-edit"; id: string; spool: SpoolFields }
  | { action: "spool-remove"; id: string };

const viewIn = (got: unknown): BenchView | null => {
  const v = got as BenchView | null;
  return v && typeof v === "object" && Array.isArray(v.jobs) && Array.isArray(v.prints) && Array.isArray(v.spools) && v.account ? v : null;
};

export async function loadBench(f: typeof fetch = fetch): Promise<BenchLoad> {
  try {
    const res = await f(PATH, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (res.status === 401) return { state: "out" };
    if (res.status === 404 || res.status === 405 || res.status === 503 || !isJson(res)) return { state: "off" };
    const view = res.ok ? viewIn(await res.json().catch(() => null)) : null;
    return view ? { state: "ready", view } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}

/** `view` comes with every change; asking for a code answers with none. */
export type BenchSent = { ok: true; view: BenchView | null } | { ok: false; error: string };
export async function sendBench(body: BenchAct, f: typeof fetch = fetch): Promise<BenchSent> {
  try {
    const res = await f(PATH, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
    const got: unknown = isJson(res) ? await res.json().catch(() => null) : null;
    if (res.ok) return { ok: true, view: viewIn(got) };
    const error = (got as { error?: unknown } | null)?.error;
    return { ok: false, error: res.status === 401 ? "out" : typeof error === "string" ? error : "failed" };
  } catch {
    return { ok: false, error: "failed" };
  }
}

export const coverSrc = (id: string) => `${PATH}?cover=${encodeURIComponent(id)}`;
/** `at` changes with the picture, so a new one isn't the old one from the cache. */
export const pictureSrc = (id: string, at: number) => `${PATH}?pic=${encodeURIComponent(id)}&at=${at}`;

/** A picture as a small JPEG for the bench: at most 900 px on its long side, on white when it was clear. */
export async function smallJpeg(file: Blob, side = 900): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, side / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  const x = c.getContext("2d")!;
  x.fillStyle = "#fff";
  x.fillRect(0, 0, c.width, c.height);
  x.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  return c.toDataURL("image/jpeg", 0.82).replace(/^data:image\/jpeg;base64,/, "");
}
