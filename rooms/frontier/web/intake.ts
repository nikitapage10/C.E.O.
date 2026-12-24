import type { Cat } from "./places.ts";

/**
 * How Frontier learns where he goes (#1381; Nikita, 2026-12-24: "there should be like an intake where it can ask me like,
 * oh, where do you go grocery shopping?"). One question at a time, any of them skipped, and never asked twice. What he
 * answers with is a place of his with a role, and an errand of that kind then knows where it happens.
 */

export type Role = "grocery" | "coffee" | "eat" | "bar" | "club" | "folks" | "friend" | "work" | "move" | "barber" | "vet" | "pharmacy" | "park" | "show" | "airport" | "clean" | "store";
interface RoleOf {
  /** The question, and a word under it when it needs one. */
  q: string;
  s?: string;
  /** What to call it: the kind beside its name. */
  n: string;
  c: Cat;
  /** What the search box suggests. */
  eg: string;
}
/** In the order they are asked. */
export const ROLES: Record<Role, RoleOf> = {
  grocery: { q: "Where do you go grocery shopping?", n: "Groceries", c: "shop", eg: "The store's name" },
  club: { q: "Where do you go clubbing?", s: "Clubs, venues, anywhere with a good system.", n: "Club or venue", c: "fun", eg: "A club or venue" },
  eat: { q: "Where do you keep going back to eat?", n: "Regular spot", c: "food", eg: "A restaurant" },
  coffee: { q: "Where's your coffee from?", n: "Coffee", c: "food", eg: "A café" },
  bar: { q: "Where do you go for a drink?", n: "Bar", c: "food", eg: "A bar" },
  folks: { q: "Where do your folks live?", s: "Dropping off laundry means here, so that errand will know where to go.", n: "Your folks", c: "people", eg: "Their street and town" },
  friend: { q: "Whose place do you end up at most?", n: "A friend's place", c: "people", eg: "Their street and town" },
  work: { q: "Where do you work or make music, outside the apartment?", n: "Work", c: "work", eg: "An office or studio" },
  move: { q: "Where do you go to move?", s: "A gym, a climbing wall, a court. Not the one in your building.", n: "Training", c: "sport", eg: "A gym or a court" },
  park: { q: "Where do you go for some air?", n: "Outdoors", c: "sport", eg: "A park or a trail" },
  show: { q: "Where do you go for a movie or a show?", n: "Shows", c: "fun", eg: "A cinema or theater" },
  vet: { q: "Who's the cat's vet?", n: "Vet", c: "pet", eg: "The clinic's name" },
  barber: { q: "Where do you get your hair cut?", n: "Barber", c: "shop", eg: "A barber" },
  pharmacy: { q: "Which pharmacy do you use?", n: "Pharmacy", c: "health", eg: "A pharmacy" },
  store: { q: "Which other stores do you end up in?", s: "Hardware, records, clothes, music gear.", n: "Store", c: "shop", eg: "A store" },
  clean: { q: "Is there a dry cleaner you use?", n: "Dry cleaner", c: "shop", eg: "A cleaner" },
  airport: { q: "Which airport do you fly from?", n: "Airport", c: "travel", eg: "An airport" },
};
export const ROLE_IDS = Object.keys(ROLES) as Role[];

/** The questions still to ask: not answered with a place, and not passed over. */
export const askedOf = (has: ReadonlySet<Role>, passed: readonly unknown[]): Role[] => ROLE_IDS.filter((r) => !has.has(r) && !passed.includes(r));

/** What an errand's words say about where it happens. The first that fits. `in` is inside his own building or at a desk. */
const KINDS: Array<{ id: string; re: RegExp; role?: Role; in?: true }> = [
  { id: "post", re: /\b(ups|fedex|usps|post office)\b/i },
  // Nikita, 2026-12-24: the package lockers are in his own building, and laundry goes to his folks.
  { id: "lockers", re: /\blockers?\b|\b(package room|mail ?room|front desk|lobby)\b|\b(pick(ing)? up|grab|get|collect)\b.{0,24}\b(packages?|parcels?|mail)\b/i, in: true },
  { id: "dry", re: /\bdry.?clean/i, role: "clean" },
  { id: "laundry", re: /\blaundr/i, role: "folks" },
  { id: "folks", re: /\b(my )?(folks|parents|mom|dad)('s|s')?\b.*\b(house|place)\b|\b(visit|drop .* (at|to|with)) (my )?(folks|parents|mom|dad)\b/i, role: "folks" },
  { id: "groceries", re: /\b(grocer(y|ies)|king soopers|safeway|whole foods|trader joe)/i, role: "grocery" },
  { id: "hair", re: /\b(hair ?cut|barber|beard trim)\b/i, role: "barber" },
  { id: "vet", re: /\b(vet|veterinar\w+)\b/i, role: "vet" },
  { id: "pharmacy", re: /\b(prescriptions?|pharmacy|refill)\b/i, role: "pharmacy" },
  { id: "gym", re: /\bgym\b/i, role: "move" },
];
const OUT = /\b(drop(ping)? off|pick(ing)? up|return|exchange|shop(ping)?|store|post office|mail|ship|bank|dmv|dentist|doctor|car wash|gas|tire|oil change|go to|stop by|take .+ to)\b/i;
/** Words for things done on a screen or a phone, whatever else they say. */
const DESK = /\b(online|website|app|email|e-mail|call|text|book|order|register|renew|sign up|look (up|into)|research|schedule|pay|submit|fill out|code|post on|tiktok|instagram|youtube)\b/i;

/** `rules` are his own answers ({ laundry: "in" }), which win over what is assumed here. */
export function errandOf(words: string, rules: Readonly<Record<string, unknown>>): { id?: string; role?: Role; in?: true; out?: true } {
  if (/^\s*(call|text|email|message|reply|book|schedule|order|research|look (up|into)|ask)\b/i.test(words)) return {};
  const k = KINDS.find((x) => x.re.test(words));
  if (k) {
    if (rules[k.id] === "in" || (k.in && rules[k.id] !== "out")) return { id: k.id, in: true };
    if (k.role) return { id: k.id, role: k.role };
    return { id: k.id, out: true };
  }
  return OUT.test(words) && !DESK.test(words) ? { out: true } : {};
}
