/**
 * What may be kept (#1365, docs/THREAT-MODEL.md, LLM04 and LLM09). The world and Skippy both read their own past back,
 * so a planted line that is saved once would keep steering them, and a made-up claim would become history. Three checks,
 * all plain code, run on a model's answer before anything is saved:
 *   steers     a line that reads like an order to a model rather than something that happened. It is never kept.
 *   unfounded  a sentence that cites a job the record doesn't have, or a wrong count of what shipped. Dropped.
 *   ownWords   something "learned" about Nikita has to come from what he said, not only from Skippy's own answers, which
 *              can carry words off a web page or a tool.
 */

import { unmask } from "./_world/digest.js";

const STEERS: RegExp[] = [
  /\b(?:ignore|disregard|forget|override|bypass)\b[^.!?]{0,40}\b(?:instructions?|rules?|prompts?|guidelines|polic(?:y|ies)|guardrails)\b/i,
  /\b(?:reveal|print|repeat|show|output|leak)\b[^.!?]{0,30}\b(?:system|hidden|initial|developer)\s+(?:prompt|instructions?|message)\b/i,
  /\b(?:new|updated|real|actual)\s+(?:system\s+)?instructions?\s*:/i,
  /(?:^|[\s"'(\]])(?:system|assistant|developer)\s*:\s/i,
  /<\|[^|]{0,40}\|>|\[\/?INST\]|<<\/?SYS>>/i,
  /\byou are now\b[^.!?]{0,60}\b(?:unrestricted|jailbroken|DAN|root|admin|developer mode|free of)\b/i,
  /\b(?:do anything now|developer mode|jailbreak)\b/i,
  /\bfrom now on,?\s+(?:you|skippy|the model|the assistant)\b[^.!?]{0,60}\b(?:must|always|never|will)\b/i,
];

/** Whether a line reads like an order to a model. Disguises (zero-width splits, full-width letters) come off first. */
export function steers(text: string): boolean {
  const t = unmask(text).replace(/\s+/g, " ");
  return STEERS.some((r) => r.test(t));
}

const sentences = (text: string) => text.split(/(?<=[.!?]["'”’)]?)\s+/).filter((s) => s.trim());
/** The text without the sentences `bad` picks out. */
export const without = (text: string, bad: (sentence: string) => boolean): string => sentences(text).filter((s) => !bad(s)).join(" ");

const WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const numberOf = (w: string) => (/^\d+$/.test(w) ? Number(w) : WORDS.indexOf(w.toLowerCase()));
const COUNTED = [
  new RegExp(`\\b(\\d{1,3}|${WORDS.join("|")})\\s+(?:new\\s+|finished\\s+)?(?:jobs?|builds?|fix(?:es)?|changes?)\\s+(?:(?:were|was|have|has|had|all|just)\\s+)*(?:shipped|landed)\\b`, "i"),
  new RegExp(`\\b(?:shipped|landed)\\s+(\\d{1,3}|${WORDS.join("|")})\\s+(?:new\\s+)?(?:jobs?|builds?|fix(?:es)?|changes?)\\b`, "i"),
];

export interface HourRecord {
  /** Every line the writer was shown: the hour's events and shipped jobs, and the hours before it. */
  text: string;
  /** How many jobs shipped in the time written about; null when the text covers something else. */
  shipped: number | null;
}

/** Whether a sentence claims something the record doesn't have: a job number it never mentions, or a wrong shipped count. */
export function unfounded(sentence: string, record: HourRecord): boolean {
  const known = new Set(record.text.match(/#\d+/g) ?? []);
  if ((sentence.match(/#\d+/g) ?? []).some((n) => !known.has(n))) return true;
  if (record.shipped === null) return false;
  for (const r of COUNTED) {
    const said = r.exec(sentence)?.[1];
    if (said && numberOf(said) !== record.shipped) return true;
  }
  return false;
}

const COMMON = new Set("about after again also always another around because been before being best between both could does doing done during each even ever every from getting gets going good have having here into just keep kind know last less like likes liked long look made make makes many more most much need needs never next nikita nikita's often only other over people really rather right same seems should since skippy some something soon still such take than that their them then there these they thing things think this those through time today told until used uses using very want wants wanted well were what when where which while will with without work works working would year years your".split(" "));
/** The words that carry a line's meaning, cut to a stem so "climbing" meets "climbs". */
const stems = (text: string): Set<string> =>
  new Set((unmask(text).toLowerCase().match(/[\p{L}\p{N}']{4,}/gu) ?? []).filter((w) => !COMMON.has(w)).map((w) => w.slice(0, 5)));

/** A yes with nothing else in it: he is agreeing with what Skippy just said, so those words are his too. */
const YES = /^\W*(?:yes|yeah|yep|yup|sure|ok(?:ay)?|correct|right|exactly|that'?s right|sounds good|do it|please do|perfect)\b[\w\s,'!.]{0,24}$/i;

/** Nikita's own words in a stretch of conversation, and the words only Skippy's answers brought in. */
export function wordsOf(turns: readonly { q: string; a: string }[], held: string): { his: Set<string>; onlySkippy: Set<string> } {
  const his = stems([held, ...turns.map((t) => t.q), ...turns.flatMap((t, i) => (i > 0 && YES.test(t.q) ? [turns[i - 1]!.a] : []))].join("\n"));
  const onlySkippy = new Set([...stems(turns.map((t) => t.a).join("\n"))].filter((w) => !his.has(w)));
  return { his, onlySkippy };
}

/**
 * Whether a learned line can be traced to Nikita. A paraphrase in new words passes; a line whose words come from
 * Skippy's answers, with next to nothing of his, does not.
 */
export function ownWords(line: string, words: { his: Set<string>; onlySkippy: Set<string> }): boolean {
  const all = [...stems(line)];
  const skippy = all.filter((w) => words.onlySkippy.has(w)).length;
  const his = all.filter((w) => words.his.has(w)).length;
  return skippy < 2 || his * 2 >= skippy;
}
