import { dayNumber, daysLeft, type PlantId, type PlantState } from "../../../api/_haven/plantShape.ts";
import { wall } from "../../../api/_today/parse.ts";
import type { SkyNow } from "./skyNow.ts";

/**
 * "Overheard at court" (#1352): one line a day from one of the plants, about what is really going on: the weather
 * outside, the water left, the date. Written in code and picked by the day, so it needs nobody and costs nothing. The
 * joke stays a plant's joke; Myshka is always the Prince of the Empire, and no other real person is named here.
 */
export interface Remark { who: PlantId; text: string }
type Line = readonly [PlantId, string];

const WHEN = {
  eve: [["fig", "Someone is coming down a chimney tonight. We haven't got a chimney. I shall stand up straight regardless."], ["snake", "A fat man gives gold away tonight. I have asked for his route."]],
  christmas: [["zz", "Peace on earth. The dragon has agreed to it until four o'clock."], ["philodendron", "They cut down a fir and dressed it in lights. I have been wearing lights all year, and nobody sang."]],
  newyear: [["pothos", "I have resolved to grow. I resolved it last year too, and look."], ["zz", "A new year. I had not quite finished the old one."]],
  valentine: [["philodendron", "Every leaf I own is a heart. Today it is called a holiday. Other days it is called a condition."]],
  storm: [["snake", "That was not me. I would like it to have been."], ["fig", "Thunder. I dropped nothing. Write that down: nothing."]],
  snow: [["pothos", "It is snowing on the other side of the glass, where it belongs."], ["fig", "Snow. I am from West Africa. I am choosing not to look."], ["philodendron", "White on every roof! I would ride out in it, but I am tied to a shelf."], ["zz", "The snow asks nothing of anyone. I admire that in weather."], ["snake", "It covers everything and keeps it. That is simply a hoard with manners."]],
  lying: [["fig", "There is still snow out there. I have moved one leaf further from the window."], ["zz", "White roofs, warm pot. I have nothing to add."]],
  rain: [["pothos", "Water, falling freely from the sky, on people who did not even ask. Think of it."], ["zz", "It rains. I have enough. I usually do."]],
  fog: [["philodendron", "Fog. Anything could be out there. I am hoping for a quest."], ["pothos", "The mist has come. It is almost as good as the humidifier, and it doesn't hum."]],
  wind: [["fig", "It is blowing hard out there. In here a small fan is enough to cost me my dignity."], ["snake", "The wind wants in. I respect it. It may not have my shelf."]],
  bitter: [["fig", "It is bitterly cold outside. I felt it from here, and I would like that noted."], ["pothos", "Nobody is to open the balcony door. That is a decree."]],
  grey: [["fig", "No sun today. I am living on my reputation."], ["zz", "A dull sky. At last, a day dressed for me."], ["philodendron", "Grey from end to end. I shall be the gold stripe in it."]],
  bright: [["fig", "Sun! All leaves, to your places. Shoulders back."], ["pothos", "The sun came to the window to look at me. It may stay."], ["snake", "It has gold outside too, high up, where I can't reach. I am working on it."]],
  damp: [["pothos", "The humidifier is getting low. I mention it in passing, and in some distress."]],
  thirst: [["fig", "I am not thirsty. An archduke does not get thirsty. He merely leans."], ["snake", "The well is dry. Bring water, and leave the treasure where it is."]],
  any: [
    ["pothos", "I let a vine down on the left side today. No reason. Let them wonder."],
    ["philodendron", "I have the top shelf. Nothing got past me. One moth, but we came to an arrangement."],
    ["fig", "The Prince of the Empire walked by. He did not look up. I consider that praise."],
    ["snake", "The machine made something small and green in the night. I have added it to the hoard, in my mind."],
    ["zz", "I put out one new leaf this season. Please don't make a fuss."],
    ["pothos", "Sir Philodendron has sent another leaf round the post. I have it here. I am not saying where."],
    ["philodendron", "One leaf nearer. Nobody has noticed. Everybody has noticed."],
    ["fig", "I counted my leaves again. All present. Two are pretending to be well."],
    ["snake", "The Prince slept in the sun and I guarded him. He believes it was the other way round."],
    ["zz", "The dragon asked if his roots look big. I told him the truth, slowly."],
    ["philodendron", "The Prince batted at a leaf of mine. It was an honour, and also a leaf."],
    ["pothos", "Three dukes, one vine, and not a word of thanks from me. Court is going well."],
  ],
} satisfies Record<string, Line[]>;

export function overheard(plants: readonly PlantState[], sky: SkyNow | null, now: number): Remark {
  const w = wall(now), n = dayNumber(now), md = `${w.mo}-${w.d}`;
  const left = (id: PlantId) => { const p = plants.find((q) => q.id === id); return p ? daysLeft(p, now) : null; };
  const pick = (l: readonly Line[]): Remark => { const [who, text] = l[((n % l.length) + l.length) % l.length]!; return { who, text }; };
  const day = ({ "12-24": WHEN.eve, "12-25": WHEN.christmas, "1-1": WHEN.newyear, "2-14": WHEN.valentine } as Record<string, Line[]>)[md];
  if (day) return pick(day);
  const dry = WHEN.thirst.filter(([who]) => (left(who as PlantId) ?? 1) <= 0) as Line[];
  if (dry.length) return pick(dry);
  if ((left("humidifier") ?? 1) <= 0) return pick(WHEN.damp as Line[]);
  const light = w.h >= 8 && w.h < 16;
  const out = !sky ? null
    : sky.storm ? WHEN.storm : sky.snow > 0.05 ? WHEN.snow : sky.rain > 0.05 ? WHEN.rain : sky.fog > 0.5 ? WHEN.fog : sky.wind >= 25 ? WHEN.wind
    : sky.temp !== null && sky.temp <= 12 ? WHEN.bitter : (sky.lying ?? 0) > 0.15 ? WHEN.lying : light && sky.cloud > 0.85 ? WHEN.grey : light && sky.cloud < 0.3 ? WHEN.bright : null;
  // Real weather is news; a plain sky is news only every other day.
  return out && (out !== WHEN.grey && out !== WHEN.bright && out !== WHEN.lying || n % 2 === 0) ? pick(out as Line[]) : pick(WHEN.any as Line[]);
}
