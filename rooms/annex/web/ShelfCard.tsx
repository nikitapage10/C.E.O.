import type { Popup } from "../data/annex.ts";
import { GlassCard } from "./GlassCard.tsx";

/** The Shelf, looked at: the vault under the floor, a jar for each pop-up put away, and Re-spin. */
export function ShelfCard({ shelf, signedIn, onRespin, onClose }: { shelf: Popup[]; signedIn: boolean; onRespin: (p: Popup) => void; onClose: () => void }) {
  return (
    <GlassCard label="The Shelf" figure={shelf.length} unit={shelf.length === 1 ? "pop-up put away" : "pop-ups put away"} onClose={onClose}>
      {shelf.length ? (
        <ul className="an-kept">
          {shelf.map((p) => (
            <li key={p.id}>
              <b>{p.name}</b>
              <p>Paused: {p.pauses}. Its keys and settings are kept.</p>
              <button type="button" className="an-btn an-btn--go" onClick={() => onRespin(p)}>
                Re-spin
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="an-say">Every jar is empty. Shelve a pop-up and it dries to seed in one, with nothing running, and grows back as it was.</p>
      )}
      <p className="an-say">{signedIn ? "Shelving applies on every device." : "Signed out, shelving is kept on this device only."}</p>
    </GlassCard>
  );
}
