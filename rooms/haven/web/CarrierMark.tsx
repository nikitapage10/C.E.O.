import { Private } from "@ceo/engine/web/Private.tsx";
import { carrierOf, markFit, TILE } from "./carriers.ts";

/** Who delivered it, as their own logo. One with no logo here is left out, or named in words with `say`. */
export function CarrierMark({ name, say }: { name: string; say?: boolean }) {
  const c = carrierOf(name);
  if (!c) return say && name ? <Private>{name}</Private> : null;
  const w = 100 * TILE, at = markFit(c.box, w, 100);
  return (
    <svg className="pk-mark" viewBox={`0 0 ${w} 100`} preserveAspectRatio="xMidYMid slice" role="img" aria-label={c.name}>
      <rect width={w} height="100" fill={c.tile} />
      <g transform={`translate(${at.x} ${at.y}) scale(${at.scale})`}>
        {c.paths.map(([ink, d]) => (
          <path key={ink} fill={ink} d={d} />
        ))}
      </g>
    </svg>
  );
}
