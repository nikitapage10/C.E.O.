import type { PlantId } from "../../../api/_haven/plantShape.ts";

/**
 * The royal court of vines and nobles (#1352): each plant's own page. Nikita named them (api/_haven/plantShape.ts has
 * the names); `about`, `likes` and `dislikes` are true of the species (NC State Extension's plant pages), and `lore` is
 * made up for fun, so keep the two apart. Every one of the five is toxic to cats.
 */
export interface Noble {
  species: string;
  about: string;
  likes: string[];
  dislikes: string[];
  cats: string;
  lore: string[];
}

export const COURT: Partial<Record<PlantId, Noble>> = {
  pothos: {
    species: "Marble queen pothos, Epipremnum aureum",
    about: "A trailing vine from the Society Islands in the South Pacific. Indoors its vines keep going for as long as you let them, and a cutting will root in a plain glass of water.",
    likes: ["Bright light that isn't direct sun", "Humid air, so the humidifier suits it", "Drying out between waterings", "A trim now and then, to stay bushy"],
    dislikes: ["Soggy soil", "Dust on its leaves", "Feeding in winter, when it rests"],
    cats: "Toxic to cats: it burns the mouth.",
    lore: [
      "Nobody at court will discuss Lady Pothos the First. The Second arrived as a cutting in a water glass, already wearing the title, and dared anyone to ask.",
      "She holds the top left of the cabinet and lets her vines down over the side, one admirer at a time. Three dukes have climbed them. None has been thanked.",
      "Her marbling, she says, is what happens when moonlight falls in love. Archduke Figginton says it is a lack of chlorophyll. They no longer dine together.",
    ],
  },
  philodendron: {
    species: "Heartleaf philodendron, Philodendron hederaceum",
    about: "A fast climbing vine from the tropics with heart-shaped leaves. The gold stripe down the middle marks the variety called Brasil, and new leaves come out wrapped in a little sheath.",
    likes: ["Medium light", "Slightly moist soil", "Humid air and the odd misting", "Something to climb or trail from"],
    dislikes: ["Wet feet, which rot its roots", "As much water in winter"],
    cats: "Toxic to cats: it burns the mouth.",
    lore: [
      "Sir Phil was knighted for bravery in the Great Repotting, when he held the top shelf alone with half his roots showing. The gold stripes were painted on by the Queen's own hand and have never washed off.",
      "He has sworn to guard Lady Pothos across the cabinet, and grows a little closer to her every week. He calls this patrolling.",
      "Each new leaf arrives in a tiny scabbard. He draws it slowly, so that everyone has time to look.",
    ],
  },
  fig: {
    species: "Fiddle leaf fig, Ficus lyrata",
    about: "A rainforest tree from western and central Africa that can pass 60 feet in the wild. Its species name means lyre-shaped, after the leaves, which can reach 18 inches.",
    likes: ["Bright light that isn't direct sun", "Steady, medium humidity", "Staying above 55°F", "Soil that drains well"],
    dislikes: ["Too much water", "Harsh afternoon sun", "Its milky sap being handled, as it can irritate skin"],
    cats: "Toxic to cats: it brings on drooling and vomiting.",
    lore: [
      "The Archduke won his barony on the bookcase, lost the bookcase, and kept the title. He now rules the whole bottom shelf and refers to it as the Lower Provinces.",
      "He is a musician by birth, being shaped like a fiddle, and has never once played. When asked, he drops a leaf and leaves the room to deal with it.",
      "He has the best posture at court and the worst nerves. A draught in the next room is, to him, an act of war.",
    ],
  },
  snake: {
    species: "Snake plant, Dracaena trifasciata",
    about: "An upright, stripy plant from central Africa and one of the hardest houseplants to kill. It gets by in very low light and rarely flowers indoors.",
    likes: ["A few hours of sun, though it copes with shade", "Drying out completely", "Being left alone, most of all in winter"],
    dislikes: ["Overwatering, the one thing that beats it", "Heavy soil that stays wet"],
    cats: "Toxic to cats: it upsets the stomach.",
    lore: [
      "Smaug took the Sofa Realm in a single afternoon and slept on it for a year. No blanket, cushion or guest has been recovered.",
      "The court could not defeat him, so it gave him a title and moved him to the office, where he guards the 3D printer. He believes the spools are treasure. No one has corrected him.",
      "He drinks once every two months and considers this indulgent.",
    ],
  },
  zz: {
    species: "ZZ plant, Zamioculcas zamiifolia",
    about: "A slow, glossy plant from tropical Africa. It stores water in fat underground stems called rhizomes, which is how it shrugs off a drought.",
    likes: ["Bright light that isn't direct sun, though it lives happily in very little", "Drying out completely", "Being repotted rarely"],
    dislikes: ["Wet feet", "Direct sun, which scorches its leaves", "Being rushed, because it grows slowly"],
    cats: "Toxic to cats and dogs.",
    lore: [
      "Lady ZZ Magree polishes every leaf before dawn and has never been seen doing it. The Emerald Court is named for the shine. She is its founder, its only member and its strictest judge.",
      "She keeps a private well beneath the floor and will not say how deep it goes. During the last drought she sent Smaug a note that read, simply, \"Thirsty?\"",
      "She has been about to make an announcement since spring. The court waits. She grows one new stem and says nothing.",
    ],
  },
};
