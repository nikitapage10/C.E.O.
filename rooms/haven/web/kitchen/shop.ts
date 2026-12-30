/** What a cook calls a food, and what the shop does, where the two differ. */
export const SHOP: Record<string, string> = {
  "Ground beef": "Ground beef 85/15",
  Sirloin: "Sirloin steak",
  "Chicken thighs": "Chicken thighs, boneless",
  Pita: "Pita bread",
  Tomatoes: "Tomato",
  Cabbage: "Green cabbage",
  Ribeye: "Ribeye steak",
  "Strip steak": "NY strip steak",
  Picanha: "Picanha (sirloin cap)",
  Shrimp: "Raw shrimp 16/20",
  "Lobster tail": "Lobster tail, 5 oz",
  Potatoes: "Yukon gold potatoes",
  Fries: "Frozen fries",
  "Beef short ribs": "Beef short ribs, flanken cut",
  "Sea scallops": "Dry sea scallops",
  "Burger buns": "Brioche burger buns",
  "Hot dog buns": "Split-top hot dog buns",
};
export const shopName = (name: string): string => SHOP[name] ?? name;
