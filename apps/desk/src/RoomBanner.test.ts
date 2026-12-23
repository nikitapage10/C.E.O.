import { existsSync, statSync } from "node:fs";
import { defaultCast, SAMPLE_AGENTS } from "@ceo/simulator";
import { describe, expect, it } from "vitest";
import { DESK_ONLY_ROUTES, PATHS } from "../../world/src/route.ts";
import { DESK_ROOMS, roomImage } from "./deskData.ts";
import { PORTRAITS } from "./portraits.ts";
import { BANNERS, roomImage2x } from "./RoomBanner.tsx";
import { ROOM_META } from "./roomPulse.ts";
import { systemsPageOf } from "../../../rooms/boiler/web/SystemsNav.tsx";

const file = (src: string) => new URL(`../../world/public${src}`, import.meta.url);

describe("room banners", () => {
  it("gives every Desk page past Home and Today, and each Boiler Room subpage, a banner from one of the Lattice's rooms", () => {
    // The Desk-only pages (the Annex, #618) have no Lattice room to take a still from, and lay themselves out without one.
    const pages: string[] = (Object.keys(PATHS) as (keyof typeof PATHS)[]).filter((r) => r !== "home" && r !== "today" && r !== "lattice" && !(DESK_ONLY_ROUTES as readonly string[]).includes(r));
    // The Boiler Room's subpages each carry the banner too.
    for (const sub of ["/boiler/controls", "/boiler/security", "/boiler/compliance", "/boiler/tokenomics"]) pages.push(systemsPageOf(sub));
    expect(Object.keys(BANNERS).sort()).toEqual(pages.sort());
    for (const { room } of Object.values(BANNERS)) expect(DESK_ROOMS[room]).toBeDefined();
  });

  it("has each banner's still on disk, at 1x and 2x, and not too heavy (run scripts/desk-images.mjs --only=rooms)", () => {
    for (const { room } of Object.values(BANNERS)) {
      for (const src of [roomImage(room), roomImage2x(room)]) {
        expect(existsSync(file(src)), src).toBe(true);
        expect(statSync(file(src)).size, src).toBeLessThan(400 * 1024);
      }
    }
  });

  it("speaks in the room's voice: a keeper of that room, in their own words from the cast", () => {
    const cast = defaultCast();
    for (const { room, voice } of Object.values(BANNERS)) {
      const agent = SAMPLE_AGENTS.find((a) => a.id === voice.id);
      expect(agent, voice.id).toBeDefined();
      expect(agent!.home.room).toBe(room);
      expect(voice.line).toBe(cast.profiles[voice.id]!.personality.catchphrase);
      expect(PORTRAITS[voice.id]?.name).toBe(agent!.name);
    }
  });

  it("puts the Pessimist on the Boiler Room banner and Clause on Compliance", () => {
    expect(BANNERS.boiler.voice.id).toBe("soot");
    expect(BANNERS.compliance.voice.id).toBe("clause");
  });

  it("has a portrait on disk for every room's submind, the face on its pipe", () => {
    for (const { submind } of Object.values(ROOM_META)) expect(existsSync(file(`/desk/agent-${submind.id}.webp`)), submind.id).toBe(true);
  });
});
