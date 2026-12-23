/**
 * The part of a one-page room an address points at: "/green/lineup" is the Green's lineup, further down the same page.
 * Null on the room's own address, in another room, or for a part it doesn't have. Pure, so it is tested on its own.
 */
export function partOf<P extends string>(pathname: string, room: string, parts: readonly P[]): P | null {
  const [, at, sub] = pathname.replace(/\/+$/, "").split("/");
  return at === room ? (parts.find((p) => p === sub) ?? null) : null;
}
