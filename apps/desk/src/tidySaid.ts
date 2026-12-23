/**
 * What Nikita said, cleaned up to read (2026-12-23: "it should obviously be a cleaned up version of what I'm saying").
 * Rules only, no model and no wait, so it runs on every half-heard word as he speaks: the ums go, a stumble over the
 * same words is said once, and names and sentences get their capitals. It never swaps, adds or guesses a word, so what
 * is on screen is always his own. Used wherever spoken words are shown: the chat's box, a call, the hold-L line and
 * the Listen page. No imports, so any page may take it.
 */

const FILLER = /^(?:u+m+|u+h+m*|e+rm+|h+m{2,}|m{2,})$/i;

/** Little words that, said twice in a row, are a stumble. "Very very", "no no" and any number said twice are meant. */
const STUMBLES = new Set(
  "i i'm i'll i'd i've a an the to of in on at for with from and but so or if is are was it it's its he she we we're they they're you you're my your our their this there's can could would should do does what what's where how when who".split(" "),
);
/** What a repeated run of words has to open with to count as starting over ("can you can you turn on"). */
const RESTARTS = new Set("i i'm i'll i'd i've can could would should will do does did is are was it it's he she we they you what what's where how when who why if the my let's there's".split(" "));

const PROPER: Record<string, string> = Object.fromEntries(
  ["I", "I'm", "I'll", "I'd", "I've", "Skippy", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday", "January", "February", "April", "June", "July", "August", "September", "October", "November", "December"].map((w) => [w.toLowerCase(), w]),
);

const bare = (w: string) => w.toLowerCase().replace(/’/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");
/** A word that ends a clause: what comes after it is new, not a stumble. */
const closes = (w: string) => /[.!?;:]$/.test(w);

function same(words: string[], a: number, b: number, n: number): boolean {
  for (let i = 0; i < n; i++) {
    const x = bare(words[a + i] ?? "");
    if (!x || x !== bare(words[b + i] ?? "") || /\d/.test(x) || closes(words[a + i]!)) return false;
  }
  return true;
}

const ASKS =
  /^(?:(?:hey |ok |okay |so |and )?skippy,? )?(?:(?:what|who|where|when|why|how)(?:'s|'re| (?:is|are|was|were|do|does|did|can|could|will|would|should|much|many|long|far|old|big)) |(?:can|could|will|would|should|did|does|have|has|am) (?:i|you|we|they|he|she|it|there|this|that|the|my)\b|do (?:i|you|we|they)\b|(?:is|are|was|were) \w)/i;

/**
 * `words` as they should read. `final` is for words that are all in: the sentence is closed too. `fresh` is false when
 * they carry on a sentence already typed, so the first letter stays small.
 */
export function tidySaid(words: string, final = false, fresh = true): string {
  const out: string[] = [];
  for (const w of words.replace(/’/g, "'").split(/\s+/).filter(Boolean)) {
    if (FILLER.test(bare(w))) {
      // "Lights, um." keeps its full stop; a comma around the um goes with it.
      const end = /[.!?]$/.exec(w)?.[0];
      const last = out.length - 1;
      if (end && last >= 0 && !closes(out[last]!)) out[last] = out[last]!.replace(/,$/, "") + end;
      continue;
    }
    // A word cut off and said again: "th- the".
    const prev = out.at(-1);
    if (prev && /[a-z][-–—]+$/i.test(prev) && bare(w).startsWith(bare(prev).replace(/[-–—]+$/, ""))) out.pop();
    out.push(w);
  }
  // Longest first, so "I want to I want to go" goes as one piece.
  for (let n = 4; n >= 1; n--) {
    for (let i = 0; i + 2 * n <= out.length; ) {
      if ((n === 1 ? STUMBLES : RESTARTS).has(bare(out[i]!)) && same(out, i, i + n, n)) out.splice(i, n);
      else i++;
    }
  }
  if (!out.length) return "";
  let start = fresh;
  const text = out
    .map((w) => {
      const key = bare(w);
      const proper = PROPER[key];
      let r = proper ? w.replace(new RegExp(key.replace("'", "['’]"), "i"), proper) : w;
      if (start) r = r.replace(/[a-z]/i, (c, at: number) => (/\d/.test(r.slice(0, at)) ? c : c.toUpperCase()));
      start = /[.!?]["')]*$/.test(w);
      return r;
    })
    .join(" ")
    .replace(/\s+([,.!?;:])/g, "$1");
  if (!final || /[.!?…]["')]*$/.test(text)) return text;
  return text.replace(/[,;:\-–—\s]+$/, "") + (ASKS.test(text) ? "?" : ".");
}
