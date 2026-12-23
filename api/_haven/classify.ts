/**
 * What "Hey Skippy" heard, sorted without a model call (#627): rules first, cheap and the same every time.
 *
 *   shopping  "add garlic and lemons", "we need milk, eggs and bread", "out of coffee", "buy oat milk", or a bare list
 *             of nouns ("garlic and lemons"): the items go on the Kitchen list.
 *   remove    "remove garlic", "take milk off the list", "cross off eggs", "delete bread from my shopping list" (#657):
 *             those items come off the Kitchen list.
 *   todo      "remind me to call the dermatologist tomorrow", "to-do: renew the passport", "call the vet on Friday",
 *             "email Sam tomorrow": a private to-do.
 *   device    the home devices (#632): "vacuum, go clean the kitchen", "clean the hall and the dining room", "start the
 *             vacuum", "pause the vacuum", "send the vacuum home", "feed the cat", "give the cat wet food", "clean the
 *             litter box", "run a litter cycle". Runs through the rails in api/_haven/devices/home.ts.
 *   workout   the Gym's plan (#660): "did core day A", "log core workout", "finished my core workout", "done with the
 *             gym": that session is logged (api/_haven/gym.ts). A question ("did I do core this week?") isn't a log.
 *   skippy    anything else (a question, small talk, a bare single word): Desk Skippy's own chat answers it, under its
 *             own caps (api/skippy.ts, phoneAnswer). Talk about the meal plan always goes here (#698): "swap Tuesday
 *             for tacos", "make Friday a HelloFresh night", "quinoa instead of rice on Monday", "more spicy", "send the
 *             week to King Soopers" are Skippy's meal tools (rooms/haven/tools.ts), never a to-do or shopping.
 *
 * Since #637 a device ask also carries its numbers and words: "feed the cat 2 portions" (portions), "next bowl" or
 * "switch the wet feeder to tray 2" (wet.rotate, plate), "clean the kitchen quietly, vacuum only" (suction, water).
 *
 * Corrections (#641): a leading "no", "I meant", "actually", "like", "can you just"… is dropped before the rules run,
 * and "add garlic to my grocery list", "as an item for my groceries" or "not as a task" is always shopping. Right
 * after a to-do, a bare "not as a task, on the list" moves that to-do onto the Kitchen list (`fromLastTodo`).
 *
 * Things to buy (#735): shopping that names the Amazon list or the things-to-buy list ("add a phone charger to my
 * Amazon list", "put batteries on things to buy", "I need to buy a phone charger"), or whose every item is plainly not
 * groceries ("buy a phone charger", "we need light bulbs"), carries `list: "buy"` and goes on the Things to buy list
 * (api/_haven/list.ts, `LISTS`). Anything in doubt stays groceries: "add salt", "we need batteries and milk", "I need to
 * buy eggs" all go on the Kitchen list, and a grocery word ("grocery list", "kitchen list") always wins.
 *
 * And `sayAdded` / `sayTodo`: the short line the shortcut speaks back.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { whenLabel } from "../_today/parse.js";

export type Capture =
  | { kind: "shopping"; items: string[]; fromLastTodo?: boolean; list?: "buy" }
  | { kind: "remove"; items: string[]; list?: "buy" }
  | { kind: "workout"; session?: string }
  | { kind: "todo"; text: string }
  | { kind: "device"; action: DeviceAction; rooms?: string[]; portions?: number; plate?: number; suction?: "quiet" | "max"; water?: "off" | "on" }
  | { kind: "skippy"; text: string };

/** The home devices' actions a capture can ask for (#632; api/_haven/devices/types.ts names the same ones). */
export type DeviceAction = "vacuum.start" | "vacuum.pause" | "vacuum.dock" | "vacuum.rooms" | "feeder.feed" | "wet.open" | "wet.rotate" | "wet.close" | "wet.status" | "litter.clean";

/** The most items one capture adds, and the longest one. */
export const ITEMS_MAX = 12;
const ITEM_WORDS = 4;

const TIME = /\b(?:today|tonight|tomorrow|this (?:morning|afternoon|evening|weekend|week)|next (?:week|month|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|at \d{1,2}(?::\d{2})?\s*(?:am|pm)?|in (?:an hour|\d+ (?:minutes?|hours?|days?)))\b/i;
const TODO_START = /^(?:remind me(?: to)?|reminder(?: to)?|set a reminder(?: to)?|to-?do:?|add (?:a )?(?:to-?do|task|reminder)(?: to)?:?|new (?:to-?do|task):?|task:?|don'?t let me forget(?: to)?|i (?:need|have|got) to|i'?ve got to|i must|gotta)\b\s*/i;
const TODO_VERB = /^(?:call|ring|phone|email|e-mail|text|message|book|schedule|pay|renew|cancel|reply to|respond to|follow up|send|submit|file|fix|clean|finish|write|return|pick up the|drop off|check on|check in with|sign|print|order|make an appointment)\b/i;
const SHOP_START = /^(?:please\s+)?(?:add|put|we need|we'?re out of|we are out of|i'?m out of|i am out of|out of|need|i need|buy|get|grab|pick up|we'?re low on|running low on|low on)\s+/i;
const LIST_TAIL = /\s+(?:to|on|onto) (?:the |my |our )?(?:kitchen |shopping |grocery |groceries )?(?:list|groceries)$/i;
const NOT_A_LIST = /^(?:what|who|whom|whose|how|why|when|where|which|is|are|am|was|were|can|could|should|would|will|shall|do|does|did|have|has|had|tell|show|explain|hi|hello|hey|yo|thanks|thank|ok|okay|yes|no|nope|yeah|good|great|please|sorry|i|i'm|im|it|it's|that|this|let's|lets)\b/i;
const FILLER = /^(?:hey |ok |okay )?skippy[,.]?\s+/i;
const ARTICLE = /^(?:a|an|some|the|more|a few|few|a couple of|a bag of|a bottle of|a box of|a pack of|a carton of)\s+/i;

/** A leading correction or filler (#641): "no", "I meant", "actually", "like", "can you just", any run of them. */
const CORRECTION = /^(?:(?:no|nope|nah|wait|sorry|oops|actually|i meant|i mean|meant|what i meant was|like|so|um|uh|er|okay|ok|well|just|can you(?: just)?|could you(?: just)?|would you(?: just)?|please)\b[,.!:;-]*\s+)+/i;

/** The words with any leading correction dropped; the words as they were when nothing else is left. */
export function uncorrected(text: string): string {
  const t = text.replace(CORRECTION, "").trim();
  return t || text;
}

/** "add garlic to my grocery list", "put eggs on the shopping list", "add milk as an item for my groceries". */
const LIST_ADD = /\b(?:add|put|buy|get|grab|stick)\s+(.+?)\s+(?:(?:to|on|onto|in|into)\s+(?:the|my|our)\s+(?:kitchen |shopping |grocery |groceries )?(?:list|groceries|grocery)|as an? (?:item|grocery|groceries|shopping item)|for (?:the|my|our) (?:grocery|groceries|shopping))\b/i;
/** "not as a task", "don't add that as a to-do", "not a reminder". */
const NOT_A_TASK = /\b(?:not|don'?t (?:add|make|put) (?:that|it|this)?\s*(?:as )?)\s*(?:as )?an? (?:task|to-?do|reminder)\b|\bnot (?:as )?an? (?:task|to-?do|reminder)\b/i;
/** Says it belongs on the shopping list. */
const SHOP_WORDS = /\b(?:grocery|groceries|shopping list|kitchen list|as an? item|on the list|to the list)\b/i;

/** A correction that is clearly shopping (#641): the items, or the last to-do to move; null when it isn't one. */
export function listCorrection(text: string, last: Capture["kind"] | null): Extract<Capture, { kind: "shopping" }> | null {
  const m = LIST_ADD.exec(text);
  if (m?.[1]) {
    const items = itemsOf(m[1].replace(/^(?:it|that|this)$/i, ""));
    if (items.length && items.length <= ITEMS_MAX && items.every(looksLikeItem)) return { kind: "shopping", items };
  }
  if (NOT_A_TASK.test(text) && SHOP_WORDS.test(text) && last === "todo") return { kind: "shopping", items: [], fromLastTodo: true };
  return null;
}

/** The words as said: one line, no wake word, no trailing punctuation. */
export function tidy(text: string): string {
  return text.normalize("NFKC").replace(/\p{Cc}/gu, " ").replace(/\s+/g, " ").trim().replace(FILLER, "").replace(/[.!?…]+$/, "").trim();
}

/** A list of things from "garlic, lemons and oat milk": split on commas, "and", "&" and "plus", articles dropped. */
export function itemsOf(text: string): string[] {
  return text
    .split(/\s*(?:,|;|&|\band\b|\bplus\b|\balso\b)\s*/i)
    .map((s) => s.trim().replace(ARTICLE, "").replace(/[.!?…"]+$/, "").trim())
    .filter(Boolean);
}

const looksLikeItem = (s: string) => /^[\p{L}\p{N}'’\- ]+$/u.test(s) && s.split(" ").length <= ITEM_WORDS && !TIME.test(s);

/** The to-do's own words: "remind me to" dropped, the first letter up. */
export function todoText(text: string): string {
  const t = text.replace(TODO_START, "").replace(/^[:,\s-]+/, "").trim() || text;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/* ── The home devices (#632) ── */

const VACUUM = /\b(?:vacuum|robot|roborock|hoover|roomba)\b/i;
const LITTER = /\blitter(?:[ -]?(?:box|robot))?\b/i;
/** Room words that make a bare "clean the <room>" a vacuum job, not a to-do. */
const ROOM_WORDS = /^(?:the\s+)?(?:kitchen|hall|hallway|entry|entryway|foyer|living room|lounge|dining room|dining area|dining|bedroom|master bedroom|bathroom|office|studio|corridor|den|family room|guest room|kids'? room)(?:\s*(?:,|and|&)\s*(?:the\s+)?(?:kitchen|hall|hallway|entry|entryway|foyer|living room|lounge|dining room|dining area|dining|bedroom|master bedroom|bathroom|office|studio|corridor|den|family room|guest room|kids'? room))*$/i;
const EVERYWHERE = /^(?:the\s+)?(?:house|whole house|home|whole place|place|apartment|flat|everywhere|floors?|all(?: the)? rooms)$/i;

const NUMBER_WORD: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, "a couple of": 2, "a couple": 2, couple: 2 };
const numberOf = (w: string): number | undefined => (/^\d+$/.test(w) ? Number(w) : NUMBER_WORD[w.toLowerCase()]);

/** "2 portions", "three scoops", "a couple of portions": how many dry portions were asked for. */
const PORTIONS = /\b(\d{1,2}|an?|one|two|three|four|five|six|seven|eight|nine|ten|a couple(?: of)?|couple)\s+(?:more\s+)?(?:portions?|scoops?|servings?|helpings?)\b/i;
/** The wet tray: "next bowl", "rotate the tray", "switch the wet feeder to tray 2". */
const ROTATE = /\b(?:next|another|fresh|new|second|third) (?:bowl|tray|plate)\b|\b(?:rotate|turn|switch|spin|move|advance)\b.*\b(?:bowls?|trays?|plates?)\b/i;
const PLATE = /\b(?:bowl|tray|plate)\s*(?:number\s*)?(\d|one|two|three)\b/i;

/** The vacuum's optional mode words, and the words with them taken out. */
export function vacuumMode(t: string): { rest: string; suction?: "quiet" | "max"; water?: "off" | "on" } {
  let rest = t;
  let suction: "quiet" | "max" | undefined;
  let water: "off" | "on" | undefined;
  const take = (re: RegExp, by = " ") => {
    const hit = re.test(rest);
    if (hit) rest = rest.replace(re, by);
    return hit;
  };
  if (take(/,?\s*\b(?:on )?(?:quiet(?:ly)?|silent(?:ly)?|quiet mode)\b/gi)) suction = "quiet";
  else if (take(/,?\s*\b(?:on |at )?(?:max(?:imum)?|turbo|full)(?: power| suction| mode)?\b/gi)) suction = "max";
  if (take(/,?\s*\b(?:(?:and |but )?vacuum only|(?:and |but )?(?:with )?no mop(?:ping)?|without (?:the )?mop(?:ping)?|(?:and |but )?don'?t mop)\b/gi)) water = "off";
  else if (take(/\bvacuum and mop\b/gi, "vacuum")) water = "on";
  else if (take(/,?\s*\b(?:and mop(?:ping)?(?: too| as well)?|mop(?:ping)? too|mop(?:ping)? as well|with (?:the )?mop(?:ping)?)\b/gi)) water = "on";
  rest = rest.replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").replace(/[,\s]+$/, "").trim();
  return { rest, ...(suction && { suction }), ...(water && { water }) };
}

/** A home-device ask, or null. Never calls anything. */
export function deviceAsk(text: string): Extract<Capture, { kind: "device" }> | null {
  const t0 = text.replace(/^(?:please\s+|can you\s+|could you\s+)/i, "").trim();
  // The litter box first: "clean the litter box" is never a vacuum job.
  if (LITTER.test(t0) && /\b(?:clean|cycle|run|empty|scoop|start)\b/i.test(t0)) return { kind: "device", action: "litter.clean" };
  // The wet feeder's questions and its lid.
  if (/\bwhat'?s (?:in|on) (?:the )?wet (?:food )?feeder\b|\bwet (?:food )?feeder(?:'s)? (?:status|schedule|plan)\b|\bwhich bowl\b/i.test(t0)) return { kind: "device", action: "wet.status" };
  if (/\bclose (?:the )?(?:wet (?:food )?(?:feeder|tray)|wet feeder'?s lid|lid on the wet (?:food )?feeder|feeder'?s lid)\b/i.test(t0)) return { kind: "device", action: "wet.close" };
  // The wet tray's turn first: "give the cat the next bowl" is a turn, not an opening.
  if (ROTATE.test(t0) && (/\b(?:wet|feeder|cat|cats|kitty|bowl|tray)\b/i.test(t0) || /^next (?:bowl|tray)/i.test(t0))) {
    const p = PLATE.exec(t0);
    const plate = p?.[1] ? numberOf(p[1]) : /\bsecond (?:bowl|tray)\b/i.test(t0) ? 2 : /\bthird (?:bowl|tray)\b/i.test(t0) ? 3 : undefined;
    return { kind: "device", action: "wet.rotate", ...(plate && { plate }) };
  }
  if (/\b(?:feed|give)\b.*\b(?:cat|cats|kitty|kitten|kitties)\b|\bfeed (?:a|one|\d{1,2}|two|three|four|five|six) (?:more )?portions?\b/i.test(t0) || /^(?:dispense|drop) (?:a |one |\d{1,2} |two |three |four |five |six )?portions?\b/i.test(t0)) {
    if (/\bwet\b|\bcan\b|\bpate\b|\bpâté\b|\btray\b|\bbowl\b|\blid\b/i.test(t0)) return { kind: "device", action: "wet.open" };
    const n = PORTIONS.exec(t0);
    const portions = n?.[1] ? numberOf(n[1]) : undefined;
    return { kind: "device", action: "feeder.feed", ...(portions && portions > 1 && { portions }) };
  }
  // The vacuum's mode words come out before the rooms are read: "clean the kitchen on max" is the kitchen.
  const { rest: t, ...mode } = vacuumMode(t0);
  // "Open the wet food tray" (#713): open for two hours, then it closes itself.
  if (/\bopen (?:up )?(?:the )?wet (?:food )?(?:feeder|tray|bowl)\b/i.test(t)) return { kind: "device", action: "wet.open" };
  const vac = VACUUM.test(t);
  if (vac && /\b(?:pause|stop|hold on|wait)\b/i.test(t)) return { kind: "device", action: "vacuum.pause" };
  if (vac && /\b(?:home|dock|base|charger|charge|back)\b/i.test(t) && !/\bclean\b.*\bhome\b/i.test(t)) return { kind: "device", action: "vacuum.dock" };
  const m = /\b(?:clean|vacuum|hoover|do)\s+(.+)$/i.exec(t.replace(/^(?:hey\s+)?(?:vacuum|robot)(?:[,:]\s*|\s+(?=go\b))(?:go\s+)?/i, ""));
  const where = m?.[1]?.replace(/[.!?]+$/, "").trim() ?? "";
  if (where && (vac || ROOM_WORDS.test(where) || EVERYWHERE.test(where))) {
    if (EVERYWHERE.test(where)) return { kind: "device", action: "vacuum.start", ...mode };
    const rooms = where.replace(/^(?:up\s+)?(?:the\s+)?/i, "").split(/\s*(?:,|&|\band\b)\s*/i).map((r) => r.replace(/^the\s+/i, "").trim()).filter(Boolean);
    if (rooms.length) return { kind: "device", action: "vacuum.rooms", rooms: rooms.slice(0, 8), ...mode };
  }
  if (vac && /\b(?:start|go|run|clean|vacuum)\b/i.test(t)) return { kind: "device", action: "vacuum.start", ...mode };
  return null;
}

/* ── Things to buy (#735) ── */

/** The things-to-buy list's names: "my Amazon list", "the Amazon cart", "things to buy", "my to-buy list". */
const BUY_NAME = "(?:amazon(?: shopping)?(?: list| cart| wish ?list)?|(?:list of )?(?:things|stuff|items) (?:to buy|to order|(?:that )?i need(?: to buy)?|to get online)(?: list)?|(?:to-?buy|buy|buying|things-to-buy|online shopping|amazon shopping) list)";
/** "… to my Amazon list", "… on things to buy", "… from Amazon" at the end. */
const BUY_TAIL = new RegExp(`\\s+(?:to|on|onto|in|into|for|from|off|of|at)\\s+(?:the |my |our )?${BUY_NAME}$`, "i");
/** "add a charger to the Amazon list" style: the verb in front, dropped. */
const BUY_VERB = /^(?:please\s+)?(?:add|put|stick|buy|get|grab|order|i need|we need|need|i want|pick up)\s+/i;
/** "I need to buy a phone charger", "we have to order batteries", "gotta buy a lamp". */
const NEED_TO_BUY = /^(?:(?:i|we)\s+)?(?:really\s+)?(?:need|have|got|gotta|'?ve got|should|must|want)\s+(?:to\s+)?(?:buy|order)\s+(.+)$/i;
/** Says groceries, so the Kitchen list wins whatever else is said. */
const GROCERY_WORDS = /\b(?:grocery|groceries|kitchen list|shopping list|king soopers)\b/i;

/** Plainly not groceries: things bought online or at a hardware store. Conservative: "dish soap" stays groceries. */
const NON_FOOD =
  /\b(?:chargers?|charging (?:cable|pad|stand)|cables?|cords?|adapters?|batter(?:y|ies)|light ?bulbs?|bulbs?|headphones|earbuds|airpods|phone case|laptop (?:case|sleeve|stand)|screen protector|hdmi|usb|keyboard|mouse pad|monitor|webcam|router|speakers?|power strip|surge protector|lamp|shel(?:f|ves)|bookshelf|hangers?|pillows?|pillowcases?|duvet|blanket|bed ?sheets|bath towels?|bath mat|rug|curtains?|picture frames?|books?|notebooks?|pens|pencils?|markers?|printer paper|printer ink|ink cartridges?|toner|packing tape|duct tape|glue|screws?|nails|drill(?: bits?)?|hammer|screwdriver|tool ?kit|socks|shoes|sneakers|t-?shirts?|hoodie|jacket|backpack|suitcase|wallet|umbrella|water bottle|yoga mat|dumbbells?|resistance bands?|kettlebell|toothbrush heads?|razor blades?|air filter|smoke detector|fire extinguisher|plant pot|planter|vacuum bags?|litter mat|cat (?:toys?|tree|bed|carrier|brush)|scratching post|gift wrap|wrapping paper|candles?|storage (?:bins?|boxes))\b/i;
/** Food and kitchen staples: with these said, "I need to buy …" is still groceries. */
const FOOD =
  /\b(?:food|milk|eggs?|bread|butter|cheese|yogh?urt|cream|coffee|tea|juice|soda|beer|wine|fruit|apples?|bananas?|oranges?|lemons?|limes?|berries|strawberries|blueberries|grapes|avocados?|tomato(?:es)?|potato(?:es)?|onions?|garlic|carrots?|lettuce|spinach|kale|broccoli|peppers?|cucumbers?|celery|mushrooms?|herbs?|basil|cilantro|parsley|rice|pasta|noodles|quinoa|oats|oatmeal|cereal|flour|sugar|salt|spices?|cumin|olive oil|vinegar|sauce|salsa|ketchup|mustard|mayo|honey|jam|peanut butter|nuts|almonds|chicken|beef|pork|turkey|bacon|sausages?|ham|fish|salmon|tuna|shrimp|tofu|beans|lentils|chickpeas|soup|broth|snacks?|chips|crackers|cookies|chocolate|ice cream|frozen|protein|meat|veg(?:gies|etables)?|produce|tortillas?|bagels?|muffins?|cake|pizza|dish soap|paper towels|toilet paper)\b/i;

/** Whether an item is plainly not groceries. */
export const nonFood = (item: string): boolean => NON_FOOD.test(item) && !FOOD.test(item);

/** The list shopping goes on: Things to buy only when every item is plainly not groceries, otherwise the Kitchen list. */
export function listFor(items: string[], text = ""): "buy" | undefined {
  if (GROCERY_WORDS.test(text)) return undefined;
  return items.length && items.every(nonFood) ? "buy" : undefined;
}

/** Shopping, with `list: "buy"` when it belongs on Things to buy. */
const shopping = (items: string[], list?: "buy"): Extract<Capture, { kind: "shopping" }> => ({ kind: "shopping", items, ...(list && { list }) });

/** Shopping for the Things to buy list said in so many words, or null. Never calls anything. */
export function buyAsk(text: string): Extract<Capture, { kind: "shopping" }> | null {
  if (GROCERY_WORDS.test(text)) return null;
  const ok = (items: string[]) => items.length > 0 && items.length <= ITEMS_MAX && items.every(looksLikeItem);
  // "add a phone charger to my Amazon list", "batteries on things to buy", "order a lamp from Amazon".
  const tail = BUY_TAIL.exec(text);
  if (tail) {
    const items = itemsOf(text.slice(0, tail.index).replace(BUY_VERB, ""));
    if (ok(items)) return shopping(items, "buy");
  }
  // "I need to buy a phone charger": Things to buy, unless it's food ("I need to buy eggs" is groceries).
  const need = NEED_TO_BUY.exec(text);
  if (need?.[1]) {
    const items = itemsOf(need[1].replace(/\s+(?:today|tonight|tomorrow|this week|soon|online)$/i, ""));
    if (ok(items)) return shopping(items, items.some((i) => FOOD.test(i)) ? undefined : "buy");
  }
  return null;
}

/** "remove the charger from my Amazon list": the buy list's name taken off, and which list it was. */
function buyRemoval(text: string): { text: string; list?: "buy" } {
  const tail = BUY_TAIL.exec(text);
  return tail && !GROCERY_WORDS.test(text) ? { text: text.slice(0, tail.index), list: "buy" } : { text };
}

/* ── Taking things off the Kitchen list (#657) ── */

const ON_LIST = "(?:on |from |off |in |of )?(?:the |my |our )?(?:kitchen |shopping |grocery |groceries )?(?:list|groceries)";
/** "remove garlic [from the list]", "delete eggs", "cross off eggs", "scratch milk", "get rid of bread". */
const REMOVE_A = new RegExp(`^(?:remove|delete|cross off|cross out|scratch|strike off|strike|take out|get rid of|drop|clear)\\s+(.+?)(?:\\s+${ON_LIST})?$`, "i");
/** "take milk off the list", "cross eggs off my list", "take garlic and lemons off". */
const REMOVE_B = new RegExp(`^(?:take|cross|scratch|strike|knock|get)\\s+(.+?)\\s+off(?:\\s+${ON_LIST})?$`, "i");

/** Items to take off the Kitchen list, or null when the words aren't that. */
export function removeAsk(text: string): Extract<Capture, { kind: "remove" }> | null {
  // "… from my Amazon list" (#735): that list, with its name taken off first.
  const { text: rest, list } = buyRemoval(text.replace(/^(?:please\s+|can you\s+|could you\s+)/i, "").trim());
  const t = rest.trim();
  const m = REMOVE_B.exec(t) ?? REMOVE_A.exec(t) ?? (list ? /^(?:take|cross|scratch|strike|knock|get)\s+(.+?)(?:\s+off)?$/i.exec(t) : null);
  if (!m?.[1]) return null;
  const items = itemsOf(m[1].replace(/\s+(?:please|now)$/i, ""));
  if (!items.length || items.length > ITEMS_MAX || !items.every(looksLikeItem)) return null;
  return { kind: "remove", items, ...(list && { list }) };
}

/**
 * The meal planner's words (#698): a night's dinner, its parts, its switches, the heat, the week's plan and its cart.
 * Said with them, a day name is the night to change, not when to do something, so the words go to Skippy's tools.
 */
const MEAL_TALK =
  /\b(?:dinners?|meals?|meal plan|recipes?|hello ?fresh|for two|for one|(?:bigger|smaller|larger|half|double|extra) portions?|portions? (?:size|bigger|smaller)|spic(?:y|ier|iest|iness|e level)|milder|less hot|hotter|heat level|swap|instead of|not for me|backups?|the week'?s (?:groceries|shopping|meals|dinners|plan)|(?:this|next) week'?s (?:meals|dinners|plan|menu)|plan (?:the|next|a) week|king soopers|(?:my|the) cart|meal catalog|protein goal|taste profile|undo (?:that|the) (?:swap|change)|put (?:it|that) back|skip(?:ping)? (?:my |the )?(?:lunch|the day|(?:mon|tues|wednes|thurs|fri|satur|sun)day'?s? (?:lunch|meals?))|unskip|eating out (?:on |for )?(?:mon|tues|wednes|thurs|fri|satur|sun)day)\b/i;

/** Whether the words are about the meal plan (`MEAL_TALK`), so Skippy's tools take them. */
export const mealTalk = (text: string): boolean => MEAL_TALK.test(text);

/** A follow-on to the last capture: "and milk too", "also eggs", "plus bread as well". */
const FOLLOW_START = /^(?:oh,?\s+)?(?:and|also|plus)\b,?\s*/i;
const FOLLOW_END = /,?\s+(?:too|as well|also)$/i;

/* ── The Gym's plan (#660) ── */

const WORKOUT_DONE = /^(?:i\s+)?(?:just\s+)?(?:did|done|finished|completed|crushed|smashed|knocked out|log(?:ged)?|track(?:ed)?|record(?:ed)?|mark(?:ed)?)\b/i;
const WORKOUT_DONE_TAIL = /\b(?:done|finished|complete|completed|in the bag)$/i;
const WORKOUT_NOUN = /\b(?:core|abs|workout|work-?out|gym|training|session|day [a-g])\b/i;
/** "did I…", "have I…", "how many…": asking about the log, not adding to it. */
const WORKOUT_ASK = /^(?:did|have|has|had)\s+(?:i|we|you)\b|^(?:how|what|when|which|is|are|was|were|should|can|could|do|does)\b/i;
const SESSION_NAMED = /\b(?:day|session|workout)\s+([a-g])\b|\bcore\s+([a-g])\b|\b([a-g])\s+(?:day|session|workout)\b/i;

/** A logged session ("did core day A", "log core workout", "core workout done"), or null. Never calls anything. */
export function workoutAsk(raw: string, text: string): Extract<Capture, { kind: "workout" }> | null {
  if (/\?\s*$/.test(raw) || WORKOUT_ASK.test(text) || !WORKOUT_NOUN.test(text)) return null;
  const t = text.replace(/^(?:i\s+)?(?:just\s+)?/i, "");
  if (!WORKOUT_DONE.test(t) && !WORKOUT_DONE_TAIL.test(t)) return null;
  // "log the gym's wifi password" isn't a session: the words left must be about the workout.
  const rest = t.replace(WORKOUT_DONE, "").replace(WORKOUT_DONE_TAIL, "").replace(/\b(?:my|the|a|today'?s|this morning'?s|tonight'?s|with|for|today|tonight|this morning|this evening)\b/gi, " ").replace(/\s+/g, " ").trim();
  if (rest.split(" ").length > 5) return null;
  const m = SESSION_NAMED.exec(t);
  const letter = (m?.[1] ?? m?.[2] ?? m?.[3])?.toLowerCase();
  // A bare "a" in "did a core workout" is an article, not day A.
  const named = letter && !(letter === "a" && /\ba\s+(?:core\s+)?(?:workout|session|day)\b/i.test(t) && !/\b(?:day|session|workout|core)\s+a\b/i.test(t)) ? letter : undefined;
  return { kind: "workout", ...(named && { session: named }) };
}

/**
 * Sorts one dictated line. Never calls anything. `last` is which way this phone's previous capture went, in the last
 * ten minutes (api/_haven/convo.ts): after shopping, "and milk too" is more shopping.
 */
/** Words that mean he is talking TO Skippy, changing something, or thinking aloud: not a to-do to file as said. */
const TALK = /\b(?:you|your|skippy|instead|actually|sorry|it|that|this|these|those|why|still|doesn'?t|don'?t|isn'?t|won'?t|can'?t|ideas?)\b/i;
/** How long a to-do the rules may file by themselves: with its opening words ("remind me to"), and without. */
export const TODO_WORDS = { said: 18, guessed: 9 };

/**
 * Whether the rules may file these words as a to-do with no model (Nikita, 2026-12-23: a meal-plan change and a note
 * for the builder landed on his list word for word). A short, plain line is a to-do. Anything long, said to Skippy,
 * or about changing something goes to Skippy himself, who does it, asks, or files a clean to-do.
 */
export function plainTodo(text: string, guessed = false): boolean {
  const n = text.trim().split(/\s+/).length;
  if (n > (guessed ? TODO_WORDS.guessed : TODO_WORDS.said)) return false;
  return !guessed || !TALK.test(text);
}

export function classify(raw: string, last: Capture["kind"] | null = null): Capture {
  const text = uncorrected(tidy(raw));
  if (!text) return { kind: "skippy", text };
  // Food from DoorDash is Skippy's (#1210): "order the empanadas from the usual spot" was kept as a to-do, and "re-order
  // what we had recently" is never the Kitchen list. "Remind me to order…" stays a to-do.
  if (!TODO_START.test(text) && doordashWords(text)) return { kind: "skippy", text };
  // A question is never an item (#1131): "what's on my shopping list?" was put on the list as "what's". The list rules
  // below skip it; a device ask or a logged workout still reads as one, and anything else goes to Skippy.
  const asking = isQuestion(text);
  // The Things to buy list said in so many words (#735), before "I need to…" reads as a to-do. Never "remove …".
  const buy = asking ? null : /^(?:remove|delete|cross|scratch|strike|take|get rid of|drop|clear|knock)\b/i.test(text) ? null : buyAsk(text);
  if (buy) return buy;
  // A correction that clearly says "on the list" (#641) is shopping, whatever else it says.
  const fixed = asking ? null : listCorrection(text, last);
  if (fixed) return fixed.fromLastTodo ? fixed : shopping(fixed.items, listFor(fixed.items, text));
  if (!asking && last === "shopping" && (FOLLOW_START.test(text) || FOLLOW_END.test(text))) {
    const items = itemsOf(text.replace(FOLLOW_START, "").replace(FOLLOW_END, ""));
    if (items.length && items.length <= ITEMS_MAX && items.every(looksLikeItem)) return shopping(items, listFor(items));
  }
  // Taking things off the list comes before everything else ("get rid of …" would read as a buy).
  const gone = removeAsk(text);
  if (gone) return gone;
  // A logged workout (#660) before the to-dos: "did core day A" is done, not to do. "Remind me to…" stays a to-do.
  if (!TODO_START.test(text)) {
    const workout = workoutAsk(raw, text);
    if (workout) return workout;
  }
  // A to-do says so, starts with a to-do verb, or says when. A home-device ask comes before the to-do verbs, so
  // "clean the kitchen" runs the vacuum, while "remind me to clean the kitchen" stays a to-do.
  if (TODO_START.test(text)) return plainTodo(text) ? { kind: "todo", text: todoText(text) } : { kind: "skippy", text };
  const device = deviceAsk(text);
  if (device) return device;
  // The meal plan (#698): Skippy's tools, before the to-do verbs ("send the week to King Soopers") and the days.
  if (mealTalk(text)) return { kind: "skippy", text };
  if (TODO_VERB.test(text)) return plainTodo(text, true) ? { kind: "todo", text: todoText(text) } : { kind: "skippy", text };
  // Shopping: "add …", "we need …", "out of …", with or without "to the list".
  const shop = SHOP_START.exec(text);
  if (!asking && (shop || LIST_TAIL.test(text))) {
    const rest = text.slice(shop ? shop[0].length : 0).replace(LIST_TAIL, "").trim();
    const items = itemsOf(rest);
    if (items.length && items.length <= ITEMS_MAX && items.every(looksLikeItem)) return shopping(items, listFor(items, text));
  }
  if (TIME.test(text) && !NOT_A_LIST.test(text) && plainTodo(text, true)) return { kind: "todo", text: todoText(text) };
  // A bare list of two or more nouns, nothing else ("garlic and lemons").
  if (!asking && !NOT_A_LIST.test(text)) {
    const items = itemsOf(text);
    if (items.length >= 2 && items.length <= ITEMS_MAX && items.every(looksLikeItem)) return shopping(items, listFor(items));
  }
  return { kind: "skippy", text };
}

/** Words that point at DoorDash, not a list (#1210): the usual spot, a re-order, something had before. */
export const DD_CUE = new RegExp(
  [
    String.raw`\bdoor\s?dash\b`,
    String.raw`\b(?:my|our|the) usual\b`,
    String.raw`\busual (?:spot|place|restaurant|joint)\b`,
    String.raw`\bthat (?:one )?(?:spot|place|restaurant|joint)\b`,
    String.raw`\bre[\s-]?order(?:ed|ing)?\b`,
    String.raw`\b(?:we|i) (?:had|got|ordered|did)(?: (?:it|them|those|that|there))? (?:recently|last time|before|the other (?:day|night)|last (?:week|night))\b`,
    String.raw`\bfrom last time\b`,
    String.raw`\b(?:my|our|the) last order\b`,
  ].join("|"),
  "i",
);
/** Words that point at a list or another store's cart: "on the list", groceries, King Soopers. */
export const LIST_CUE = /\b(?:list|lists|groceries|grocery|king soopers|kroger|things to buy|shopping)\b/i;
const DD_WANT = /\b(?:add|order|re[\s-]?order|get|grab|put|bring|repeat|want|wanna|queue)\b/i;

/** Whether words ask for food from DoorDash (#1210): an add or an order that points at DoorDash, never at a list. */
export const doordashWords = (text: string): boolean => DD_CUE.test(text) && DD_WANT.test(text) && !LIST_CUE.test(text);

/** A question word first (or a question mark), with no add, remove or reminder verb in it. */
const QUESTION = /^(?:what(?:'?s)?|which|how|is|are|was|were|do|does|did|have|has|where|when|who|whose|why|any|tell me|read|show|list (?:my|the|what))\b|\?\s*$/i;
const ASKS_TO_CHANGE = /\b(?:add|put|remove|delete|take|get rid of|cross|scratch|remind)\b/i;
export const isQuestion = (text: string): boolean => QUESTION.test(text) && !ASKS_TO_CHANGE.test(text);

/** "a", "a and b", "a, b and c". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** How a list is said: the Kitchen list is "the list" (as it always was), Things to buy by name (#735). */
export const listWords = (list?: "buy"): string => (list === "buy" ? "Things to buy" : "the list");

/** What the shortcut says after adding to a list (the Kitchen list unless `list` says otherwise). Short and spoken. */
export function sayAdded(added: string[], already: string[], list?: "buy"): string {
  const where = listWords(list);
  if (!added.length && !already.length) return "I didn't catch anything to add.";
  if (!added.length) return `${cap(joinNames(already))} ${already.length === 1 ? "is" : "are"} already on ${where}.`;
  const first = `Added ${joinNames(added)} to ${where}.`;
  if (!already.length) return first;
  return `${first} ${cap(joinNames(already))} ${already.length === 1 ? "was" : "were"} already on it.`;
}

/** What the shortcut says after taking items off the list (#657). Quiet only when everything asked for went. */
export function sayRemoved(r: { removed: string[]; missing: string[]; ambiguous: Array<{ said: string; could: string[] }> }, list?: "buy"): string {
  const where = listWords(list);
  const parts: string[] = [];
  if (r.removed.length) parts.push(`Took ${joinNames(r.removed)} off ${where}.`);
  if (r.missing.length) parts.push(`I couldn't find ${joinNames(r.missing)} on ${where}.`);
  for (const a of r.ambiguous) parts.push(`Which ${a.said}: ${joinNames(a.could.slice(0, 4))}?`);
  return parts.join(" ") || "I didn't catch what to take off.";
}

/** What the shortcut says after keeping a to-do. */
export function sayTodo(text: string, due?: string, now = 0): string {
  const t = text.replace(/[.!?…]+$/, "");
  const when = due ? `, ${whenLabel(Date.parse(due), now)}` : "";
  return `On your to-dos: ${t.length > 120 ? `${t.slice(0, 117).trimEnd()}…` : t}${when}.`;
}

/** The longest a spoken answer may be (two short sentences). */
export const SAY_MAX = 240;

/**
 * Skippy's reply cut to something a phone can say: the first two sentences, at most SAY_MAX characters. A hand-off
 * keeps the quick take and says the rest goes on the Desk.
 */
export function spokenOf(reply: string, handedOff: boolean): string {
  const sentences = reply.replace(/\s+/g, " ").trim().split(/(?<=[.!?…])\s+/).filter(Boolean);
  // A hand-off's own tail ("…the answer will show on the Desk", "Handed to …") is said our way instead.
  const kept = handedOff ? sentences.filter((s) => !/\b(?:will show on the Desk|Handed to|answer will show)\b/i.test(s)) : sentences;
  const take = kept.slice(0, handedOff ? 1 : 2).join(" ");
  const tail = handedOff ? " I'll put the rest on the Desk." : "";
  const room = SAY_MAX - tail.length;
  const body = take.length > room ? `${take.slice(0, room - 1).trimEnd()}…` : take;
  return `${body}${tail}`.trim() || (handedOff ? "I'll put the rest on the Desk." : "Hmm. Try that again, monkey.");
}
