/* The second half of the book: fifty dishes Nikita asked for on 2026-12-30, in the same shape as recipes.js and method.js.
   His own catalog is private and never held these, so the server adds them to it (api/_haven/cookbook.ts). Macros are worked
   out from the amounts, for one. */
const t = (s) => s.trim().split("\n").map((x) => x.trim()).filter(Boolean);

export const MORE = [
  {"id":"smash-burger","name":"Smash burgers","from":"American","min":20,"say":"Thin crisp-edged patties, American cheese, pickles, burger sauce, toasted buns.","p":85,"c":61,"f":81,"k":1310,"heat":0,"ing":[["Ground beef",0.75,"lb","protein"],["Burger buns",2,"each","carb"],["American cheese",2,"slice","more"],["Dill pickles",0.25,"jar","side"],["Mayonnaise",1,"tbsp","more"],["Ketchup",1,"tbsp","more"]]},
  {"id":"philly-cheesesteak","name":"Philly cheesesteak","from":"American","min":20,"say":"Shaved ribeye and melted provolone on a toasted roll. No peppers, no onions.","p":90,"c":60,"f":92,"k":1430,"heat":0,"ing":[["Ribeye",0.75,"lb","protein"],["Hoagie roll",1,"each","carb"],["Provolone",2,"oz","more"],["Butter",1,"tbsp","more"],["Salt",1,"tsp","more"],["Black pepper",0.5,"tsp","more"]]},
  {"id":"kalbi","name":"Kalbi short ribs","from":"Korean","min":35,"say":"Thin-cut short ribs charred in sweet soy, rice, kimchi.","p":76,"c":97,"f":78,"k":1390,"heat":0,"ing":[["Beef short ribs",1.25,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Kimchi",0.25,"jar","side"],["Soy sauce",3,"tbsp","more"],["Brown sugar",1,"tbsp","more"],["Garlic",3,"clove","more"],["Sesame oil",1,"tsp","more"],["Green onions",0.25,"bunch","more"]]},
  {"id":"steak-au-poivre","name":"Steak au poivre","from":"French","min":45,"say":"Pepper-crusted strip steak in a quick cream sauce, roast potatoes.","p":80,"c":56,"f":82,"k":1280,"heat":1,"ing":[["Strip steak",0.75,"lb","protein"],["Potatoes",0.6,"lb","carb"],["Black pepper",1,"tbsp","more"],["Beef broth",0.25,"cup","more"],["Heavy cream",0.25,"cup","more"],["Butter",1,"tbsp","more"],["Shallot",1,"each","more"]]},
  {"id":"beef-stroganoff","name":"Beef stroganoff","from":"Russian","min":30,"say":"Seared sirloin strips in sour cream sauce over egg noodles. No mushrooms.","p":97,"c":90,"f":59,"k":1280,"heat":0,"ing":[["Sirloin",0.75,"lb","protein"],["Egg noodles",4,"oz","carb"],["Onion",0.5,"each","more"],["Butter",1,"tbsp","more"],["Beef broth",0.5,"cup","more"],["Dijon mustard",1,"tsp","more"],["Sour cream",0.25,"cup","more"]]},
  {"id":"mongolian-beef","name":"Mongolian beef","from":"Chinese","min":25,"say":"Crisp sirloin in sticky soy, ginger and brown sugar, rice.","p":90,"c":125,"f":33,"k":1160,"heat":0,"ing":[["Sirloin",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Snow peas",3,"oz","side"],["Cornstarch",2,"tbsp","more"],["Soy sauce",2,"tbsp","more"],["Brown sugar",2,"tbsp","more"],["Ginger",1,"tbsp","more"],["Garlic",3,"clove","more"],["Green onions",0.5,"bunch","more"]]},
  {"id":"bibimbap","name":"Beef bibimbap","from":"Korean","min":30,"say":"Soy-garlic beef, raw cucumber, kimchi, fried egg and gochujang over rice.","p":85,"c":96,"f":61,"k":1270,"heat":1,"ing":[["Ground beef",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Cucumber",0.5,"each","side"],["Kimchi",0.25,"jar","side"],["Gochujang",1,"tbsp","more"],["Soy sauce",1,"tbsp","more"],["Sesame oil",1,"tsp","more"],["Garlic",2,"clove","more"],["Eggs",1,"each","more"]]},
  {"id":"beef-birria","name":"Beef birria tacos","from":"Mexican","min":180,"say":"Chuck braised with chiles until it falls apart, crisped in tortillas with cheese. A weekend one.","p":120,"c":88,"f":90,"k":1640,"heat":1,"ing":[["Chuck roast",1,"lb","protein"],["Corn tortillas",4,"each","carb"],["Dried guajillo chiles",3,"each","more"],["Crushed tomatoes",0.5,"can","more"],["Beef broth",2,"cup","more"],["Garlic",3,"clove","more"],["Cumin",1,"tsp","more"],["Shredded cheese",2,"oz","more"],["Cilantro",0.25,"bunch","more"],["Lime",0.5,"each","more"]]},
  {"id":"picadillo","name":"Cuban picadillo","from":"Cuban","min":30,"say":"Ground beef in tomato, cumin and olives over rice.","p":93,"c":140,"f":58,"k":1450,"heat":0,"ing":[["Ground beef",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Black beans",0.5,"can","side"],["Onion",0.5,"each","more"],["Garlic",3,"clove","more"],["Crushed tomatoes",0.5,"can","more"],["Cumin",1,"tsp","more"],["Green olives",0.25,"jar","more"]]},
  {"id":"lomo-saltado","name":"Lomo saltado","from":"Peruvian","min":30,"say":"Seared sirloin in soy and vinegar over fries, with raw red onion and tomato.","p":87,"c":64,"f":47,"k":1030,"heat":1,"ing":[["Sirloin",0.75,"lb","protein"],["Fries",0.4,"bag","carb"],["Tomatoes",1,"each","side"],["Red onion",0.5,"each","more"],["Soy sauce",2,"tbsp","more"],["Red wine vinegar",1,"tbsp","more"],["Garlic",2,"clove","more"],["Cumin",0.5,"tsp","more"],["Cilantro",0.25,"bunch","more"]]},
  {"id":"milanesa","name":"Milanesa napolitana","from":"Argentinian","min":35,"say":"Crisp beef cutlet under ham, red sauce and mozzarella, with fries.","p":113,"c":74,"f":77,"k":1440,"heat":0,"ing":[["Sirloin",0.75,"lb","protein"],["Fries",0.4,"bag","carb"],["Eggs",1,"each","more"],["Panko",0.5,"cup","more"],["Marinara",0.25,"jar","more"],["Ham",2,"slice","more"],["Mozzarella",2,"oz","more"]]},
  {"id":"arayes","name":"Arayes","from":"Lebanese","min":25,"say":"Pita stuffed with spiced beef and griddled until it crackles, garlic yogurt.","p":87,"c":75,"f":63,"k":1220,"heat":1,"ing":[["Ground beef",0.75,"lb","protein"],["Pita",2,"each","carb"],["Cucumber",0.5,"each","side"],["Parsley",0.25,"bunch","more"],["Cumin",1,"tsp","more"],["Paprika",1,"tsp","more"],["Greek yogurt",0.25,"cup","more"],["Garlic",2,"clove","more"],["Lemon",0.5,"each","more"]]},
  {"id":"gyudon","name":"Gyudon","from":"Japanese","min":20,"say":"Thin beef simmered in soy and mirin over rice, soft egg.","p":96,"c":106,"f":29,"k":1070,"heat":0,"ing":[["Sirloin",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Snow peas",3,"oz","side"],["Onion",0.5,"each","more"],["Soy sauce",2,"tbsp","more"],["Mirin",2,"tbsp","more"],["Ginger",1,"tsp","more"],["Eggs",1,"each","more"]]},
  {"id":"yaki-udon","name":"Beef yaki udon","from":"Japanese","min":20,"say":"Fat chewy noodles and seared beef in soy and oyster sauce.","p":87,"c":66,"f":35,"k":930,"heat":0,"ing":[["Sirloin",0.75,"lb","protein"],["Udon noodles",7,"oz","carb"],["Soy sauce",1,"tbsp","more"],["Oyster sauce",2,"tbsp","more"],["Garlic",2,"clove","more"],["Green onions",0.25,"bunch","more"],["Sesame seeds",1,"tsp","more"]]},
  {"id":"dan-dan","name":"Dan dan noodles","from":"Chinese","min":25,"say":"Crisp ground beef on noodles in peanut and chili oil sauce.","p":94,"c":98,"f":81,"k":1500,"heat":2,"ing":[["Ground beef",0.75,"lb","protein"],["Noodles",4,"oz","carb"],["Cucumber",0.5,"each","side"],["Peanut butter",2,"tbsp","more"],["Soy sauce",2,"tbsp","more"],["Chili oil",1,"tbsp","more"],["Rice vinegar",1,"tbsp","more"],["Garlic",2,"clove","more"],["Green onions",0.25,"bunch","more"]]},
  {"id":"texas-chili","name":"Texas chili","from":"Tex-Mex","min":60,"say":"All beef, no beans, slow and dark, with cheese and tortilla chips.","p":93,"c":108,"f":86,"k":1580,"heat":2,"ing":[["Ground beef",0.75,"lb","protein"],["Tortilla chips",0.33,"bag","side"],["Onion",0.5,"each","more"],["Garlic",3,"clove","more"],["Chili powder",2,"tbsp","more"],["Cumin",1,"tsp","more"],["Crushed tomatoes",0.5,"can","more"],["Beef broth",1,"cup","more"],["Shredded cheese",1,"oz","more"],["Sour cream",2,"tbsp","more"]]},
  {"id":"meatballs","name":"Spaghetti and meatballs","from":"Italian","min":40,"say":"Tender beef and parmesan meatballs in red sauce.","p":104,"c":115,"f":80,"k":1600,"heat":0,"ing":[["Ground beef",0.75,"lb","protein"],["Spaghetti",4,"oz","carb"],["Panko",0.25,"cup","more"],["Milk",2,"tbsp","more"],["Eggs",1,"each","more"],["Parmesan",1,"oz","more"],["Garlic",2,"clove","more"],["Marinara",0.5,"jar","more"]]},
  {"id":"baked-ziti","name":"Baked ziti","from":"Italian","min":45,"say":"Beef and red sauce, ricotta pockets, browned mozzarella.","p":112,"c":111,"f":84,"k":1650,"heat":0,"ing":[["Ground beef",0.75,"lb","protein"],["Ziti",4,"oz","carb"],["Marinara",0.5,"jar","more"],["Ricotta",0.33,"cup","more"],["Mozzarella",2,"oz","more"],["Parmesan",0.5,"oz","more"],["Garlic",2,"clove","more"]]},
  {"id":"cowboy-ribeye","name":"Cowboy butter ribeye","from":"Steakhouse","min":45,"say":"Ribeye under garlic, chili and lemon butter, roast potatoes.","p":72,"c":49,"f":92,"k":1310,"heat":1,"ing":[["Ribeye",0.75,"lb","protein"],["Potatoes",0.6,"lb","carb"],["Butter",2,"tbsp","more"],["Garlic",2,"clove","more"],["Parsley",0.25,"bunch","more"],["Dijon mustard",1,"tsp","more"],["Chili flakes",0.5,"tsp","more"],["Lemon",0.5,"each","more"]]},
  {"id":"butter-chicken","name":"Butter chicken","from":"Indian","min":45,"say":"Thighs in tomato, butter and cream over rice.","p":93,"c":110,"f":84,"k":1570,"heat":1,"ing":[["Chicken thighs",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Greek yogurt",0.25,"cup","more"],["Garam masala",1,"tbsp","more"],["Garlic",3,"clove","more"],["Ginger",1,"tbsp","more"],["Butter",2,"tbsp","more"],["Crushed tomatoes",0.5,"can","more"],["Heavy cream",0.25,"cup","more"]]},
  {"id":"chicken-tikka","name":"Chicken tikka skewers","from":"Indian","min":35,"say":"Yogurt-marinated chicken charred under the broiler, naan, raw onion and cucumber.","p":100,"c":65,"f":19,"k":830,"heat":1,"ing":[["Chicken breast",0.75,"lb","protein"],["Naan",1,"each","carb"],["Cucumber",0.5,"each","side"],["Red onion",0.25,"each","more"],["Greek yogurt",0.33,"cup","more"],["Garam masala",1,"tbsp","more"],["Paprika",1,"tsp","more"],["Garlic",2,"clove","more"],["Lemon",0.5,"each","more"]]},
  {"id":"orange-chicken","name":"Orange chicken","from":"Chinese","min":30,"say":"Crisp chicken in a sticky fresh orange glaze over rice.","p":99,"c":134,"f":30,"k":1200,"heat":1,"ing":[["Chicken breast",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Snow peas",3,"oz","side"],["Cornstarch",0.25,"cup","more"],["Eggs",1,"each","more"],["Orange",1,"each","more"],["Soy sauce",2,"tbsp","more"],["Brown sugar",2,"tbsp","more"],["Rice vinegar",1,"tbsp","more"],["Garlic",2,"clove","more"],["Chili flakes",0.5,"tsp","more"]]},
  {"id":"kung-pao","name":"Kung pao chicken","from":"Chinese","min":25,"say":"Chicken, peanuts and dried chilies in a sharp soy glaze, rice.","p":99,"c":110,"f":36,"k":1160,"heat":2,"ing":[["Chicken breast",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Cucumber",0.5,"each","side"],["Soy sauce",2,"tbsp","more"],["Rice vinegar",1,"tbsp","more"],["Brown sugar",1,"tbsp","more"],["Cornstarch",1,"tbsp","more"],["Garlic",3,"clove","more"],["Dried red chilies",4,"each","more"],["Peanuts",0.25,"cup","more"],["Green onions",0.25,"bunch","more"]]},
  {"id":"chicken-adobo","name":"Chicken adobo","from":"Filipino","min":45,"say":"Thighs braised in soy, vinegar and a lot of garlic, rice.","p":80,"c":85,"f":37,"k":990,"heat":0,"ing":[["Chicken thighs",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Cucumber",0.5,"each","side"],["Soy sauce",0.25,"cup","more"],["White vinegar",0.25,"cup","more"],["Garlic",6,"clove","more"],["Bay leaves",2,"each","more"],["Black pepper",1,"tsp","more"]]},
  {"id":"hainan-chicken","name":"Hainanese chicken rice","from":"Singaporean","min":35,"say":"Gently poached chicken, rice, ginger and green onion oil.","p":89,"c":82,"f":36,"k":1010,"heat":0,"ing":[["Chicken breast",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Cucumber",0.5,"each","side"],["Ginger",2,"tbsp","more"],["Green onions",0.5,"bunch","more"],["Garlic",2,"clove","more"],["Olive oil",2,"tbsp","more"],["Soy sauce",1,"tbsp","more"]]},
  {"id":"jerk-chicken","name":"Jerk chicken","from":"Jamaican","min":40,"say":"Charred thighs in allspice, chili and lime, rice and black beans.","p":90,"c":105,"f":42,"k":1160,"heat":2,"ing":[["Chicken thighs",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Black beans",0.5,"can","side"],["Jerk seasoning",1,"tbsp","more"],["Lime",1,"each","more"],["Brown sugar",1,"tsp","more"],["Soy sauce",1,"tbsp","more"],["Olive oil",1,"tbsp","more"]]},
  {"id":"peri-peri","name":"Peri peri chicken","from":"Portuguese","min":35,"say":"Lemon and chili chicken with crisp skin-side char, fries.","p":77,"c":53,"f":69,"k":1140,"heat":2,"ing":[["Chicken thighs",0.75,"lb","protein"],["Fries",0.4,"bag","carb"],["Romaine hearts",0.5,"each","side"],["Garlic",3,"clove","more"],["Paprika",1,"tbsp","more"],["Cayenne",0.5,"tsp","more"],["Dried oregano",1,"tsp","more"],["Lemon",1,"each","more"],["Olive oil",2,"tbsp","more"]]},
  {"id":"marry-me-chicken","name":"Marry me chicken","from":"Italian","min":30,"say":"Seared chicken in sun-dried tomato and parmesan cream over linguine.","p":108,"c":95,"f":48,"k":1240,"heat":1,"ing":[["Chicken breast",0.75,"lb","protein"],["Linguine",4,"oz","carb"],["Garlic",3,"clove","more"],["Sun-dried tomatoes",0.25,"cup","more"],["Chili flakes",0.5,"tsp","more"],["Heavy cream",0.33,"cup","more"],["Parmesan",1,"oz","more"],["Basil",0.25,"bunch","more"]]},
  {"id":"chicken-piccata","name":"Chicken piccata","from":"Italian","min":25,"say":"Thin cutlets in lemon, butter and capers with linguine.","p":96,"c":96,"f":43,"k":1160,"heat":0,"ing":[["Chicken breast",0.75,"lb","protein"],["Linguine",4,"oz","carb"],["Flour",2,"tbsp","more"],["Butter",2,"tbsp","more"],["Lemon",1,"each","more"],["Capers",1,"tbsp","more"],["Chicken broth",0.5,"cup","more"],["Parsley",0.25,"bunch","more"]]},
  {"id":"korean-fried-chicken","name":"Korean fried chicken","from":"Korean","min":35,"say":"Twice-fried thighs in gochujang and honey, rice, kimchi.","p":83,"c":130,"f":46,"k":1270,"heat":2,"ing":[["Chicken thighs",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Kimchi",0.25,"jar","side"],["Potato starch",0.33,"cup","more"],["Gochujang",2,"tbsp","more"],["Honey",1,"tbsp","more"],["Soy sauce",1,"tbsp","more"],["Garlic",2,"clove","more"],["Sesame seeds",1,"tsp","more"]]},
  {"id":"buffalo-wraps","name":"Buffalo chicken wraps","from":"American","min":20,"say":"Hot sauce chicken, crisp romaine and cheese in a toasted tortilla.","p":96,"c":53,"f":29,"k":860,"heat":2,"course":"lunch","ing":[["Chicken breast",0.75,"lb","protein"],["Flour tortillas",2,"each","carb"],["Romaine hearts",0.5,"each","side"],["Buffalo sauce",3,"tbsp","more"],["Shredded cheese",1,"oz","more"]]},
  {"id":"nashville-hot","name":"Nashville hot chicken sandwich","from":"American","min":35,"say":"Fried thigh brushed with cayenne oil, pickles, soft bun.","p":91,"c":82,"f":65,"k":1280,"heat":3,"ing":[["Chicken thighs",0.75,"lb","protein"],["Burger buns",2,"each","carb"],["Dill pickles",0.25,"jar","side"],["Eggs",1,"each","more"],["Flour",0.5,"cup","more"],["Cayenne",2,"tsp","more"],["Brown sugar",1,"tsp","more"],["Paprika",1,"tsp","more"],["Mayonnaise",1,"tbsp","more"]]},
  {"id":"bbq-chicken-sandwich","name":"Pulled BBQ chicken sandwiches","from":"American","min":35,"say":"Chicken simmered in barbecue sauce and pulled, raw cabbage, soft buns.","p":92,"c":107,"f":16,"k":940,"heat":0,"ing":[["Chicken breast",0.75,"lb","protein"],["Burger buns",2,"each","carb"],["Cabbage",0.25,"each","side"],["BBQ sauce",0.5,"cup","more"],["Chicken broth",0.5,"cup","more"],["Apple cider vinegar",1,"tbsp","more"],["Dill pickles",0.25,"jar","more"]]},
  {"id":"chicken-enchiladas","name":"Chicken enchiladas","from":"Mexican","min":45,"say":"Shredded chicken rolled in corn tortillas, red sauce, browned cheese.","p":102,"c":57,"f":33,"k":930,"heat":1,"ing":[["Chicken breast",0.75,"lb","protein"],["Corn tortillas",4,"each","carb"],["Enchilada sauce",0.5,"can","more"],["Shredded cheese",2,"oz","more"],["Sour cream",2,"tbsp","more"],["Cumin",1,"tsp","more"],["Cilantro",0.25,"bunch","more"]]},
  {"id":"chicken-pesto-pasta","name":"Chicken pesto pasta","from":"Italian","min":25,"say":"Rigatoni in basil pesto with sliced seared chicken.","p":102,"c":86,"f":33,"k":1050,"heat":0,"ing":[["Chicken breast",0.75,"lb","protein"],["Rigatoni",4,"oz","carb"],["Pesto",0.25,"cup","more"],["Parmesan",0.5,"oz","more"],["Lemon",0.5,"each","more"]]},
  {"id":"chicken-satay","name":"Chicken satay","from":"Indonesian","min":35,"say":"Broiled coconut chicken skewers, peanut sauce, rice, cucumber.","p":99,"c":102,"f":94,"k":1650,"heat":1,"ing":[["Chicken thighs",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Cucumber",0.5,"each","side"],["Coconut milk",0.5,"can","more"],["Curry powder",1,"tbsp","more"],["Peanut butter",3,"tbsp","more"],["Soy sauce",2,"tbsp","more"],["Lime",0.5,"each","more"],["Brown sugar",1,"tsp","more"]]},
  {"id":"green-curry","name":"Thai green curry chicken","from":"Thai","min":25,"say":"Thighs in coconut and green curry with a pile of basil, rice.","p":87,"c":95,"f":90,"k":1540,"heat":2,"ing":[["Chicken thighs",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Snow peas",3,"oz","side"],["Green curry paste",2,"tbsp","more"],["Coconut milk",0.75,"can","more"],["Fish sauce",1,"tbsp","more"],["Brown sugar",1,"tsp","more"],["Thai basil",0.5,"bunch","more"],["Lime",0.5,"each","more"]]},
  {"id":"oyakodon","name":"Oyakodon","from":"Japanese","min":25,"say":"Chicken and just-set egg in sweet soy broth over rice.","p":94,"c":100,"f":38,"k":1120,"heat":0,"ing":[["Chicken thighs",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Onion",0.5,"each","more"],["Soy sauce",2,"tbsp","more"],["Mirin",2,"tbsp","more"],["Chicken broth",0.5,"cup","more"],["Eggs",2,"each","more"],["Green onions",0.25,"bunch","more"]]},
  {"id":"harissa-chicken","name":"Harissa chicken and couscous","from":"Moroccan","min":35,"say":"Roasted harissa thighs, fluffy couscous, lemon yogurt.","p":91,"c":80,"f":47,"k":1110,"heat":2,"ing":[["Chicken thighs",0.75,"lb","protein"],["Couscous",0.5,"cup","carb"],["Cucumber",0.5,"each","side"],["Harissa",2,"tbsp","more"],["Honey",1,"tsp","more"],["Olive oil",1,"tbsp","more"],["Greek yogurt",0.25,"cup","more"],["Lemon",0.5,"each","more"],["Mint",0.25,"bunch","more"]]},
  {"id":"shrimp-pad-thai","name":"Shrimp pad thai","from":"Thai","min":25,"say":"Rice noodles in tamarind and fish sauce, shrimp, egg, peanuts, lime.","p":98,"c":136,"f":33,"k":1230,"heat":1,"ing":[["Shrimp",0.75,"lb","protein"],["Rice noodles",4,"oz","carb"],["Eggs",2,"each","more"],["Tamarind paste",1,"tbsp","more"],["Fish sauce",2,"tbsp","more"],["Brown sugar",2,"tbsp","more"],["Garlic",2,"clove","more"],["Peanuts",0.25,"cup","more"],["Lime",0.5,"each","more"],["Chives",0.25,"bunch","more"]]},
  {"id":"lobster-roll","name":"Lobster rolls","from":"New England","min":20,"say":"Butter-warmed lobster in toasted split-top buns, lemon, chips.","p":91,"c":61,"f":64,"k":1180,"heat":0,"ing":[["Lobster tail",3,"each","protein"],["Hot dog buns",2,"each","carb"],["Potato chips",1,"oz","side"],["Butter",3,"tbsp","more"],["Lemon",0.5,"each","more"],["Chives",0.25,"bunch","more"],["Mayonnaise",1,"tbsp","more"]]},
  {"id":"scallop-risotto","name":"Seared scallops and risotto","from":"Italian","min":40,"say":"Creamy parmesan risotto under hard-seared sea scallops.","p":77,"c":100,"f":42,"k":1090,"heat":0,"ing":[["Sea scallops",0.75,"lb","protein"],["Arborio rice",0.5,"cup","more"],["Shallot",1,"each","more"],["Butter",2,"tbsp","more"],["White wine",0.25,"cup","more"],["Chicken broth",2,"cup","more"],["Parmesan",1,"oz","more"],["Lemon",0.5,"each","more"]]},
  {"id":"crab-cakes","name":"Crab cakes","from":"American","min":30,"say":"Almost all lump crab, crisp outside, lemon mayo, plain romaine.","p":69,"c":10,"f":50,"k":770,"heat":0,"ing":[["Lump crab meat",0.75,"lb","protein"],["Romaine hearts",0.5,"each","side"],["Panko",0.33,"cup","more"],["Eggs",1,"each","more"],["Mayonnaise",3,"tbsp","more"],["Dijon mustard",1,"tsp","more"],["Old Bay",1,"tsp","more"],["Lemon",1,"each","more"],["Butter",1,"tbsp","more"]]},
  {"id":"shrimp-tacos","name":"Crispy shrimp tacos","from":"Mexican","min":25,"say":"Panko shrimp, raw cabbage and chipotle lime cream in warm tortillas.","p":88,"c":72,"f":43,"k":1030,"heat":1,"ing":[["Shrimp",0.75,"lb","protein"],["Flour tortillas",2,"each","carb"],["Cabbage",0.25,"each","side"],["Eggs",1,"each","more"],["Panko",0.5,"cup","more"],["Sour cream",0.25,"cup","more"],["Chipotles in adobo",0.25,"can","more"],["Lime",1,"each","more"],["Cilantro",0.25,"bunch","more"]]},
  {"id":"firecracker-shrimp","name":"Firecracker shrimp","from":"Chinese-American","min":25,"say":"Crisp shrimp in sweet sriracha mayo over rice.","p":77,"c":108,"f":50,"k":1190,"heat":2,"ing":[["Shrimp",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Cucumber",0.5,"each","side"],["Cornstarch",0.25,"cup","more"],["Mayonnaise",3,"tbsp","more"],["Sriracha",1,"tbsp","more"],["Honey",1,"tbsp","more"],["Green onions",0.25,"bunch","more"]]},
  {"id":"shrimp-fried-rice","name":"Shrimp fried rice","from":"Chinese","min":25,"say":"Seared shrimp, egg and green onion through crisp rice.","p":93,"c":85,"f":30,"k":980,"heat":0,"ing":[["Shrimp",0.75,"lb","protein"],["Jasmine rice",0.5,"cup","carb"],["Snow peas",3,"oz","side"],["Eggs",2,"each","more"],["Garlic",2,"clove","more"],["Green onions",0.5,"bunch","more"],["Soy sauce",2,"tbsp","more"],["Sesame oil",1,"tsp","more"],["Butter",1,"tbsp","more"]]},
  {"id":"gambas-al-ajillo","name":"Gambas al ajillo","from":"Spanish","min":15,"say":"Shrimp sizzled in garlic, chili and olive oil, bread for the oil.","p":83,"c":76,"f":19,"k":810,"heat":1,"ing":[["Shrimp",0.75,"lb","protein"],["Baguette",0.5,"each","carb"],["Garlic",6,"clove","more"],["Olive oil",0.25,"cup","more"],["Chili flakes",0.5,"tsp","more"],["Paprika",1,"tsp","more"],["Lemon",0.5,"each","more"],["Parsley",0.25,"bunch","more"]]},
  {"id":"paella","name":"Shrimp and chorizo paella","from":"Spanish","min":45,"say":"Saffron rice with a crisp bottom, chorizo and shrimp.","p":103,"c":102,"f":38,"k":1160,"heat":1,"ing":[["Shrimp",0.75,"lb","protein"],["Spanish chorizo",3,"oz","more"],["Arborio rice",0.5,"cup","more"],["Onion",0.5,"each","more"],["Garlic",2,"clove","more"],["Crushed tomatoes",0.25,"can","more"],["Saffron",0.25,"tsp","more"],["Paprika",1,"tsp","more"],["Chicken broth",1.5,"cup","more"],["Lemon",0.5,"each","more"]]},
  {"id":"lobster-caviar-linguine","name":"Lobster and caviar linguine","from":"Italian","min":30,"say":"Lobster in butter and creme fraiche with a spoon of caviar. A treat night.","p":104,"c":94,"f":56,"k":1300,"heat":0,"ing":[["Lobster tail",3,"each","protein"],["Linguine",4,"oz","carb"],["Shallot",1,"each","more"],["Butter",2,"tbsp","more"],["Creme fraiche",0.25,"cup","more"],["Lemon",0.5,"each","more"],["Chives",0.25,"bunch","more"],["Caviar",1,"oz","more"]]},
  {"id":"chicken-carbonara","name":"Chicken carbonara","from":"Italian","min":30,"say":"Egg, parmesan and crisp bacon on spaghetti with seared chicken. No cream.","p":122,"c":86,"f":35,"k":1150,"heat":0,"ing":[["Chicken breast",0.75,"lb","protein"],["Spaghetti",4,"oz","carb"],["Bacon",2,"slice","more"],["Eggs",2,"each","more"],["Parmesan",1,"oz","more"],["Black pepper",1,"tsp","more"]]},
];

export const MORE_METHOD = {
  "smash-burger": t(`
    # Sauce
    add!|Spoon {Mayonnaise} into a small bowl.
    stir:Ketchup|Stir in {Ketchup}.
    # Burgers
    *shape|Roll {P} into loose balls, two to a person.
    *heat!|Get a dry pan smoking hot.
    *sear/patty|Put them in and smash them flat.|First side 2|Dark, lacy edges.
    *flip/patty|Scrape them up, turn them over and salt them.|Second side 1|160°F in the middle.
    @P
    panadd|Lay {American cheese} on top until it melts.
    # Serve
    @C
    plate|Stack it on the {C~} with the sauce and {Dill pickles}.`),
  "philly-cheesesteak": t(`
    # Steak
    *slice:P/raw|Slice {P} as thin as you can.||Twenty minutes in the freezer makes this easy.
    *heat!|Get {Butter} foaming in a hot pan.
    *panadd:P/raw|Add the steak with {Salt} and {Black pepper}.
    *panstir:P|Chop and toss it as it browns.|Steak 4|Brown edges, still juicy.
    @P
    @C
    # Melt
    panadd|Lay {Provolone} over the {P~}.|Melt 1|Take it off the heat once it slumps.
    plate|Scoop it all into the {C~}.`),
  "kalbi": t(`
    # Marinade
    mince|Mince {Garlic}.
    add!|Pour {Soy sauce} into a bowl.
    add|Add {Brown sugar} and {Sesame oil}.
    stir:Garlic|Stir in the {Garlic~}.
    *add:P/raw|Turn {P} over in it.|Marinade 15|Ask for thin, flanken-cut ribs.
    @C
    # Ribs
    *heat!:Olive oil|Get an oiled pan very hot.
    *sear|Lay the ribs in, one layer.|First side 3
    *flip|Turn them over.|Second side 3|Dark and sticky at the edges.
    @P
    # Serve
    slice|Slice {Green onions}.
    plate|Rice, {P~}, {Kimchi} and {Green onions~}.`),
  "steak-au-poivre": t(`
    @C
    # Steak
    *pat|Pat {P} dry and salt both sides.
    *season|Press on {Black pepper}, crushed coarse.
    *heat!:Olive oil|Get an oiled pan very hot.
    *sear|Lay the steak in.|First side 4
    *flip|Turn it over.|Second side 3|130°F in the middle is medium-rare.
    *rest|Rest it on the board.|Rest 5
    @P
    # Sauce
    mince|Mince {Shallot}.
    panadd!:Butter,Shallot|Melt {Butter} in the same pan with the {Shallot~}.|Shallot 1
    panadd|Pour in {Beef broth}.|Broth 1
    panadd|Pour in {Heavy cream}.|Cream 2|It should coat a spoon.
    # Serve
    *slice:P|Slice the steak.
    plate|Steak, {C~}, sauce over the top.`),
  "beef-stroganoff": t(`
    @C
    # Beef
    *slice:P/raw|Slice {P} into strips and salt them.
    *heat!:Olive oil|Get an oiled pan very hot.
    *panadd:P/raw|Add the strips, one layer.
    *panstir:P|Toss until browned, then lift them out.|Beef 3|Pink inside is right.
    @P
    # Sauce
    mince|Mince {Onion}.
    panadd!:Butter,Onion|Melt {Butter} and soften the {Onion~}.|Onion 4
    panadd|Pour in {Beef broth}.|Broth 3
    panadd|Stir in {Dijon mustard}.
    panadd|Take it off the heat and stir in {Sour cream}.||Boil it now and it splits.
    # Serve
    panadd:P|Put the {P~} back in.
    plate|Spoon it over the {C~}.`),
  "mongolian-beef": t(`
    @C
    # Sauce
    grate|Grate {Ginger}.
    mince|Mince {Garlic}.
    add!|Pour {Soy sauce} into a bowl.
    stir:Brown sugar,Ginger,Garlic|Stir in {Brown sugar}, the {Ginger~} and {Garlic~}.
    # Beef
    *slice:P/raw|Slice {P} thin, across the grain.
    *coat|Toss it in {Cornstarch}.
    *heat!:Olive oil|Get a good pour of oil hot.
    *panadd:P/raw|Fry it in one layer.|Beef 3|Crisp edges.
    @P
    # Glaze
    slice|Slice {Green onions}.
    panadd:Soy sauce,Brown sugar|Pour in the sauce.
    panstir:Green onions|Toss with the {Green onions~}.|Glaze 1|Glossy and sticky.
    plate|Over the {C~}, with {Snow peas}, raw.`),
  "bibimbap": t(`
    @C
    # Get ready
    slice|Slice {Cucumber}.
    mince|Mince {Garlic}.
    add!|Spoon {Gochujang} into a small bowl.
    stir:Sesame oil|Stir in {Sesame oil}.
    @P
    # Season
    panadd:Garlic,Soy sauce|Add the {Garlic~} and {Soy sauce}.
    panstir|Toss until it's glossy.|Beef 1
    # Egg
    fryegg!|Fry {Eggs} in hot oil.|Eggs 2|Crisp edges, soft yolk.
    # Serve
    plate|Rice, {P~}, {Cucumber~}, {Kimchi} and the egg.
    plate|Spoon on the {Gochujang~} and mix it all up.`),
  "beef-birria": t(`
    # Chiles
    boil!|Boil a small pot of water.
    potadd|Soak {Dried guajillo chiles}, off the heat.|Chiles 15|Pull out the stems and seeds first.
    add!:Dried guajillo chiles,Crushed tomatoes|Blend them with {Crushed tomatoes}, {Garlic} and {Cumin}.
    # Beef
    *cube:P|Cut {P} into big pieces and salt them.
    *heat!:Olive oil|Get an oiled pot hot.
    *sear|Brown the beef.|First side 4
    *flip|Turn it over.|Second side 4
    *panadd:Crushed tomatoes|Pour in the chile sauce and {Beef broth}.
    *simmer:P|Lid on, low heat.|Beef 150|A fork slides straight through.
    *shred|Pull the beef apart.
    @P
    # Tacos
    warm!|Dip {C} in the broth and lay them in a hot pan.
    fold:Shredded cheese,P|Add {Shredded cheese} and the {P~}, then fold.
    warm|Turn them once.|Each side 2|Crisp outside.
    plate|Top with {Cilantro} and {Lime}. The broth is for dipping.`),
  "picadillo": t(`
    @C
    # Get ready
    mince|Mince {Onion}.
    mince|Mince {Garlic}.
    @P
    # Sauce
    panadd:Onion,Garlic|Add the {Onion~} and {Garlic~}.|Onion 4
    panadd|Add {Cumin}.
    panadd|Pour in {Crushed tomatoes}.
    simmer|Let it simmer.|Sauce 8
    panadd|Stir in {Green olives}.
    # Serve
    panadd!|Warm {Black beans} in a small pan.|Beans 4
    plate|Over the {C~}, beans on the side.`),
  "lomo-saltado": t(`
    @C
    # Get ready
    slice|Slice {Red onion}.
    slice|Slice {Tomatoes}.
    mince|Mince {Garlic}.
    mince|Chop {Cilantro}.
    # Steak
    *slice:P/raw|Slice {P} into strips.
    *season|Season with {Cumin} and salt.
    *heat!:Olive oil|Get an oiled pan smoking hot.
    *panadd:P/raw|Add the strips, one layer.|Steak 3|Brown on one side is enough.
    @P
    # Sauce
    panadd:Garlic|Add the {Garlic~}.|Garlic 0.5
    panadd|Pour in {Soy sauce} and {Red wine vinegar}.
    panstir|Toss once.|Sauce 1
    plate|Over the {C~}, with the {Red onion~}, {Tomatoes~} and {Cilantro~}, raw.`),
  "milanesa": t(`
    @C
    # Coat
    *pound|Pound {P} until it's a quarter inch thick.
    add!|Crack {Eggs} into a bowl.
    stir/whisk|Beat it with a pinch of salt.
    *coat:Eggs|Dip the steak in the egg.
    *coat:Panko|Press it into {Panko}.
    # Fry
    *heat!:Olive oil|Heat half an inch of oil.
    *fry|Lay the steak in.|First side 2
    *fry/cooked|Turn it over.|Second side 2|Deep gold on both sides.
    @P
    # Broil
    bake!:P/cheese|Top the {P~} with {Marinara} and {Ham}.
    bake!:P/cheese|Lay {Mozzarella} on top and broil.|Broil 3|Bubbling, with brown spots.
    plate|Fries on the side.`),
  "arayes": t(`
    # Filling
    *mince|Chop {Parsley}.
    *add!:P/raw|Put {P} in a bowl.
    *add|Add {Cumin}, {Paprika} and a teaspoon of salt.
    *stir:Parsley|Mix in the {Parsley~}.
    *fold:P|Halve {C} and fill them, half an inch thick.
    # Griddle
    *heat!:Olive oil|Heat a little oil over medium.
    *warm:C|Press the pitas in.|First side 5
    *warm:C|Turn them over.|Second side 5|160°F inside, crackling outside.
    @P
    # Garlic yogurt
    mince|Mince {Garlic}.
    add!|Spoon {Greek yogurt} into a bowl.
    stir:Garlic|Stir in the {Garlic~} and a pinch of salt.
    # Serve
    slice|Slice {Cucumber}.
    plate|Cut the {C~} in half and squeeze {Lemon} over.`),
  "gyudon": t(`
    @C
    # Broth
    slice|Slice {Onion} thin.
    grate|Grate {Ginger}.
    panadd!|Pour {Soy sauce} and {Mirin} into a pan with half a cup of water.
    simmer:Onion,Ginger|Simmer the {Onion~} and {Ginger~} in it.|Onion 5
    # Beef
    *slice:P/raw|Slice {P} as thin as you can.
    *simmer:P/raw|Lay it in the broth.|Beef 2|Just past pink.
    @P
    # Egg
    lower!|Lower {Eggs} into boiling water.|Eggs 6.5
    ice!:Eggs|Move <Eggs> into ice water.
    peel:Eggs|Peel <Eggs>.
    # Serve
    plate|Over the {C~}, with the broth and the egg.
    plate|{Snow peas} on the side, raw.`),
  "yaki-udon": t(`
    @C
    # Get ready
    mince|Mince {Garlic}.
    slice|Slice {Green onions}.
    *slice:P/raw|Slice {P} thin.
    # Beef
    *heat!:Olive oil|Get an oiled pan smoking hot.
    *panadd:P/raw|Add the beef, one layer.
    *panstir:P|Toss until it browns.|Beef 3
    @P
    # Toss
    panadd:Garlic|Add the {Garlic~}.|Garlic 0.5
    panadd:C|Add the {C~}.
    panadd|Pour in {Soy sauce} and {Oyster sauce}.
    panstir:Green onions|Toss with the {Green onions~}.|Toss 2|The noodles pick up some color.
    plate|Finish with {Sesame seeds}.`),
  "dan-dan": t(`
    # Sauce
    mince|Mince {Garlic}.
    add!|Spoon {Peanut butter} into a bowl.
    add|Pour in {Soy sauce} and {Rice vinegar}.
    stir/whisk|Stir in {Chili oil} and the {Garlic~}.||Loosen it with a splash of noodle water.
    @C
    @P
    # Serve
    slice|Slice {Green onions}.
    slice|Slice {Cucumber}.
    plate|Sauce first, then {C~}, {P~} and {Green onions~}.`),
  "texas-chili": t(`
    # Get ready
    mince|Mince {Onion}.
    mince|Mince {Garlic}.
    @P
    # Chili
    panadd:Onion,Garlic|Add the {Onion~} and {Garlic~}.|Onion 4
    panadd|Add {Chili powder} and {Cumin}.
    panstir|Stir until it smells toasted.|Spices 1
    panadd|Pour in {Crushed tomatoes} and {Beef broth}.
    simmer|Turn it low and leave it.|Chili 40|Thick, with red oil on top.
    # Serve
    plate|Top with {Shredded cheese} and {Sour cream}.
    plate|{Tortilla chips} for scooping.`),
  "meatballs": t(`
    # Meatballs
    mince|Mince {Garlic}.
    grate|Grate {Parmesan}.
    *add!:Panko,Milk|Soak {Panko} in {Milk}.
    *add:Eggs,P/raw|Add {Eggs}, {P} and a teaspoon of salt.
    *stir:Garlic,Parmesan|Mix in the {Garlic~} and half the {Parmesan~}.
    *shape|Roll it into balls, the size of a golf ball.
    # Cook
    *heat!:Olive oil|Heat an oiled pan over medium.
    *sear/patty|Brown the meatballs all over.|Meatballs 8
    @P
    panadd|Pour in {Marinara}.
    simmer|Let it simmer, lid on.|Sauce 12|160°F in the middle of one.
    @C
    # Toss
    panadd:C|Toss the {C~} in the sauce.
    plate|The rest of the {Parmesan~} on top.`),
  "baked-ziti": t(`
    @C
    # Sauce
    mince|Mince {Garlic}.
    @P
    panadd:Garlic|Add the {Garlic~}.|Garlic 0.5
    panadd|Pour in {Marinara}.|Sauce 3
    # Bake
    panadd:C|Fold in the {C~}.
    panadd|Drop {Ricotta} on top in spoonfuls.||Don't stir it in.
    panadd|Lay {Mozzarella} on top with {Parmesan}.
    bake!:C,Marinara,Mozzarella/dish|Bake at 425°F.|Ziti 15|Bubbling, with brown spots.
    plate|Let it stand five minutes, then scoop.`),
  "cowboy-ribeye": t(`
    @C
    # Cowboy butter
    mince|Mince {Garlic}.
    mince|Chop {Parsley}.
    add!|Put {Butter}, soft, in a bowl.
    add|Add {Dijon mustard} and {Chili flakes}.
    stir:Garlic,Parsley|Mash in the {Garlic~}, {Parsley~} and a squeeze of {Lemon}.
    # Steak
    *pat|Pat {P} dry and salt both sides.
    *heat!:Olive oil|Get an oiled pan smoking hot.
    *sear|Lay the steak in.|First side 4
    *flip|Turn it over.|Second side 3|130°F in the middle is medium-rare.
    *rest|Rest it on the board.|Rest 5
    @P
    # Serve
    *slice:P|Slice it across the grain.
    plate|Butter on the {P~} while <it's> hot, {C~} beside.`),
  "butter-chicken": t(`
    # Marinade
    mince|Mince {Garlic}.
    grate|Grate {Ginger}.
    *cube:P|Cut {P} into bite-size pieces.
    *add!:Greek yogurt|Spoon {Greek yogurt} into a bowl.
    *add:P/raw,Garam masala|Add the chicken, half of {Garam masala} and a teaspoon of salt.|Marinade 15
    @C
    # Chicken
    *heat!:Olive oil|Get an oiled pan hot.
    *panadd:P/raw|Add the chicken, one layer.
    *panstir:P|Turn the pieces as they char.|Chicken 8|165°F in the biggest piece.
    @P
    # Sauce
    panadd!:Butter,Garlic,Ginger|Melt {Butter} with the {Garlic~} and {Ginger~}.|Garlic 1
    panadd:Crushed tomatoes,Garam masala|Pour in {Crushed tomatoes} and the rest of the {Garam masala~}.
    simmer|Let it simmer.|Sauce 8
    panadd|Pour in {Heavy cream}.
    panadd:P|Put the {P~} back in.|Together 2
    plate|Over the {C~}.`),
  "chicken-tikka": t(`
    # Marinade
    mince|Mince {Garlic}.
    *cube:P|Cut {P} into cubes.
    *add!|Spoon {Greek yogurt} into a bowl.
    *add|Add {Garam masala}, {Paprika} and a teaspoon of salt.
    *add:P/raw|Turn the chicken over in it with the {Garlic~}.|Marinade 15
    # Broil
    *skewer|Thread it onto skewers.
    *bake!:P/skewers|Broil, turning once.|Skewers 12|165°F, charred at the corners.
    @P
    @C
    # Serve
    slice|Slice {Cucumber}.
    slice|Slice {Red onion}.
    plate|Skewers on the {C~}, then squeeze {Lemon} over.`),
  "orange-chicken": t(`
    @C
    # Sauce
    mince|Mince {Garlic}.
    add!|Squeeze {Orange} into a bowl.
    add|Pour in {Soy sauce} and {Rice vinegar}.
    stir:Brown sugar,Garlic,Chili flakes|Stir in {Brown sugar}, {Chili flakes} and the {Garlic~}.
    # Chicken
    *cube:P|Cut {P} into bite-size pieces.
    *coat:Eggs|Turn them in {Eggs}, beaten.
    *coat:Cornstarch|Toss them in {Cornstarch}.
    *heat!:Olive oil|Heat half an inch of oil.
    *fry/bits|Fry the pieces, turning once.|Chicken 6|165°F, crisp and pale gold.
    @P
    # Glaze
    panadd!:Orange,Soy sauce|Boil the sauce in a clean pan.|Sauce 3|Syrupy.
    panadd:P|Toss the {P~} in it.
    plate|Over the {C~}, with {Snow peas}, raw.`),
  "kung-pao": t(`
    @C
    # Get ready
    mince|Mince {Garlic}.
    slice|Slice {Green onions}.
    slice|Slice {Cucumber}.
    add!|Pour {Soy sauce} and {Rice vinegar} into a bowl.
    stir:Brown sugar|Stir in {Brown sugar}.
    # Chicken
    *cube:P|Cut {P} into small cubes.
    *coat|Toss them in {Cornstarch}.
    *heat!:Olive oil|Get an oiled pan very hot.
    *panadd:P/raw|Add the chicken, one layer.
    *panstir:P|Toss until golden.|Chicken 6|165°F in the biggest piece.
    @P
    # Glaze
    panadd:Garlic,Dried red chilies|Add the {Garlic~} and {Dried red chilies}.|Garlic 0.5
    panadd:Soy sauce|Pour in the sauce.|Sauce 1
    panstir:Peanuts,Green onions|Toss in {Peanuts} and the {Green onions~}.
    plate|Over the {C~}, {Cucumber~} on the side.`),
  "chicken-adobo": t(`
    # Chicken
    mince|Smash {Garlic}.
    *pat|Pat {P} dry.
    *heat!:Olive oil|Get an oiled pan hot.
    *sear|Lay the chicken in.|First side 4
    *flip|Turn it over.|Second side 4|Color now, it cooks through later.
    @P
    # Braise
    panadd:Garlic|Add the {Garlic~}.|Garlic 1
    panadd|Pour in {Soy sauce} and {White vinegar}.||Don't stir until it boils.
    panadd|Add {Bay leaves} and {Black pepper}.
    simmer|Turn it low, lid on.|Braise 20|165°F, and tender.
    @C
    # Serve
    simmer|Lid off, let it reduce.|Sauce 5|Dark and shiny.
    slice|Slice {Cucumber}.
    plate|Over the {C~}, with plenty of sauce.`),
  "hainan-chicken": t(`
    # Chicken
    *water!|Fill a pot with well-salted water.
    *boil|Bring it to a boil.
    *potadd:P|Lower in {P}.
    *lid|Lid on, turn the heat off and leave it.|Chicken 18|165°F in the thickest part.
    @P
    @C
    # Ginger oil
    grate|Grate {Ginger}.
    slice|Slice {Green onions}.
    mince|Mince {Garlic}.
    add!:Ginger,Green onions,Garlic|Put them in a bowl with a pinch of salt.
    add|Heat {Olive oil} until it shimmers and pour it over.||It should sizzle.
    # Serve
    *slice:P|Slice the chicken.
    slice|Slice {Cucumber}.
    plate|{P~} on the {C~}, ginger oil on top, {Soy sauce} over it all.`),
  "jerk-chicken": t(`
    # Marinade
    *add!|Put {Jerk seasoning} in a bowl.
    *add|Pour in {Olive oil} and {Soy sauce}.
    *add|Add {Brown sugar} and squeeze in {Lime}.
    *add:P/raw|Rub it all over {P}.|Marinade 15
    @C
    # Chicken
    *bake!:P|Roast at 425°F.|Chicken 20|165°F in the thickest part.
    *bake!:P|Switch to broil.|Char 3|Black at the edges is right.
    *rest|Rest it on the board.|Rest 5
    @P
    # Serve
    panadd!|Warm {Black beans} in a small pan.|Beans 4
    plate|Rice, beans, {P~} on top.`),
  "peri-peri": t(`
    # Marinade
    mince|Mince {Garlic}.
    *add!|Squeeze {Lemon} into a bowl.
    *add|Pour in {Olive oil}.
    *add|Add {Paprika}, {Cayenne}, {Dried oregano} and a teaspoon of salt.
    *add:P/raw,Garlic|Turn {P} over in it with the {Garlic~}.|Marinade 15
    @C
    # Chicken
    *heat!|Get a dry pan hot.
    *sear|Lay the chicken in.|First side 6
    *flip|Turn it over.|Second side 6|165°F in the thickest part.
    @P
    # Serve
    panadd:Lemon,Olive oil|Pour in the last of the marinade.|Sauce 2|It has to bubble the full two minutes.
    slice|Slice {Romaine hearts}.
    plate|{P~}, {C~} and plain {Romaine hearts~}.`),
  "marry-me-chicken": t(`
    @C
    @P
    # Sauce
    mince|Mince {Garlic}.
    panadd!:Garlic,Sun-dried tomatoes|Fry the {Garlic~} and {Sun-dried tomatoes}.|Garlic 1
    panadd|Add {Chili flakes}.
    panadd|Pour in {Heavy cream}.|Cream 3|It should coat a spoon.
    grate|Grate {Parmesan} and stir it in off the heat.
    # Serve
    panadd:C|Toss the {C~} in the sauce.
    plate|{P~} on top, then {Basil}.`),
  "chicken-piccata": t(`
    @C
    # Chicken
    *pound|Pound {P} until it's half an inch thick.
    *coat|Salt it and dust it with {Flour}.
    *heat!:Olive oil|Get an oiled pan hot.
    *sear|Lay the chicken in.|First side 4
    *flip|Turn it over.|Second side 4|165°F in the thickest part.
    @P
    # Sauce
    mince|Chop {Parsley}.
    panadd!|Pour {Chicken broth} into the same pan.|Broth 3
    panadd|Squeeze in {Lemon} and add {Capers}.
    panadd|Take it off the heat and swirl in {Butter}.||Glossy, not oily.
    # Serve
    panadd:C|Toss the {C~} in half the sauce.
    plate|{P~} on top, the rest of the sauce and {Parsley~}.`),
  "korean-fried-chicken": t(`
    @C
    # Glaze
    mince|Mince {Garlic}.
    add!|Spoon {Gochujang} into a pan.
    add|Add {Honey} and {Soy sauce}.
    stir:Garlic|Stir in the {Garlic~}.
    # Chicken
    *cube:P|Cut {P} into bite-size pieces and salt them.
    *coat|Roll the pieces in {Potato starch}.
    *heat!:Olive oil|Heat an inch of oil to 340°F.
    *fry/bits|Fry until pale gold.|First fry 4
    *fry/bits|Fry again, hotter.|Second fry 2|165°F, and loud when you tap it.
    @P
    # Toss
    panadd!:Gochujang,Honey|Bubble the glaze in a pan.|Glaze 1
    panadd:P|Toss the {P~} in it.
    plate|Over the {C~} with {Kimchi} and {Sesame seeds}.`),
  "buffalo-wraps": t(`
    @P
    # Sauce
    panadd!|Warm {Buffalo sauce} in the pan.
    panadd:P|Toss the {P~} in it.
    slice|Slice {Romaine hearts}.
    @C
    # Wrap
    plate|Fill the {C~} with {P~}, {Romaine hearts~} and {Shredded cheese}.
    plate|Fold in the ends and roll it tight.`),
  "nashville-hot": t(`
    # Coat
    add!|Crack {Eggs} into a bowl.
    stir/whisk|Beat it with a splash of water.
    *coat:Eggs|Salt {P} and dip them in the egg.
    *coat:Flour|Press them into {Flour}.
    # Fry
    *heat!:Olive oil|Heat an inch of oil to 340°F.
    *fry|Lay the chicken in.|First side 5
    *fry/cooked|Turn it over.|Second side 5|165°F in the thickest part.
    @P
    # Hot oil
    add!:Cayenne,Brown sugar,Paprika|Put {Cayenne}, {Brown sugar} and {Paprika} in a bowl.
    stir:Olive oil|Stir in three spoons of the frying oil.||Careful, it foams.
    season:Cayenne|Brush it over the {P~}.
    @C
    # Stack
    plate|{Mayonnaise} on the {C~}, then {P~} and {Dill pickles}.`),
  "bbq-chicken-sandwich": t(`
    # Chicken
    panadd!|Pour {BBQ sauce} and {Chicken broth} into a pan.
    panadd|Add {Apple cider vinegar}.
    *simmer:P|Lay in {P}, lid on.|Chicken 18|165°F, and it pulls apart easily.
    *shred|Pull the chicken apart with two forks.
    *panstir:P|Stir it back through the sauce.|Sauce 3|Thick enough to cling.
    @P
    @C
    # Stack
    slice|Shred {Cabbage}.
    plate|{P~} on the {C~}, then {Cabbage~} and {Dill pickles}.`),
  "chicken-enchiladas": t(`
    # Chicken
    *water!|Put {P} in a pot and cover it with salted water.
    *boil:P|Bring it to a bare simmer.|Chicken 14|165°F in the thickest part.
    *shred|Pull the chicken apart with two forks.
    @P
    # Roll
    add!:P|Put the {P~} in a bowl.
    stir:Cumin,Enchilada sauce|Stir in {Cumin} and a spoon of the {Enchilada sauce~}.
    @C
    fold:P|Roll the {P~} up in the {C~}.
    # Bake
    bake!:C,Enchilada sauce,Shredded cheese/dish|Pour {Enchilada sauce} over the {C~}, less that spoon.
    bake!:C,Enchilada sauce,Shredded cheese/dish|Scatter {Shredded cheese} and bake at 400°F.|Bake 15|Bubbling at the edges.
    mince|Chop {Cilantro}.
    plate|Finish with {Sour cream} and {Cilantro~}.`),
  "chicken-pesto-pasta": t(`
    @C
    @P
    # Toss
    add!:C|Put the {C~} in a big bowl.
    add|Spoon in {Pesto} and a splash of the pasta water.||Off the heat, so it stays green.
    stir|Toss until it's glossy.
    plate|{P~} on top, then {Parmesan} and a squeeze of {Lemon}.`),
  "chicken-satay": t(`
    # Marinade
    *cube:P|Cut {P} into strips.
    *add!:Coconut milk|Pour a quarter of the coconut milk into a bowl.
    *add|Add {Curry powder} and a teaspoon of salt.
    *add:P/raw|Turn the chicken over in it.|Marinade 15
    @C
    # Broil
    *skewer|Thread it onto skewers.
    *bake!:P/skewers|Broil, turning once.|Skewers 10|165°F, charred at the edges.
    @P
    # Peanut sauce
    panadd!:Coconut milk|Warm the rest of {Coconut milk} in a pan.
    panadd|Add {Peanut butter}, {Soy sauce} and {Brown sugar}.
    panstir|Stir until it's smooth.|Sauce 2
    panadd|Squeeze in {Lime}.
    # Serve
    slice|Slice {Cucumber}.
    plate|Over the {C~}, sauce for dipping.`),
  "green-curry": t(`
    @C
    # Curry
    panadd!|Fry {Green curry paste} in a little oil.|Paste 1|It should smell strong.
    panadd|Pour in {Coconut milk}.
    panadd|Add {Fish sauce} and {Brown sugar}.
    # Chicken
    *slice:P/raw|Slice {P} thin.
    *simmer:P|Drop it into the curry.|Chicken 8|165°F, no pink left.
    @P
    # Serve
    panadd|Take it off the heat and stir in {Thai basil}.
    panadd|Squeeze in {Lime}.
    plate|Over the {C~}, with {Snow peas}, raw.`),
  "oyakodon": t(`
    @C
    # Broth
    slice|Slice {Onion} thin.
    panadd!|Pour {Chicken broth} into a pan.
    panadd|Add {Soy sauce} and {Mirin}.
    simmer:Onion|Simmer the {Onion~} in it.|Onion 4
    # Chicken
    *cube:P|Cut {P} into bite-size pieces.
    *simmer:P|Drop them into the broth.|Chicken 7|165°F in the biggest piece.
    @P
    # Egg
    add!|Crack {Eggs} into a bowl.
    stir/whisk|Beat them loosely.
    panadd:Eggs|Pour the egg over everything, lid on.|Eggs 1|Set at the edge, soft in the middle.
    slice|Slice {Green onions}.
    plate|Slide it onto the {C~}, {Green onions~} on top.`),
  "harissa-chicken": t(`
    # Chicken
    *add!|Spoon {Harissa} into a bowl.
    *add|Add {Honey} and {Olive oil}.
    *add:P/raw|Rub it all over {P} with a teaspoon of salt.
    *bake!:P|Roast at 425°F.|Chicken 20|165°F in the thickest part.
    *rest|Rest it on the board.|Rest 5
    @P
    @C
    # Yogurt
    add!|Spoon {Greek yogurt} into a bowl.
    add|Squeeze in {Lemon} and add a pinch of salt.
    # Serve
    slice|Slice {Cucumber}.
    mince|Chop {Mint}.
    *slice:P|Slice the chicken.
    plate|{C~}, {P~}, yogurt, {Cucumber~} and {Mint~}.`),
  "shrimp-pad-thai": t(`
    @C
    # Sauce
    mince|Mince {Garlic}.
    add!|Spoon {Tamarind paste} into a bowl.
    add|Pour in {Fish sauce}.
    stir:Brown sugar|Stir in {Brown sugar}.
    @P
    # Toss
    panadd!:Garlic,Eggs|Fry the {Garlic~}, then scramble in {Eggs}.|Eggs 1
    panadd:C|Add the {C~}.
    panadd:Tamarind paste,Fish sauce|Pour in the sauce.
    panstir|Toss until the noodles drink it up.|Toss 2
    panadd:P|Put the {P~} back in.
    # Serve
    slice|Slice {Chives}.
    plate|Top with {Peanuts}, {Chives~} and {Lime}.`),
  "lobster-roll": t(`
    # Lobster
    *boil!|Bring a pot of salted water to a boil.
    *potadd:P|Drop in {P}.|Lobster 6|140°F, firm and white.
    *ice!|Cool <it> in ice water, then pull out the meat.
    *cube:P/cooked|Chop it into big pieces.
    @P
    @C
    # Fill
    slice|Slice {Chives}.
    panadd!|Melt {Butter} on low heat.
    panadd:P|Warm the {P~} in it.|Warm 1|Warm through, never sizzling.
    plate|Spread {Mayonnaise} in the {C~}, then fill <C>.
    plate|Squeeze {Lemon} over, {Chives~} on top, {Potato chips} beside.`),
  "scallop-risotto": t(`
    # Risotto
    mince|Mince {Shallot}.
    panadd!:Butter,Shallot|Soften the {Shallot~} in half of {Butter}.|Shallot 2
    panadd|Stir in {Arborio rice}.|Toast 1
    panadd|Pour in {White wine} and let it cook off.
    panadd|Add {Chicken broth}, a ladle at a time.|Risotto 18|Loose and creamy, with a little bite.
    # Finish the rice
    grate|Grate {Parmesan}.
    panstir:Parmesan|Take it off the heat and beat in the {Parmesan~}.||Lid on while you sear.
    # Scallops
    *pat|Pat {P} very dry and salt them.
    *heat!:Olive oil|Get an oiled pan smoking hot.
    *sear|Lay them in and don't touch them.|First side 2|A deep brown crust.
    *flip|Turn them over with the rest of the butter.|Second side 1.5|Springy, not firm.
    @P
    # Serve
    plate|{P~} on the risotto, then squeeze {Lemon} over.`),
  "crab-cakes": t(`
    # Mix
    *add!|Crack {Eggs} into a bowl.
    *add:Mayonnaise,Dijon mustard|Add a spoon of the {Mayonnaise~}, {Dijon mustard} and {Old Bay}.
    *add|Add {Panko}.
    *stir:P|Fold in {P}, gently.||Keep the lumps whole.
    *shape|Shape it into thick cakes.|Chill 10|Cold cakes hold together.
    # Cook
    *heat!|Melt {Butter} with a little oil over medium.
    *sear/breaded|Lay the cakes in.|First side 4
    *flip/breaded|Turn them over, once.|Second side 4|160°F, deep gold.
    @P
    # Serve
    add!:Mayonnaise,Lemon|Squeeze half of {Lemon} into {Mayonnaise}, less that spoon.
    slice|Slice {Romaine hearts}.
    plate|{P~}, lemon mayo and plain {Romaine hearts~}.`),
  "shrimp-tacos": t(`
    # Chipotle cream
    add!|Spoon {Sour cream} into a bowl.
    add|Squeeze in half of {Lime}.
    stir:Chipotles in adobo|Stir in {Chipotles in adobo}, chopped.
    # Shrimp
    *pat|Pat {P} dry and salt them.
    *coat:Eggs|Dip them in {Eggs}, beaten.
    *coat:Panko|Press them into {Panko}.
    *heat!:Olive oil|Heat half an inch of oil.
    *fry/bits|Fry, turning once.|Shrimp 3|Gold outside, white all through.
    @P
    @C
    # Fill
    slice|Shred {Cabbage}.
    mince|Chop {Cilantro}.
    plate|{Cabbage~}, {P~}, chipotle cream and {Cilantro~}.`),
  "firecracker-shrimp": t(`
    @C
    # Sauce
    add!|Spoon {Mayonnaise} into a bowl.
    add|Add {Sriracha} and {Honey}.
    stir|Stir until it's smooth.
    # Shrimp
    *pat|Pat {P} dry and salt them.
    *coat|Toss them in {Cornstarch}.
    *heat!:Olive oil|Heat half an inch of oil.
    *fry/bits|Fry, turning once.|Shrimp 3|Curled into a C, and crisp.
    @P
    # Serve
    slice|Slice {Green onions} and {Cucumber}.
    add!:P,Mayonnaise|Toss the {P~} in the sauce.
    plate|Over the {C~}, {Green onions~} on top.`),
  "shrimp-fried-rice": t(`
    @C
    # Get ready
    plate|Spread the rice on a plate to steam dry.|Cool 5|Leftover cold rice is even better.
    mince|Mince {Garlic}.
    slice|Slice {Green onions}.
    @P
    # Fry
    panadd!:Butter,Eggs|Melt {Butter} and scramble {Eggs} softly.|Eggs 1
    panadd:Garlic,C|Add the {Garlic~} and {C~}. Press it flat.|Rice 3|Leave it until it crackles.
    panadd|Pour in {Soy sauce} and {Sesame oil}.
    panstir:P,Green onions|Toss with the {P~} and {Green onions~}.
    plate|{Snow peas} on the side, raw.`),
  "gambas-al-ajillo": t(`
    # Get ready
    slice|Slice {Garlic} thin.
    mince|Chop {Parsley}.
    *pat|Pat {P} dry and salt them.
    @C
    # Shrimp
    heat!|Warm {Olive oil} over medium heat.
    panadd:Garlic,Chili flakes|Add the {Garlic~} and {Chili flakes}.|Garlic 2|Pale gold, never brown.
    panadd|Add {Paprika}.
    *sear|Lay the shrimp in.|First side 1.5
    *flip|Turn them over.|Second side 1|Pull them when they curl into a C.
    @P
    # Serve
    panadd:Lemon,Parsley|Squeeze in {Lemon} and add the {Parsley~}.
    plate|Eat it from the pan with the {C~}.`),
  "paella": t(`
    # Base
    mince|Mince {Onion}.
    mince|Mince {Garlic}.
    slice|Slice {Spanish chorizo}.
    panadd!:Spanish chorizo|Fry the {Spanish chorizo~} in a wide pan.|Chorizo 3|The oil turns red.
    panadd:Onion,Garlic|Add the {Onion~} and {Garlic~}.|Onion 4
    # Rice
    panadd|Add {Crushed tomatoes} and {Paprika}.|Tomato 2
    panadd|Stir in {Arborio rice} and {Saffron}.
    panadd|Pour in {Chicken broth}.
    simmer|Don't stir again.|Rice 18|It crackles when the bottom is crisp.
    # Shrimp
    *simmer:P|Press {P} into the rice, lid on.|Shrimp 4|Pull them when they curl into a C.
    @P
    rest|Take it off the heat and leave it.|Rest 5
    plate|Straight from the pan, with {Lemon}.`),
  "lobster-caviar-linguine": t(`
    # Lobster
    *boil!|Bring a pot of salted water to a boil.
    *potadd:P|Drop in {P}.|Lobster 6|140°F, firm and white.
    *ice!|Cool <it> in ice water, then pull out the meat.
    *cube:P/cooked|Chop it into big pieces.
    @P
    @C
    # Sauce
    mince|Mince {Shallot}.
    slice|Slice {Chives}.
    panadd!:Butter,Shallot|Soften the {Shallot~} in {Butter}.|Shallot 2
    panadd|Take it off the heat and stir in {Creme fraiche}.
    # Toss
    panadd:C|Add the {C~} and a splash of its water.
    panstir:P|Toss with the {P~} and a squeeze of {Lemon}.
    plate|{Chives~}, then {Caviar} on top at the very end.`),
  "chicken-carbonara": t(`
    # Sauce
    grate|Grate {Parmesan}.
    add!|Crack {Eggs} into a bowl.
    stir:Parmesan,Black pepper/whisk|Beat in the {Parmesan~} and {Black pepper}.
    @P
    @C
    # Toss
    slice|Slice {Bacon}.
    panadd!:Bacon|Fry the {Bacon~} until crisp.|Bacon 6
    panadd:C|Take it off the heat and add the {C~}.
    panadd:Eggs|Pour in the egg with a splash of pasta water.
    panstir|Toss fast.|Toss 1|Silky. If it scrambles, the pan was too hot.
    plate|{P~} on top.`),
};
