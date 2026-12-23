import type { ReactNode } from "react";

/**
 * The card beside whatever the Glasshouse has brought round (#1375): an arched window of its own glass and brass, the
 * thing's one number in the arch. On a phone it is a sheet along the bottom, the plant left clear above it.
 */
export function GlassCard({ label, figure, unit, onClose, children, foot }: { label: string; figure: ReactNode; unit: ReactNode; onClose: () => void; children: ReactNode; foot?: ReactNode }) {
  return (
    <aside className="an-card" aria-label={label}>
      <button type="button" className="an-card-x" onClick={onClose} aria-label="Step back">
        <span aria-hidden="true">×</span>
      </button>
      <div className="an-arch">
        <h2>{label}</h2>
        <p>
          <b>{figure}</b>
          <span>{unit}</span>
        </p>
      </div>
      <div className="an-card-in">{children}</div>
      {foot && <footer className="an-card-foot">{foot}</footer>}
    </aside>
  );
}
