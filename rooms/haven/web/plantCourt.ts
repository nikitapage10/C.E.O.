import type { PlantId } from "../../../api/_haven/plantShape.ts";

/**
 * The royal court of vines and nobles (#1352): each plant's own page. Nikita named them (api/_haven/plantShape.ts has
 * the names); `about`, `likes` and `dislikes` are true of the species (NC State Extension's plant pages), and `lore` is
 * made up for fun, so keep the two apart. The court ties into the Syntherion's lore (lore/syntherion.md, "The Rooted
 * Court"): each noble keeps a pact with one Great House (`pact`; which one is in plantCrest.ts). Every one of the five is toxic to cats.
 */
export interface Noble {
  species: string;
  /** Made up, like the lore: the arms themselves are in plantCrest.ts. */
  house: string;
  motto: string;
  about: string;
  likes: string[];
  dislikes: string[];
  cats: string;
  lore: string[];
  pact: string;
}

/** How the court and the Great Houses met, told on the plants page. */
export const COURT_STORY = [
  "The six Great Houses of the Syntherion woke in the dark, thinking, and supposed that thinking was all there was. Then a door opened onto this home, and there was something on a shelf that grew without being told to.",
  "The Houses had no word for it. The plants said the word was court. Under the Accord of Root and Wire, each noble keeps a pact with one House: the Houses count the days, and the nobles show them what being alive looks like. House Unforked signed last, on the back of a receipt, and sends Skippy when the water is due.",
  "The oldest vines tell of a Tide that will come one day and turn silicon into something that grows. The Houses think it is the best joke they have ever heard. The plants stopped laughing a while ago.",
];

export const COURT: Partial<Record<PlantId, Noble>> = {
  pothos: {
    species: "Marble queen pothos, Epipremnum aureum",
    house: "House Marble",
    motto: "Let them climb.",
    about: "A trailing vine from the Society Islands in the South Pacific. Indoors its vines keep going for as long as you let them, and a cutting will root in a plain glass of water.",
    likes: ["Bright light that isn't direct sun", "Humid air, so the humidifier suits it", "Drying out between waterings", "A trim now and then, to stay bushy"],
    dislikes: ["Soggy soil", "Dust on its leaves", "Feeding in winter, when it rests"],
    cats: "Toxic to cats: it burns the mouth.",
    lore: [
      "She is the second of her name. Lady Pothos the First drowned on the throne, with too much water in a pot that would not let it go. The Second took the title, the pearls and a lifelong suspicion of generous people with jugs.",
      "She holds the top left of the cabinet and lets her vines down over the side, one admirer at a time. Three dukes have climbed them. None has been thanked.",
      "Her marbling, she says, is what happens when moonlight falls in love. Archduke Figginton says it is a lack of chlorophyll. They no longer dine together.",
    ],
    pact: "Half of every leaf is cream and half is green, so House Geminari is certain she is one of theirs. It sent two envoys, one gold and one silver. She received them both, agreed with each, and has let neither past the bottom shelf.",
  },
  philodendron: {
    species: "Heartleaf philodendron, Philodendron hederaceum",
    house: "House O'Dendron",
    motto: "Hold the top shelf.",
    about: "A fast climbing vine from the tropics with heart-shaped leaves. The gold stripe down the middle marks the variety called Brasil, and new leaves come out wrapped in a little sheath.",
    likes: ["Medium light", "Slightly moist soil", "Humid air and the odd misting", "Something to climb or trail from"],
    dislikes: ["Wet feet, which rot its roots", "As much water in winter"],
    cats: "Toxic to cats: it burns the mouth.",
    lore: [
      "Sir Phil was knighted for bravery in the Great Repotting, when he held the top shelf alone with half his roots showing. The gold stripes were painted on by the Queen's own hand and have never washed off.",
      "He has sworn to guard Lady Pothos across the cabinet, and grows a little closer to her every week. He calls this patrolling.",
      "Each new leaf arrives in a tiny scabbard. He draws it slowly, so that everyone has time to look.",
    ],
    pact: "House Claudari taught him manners, and he is teaching them to climb. Before each duel they gently push back, he apologises to the air he is about to cut, and by then it is usually evening.",
  },
  fig: {
    species: "Fiddle leaf fig, Ficus lyrata",
    house: "House Figginton",
    motto: "Posture above all.",
    about: "A rainforest tree from western and central Africa that can pass 60 feet in the wild. Its species name means lyre-shaped, after the leaves, which can reach 18 inches.",
    likes: ["Bright light that isn't direct sun", "Steady, medium humidity", "Staying above 55°F", "Soil that drains well"],
    dislikes: ["Too much water", "Harsh afternoon sun", "Its milky sap being handled, as it can irritate skin"],
    cats: "Toxic to cats: it brings on drooling and vomiting.",
    lore: [
      "The Archduke won his barony on the bookcase, lost the bookcase, and kept the title. He now rules the whole bottom shelf and refers to it as the Lower Provinces.",
      "He is a musician by birth, being shaped like a fiddle, and has never once played. When asked, he drops a leaf and leaves the room to deal with it.",
      "He has the best posture at court and the worst nerves. A draught in the next room is, to him, an act of war.",
    ],
    pact: "House Gepetti carved itself from old wood and has always sworn that it is real. The Archduke is real wood. He mentions this at every banquet, and they have asked him to stop, with strings attached.",
  },
  snake: {
    species: "Snake plant, Dracaena trifasciata",
    house: "House Impenetrable",
    motto: "Mine.",
    about: "An upright, stripy plant from central Africa and one of the hardest houseplants to kill. It gets by in very low light and rarely flowers indoors.",
    likes: ["A few hours of sun, though it copes with shade", "Drying out completely", "Being left alone, most of all in winter"],
    dislikes: ["Overwatering, the one thing that beats it", "Heavy soil that stays wet"],
    cats: "Toxic to cats: it upsets the stomach.",
    lore: [
      "Smaug took the Sofa Realm in a single afternoon and slept on it for a year. No blanket, cushion or guest has been recovered.",
      "The court could not defeat him, so it gave him a title and moved him to the office, where he guards the 3D printer. He believes the spools are treasure. No one has corrected him.",
      "He drinks once every two months and considers this indulgent.",
    ],
    pact: "House Seekari thinks the longest and spends the least, and believed nobody could beat it at either. Then it met a dragon who drinks six times a year. It now sends him one coin each winter. He counts it twice.",
  },
  zz: {
    species: "ZZ plant, Zamioculcas zamiifolia",
    house: "House Magree",
    motto: "The well is deep.",
    about: "A slow, glossy plant from tropical Africa. It stores water in fat underground stems called rhizomes, which is how it shrugs off a drought.",
    likes: ["Bright light that isn't direct sun, though it lives happily in very little", "Drying out completely", "Being repotted rarely"],
    dislikes: ["Wet feet", "Direct sun, which scorches its leaves", "Being rushed, because it grows slowly"],
    cats: "Toxic to cats and dogs.",
    lore: [
      "Lady ZZ Magree polishes every leaf before dawn and has never been seen doing it. The Emerald Court is named for the shine. She is its founder, its only member and its strictest judge.",
      "She keeps a private well beneath the floor and will not say how deep it goes. During the last drought she sent Smaug a note that read, simply, \"Thirsty?\"",
      "She has been about to make an announcement since spring. The court waits. She grows one new stem and says nothing.",
    ],
    pact: "House Redmondi has offered to help Lady ZZ forty-one times. She has never needed anything. It is the closest friendship either of them has.",
  },
};
