import { AWAY, plateOf, todayIn } from "../../../../rooms/haven/web/kitchen/week.ts";
import { low } from "../../../../rooms/haven/web/kitchen/cooking.js";
import { eveningOf } from "../../../../rooms/haven/web/kitchen/evening.ts";
import { useMeals } from "../../../../rooms/haven/web/kitchen/useMeals.ts";
import { useHome } from "../../../../rooms/home/web/data.ts";

const none = () => {};
/** The kitchen in one line, for the wall on Home (#1360): only what he needs right now. What's short for tonight, what to take out, or what's for dinner. */
export default function WallKitchen() {
  const h = useHome();
  const meals = useMeals(none), f = meals.view, at = f?.week ? todayIn(f.week.start, new Date(h.now)) : -1, slot = f?.week?.slots[at];
  if (meals.load === "idle") return null;
  if (!f || !slot) return <>{meals.load === "ready" ? "No week planned yet" : "Not answering right now"}</>;
  const { buy, thaw } = eveningOf(f, at), course = h.hour >= 14.5 ? "dinner" : "lunch", p = plateOf(f, slot, course);
  if (course === "dinner" && h.hour < 21 && buy.length) return <>{`Short for tonight: ${low(buy[0]!.now)}${buy.length > 1 ? ` and ${buy.length - 1} more` : ""}`}</>;
  if (thaw && h.hour >= 15) return <>{`Take the ${low(thaw.now)} out for tomorrow`}</>;
  const name = p.kind === "open" ? "not picked yet" : p.kind === "away" ? AWAY[p.why] : p.kind === "note" ? p.text : p.kind === "left" ? `leftover ${p.name}` : p.name;
  return <>{`${course === "dinner" ? "Tonight" : "Lunch"}, ${low(name)}`}</>;
}
