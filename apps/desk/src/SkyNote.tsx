import { useHomeSky, useOutside, type SkyKind } from "@ceo/engine/web/home/outside.ts";

const CLOUD = "M4.6 10.4a2.6 2.6 0 0 1 .3-5.2 3.4 3.4 0 0 1 6.5.7 2.3 2.3 0 0 1 0 4.5z";
const MARK: Record<Exclude<SkyKind, "clear">, string> = {
  cloud: CLOUD,
  fog: "M2.5 5h11M4 8h8M2.5 11h11",
  rain: `${CLOUD}M5.6 12.2l-.6 1.8M8.4 12.2l-.6 1.8M11.2 12.2l-.6 1.8`,
  snow: `${CLOUD}M5.3 13.3h.01M8 14h.01M10.7 13.3h.01`,
  storm: `${CLOUD}M8.8 10.2l-1.9 2.4h2.2l-1.5 2.3`,
};
const SUN = "M8 5.2a2.8 2.8 0 1 1 0 5.6 2.8 2.8 0 0 1 0-5.6M8 1.6v1.2M8 13.2v1.2M1.6 8h1.2M13.2 8h1.2M3.5 3.5l.8.8M11.7 11.7l.8.8M3.5 12.5l.8-.8M11.7 4.3l.8-.8";
const MOON = "M12.6 9.8A5.2 5.2 0 0 1 6.2 3.4a5.2 5.2 0 1 0 6.4 6.4z";

/**
 * The sky where Nikita is, in the Desk's bar (#1386): a mark and the temperature, the same on every page, also on the
 * ones with no window to see it through. In the Haven it is his home's sky, like all the rest there. Nothing until there is a fresh reading.
 */
export function SkyNote({ home }: { home: boolean }) {
  const away = useOutside(), at = useHomeSky(), { sky, kind, day } = home ? at : away;
  if (!sky) return null;
  const words = `${sky.words}${sky.temp === null ? "" : `, ${sky.temp}°F`} ${home ? "at home" : "where you are"}`;
  return (
    <span className="wv-navsky" role="img" aria-label={words} title={words} data-sky={kind}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d={kind === "clear" ? (day > 0.3 ? SUN : MOON) : MARK[kind]} fill="none" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      {sky.temp !== null && <span>{sky.temp}°</span>}
    </span>
  );
}
