import { pin, useHome } from "./data.ts";
import { Icon } from "./icons.tsx";
import { isOnHome } from "./layout.ts";

/** Puts one thing on Home, or takes it off. */
export function PinButton({ k, name }: { k: string; name: string }) {
  const on = isOnHome(useHome().arranged, k);
  return (
    <button type="button" className="pinb" aria-pressed={on} title={on ? "Take off Home" : "Pin to Home"} onClick={() => pin(k, name)}>
      <Icon n="pin" />
      <span>{on ? "On Home" : "Pin to Home"}</span>
    </button>
  );
}
