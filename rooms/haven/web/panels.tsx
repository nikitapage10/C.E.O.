import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useHome, type DeviceReading } from "@ceo/desk/homeDevices.ts";
import { removeItem, undoRemoveItem, type KitchenItem } from "@ceo/desk/haven.ts";
import type { HavenPlan, Lit, PlanRoom, SheetTab } from "./data.ts";
import { Shopping } from "./Groceries.tsx";
import { vacuumName } from "./RoomMap.tsx";
import { Said } from "./Said.tsx";

/** The DoorDash tab (#1195): loaded when it is first opened, so the Haven's first load doesn't carry it. */
/** The kitchen itself (#1357), with its plates and its 3D cooking. */
const KitchenPage = lazy(() => import("./kitchen/KitchenPage.tsx"));
const DoorDashDash = lazy(() => import("./DoorDashTab.tsx"));

/**
 * The Haven's room content (#616), shown over the blurred house in the backdrop layout Nikita picked: Kitchen, Hall,
 * DoorDash, Pets and Gym, or a room's own sheet. Real readings only. A part with no source yet says it is waiting, in plain
 * type, and invents nothing. The Kitchen is the meal planner (#678, #1357, kitchen/) with the list and King Soopers beside it.
 */

export const TAB_NAME: Record<SheetTab, string> = { kitchen: "Kitchen", hall: "Hall", pets: "Pets", gym: "Gym", closet: "Closet", plants: "Plants", packages: "Packages", island: "Island" };

function Card({ title, tag, children, wide }: { title: string; tag?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <section className={`hv-card${wide ? " is-wide" : ""}`}>
      <header>
        <h3>{title}</h3>
        {tag && <span className="hv-tag">{tag}</span>}
      </header>
      {children}
    </section>
  );
}

const find = (devices: DeviceReading[] | null, kind: DeviceReading["kind"]) => devices?.find((d) => d.kind === kind) ?? null;

/** What a page of the Haven says in the middle of the screen while its files arrive; nothing at all when they are quick. */
export const PageWait = ({ children }: { children: string }) => (
  <p className="hv-pageWait" role="status">
    {children}
  </p>
);

/* ── Kitchen ── */

export function KitchenTab({ items, onTick, onDrop, onReread }: { items: KitchenItem[] | null; onTick: (i: KitchenItem) => void; onDrop: (i: KitchenItem) => void; onReread: () => void }) {
  // The last item removed, kept five seconds so Undo can bring it back (#673, as Today's Kitchen chip does, #657).
  const [undo, setUndo] = useState<KitchenItem | null>(null);
  const undoTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(undoTimer.current), []);
  const remove = (item: KitchenItem) => {
    onDrop(item);
    window.clearTimeout(undoTimer.current);
    setUndo(item);
    undoTimer.current = window.setTimeout(() => setUndo(null), 5000);
    void removeItem(item.id).then((r) => {
      if (!r.ok) {
        setUndo(null);
        onReread();
      }
    });
  };
  const takeBack = () => {
    if (!undo) return;
    const item = undo;
    window.clearTimeout(undoTimer.current);
    setUndo(null);
    void undoRemoveItem(item.id).then(() => onReread());
  };
  const kroger = useHome((s) => s.view?.links.kroger ?? s.pub?.links.kroger ?? "waiting");
  // One Shopping card (#737): the list by shelf and King Soopers as two tabs, not two cards saying the same items.
  const rail = (
    <Shopping
      items={items}
      onTick={onTick}
      onRemove={remove}
      tag={kroger}
      undo={
        undo ? (
          <p className="hv-undo" role="status">
            <span>Removed.</span>
            <button type="button" onClick={takeBack}>
              Undo
            </button>
          </p>
        ) : null
      }
    />
  );
  return (
    <Suspense fallback={<PageWait>Setting the table…</PageWait>}>
      <KitchenPage items={items} onTick={onTick} onReread={onReread} kingSoopers={rail} />
    </Suspense>
  );
}

/* ── DoorDash: ordering out (#1195), inside the Kitchen (#1206), its dashboard in DoorDashTab.tsx ── */

export function DoorDashTab() {
  return (
    <Suspense
      fallback={
        <p className="hv-note" role="status">
          Opening DoorDash…
        </p>
      }
    >
      <DoorDashDash />
    </Suspense>
  );
}

/* ── A room of its own ── */

export function RoomTab({ room, lit, plan, devices }: { room: PlanRoom; lit: Lit | undefined; plan: HavenPlan; devices: DeviceReading[] | null }) {
  const act = useHome((s) => s.act);
  const busy = useHome((s) => s.busy);
  const v = find(devices, "vacuum");
  const known = v ? vacuumName(v.rooms ?? [], room, plan.rooms.filter((r) => !r.detached)) : null;
  return (
    <>
      <p className="hv-say">{lit ? lit.why.join(", ") : "Quiet. Nothing here needs you."}</p>
      <div className="hv-grid">
        <Card title={room.name} tag={lit ? (lit.needs ? "needs you" : "lit") : "quiet"} wide>
          {v && known ? (
            <>
              <p className="hv-note">The vacuum knows this room as "{known}".</p>
              <button type="button" className="hv-btn is-pri" disabled={!v.online || busy !== null} onClick={() => void act("vacuum.rooms", v.id, [known])}>
                Vacuum {room.name}
              </button>
              <Said />
            </>
          ) : (
            <p className="hv-note">Nothing connected is in this room yet.</p>
          )}
        </Card>
      </div>
    </>
  );
}
