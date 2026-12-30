/*
 * How each dish is cooked, one action to a line, so the picture can show that action.
 *   "# Section"                         a heading for the lines under it
 *   "action:Item,Item|What to do|Timer name minutes|What to look for"
 * action is one of the scenes in acts3d.js. "!" after it starts with an empty pan, pot or bowl.
 * Items are ingredient names for the scene when the sentence doesn't name them.
 * {Garlic} prints tonight's amount and stand-in, {Garlic~} just the name, {P} and {C} are the protein and the rice, pasta or bread.
 * <it> becomes "it" or "them". [C*1.25] is an amount worked out from the rice.
 * "*" in front marks a line that only fits the original protein. Swap the protein and COOK takes over.
 * "@C" is where the rice, pasta or bread gets cooked, whichever is being used tonight.
 * Keep every line to one action, and write no semicolons (Nikita, 2026-12-23).
 */
const t = (s) => s.trim().split("\n").map((x) => x.trim()).filter(Boolean);

export const CARB = {
  rice: t(`
    # Rice
    rinse!|Rinse {C} until the water runs clear.
    water!:C|Add [C*1.25] of water and a pinch of salt.
    boil|Bring it to a boil.
    lid|Put the lid on and turn the heat to low.|Rice 15|It goes quiet when the water is gone.`),
  brown: t(`
    # Rice
    rinse!|Rinse {C}.
    water!:C|Add [C*2] of water and a pinch of salt.
    boil|Bring it to a boil.
    lid|Put the lid on and turn the heat to low.|Brown rice 40|Tender, with a little chew.`),
  pasta: t(`
    # Pasta
    water!|Fill a big pot with water.
    boil|Bring it to a boil and salt it well.
    potadd:C|Drop in {C}.|Pasta 9|Taste it a minute early.
    drain|Drain it, but keep a cup of the water.`),
  noodles: t(`
    # Noodles
    boil!|Bring a pot of water to a boil.
    potadd:C|Drop in {C}.|Noodles 4
    drain|Drain and rinse under cold water.||They should bounce, not break.`),
  flat: t(`
    # Bread
    warm!|Warm {C} in a dry pan, 30 seconds a side.`),
  fries: t(`
    # Fries
    bake!:C|Spread {C} on a tray at 425°F.|Fries 22|Gold, crisp at the tips.`),
  potato: t(`
    # Potatoes
    cube:C|Cut {C} into big chunks.
    bake!:C|Roast with oil and salt at 425°F.|Potatoes 35|Brown edges, soft in the middle.`),
  bun: t(`
    # Bread
    warm!:C|Toast {C} in a dry pan, cut side down.|Bread 1.5`),
  couscous: t(`
    # Couscous
    boil!|Boil [C*1.25] of water with a pinch of salt.
    potadd:C|Stir in {C}, lid on, heat off.|Couscous 5|Fluff it with a fork.`),
  udon: t(`
    # Noodles
    boil!|Bring a pot of water to a boil.
    potadd:C|Loosen {C} in it.|Udon 2
    drain|Drain it.`),
  eggnoodle: t(`
    # Noodles
    boil!|Bring a pot of salted water to a boil.
    potadd:C|Drop in {C}.|Noodles 7
    drain|Drain it, but keep a splash of the water.`),
  ricenoodle: t(`
    # Noodles
    boil!|Boil a pot of water, then turn off the heat.
    potadd:C|Soak {C} in it.|Noodles 8|Bendy, still firm in the middle.
    drain|Drain and rinse under cold water.`),
  leaf: t(`
    # Greens
    slice|Slice {C} into ribbons.||Dry leaves, or the bowl goes watery.`),
};
export const COOK = {
  beef: t(`
    # Beef
    heat!|Get a dry pan very hot.
    sear|Press {P} in flat and leave it alone.|Beef 3|You want a dark crust underneath.
    crumble|Break it up and keep going.|Beef 5|No pink left, crisp edges.`),
  steak: t(`
    # Steak
    pat|Pat {P} dry.
    season:Salt|Salt both sides.
    heat!:Olive oil|Get an oiled pan smoking hot.
    sear|Lay <it> in and leave <it> alone.|First side 3.5
    flip|Turn <it> over.|Second side 3.5|130°F in the middle is medium-rare.
    rest|Rest <it> on the board.|Rest 5
    slice:P|Slice <it> thin, across the grain.`),
  chicken: t(`
    # Chicken
    pat|Pat {P} dry.
    season:Salt|Salt both sides.
    heat!:Olive oil|Heat an oiled pan over medium-high.
    sear|Lay <it> in.|First side 6
    flip|Turn <it> over.|Second side 6|165°F in the thickest part.
    rest|Rest <it> on the board.|Rest 5
    slice:P|Slice <it>.`),
  shrimp: t(`
    # Shrimp
    pat|Pat {P} dry.
    heat!:Olive oil|Get an oiled pan hot.
    sear|Lay <it> in, one layer.|First side 2
    flip|Turn <it> over.|Second side 2|Pull them when they curl into a C.`),
};
const MARK = "@P";
export const METHOD = {
  "gochujang-beef": t(`
    @C
    # Sauce
    mince|Mince {Garlic}.
    add!|Spoon {Gochujang} into a small bowl.||Taste it now. This is where the heat is set.
    add|Pour in {Soy sauce}.
    stir:Garlic|Stir in the {Garlic~}.
    # Egg
    lower!|Lower {Eggs} into boiling water.|Eggs 6.5|Six and a half minutes keeps the yolk soft.
    ice!:Eggs|Move <Eggs> into ice water.
    peel:Eggs|Peel <Eggs>.
    halve:Eggs|Cut <Eggs> in half.
    @P
    # Beef
    panadd:Gochujang,Soy sauce,Garlic|Turn the heat to medium and pour in the sauce.
    panstir|Toss for a minute.|Glaze 1|Glossy, and sticking to everything.
    @B`),
  "teriyaki-chicken": t(`
    @C
    @P
    # Glaze
    panadd!:Teriyaki sauce|Pour {Teriyaki sauce} into the hot pan.
    panadd:P|Put the {P~} back in.
    panstir|Turn <it> in the glaze.|Glaze 2|It should coat a spoon.
    @B`),
  "chicken-rice-prep": t(`
    @C
    @P
    season:Soy sauce|Splash on {Soy sauce} while <it's> hot.
    @B`),
  "garlic-beef-rice": t(`
    @C
    # Garlic
    mince|Mince {Garlic}.
    @P
    panadd:Garlic|Add the {Garlic~}.|Garlic 0.5|Off the heat once it smells sweet.
    panadd|Pour in {Soy sauce}.
    panstir|Toss it all together.
    @B`),
  "steak-burrito-bowl": t(`
    @C
    # Beans
    panadd!|Tip {Black beans} into a small pan.
    panadd|Add {Cumin}.
    panstir|Stir until they're warm.|Beans 4
    @P
    # Lime
    add!:Lime,C|Squeeze {Lime} over the {C~}.
    @B`),
  "thai-basil-beef": t(`
    @C
    # Get ready
    mince|Mince {Garlic}.
    slice|Slice {Thai chilies}.||The pan moves fast, so have it all out.
    add!|Pour {Fish sauce} into a small bowl.
    add|Pour in {Oyster sauce}.
    # Egg
    fryegg!|Fry {Eggs} in plenty of hot oil.|Eggs 2|Spoon the oil over the whites until the edges go lacy.
    @P
    panadd:Garlic,Thai chilies|Add the {Garlic~} and {Thai chilies~}.|Garlic 0.5
    panadd:Oyster sauce,Fish sauce|Pour in the sauces.
    panadd:Thai basil|Take it off the heat and drop in {Thai basil}.||It only needs to wilt.
    @B`),
  "bulgogi-steak": t(`
    # Marinade
    *slice:P/raw|Slice {P} as thin as you can.||Ten minutes in the freezer makes this easy.
    grate|Grate {Asian pear}.
    mince|Mince {Garlic}.
    add!|Pour {Soy sauce} into a bowl.
    stir:Asian pear,Garlic|Stir in the {Asian pear~} and {Garlic~}.
    *add:P/raw|Add the steak and turn it over in there.|Marinade 15
    @C
    # Steak
    *heat!:Sesame oil|Heat {Sesame oil} in a very hot pan.
    *panadd:P/raw|Add half the steak, one layer.|Steak 2|Crowd the pan and it steams.
    *panstir:P|Toss until the edges char.
    @P
    # Serve
    slice|Slice {Green onions}.
    plate|Rice first, then the {P~}, {Kimchi} and {Green onions~}.`),
  "shawarma-chicken": t(`
    # Chicken
    *add!:Shawarma spice|Put {Shawarma spice} in a bowl.
    *add|Pour in {Olive oil}.
    *add|Squeeze in {Lemon}.
    *add:P/raw|Add {P} and rub it all over.
    *bake!:P|Roast at 425°F.|Chicken 20|165°F in the thickest part.
    *rest|Rest <it> on the board.|Rest 5
    *slice:P|Slice <it> thin.
    @P
    # Garlic sauce
    mince|Mince {Garlic}.
    add!|Spoon {Greek yogurt} into a bowl.
    stir:Garlic|Stir in the {Garlic~} and a pinch of salt.
    # Serve
    slice|Slice {Cucumber}.
    slice|Slice {Tomatoes}.
    @C
    plate|Pile it all on the {C~}.
    plate|Dust with {Sumac}.`),
  "souvlaki-chicken": t(`
    # Chicken
    *cube:P|Cut {P} into cubes.
    mince|Mince {Garlic}.
    *add!|Squeeze {Lemon} into a bowl.
    *add|Pour in {Olive oil}.
    *add|Add {Dried oregano}.
    *add:P/raw|Add the chicken and {Garlic~}.|Marinade 15
    *skewer|Thread it onto skewers.
    *bake!:P/skewers|Broil, turning once.|Skewers 11|165°F in the middle of a cube.
    @P
    # Serve
    slice|Slice {Cucumber}.
    slice|Slice {Tomatoes}.
    @C
    plate|Add {Tzatziki} and eat it off the skewer.`),
  "beef-kofta": t(`
    # Kofta
    *grate|Grate {Onion}.
    *mince|Chop {Parsley}.
    *add!:P/raw|Put {P} in a bowl.
    *add:Onion,Parsley|Add the {Onion~} and {Parsley~}.
    *add|Add {Cumin} and a teaspoon of salt.
    *stir|Mix it with your hand until it's sticky.
    *skewer|Press it onto skewers.
    *bake!:P/skewers|Broil, turning once.|Kofta 8|160°F, dark at the edges.
    @P
    # Garlic yogurt
    mince|Mince {Garlic}.
    add!|Spoon {Greek yogurt} into a bowl.
    stir:Garlic|Stir in the {Garlic~} and a pinch of salt.
    # Serve
    slice|Slice {Cucumber}.
    slice|Slice {Tomatoes}.
    @C
    plate|Yogurt down first, then everything on top.`),
  "rigatoni-vodka": t(`
    @C
    # Sauce
    mince|Mince {Garlic}.
    *sear!|Press {P} into a hot pan.|Sausage 4
    *crumble|Break it up until it's brown all over.|Sausage 4|Then lift it out and leave the fat.
    @P
    panadd!|Add {Tomato paste} to the pan.
    panstir:Garlic|Stir in the {Garlic~} and fry it dark red.|Paste 2
    panadd|Pour in {Vodka}.|Vodka 1|Off the flame while you pour.
    panadd|Pour in {Heavy cream}.
    # Toss
    panadd:C|Add the {C~} and a splash of its water.
    panadd:P|Put the {P~} back in.
    grate|Grate {Parmesan}.
    panstir:Parmesan|Toss until every piece shines.
    plate|Straight into a warm bowl.`),
  bolognese: t(`
    # Sauce
    mince|Chop {Onion}.
    mince|Mince {Garlic}.
    *sear!|Press {P} into a hot pan.|Beef 3
    *crumble|Break it up until it's brown.|Beef 5
    @P
    panadd:Onion|Add the {Onion~}.|Onion 4
    panadd:Garlic|Add the {Garlic~}.|Garlic 1
    panadd|Pour in {Crushed tomatoes}.
    simmer|Turn it down and simmer.|Sauce 20|Thick enough to leave a trail.
    @C
    # Toss
    panadd:C|Toss the {C~} with the sauce.
    grate|Grate {Parmesan} over the top.
    plate|Twist it into a bowl.`),
  "chicken-parm": t(`
    # Coat
    *pound|Pound {P} until it's half an inch thick.
    add!|Crack {Eggs} into a bowl.
    stir/whisk|Beat it with a pinch of salt.
    *coat:Eggs|Dip the chicken in the egg.
    *coat:Panko|Press it into {Panko}.
    # Fry
    *heat!:Olive oil|Heat half an inch of oil.
    *fry|Lay the chicken in.|First side 3
    *fry/cooked|Turn it over.|Second side 3|Deep gold on both sides.
    @P
    # Broil
    bake!:P/cheese|Spoon half the {Marinara~} over the {P~}.||The other half is for the pasta.
    bake!:P/cheese|Lay {Mozzarella} on top and broil.|Broil 3|Bubbling, with brown spots.
    @C
    # Serve
    panadd!:Marinara|Warm the rest of the marinara.
    panadd:C|Toss the {C~} in it.
    plate|Chicken on top, then {Parmesan}.`),
  "carne-asada": t(`
    # Marinade
    mince|Mince {Garlic}.
    add!|Squeeze {Lime} into a bowl.
    *add:P/raw|Add {P}, {Garlic~} and a teaspoon of salt.|Marinade 15
    # Steak
    *heat!:Olive oil|Get a pan smoking hot.
    *sear|Lay the steak in flat.|First side 3
    *flip|Turn it over.|Second side 3|130°F in the middle is medium-rare.
    *rest|Rest it on the board.|Rest 5
    *slice:P|Slice it thin, across the grain.
    @P
    # Guac
    mash:Avocado|Mash {Avocado} with salt and a little lime.
    # Tacos
    mince|Chop {Cilantro}.
    @C
    plate|Fill the {C~}, then {Pico de gallo} and {Cilantro~}.
    plate|Guac and {Tortilla chips} on the side.`),
  "chicken-tinga": t(`
    # Tinga
    mince|Chop {Onion}.
    panadd!:Onion|Soften the {Onion~} in a little oil.|Onion 4
    panadd|Pour in {Crushed tomatoes}.
    panadd|Add {Chipotles in adobo}.
    *simmer:P|Lay in {P}, lid on.|Chicken 18|165°F, and it pulls apart easily.
    *shred|Pull the chicken apart with two forks.
    *panstir:P|Stir it back through the sauce.
    @P
    # Tacos
    slice|Shred {Cabbage}.
    mince|Chop {Cilantro}.
    @C
    plate|Fill the {C~}, then {Cabbage~} and {Cilantro~}.
    plate|Squeeze {Lime} over the top.`),
  "chicken-katsu": t(`
    @C
    # Coat
    *pound|Pound {P} until it's half an inch thick.
    *coat|Dust it with {Flour}.
    *coat|Dip it in {Eggs}, beaten.
    *coat|Press it into {Panko}.
    # Fry
    *heat!:Olive oil|Heat half an inch of oil to 350°F.
    *fry|Lay it in.|First side 3
    *fry/cooked|Turn it over.|Second side 3|Deep gold on both sides.
    *rest/breaded|Rest it on the board.|Rest 3
    *slice:P|Slice it into strips.
    @P
    # Serve
    slice|Shred {Cabbage}.
    plate|Rice, {P~}, {Cabbage~}.
    plate|Pour {Tonkatsu sauce} over the {P~}.`),
  karaage: t(`
    # Marinade
    *cube:P|Cut {P} into bite-size pieces.
    grate|Grate {Ginger}.
    mince|Mince {Garlic}.
    add!|Pour {Soy sauce} into a bowl.
    *add:P/raw,Ginger,Garlic|Add the chicken with the {Ginger~} and {Garlic~}.|Marinade 15
    @C
    # Fry
    *coat|Roll the pieces in {Potato starch}.
    *heat!:Olive oil|Heat an inch of oil to 340°F.
    *fry/bits|Fry until pale gold.|First fry 3
    *fry/bits|Fry again, hotter.|Second fry 1|The second fry is what makes it crunch.
    @P
    # Serve
    slice|Shred {Cabbage}.
    plate|Rice, {P~}, {Cabbage~} and {Lemon}.`),
  "hamburg-steak": t(`
    @C
    # Patties
    *grate|Grate {Onion}.
    *add!:P/raw|Put {P} in a bowl.
    *add:Onion|Add the {Onion~}.
    *add|Add {Panko}.
    *add|Crack in {Eggs}.
    *stir|Mix until it holds together.
    *shape|Shape it into patties.
    # Cook
    *heat!:Olive oil|Heat an oiled pan over medium.
    *sear/patty|Lay the patties in.|First side 3
    *flip/patty|Turn them over.|Second side 5|160°F, juices run clear.
    @P
    # Sauce
    panadd!|Squeeze {Ketchup} into the same pan.
    panadd|Pour in {Worcestershire}.
    panstir|Stir until it bubbles.|Sauce 1
    # Serve
    slice|Slice {Romaine hearts}.
    plate|Over the {C~}, with the sauce on top.`),
  "surf-turf": t(`
    # Steak
    *pat|Pat {P} dry.
    *season:Salt|Salt both sides.|Salting 20|Longer is better.
    mince|Mince {Garlic}.
    *heat!:Olive oil|Get an oiled pan smoking hot.
    *sear|Lay the steak in.|First side 4
    *flip|Turn it over.|Second side 3
    *panadd|Drop in {Butter} and the {Garlic~}.
    *baste|Spoon the butter over the steak.|Baste 1|130°F in the middle is medium-rare.
    *rest|Rest it on the board.|Rest 8
    @P
    # Lobster
    glaze!:Lobster tail|Split {Lobster tail} and brush on garlic butter.
    bake!:Lobster tail/lobster|Broil until the meat is white.|Lobster 7|140°F, firm and no longer clear.
    # Serve
    *slice:P|Slice the steak.
    slice|Slice {Romaine hearts}.
    plate|Steak, lobster, greens and {Lemon}.`),
  "strip-shrimp": t(`
    # Steak
    *pat|Pat {P} dry.
    *season:Salt|Salt both sides.
    *heat!:Olive oil|Get an oiled pan smoking hot.
    *sear|Lay the steak in.|First side 4
    *flip|Turn it over.|Second side 3|130°F in the middle is medium-rare.
    *rest|Rest it on the board.|Rest 5
    @P
    # Shrimp
    mince|Mince {Garlic}.
    panadd!|Melt {Butter} in the same pan.
    panadd:Garlic|Add the {Garlic~}.|Garlic 0.5
    sear:Shrimp|Lay in {Shrimp}.|First side 1
    flip:Shrimp|Turn them over.|Second side 1|Pull them when they curl into a C.
    # Serve
    *slice:P|Slice the steak.
    slice|Slice {Romaine hearts}.
    plate|Squeeze {Lemon} over everything.`),
  "lobster-mac": t(`
    @C
    # Lobster
    *boil!:P|Poach {P} in barely simmering water.|Lobster 4|White and just firm.
    *cube:P|Chop it into big pieces.
    @P
    # Cheese sauce
    panadd!|Melt {Butter} in a pan.
    panadd|Pour in {Milk}.|Milk 2
    panadd|Take it off the heat and add {Shredded cheese}.
    panstir/whisk|Stir until it's smooth.
    # Bake
    panadd:C|Fold in the {C~}.
    panadd:P|Fold in the {P~}.
    panadd|Scatter {Panko} on top.
    bake!:C,Milk,Panko/dish|Broil until it browns.|Broil 3|Golden, bubbling at the edge.
    plate|Let it sit two minutes, then dig in.`),
  "shrimp-scampi": t(`
    @C
    # Shrimp
    mince|Mince {Garlic}.
    panadd!|Melt {Butter} over medium heat.
    panadd:Garlic|Add the {Garlic~}.|Garlic 1|Pale, never brown.
    *sear|Lay in {P}.|First side 2
    *flip|Turn them over.|Second side 1|Pull them when they curl into a C.
    @P
    # Toss
    panadd|Squeeze in {Lemon}.
    panadd|Add {Chili flakes}.
    panadd:C|Add the {C~} and a splash of its water.
    panstir|Toss until it's glossy.|Toss 1
    plate|Finish with {Parmesan}.`),
  "cajun-alfredo": t(`
    @C
    # Shrimp
    *season:Cajun seasoning|Toss {P} in {Cajun seasoning}.
    *heat!:Olive oil|Get an oiled pan very hot.
    *sear|Lay <it> in, one layer.|First side 2
    *flip|Turn <it> over.|Second side 1|Take them out as soon as they curl.
    @P
    # Sauce
    mince|Mince {Garlic}.
    panadd!|Melt {Butter} in the same pan.
    panadd:Garlic|Add the {Garlic~}.|Garlic 0.5
    panadd|Pour in {Heavy cream}.|Cream 3|It should coat a spoon.
    grate|Grate {Parmesan}.
    panstir:Parmesan|Stir it in off the heat.
    # Toss
    panadd:C|Add the {C~}.
    panstir|Toss until it's coated.
    plate|{P~} on top.`),
  "shrimp-arrabbiata": t(`
    # Sauce
    mince|Mince {Garlic}.
    heat!:Olive oil|Heat a good pour of oil over medium.
    panadd:Garlic|Add the {Garlic~}.|Garlic 1
    panadd|Add {Chili flakes}.
    panadd|Pour in {Crushed tomatoes}.
    simmer|Let it simmer.|Sauce 10
    @C
    # Shrimp
    *simmer:P|Drop {P} into the sauce.|Shrimp 3|Pull it when they curl into a C.
    @P
    # Toss
    mince|Chop {Parsley}.
    panadd:C|Add the {C~}.
    panstir:Parsley|Toss with the {Parsley~}.
    plate|Straight into a warm bowl.`),
  picanha: t(`
    @C
    # Picanha
    *score|Score the fat cap of {P}.
    *season:Salt|Salt it well all over.
    *sear!|Lay it fat side down in a cold pan, then turn on the heat.|Fat side 7|Pour off the fat as it melts.
    *flip|Turn it over.|Second side 3
    *bake!:P|Roast at 400°F.|Roast 10|125°F in the middle.
    *rest|Rest it on the board.|Rest 8
    @P
    # Chimichurri
    mince|Chop {Parsley}.
    mince|Mince {Garlic}.
    add!|Pour {Olive oil} into a bowl.
    add|Pour in {Red wine vinegar}.
    add|Add {Chili flakes}.
    stir:Parsley,Garlic|Stir in the {Parsley~} and {Garlic~}.
    # Serve
    *slice:P|Slice across the grain.
    slice|Slice {Romaine hearts}.
    plate|Over the {C~}, chimichurri on top.`),
  "lamb-gyro": t(`
    # Lamb
    *mince|Mince {Garlic}.
    *add!:P/raw|Put {P} in a bowl.
    *add|Add {Dried oregano} and a teaspoon of salt.
    *stir:Garlic|Mix in the {Garlic~} until it's sticky.
    *shape|Press it into a flat loaf.
    *bake!:P|Bake at 375°F.|Lamb 25|165°F in the middle.
    *slice:P|Slice it thin.
    *sear!/patty|Crisp the slices in a hot pan.|Crisp 2
    @P
    # Serve
    slice|Slice {Red onion}.
    slice|Slice {Cucumber}.
    slice|Slice {Tomatoes}.
    @C
    plate|Spread {Tzatziki} on the {C~}, then fill <C>.`),
  "grilled-chicken-salad": t(`
    # Chicken
    *pound|Pound {P} until it's even.
    *season|Season with {Salt} and {Black pepper}.
    *heat!|Heat {Olive oil} in a pan.
    *sear|Lay the chicken in.|First side 6
    *flip|Turn it over.|Second side 6|165°F in the thickest part.
    *rest|Rest it on the board.|Rest 5
    *slice:P|Slice it.
    @P
    # Salad
    slice|Slice {Romaine hearts}.
    plate|{P~} on top. No dressing.`),
  "steak-snow-pea-salad": t(`
    # Steak
    *pat|Pat {P} dry.
    *season|Season hard with {Salt} and {Black pepper}.
    *heat!|Get {Olive oil} smoking hot in a pan.
    *sear|Lay the steak in.|First side 3.5
    *flip|Turn it over.|Second side 3.5|130°F in the middle is medium-rare.
    *rest|Rest it on the board.|Rest 5
    *slice:P|Slice it thin, across the grain.
    @P
    # Salad
    slice|Slice {Romaine hearts}.
    plate|{Snow peas} and romaine, raw.
    plate|{P~} on top, with a pinch of flaky salt.`),
  "rotisserie-chicken-box": t(`
    # Box it
    shred:Rotisserie chicken|Pull the meat off {Rotisserie chicken}.
    plate|Pack it with {Snow peas}, raw.`),
  "chicken-quesadilla": t(`
    # Chicken
    *season|Season {P} with {Salt}.
    *heat!|Heat {Olive oil} in a pan.
    *sear|Lay the chicken in.|First side 6
    *flip|Turn it over.|Second side 6|165°F in the thickest part.
    *rest|Rest it on the board.|Rest 5
    *cube:P/cooked|Chop it small.
    @P
    # Quesadilla
    warm!|Lay {C} in a dry pan, one at a time.
    fold:Shredded cheese,P|Cover half with {Shredded cheese} and {P~}. Fold it over.
    warm|Turn it once.|Each side 2.5|Crisp outside, melted inside.
    plate|Cut into wedges.`),
  "steak-and-eggs": t(`
    # Steak
    *pat|Pat {P} dry.
    *season|Season with {Salt} and {Black pepper}.
    *heat!|Get {Olive oil} smoking hot in a pan.
    *sear|Lay the steak in.|First side 3.5
    *flip|Turn it over.|Second side 3.5|130°F in the middle is medium-rare.
    *rest|Rest it on the board.|Rest 5
    @P
    # Eggs
    fryegg!|Fry {Eggs} in the same pan.|Eggs 2|Spoon the fat over the whites.
    # Serve
    *slice:P|Slice the steak.
    plate|Steak and eggs, together.`),
};
