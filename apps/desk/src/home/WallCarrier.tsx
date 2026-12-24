import { carrierOf, markFit, TILE } from "../../../../rooms/haven/web/carriers.ts";

/** Who brought the parcel, as their own logo on its label (Home's wall, #1360). Nothing for one with no mark. */
export default function WallCarrier({ name }: { name: string }) {
  const c = carrierOf(name);
  if (!c) return null;
  const w = 100 * TILE, at = markFit(c.box, w, 100);
  return (
    <svg viewBox={`0 0 ${w} 100`} role="img" aria-label={c.name}>
      <rect width={w} height="100" fill={c.tile} />
      <g transform={`translate(${at.x} ${at.y}) scale(${at.scale})`}>
        {c.paths.map(([ink, d]) => (
          <path key={ink} fill={ink} d={d} />
        ))}
      </g>
    </svg>
  );
}
