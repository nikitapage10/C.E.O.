import { useHome } from "@ceo/desk/homeDevices.ts";

/** What came of the last thing asked of a device, in the server's own words. */
export function Said() {
  const said = useHome((s) => s.said);
  return said ? (
    <p className="hv-said" role="status">
      {said}
    </p>
  ) : null;
}
