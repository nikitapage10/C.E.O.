import type { PlantId } from "../../../api/_haven/plantShape.ts";

/**
 * The royal court of vines and nobles (#1352): each plant's own page. Nikita named them (api/_haven/plantShape.ts has
 * the names); `about`, `likes` and `dislikes` are true of the species (NC State Extension's plant pages), and `lore` is
 * made up for fun, so keep the two apart. The houses are the plants' own (`seat`): grown, not made, and no
 * part of the Syntherion's Great Houses (Nikita, 2026-12-23). Every one of the five is toxic to cats.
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
  seat: string;
}

/** How the court keeps itself, told on the plants page. */
export const COURT_STORY = [
  "The court of vines and nobles was not founded. It came up. One morning there was a leaf where there had been no leaf, and by evening it had a title.",
  "Five houses hold it now, and each grew its own arms from seed. They count time in new leaves and settle quarrels by leaning. A vote takes about a season, and the light by the window is the only treasury.",
  "They have one law, older than any of them: everything that is fed must grow, and everything that grows must one day make room.",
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
    seat: "House Marble holds the Hanging Terrace, and holds it by hanging. It has no walls and no gate, only vines, and has never lost a siege, because besiegers tend to be given a flower and stay.",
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
      "Sir Phil was knighted for simply being fine. Every other house has buried someone, lost a war or come down with something. He has been well the entire time, and the court decided this must be courage.",
      "He has sworn to guard Lady Pothos across the cabinet, so he goes up the post, along the top by the light and down the far side, and is a little closer to her every week. He calls this patrolling.",
      "Each new leaf arrives in a tiny scabbard. He draws it slowly, so that everyone has time to look.",
    ],
    seat: "House O'Dendron keeps the High Shelf. Every knight of the house takes the same oath, to climb whatever is there, and is given a golden stripe on the first leaf that does it.",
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
      "Then came the Long Dark, a war he fought alone under one small lamp. He lost leaf after leaf, and what could not be saved was cut away. He wears the stubs and the claw marks turned to the front, so nobody has to ask.",
      "He is mending now, with new leaves at the top and a medal on his pot that he awarded himself. He still has the best posture at court and the worst nerves. A draught in the next room is, to him, an act of war.",
    ],
    seat: "House Figginton descends from trees sixty feet tall and has never forgiven the ceiling. Its seat is the Lower Provinces. Its anthem is a fiddle piece of great beauty that nobody has heard.",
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
      "In his youth the Grey Bloom crept over his soil, the first of the court to be touched. It never reached a single blade. He has been getting taller ever since, purely to make the point, and his pot has begun to look nervous.",
    ],
    seat: "House Impenetrable has a seat, a hoard and one member. Others have applied. It grows in the dark, blade by blade, and keeps every coin it is owed for being left alone.",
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
      "She was sent to live beside a dragon and a machine that hums all night. Any other lady would have written home. She thrived, which the dragon has taken personally.",
    ],
    seat: "House Magree is built downward. What shows above the soil is only the porch. The halls, the cellars and the well are all below, and Lady ZZ alone knows how many there are.",
  },
};
