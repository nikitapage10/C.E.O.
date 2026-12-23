import { PLANT_IDS, isEvery, isPlantId, readAbsent, readJourneys, type Absent, type Journeys, type PlantId, type PlantState, type Tales } from "../../../api/_haven/plantShape.ts";
import { readFilm, type Film } from "../../../api/_haven/plantFilm.ts";

/**
 * The Haven's plants, browser side (#1352; api/_haven/plants.ts): read and changed only in a passkey session, through
 * /api/haven. The dates are worked out on the server; the page counts the days to them with the same shared code.
 */

export type PlantsLoad = { state: "idle" } | { state: "ready"; plants: PlantState[]; absent: Absent[]; journeys: Journeys; tales: Tales; film: Film } | { state: "out" } | { state: "off" } | { state: "failed" };

const isJson = (res: Response) => (res.headers.get("content-type") ?? "").includes("json");
const time = (v: unknown): v is number | null => v === null || (typeof v === "number" && Number.isFinite(v));

/** What the server sent, checked: all the plants, in order, or null. */
export function readPlants(v: unknown): PlantState[] | null {
  const list = (v && typeof v === "object" ? (v as { plants?: unknown }).plants : null) ?? [];
  const got = (Array.isArray(list) ? list : []).filter((p): p is PlantState => !!p && isPlantId(p.id) && isEvery(p.every) && time(p.last) && time(p.due) && time(p.potted ?? null));
  const all = PLANT_IDS.map((id) => got.find((p) => p.id === id)).map((p) => p && { id: p.id, every: p.every, last: p.last, due: p.due, potted: p.potted ?? null, ...(typeof p.dry === "number" && { dry: p.dry }), ...(typeof p.why === "string" && { why: p.why }) });
  return all.every((p): p is PlantState => !!p) ? all : null;
}

const isTale = (v: unknown): v is Tales[string] => {
  const t = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Number.isFinite(t.at) && Number.isFinite(t.secs) && Array.isArray(t.starts) && t.starts.length > 0 && t.starts.every(Number.isFinite);
};
const readTales = (v: unknown): Tales => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter((e): e is [string, Tales[string]] => isTale(e[1])));

export async function loadPlants(f: typeof fetch = fetch): Promise<PlantsLoad> {
  try {
    const res = await f("/api/haven?view=plants", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
    if (res.status === 401) return { state: "out" };
    if (res.status === 404 || res.status === 405 || !isJson(res)) return { state: "off" };
    const got: unknown = res.ok ? await res.json().catch(() => null) : null;
    const plants = readPlants(got);
    const more = got as { absent?: unknown; journeys?: unknown; tales?: unknown; film?: unknown };
    return plants ? { state: "ready", plants, absent: readAbsent(more.absent) ?? [], journeys: readJourneys(more.journeys) ?? {}, tales: readTales(more.tales), film: readFilm({ days: more.film }) } : { state: "failed" };
  } catch {
    return { state: "failed" };
  }
}

export type PlantAct =
  | { action: "plant-fill"; plants: PlantId[]; day?: string }
  | { action: "plant-wait"; plants: PlantId[] }
  | { action: "plant-repot"; plant: PlantId; day?: string }
  | { action: "plant-undo"; id: string }
  | { action: "plant-every"; plant: PlantId; every: number };

export type PlantSent = { ok: true; id: string; plants: PlantState[] } | { ok: false; out: boolean };

export async function sendPlant(act: PlantAct, f: typeof fetch = fetch): Promise<PlantSent> {
  try {
    const res = await f("/api/haven", { method: "POST", credentials: "same-origin", cache: "no-store", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(act) });
    const got: unknown = res.ok && isJson(res) ? await res.json().catch(() => null) : null;
    const plants = readPlants(got);
    return plants ? { ok: true, id: String((got as { id?: unknown }).id ?? ""), plants } : { ok: false, out: res.status === 401 };
  } catch {
    return { ok: false, out: false };
  }
}
