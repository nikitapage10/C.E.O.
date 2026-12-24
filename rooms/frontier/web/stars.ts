/** The dark round the globe, with stars in it (Nikita, 2026-12-24: "do we need a skybox of stars?"): one drawn tile, laid side by side, that slides as the world turns. Costs nothing to show, so every device has it. */
const SIDE = 900;
function tile(seed: number, many: number, big: number): string {
  let s = seed;
  const next = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const TINT = ["#ffffff", "#ffe9c9", "#cfe0ff", "#f2cb86"];
  let dots = "";
  for (let i = 0; i < many; i++) dots += `<circle cx="${(next() * SIDE).toFixed(1)}" cy="${(next() * SIDE).toFixed(1)}" r="${(0.35 + next() ** 6 * big).toFixed(2)}" fill="${TINT[Math.floor(next() * 3.4)]}" opacity="${(0.4 + next() * 0.6).toFixed(2)}"/>`;
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}">${dots}</svg>`)}")`;
}
export const STARS = `${tile(77, 90, 1.7)}, ${tile(41, 520, 0.75)}`;
/** Where the tiles lie for a view over this point: the near ones slide a little faster. */
export const starsAt = (lng: number, lat: number): string => `${(-lng * 5).toFixed(1)}px ${(lat * 5).toFixed(1)}px, ${(-lng * 2.5).toFixed(1)}px ${(lat * 2.5).toFixed(1)}px`;
