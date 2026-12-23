import { low, standIns, type Line, type StandIn } from "./cooking.js";

/** What a cook says at the counter, read right here so it lands at once. Anything it can't read goes to Skippy. */
export interface Heard {
  n?: number;
  heat?: number;
  subs: Array<{ name: string; to: StandIn | "out" }>;
  timer?: number;
  go?: 1 | -1;
  /** In a few words, what was done. */
  did: string[];
}

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6 };
const N = "\\d+|one|two|three|four|five|six";

export function hear(text: string, lines: Line[], heat: number): Heard {
  const t = text.toLowerCase();
  const out: Heard = { subs: [], did: [] };
  const find = (said: string): Line | undefined => {
    const w = said.trim().replace(/^(any|the|more|some)\s+/, "").replace(/(es|s)$/, "");
    if (w.length < 3) return undefined;
    return (
      lines.find((l) => [l.name, l.now].some((n) => n.toLowerCase().includes(w))) ??
      lines.find((l) => l.role === "protein" && (/meat|protein/.test(w) || (w === "steak" && /sirloin|ribeye|picanha/i.test(l.now)))) ??
      lines.find((l) => l.role === "carb" && w === "rice" && /rice/i.test(l.now))
    );
  };
  const many = new RegExp(`(${N})\\s*(?:people|portions?|bowls?|plates?|of us|servings?)|\\bfor\\s+(${N})\\b(?!\\s*min)`).exec(t);
  if (many) {
    const w = (many[1] ?? many[2])!;
    out.n = Math.max(1, Math.min(6, NUM[w] ?? Number(w)));
    out.did.push(`${out.n} ${out.n === 1 ? "portion" : "portions"}`);
  }
  if (/mild|less spicy|not (?:so |too )?(?:hot|spicy)|cooler/.test(t)) {
    out.heat = Math.max(0, heat - 1);
    out.did.push("milder");
  } else if (/hotter|spicier|more heat|more spic/.test(t)) {
    out.heat = Math.min(2, heat + 1);
    out.did.push("hotter");
  }
  for (const x of t.matchAll(/(?:\bno\b|out of|without|don'?t have|skip|missing|forgot)\s+(?:any |the )?([a-z ]+?)(?=,| and | but |\.|$)/g)) {
    const l = find(x[1]!);
    if (!l) continue;
    out.subs.push({ name: l.name, to: "out" });
    out.did.push(`no ${low(l.name)}`);
  }
  const use = /(?:use|swap in|have|with)\s+([a-z ]+?)(?:\s+(?:instead|for)\b|$|,|\.)/.exec(t)?.[1]?.trim();
  if (use && !out.subs.length)
    for (const l of lines) {
      const o = standIns(l.name, l.role).find((s) => s.to.toLowerCase().includes(use) || (use === "steak" && s.to === "Sirloin"));
      if (!o) continue;
      out.subs.push({ name: l.name, to: o });
      out.did.push(`${low(o.to)} instead of ${low(l.name)}`);
      break;
    }
  const mins = /timer\D*(\d+)|(\d+)\s*min/.exec(t);
  if (mins) {
    out.timer = Math.max(1, Math.min(600, Number(mins[1] ?? mins[2])));
    out.did.push(`${out.timer} minute timer`);
  }
  if (!out.did.length && /^\s*(next|done|ready|ok|okay)\b/.test(t)) out.go = 1;
  else if (!out.did.length && /^\s*(back|before|go back)\b/.test(t)) out.go = -1;
  return out;
}
