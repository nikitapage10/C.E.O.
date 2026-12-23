/**
 * What a cook with messy hands says to the page. A kitchen is noisy, so only a few short commands count on their own, and
 * only when they are all that was said. Anything else needs his name first: "Skippy, no garlic".
 */
export type Order = { do: "next" | "back" | "read" | "timer" | "hush" | "left" } | { do: "timer"; minutes: number } | { do: "tell"; text: string };

// "Stupid" is what a phone often writes down for his name.
const NAME = /^(?:(?:hey|ok|okay|yo)\s+)?(?:skippy|skippie|skippy's|(?:stupid|skipping)(?= (?:can|could|no|make|what|how|is|do|does|set|use|swap|where|when|why)\b)|skipy|skippi|skip he|skip e)\b[\s,.!?]*/;
const N: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30 };
const SHORT: Array<[RegExp, "next" | "back" | "read" | "timer" | "hush" | "left"]> = [
  [/^(?:(?:ok|okay|and|go to the|the)\s+)*next(?:\s+(?:step|one|next))*$|^(?:keep going|(?:ok |okay )?done)$/, "next"],
  [/^(?:go\s+)?back(?:\s+(?:a|one)\s+step)?$|^(?:the\s+)?(?:previous|last) step$/, "back"],
  [/^(?:read|say)\s+(?:it|that|this|the step)(?:\s+(?:again|out|to me|out loud))*$|^repeat(?:\s+(?:it|that|the step))?$|^what(?:'s| is) (?:the|this) step$/, "read"],
  [/^(?:start|set)\s+(?:the|a|that)\s+timer$|^start timer$/, "timer"],
  [/^(?:stop|turn off|cancel)(?:\s+(?:it|that|the))?(?:\s+(?:timer|alarm))?$|^(?:ok |okay )?got it$/, "hush"],
  [/^how (?:long|much time)(?:\s+is)?(?:\s+left)?(?:\s+on (?:the|that) timer)?$/, "left"],
];

export function orderOf(said: string): Order | null {
  const all = said.toLowerCase().replace(/[’]/g, "'").replace(/[^a-z0-9'\s,.!?½]/g, " ").replace(/\s+/g, " ").trim();
  const called = NAME.test(all);
  const text = all.replace(NAME, "").replace(/\bplease\b/g, " ").replace(/\s+/g, " ").trim();
  const bare = text.replace(/[,.!?]/g, "").trim();
  if (!bare) return null;
  for (const [re, to] of SHORT) if (re.test(bare)) return { do: to };
  const mins = /^(?:set|start)?\s*(?:a|the)?\s*(?:timer (?:for )?(\d+|[a-z]+) min(?:ute)?s?|(\d+|[a-z]+)[ -]min(?:ute)?s? timer)$/.exec(bare);
  const w = mins?.[1] ?? mins?.[2];
  const minutes = w ? (N[w] ?? Number(w)) : 0;
  if (minutes > 0 && minutes <= 600) return { do: "timer", minutes };
  return called ? { do: "tell", text } : null;
}
