import type { Own } from "../places.ts";

export interface At {
  lng: number;
  lat: number;
}
/** A place as the map draws it. */
export interface Spot extends At {
  id: string;
  name: string;
  /** Its height in metres, for the marker's stalk. */
  up: number;
  color: string;
  /** Visited: the city stands finished around it. */
  on: boolean;
  /** How many visits, which is how bright its line is. */
  n: number;
  /** It isn't a building (a trip, a memory), so none is coloured for it. */
  flat?: boolean;
  /** A few words over its name. */
  tag?: string;
  /** Only suggested: drawn dashed. */
  maybe?: boolean;
  own?: Own;
  /** What sort of thing it is, which gives its foot its shape, and its small drawing (our own SVG, never his words). */
  kind?: "place" | "moment" | "coming" | "trip" | "home";
  mark?: string;
}
export interface Pad {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Tap extends At {
  name?: string;
  kind?: string;
}
export interface Options {
  small: boolean;
  calm: boolean;
  lite: boolean;
  fog: boolean;
  at?: At & { zoom: number };
  /** What the page's own panels cover, in pixels. */
  pad: () => Pad;
  /** Boxes on the screen no name may sit under. */
  bars: () => Array<[number, number, number, number]>;
  /** The sun over a point, in radians. */
  /** Lightning at a moment (s), the same on every page. */
  flash?: (t: number) => number;
  sun: (when: Date, lat: number, lng: number) => { alt: number; az: number };
  /** The moment to show, when it isn't now. */
  when?: () => Date;
  onPick: (id: string) => void;
  onTap: (p: Tap) => void;
  /** 0 to 1 along a ride, null when it ends. */
  onRide?: (at: number | null) => void;
  onLost?: () => void;
  /** Live traffic is really on the map (true), or it has stopped answering (false). */
  onTraffic?: (on: boolean) => void;
  /** How much day and how much dusk there is where he looks, 0 to 1. */
  onDay?: (day: number, dusk: number) => void;
  /** The middle of the view, as it moves. */
  onTurn?: (lng: number, lat: number, zoom: number) => void;
  gone?: () => boolean;
}
export interface SkyFacts {
  cloud: number;
  rain: number;
  snow: number;
  fog: number;
  /** Thunder about: darker, with soft lightning. */
  storm?: boolean;
  /** Snow lying on the ground, 0 to 1. */
  lies: number;
}
export interface World {
  map: { on: (type: string, f: () => void) => void; getZoom: () => number };
  times: Array<{ id: string; load: number; make: number; wait: number; n: number }>;
  setPlaces(p: { home: Spot | null; spots: Spot[]; only?: string[] | null }): void;
  setOpen(id: string | null): void;
  setFog(on: boolean): void;
  setLens(kind: string | null, color?: string): void;
  near(kind: string, at: At, n?: number): Array<At & { name: string; kind: string; d: number }>;
  /** What has a name round a point: the places there, nearest first, and the town it is in. */
  named(at: At): { spots: string[]; town: string | null };
  setArcs(list: Array<{ a: [number, number]; b: [number, number]; color: string; w: number }>): void;
  setSky(s: Partial<SkyFacts>): void;
  setTraffic(on: boolean): void;
  setMe(p: At | null): void;
  shade(): void;
  goTo(p: At & { zoom?: number; pitch?: number; bearing?: number }, ms?: number): Promise<void>;
  fly(p: At, o?: { dive?: boolean; near?: boolean; bearing?: number; ms?: number }): Promise<void>;
  world(): Promise<void>;
  tilt(): boolean;
  zoom(d: number): void;
  view(): At & { zoom: number };
  again(): void;
  built(p: At): void;
  route(path: Array<[number, number]> | null, color?: string, flat?: boolean): void;
  ride(done?: () => void): void;
  /** From one place to another over the world, with onRide as on a ride. */
  flight(from: At, to: At): void;
  stop(): void;
  search(t: string): Array<At & { name: string; kind: string }>;
  pause(on: boolean): void;
  resize(): void;
  dispose(): void;
}
export function createWorld(el: HTMLElement, o: Options): Promise<World | null>;
export function arc(p: [number, number], q: [number, number], n?: number): Array<[number, number]>;
