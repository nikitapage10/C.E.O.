/**
 * The rooms' tools, wired to the live site (#646): the reads, the memory, the Kitchen list, the home devices and the
 * GitHub issue "Implement it" files, from the server's own settings. Each piece loads only when a tool runs, so a
 * chat turn that calls no tool pays for none of it.
 *
 * Underscore folder: Vercel never serves it as a function.
 */

import { pickBlob, pickBlobIn } from "../../_blob.js";
import { skipTermsFrom } from "../../_email/filter.js";
import { githubToken } from "../../_github.js";
import { claudeKey } from "../../_world/claude.js";
import { BlobMemory } from "./memory.js";
import { SkippyNotes } from "./notes.js";
import { BlobPending } from "./pending.js";
import type { ToolHost } from "./tools.js";
import type { ActionId } from "../../_haven/devices/types.js";

type Env = Record<string, string | undefined>;

const GH = "https://api.github.com/repos/nikitapage10/C.E.O.";

export function liveHost(env: Env = process.env, now = Date.now()): ToolHost {
  const blob = pickBlob(env);
  /** The closet's own private container (api/_haven/closet.ts). */
  const closet = pickBlobIn(env.HAVEN_MEALS_CONTAINER?.trim() || "haven-meals", env);
  const skipTerms = skipTermsFrom(env.EMAIL_SKIP_TERMS);
  return {
    read: async (name) => {
      const route = await import("../toolroute.js");
      return route.readText(name, route.liveSources(env), Date.now());
    },
    memory: blob ? new BlobMemory(blob, skipTerms) : null,
    notes: blob ? new SkippyNotes(blob, skipTerms) : null,
    mail: blob
      ? async (which) => {
          const [{ pickEmailStore }, { storedMailSkipped }] = await Promise.all([import("../../_email/store.js"), import("../../_email/filter.js")]);
          const store = pickEmailStore(env);
          if (!store || !(await store.token().catch(() => null))) return { connected: false, items: [] };
          const { state } = await store.load();
          const items = state.items
            // The money and legal filter and the skip list run again here, over what is kept, before Skippy sees a word.
            .filter((m) => !m.done && !m.skipped && !m.closed && (m.kind === "needs-you" || (which === "all" && m.kind === "fyi")) && !storedMailSkipped(skipTerms, m))
            .sort((a, b) => b.at - a.at)
            .slice(0, 12)
            .map((m) => ({ from: m.from, subject: m.subject, summary: m.summary, action: m.action, needs: m.kind === "needs-you", at: m.at }));
          return { connected: true, items };
        }
      : null,
    drive: blob
      ? {
          find: async (words) => (await import("../../_haven/google/live.js")).driveFor(env).find(words),
          read: async (id) => (await import("../../_haven/google/live.js")).driveFor(env).read(id),
        }
      : null,
    listRemove: blob
      ? async (list, items) => {
          const { listOf } = await import("../../_haven/list.js");
          return listOf(blob, list).removeByName(items, Date.now());
        }
      : null,
    calendar: blob
      ? {
          read: async (from, to) => (await import("../../_haven/google/live.js")).calendarFor(env).read(from, to),
          add: async (ev) => (await import("../../_haven/google/live.js")).calendarFor(env).add(ev),
          remove: async (title, from, to) => (await import("../../_haven/google/live.js")).calendarFor(env).remove(title, from, to),
        }
      : null,
    driveTime:
      claudeKey(env) || env.GOOGLE_ROUTES_KEY || env.TOMTOM_API_KEY
        ? async (from, to, leaveAt) => {
            const live = await import("./tripLive.js");
            const z = leaveAt ? await live.tripDeps(env)?.zone() : null;
            return live.driveFor(env)(from, to, z && leaveAt ? z.abs(leaveAt) : undefined);
          }
        : null,
    flightStatus: blob
      ? async (flight, near, send = true) => {
          const live = await import("./tripLive.js");
          const z = await live.tripDeps(env)?.zone();
          if (!z) return { ok: false, text: "His calendar's clock can't be read just now, so the flight's day can't be placed." };
          const got = await live.flightFor(env)(flight, z.abs(near));
          if (!got) {
            const dug = send ? await live.digFlight(env, flight, z.abs(near)).catch(() => null) : null;
            return dug ? { ok: true, text: dug } : { ok: false, text: "That flight's status could not be found. Check the number with him, and say you don't know its status: never guess." };
          }
          const { sayLocal } = await import("../../_haven/google/calendar.js");
          const say = (at: number) => sayLocal(z.local(at));
          return { ok: true, text: `Flight ${flight.toUpperCase()}: ${got.state}, due at the gate ${say(got.arrives)}${got.scheduled !== undefined && Math.abs(got.arrives - got.scheduled) >= 5 * 60_000 ? ` (timetable: ${say(got.scheduled)})` : ""}, in his calendar's time.${got.live ? "" : " From a web lookup, not a live feed."}` };
        }
      : null,
    tripAdd: blob ? async (ask, send = true) => (await import("./tripLive.js")).addTripLive(env, ask, send) : null,
    digOut: blob ? async (question, what) => (await import("./tripLive.js")).digAsk(env, question, what) : null,
    tripList: blob ? async () => (await import("./tripLive.js")).watchedTrips(env) : null,
    tripWatch: blob ? async (ask) => (await import("./tripLive.js")).watchTrip(env, ask) : null,
    todos: blob
      ? {
          read: async () => {
            const [{ BlobTodoStore }, { readTodos }] = await Promise.all([import("../../_today/store.js"), import("../../_today/skippyTodos.js")]);
            return readTodos(new BlobTodoStore(blob), Date.now());
          },
          add: async (items) => {
            const [{ BlobTodoStore }, { addTodos }] = await Promise.all([import("../../_today/store.js"), import("../../_today/skippyTodos.js")]);
            return addTodos(new BlobTodoStore(blob), items, Date.now());
          },
          done: async (items) => {
            const [{ BlobTodoStore }, { doneTodos }] = await Promise.all([import("../../_today/store.js"), import("../../_today/skippyTodos.js")]);
            return doneTodos(new BlobTodoStore(blob), items, Date.now());
          },
        }
      : null,
    recall: blob
      ? async (query, month) => {
          const [{ BlobChatLog }, { recall, recallText }] = await Promise.all([import("../chatlog.js"), import("./recall.js")]);
          return recallText(await recall(new BlobChatLog(blob, skipTerms), query, month));
        }
      : null,
    kitchenAdd: blob
      ? async (items) => {
          const { KitchenList } = await import("../../_haven/list.js");
          return new KitchenList(blob).add(items, Date.now());
        }
      : null,
    lists: blob
      ? async () => {
          const { allLists } = await import("../../_haven/list.js");
          return (await allLists(blob, Date.now())).map((l) => ({ name: l.name, items: l.items.filter((i) => !i.done).map((i) => i.name) }));
        }
      : null,
    plants: blob
      ? {
          read: async () => {
            const { plantView, plantWords, syncPlants } = await import("../../_haven/plants.js");
            await syncPlants(blob, Date.now()).catch(() => undefined);
            return plantWords(await plantView(blob), Date.now());
          },
          fill: async (which, damp) => (await import("../../_haven/plants.js")).fillByWord(blob, which, Date.now(), damp),
        }
      : null,
    // The closet's wish list (api/_haven/wishlist.ts): what he wants to buy for his wardrobe, never the grocery list.
    wishes: closet
      ? {
          read: async () => {
            const { readWishes, wishWords } = await import("../../_haven/wishlist.js");
            return wishWords(await readWishes(closet));
          },
          add: async (items) => (await import("../../_haven/wishlist.js")).addWishes(closet, items, Date.now()).then((r) => ({ added: r.added.map((w) => w.text), had: r.had, full: r.full })),
          remove: async (which) => (await (await import("../../_haven/wishlist.js")).removeWish(closet, which))?.text ?? null,
        }
      : null,
    closet: closet
      ? {
          outfit: async (day, occasion) => (await import("../../_haven/closetTalk.js")).outfitWords(env, day === "tomorrow", occasion, Date.now()),
          log: async (action, pieces) => (await import("../../_haven/closetTalk.js")).logPieces(closet, action, pieces, Date.now()),
        }
      : null,
    // The package room (#1353): the shelf is sealed, so it needs its key as well as the store.
    packages:
      blob && env.GMAIL_TOKEN_KEY
        ? {
            read: async () => {
              const { shelfFromEnv, shelfText } = await import("../../_haven/packages.js");
              const shelf = await shelfFromEnv(env)?.read();
              return shelf ? shelfText(shelf, Date.now()) : "The package room isn't set up on this copy.";
            },
            picked: async () => {
              const { shelfFromEnv, markPicked } = await import("../../_haven/packages.js");
              const shelf = shelfFromEnv(env);
              return shelf ? markPicked(shelf, "all", Date.now()) : 0;
            },
          }
        : null,
    // The Spire's ideas (#1374): sealed under the home key.
    ideas:
      blob && env.HOME_TOKEN_KEY
        ? {
            read: async () => {
              const { ideasFromEnv, ideasText } = await import("../../_spire/ideas.js");
              const ideas = await ideasFromEnv(env)?.read();
              return ideas ? ideasText(ideas) : "The Spire's ideas aren't set up on this copy.";
            },
            note: async (idea) => {
              const { ideasFromEnv, noteIdea } = await import("../../_spire/ideas.js");
              const store = ideasFromEnv(env);
              return store ? noteIdea(store, idea, Date.now()) : null;
            },
          }
        : null,
    // Frontier (#1381): his places are Home's items.
    frontier: blob
      ? {
          read: async (about) => (await import("../../_frontier/places.js")).frontierFor(env)?.read(about) ?? "Frontier isn't set up on this copy.",
          add: async (i) => (await import("../../_frontier/places.js")).frontierFor(env)?.add(i) ?? null,
          remember: async (i) => (await import("../../_frontier/places.js")).frontierFor(env)?.remember(i) ?? "Frontier isn't set up on this copy.",
        }
      : null,
    // The check-in on Home (#1394).
    feel: blob
      ? {
          read: async (days) => (await import("../../_home/feel.js")).feelFor(env)?.read(days) ?? "The check-in isn't set up on this copy.",
          mark: async (i) => (await import("../../_home/feel.js")).feelFor(env)?.mark(i) ?? { ok: false, text: "The check-in isn't set up on this copy." },
          undo: async () => (await import("../../_home/feel.js")).feelFor(env)?.undo() ?? { ok: false, text: "The check-in isn't set up on this copy." },
        }
      : null,
    // The Workshop (#1366): the bench is sealed under the home key.
    workshop:
      blob && env.HOME_TOKEN_KEY
        ? {
            read: async () => {
              const { benchFromEnv, benchText } = await import("../../_workshop/workshop.js");
              const bench = await benchFromEnv(env)?.read();
              return bench ? benchText(bench, Date.now()) : "The Workshop isn't set up on this copy.";
            },
            add: async (title) => {
              const { benchFromEnv, addJob } = await import("../../_workshop/workshop.js");
              const store = benchFromEnv(env);
              return store ? addJob(store, title, Date.now()) : null;
            },
          }
        : null,
    buyAdd: blob
      ? async (items) => {
          const { listOf } = await import("../../_haven/list.js");
          return listOf(blob, "buy").add(items, Date.now());
        }
      : null,
    meals: blob
      ? {
          read: async () => new (await import("../../_haven/meals.js")).MealsStore(blob).read(),
          edit: async (edit) => new (await import("../../_haven/meals.js")).MealsStore(blob).edit(edit, Date.now()),
          send: async () => (await import("../../_haven/meals.js")).sendWeek(blob, Date.now()),
        }
      : null,
    cart: {
      now: async () => {
        const [{ cartNow }, { krogerDeps }] = await Promise.all([import("../../_haven/kroger/route.js"), import("../../_haven/kroger/live.js")]);
        return cartNow(krogerDeps(env));
      },
      send: async (picks) => {
        const [{ sendPicks }, { krogerDeps }] = await Promise.all([import("../../_haven/kroger/route.js"), import("../../_haven/kroger/live.js")]);
        return sendPicks(krogerDeps(env), picks);
      },
    },
    homeAct: async (req) => {
      const { homeFromEnv } = await import("../../_haven/devices/live.js");
      const home = homeFromEnv(env);
      if (!home) return { ok: false, say: "The home devices aren't set up on this copy yet." };
      return home.act({
        action: req.action as ActionId,
        via: req.via ?? "desk",
        ...(req.said && { said: req.said }),
        ...(req.rooms && { rooms: req.rooms }),
        ...(req.portions !== undefined && { portions: req.portions }),
        ...(req.plate !== undefined && { plate: req.plate }),
        ...(req.suction && { suction: req.suction }),
        ...(req.water && { water: req.water }),
        ...(req.tempF !== undefined && { tempF: req.tempF }),
      });
    },
    lights: {
      view: async () => (await lightsOf(env)).view(),
      byName: async (words) => (await lightsOf(env)).byName(words),
      set: async (id, on) => (await lightsOf(env)).set(id, on),
      scene: async (id) => (await lightsOf(env)).scene(id),
    },
    placeLight: blob
      ? async (name, at) => {
          const { PlanStore, spotIn } = await import("../../_haven/plan.js");
          const store = new PlanStore(blob);
          let spot: { x: number; y: number } | null = null;
          if (at && "room" in at) {
            const plan = await store.read();
            if (!plan) return { ok: false, say: "There's no floor plan saved yet." };
            spot = spotIn(plan, at.room, at.where);
            if (!spot) return { ok: false, say: `No room on the plan is called ${at.room.slice(0, 40)}. Use a room's name as the Haven shows it.` };
          } else if (at) spot = at;
          const got = await store.placeLight(name, spot);
          if (got === "no-plan") return { ok: false, say: "There's no floor plan saved yet." };
          if (got === "bad") return { ok: false, say: "That spot didn't take: the map holds as many lights as it can." };
          const words = at && "room" in at ? ` in ${at.room.slice(0, 40)}${at.where === "middle" ? "" : ` (${WHERE_WORDS[at.where]})`}` : "";
          return { ok: true, say: spot ? `${name} is on the map${words}.` : `${name} is off the map.` };
        }
      : null,
    fileIssue: async (title, body) => {
      const token = await githubToken("issues");
      if (!token) return null;
      const res = await fetch(`${GH}/issues`, {
        method: "POST",
        headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28", "Content-Type": "application/json" },
        body: JSON.stringify({ title, body, labels: ["foundry", "foundry:chat"] }),
      });
      return res.ok ? ((await res.json()) as { number: number }).number : null;
    },
    // The Desk library's plans (#1141): the Foundry's open issues, read with the read token and kept ten minutes.
    plans: async () => (await import("../desk.js")).livePlans(),
    // DoorDash by voice or chat (#1195, phase 4): each call builds its deps then, so the clock is the call's own.
    doordash: {
      search: async (q) => (await doordashOf(env)).search(q),
      usuals: async () => (await doordashOf(env)).usuals(),
      status: async () => (await doordashOf(env)).status(),
      recent: async () => (await doordashOf(env)).recent(),
      prepare: async (input, who) => (await doordashOf(env)).prepare(input, who),
      confirm: async (who) => (await doordashOf(env)).confirm(who),
      addToCart: async (input, who) => (await doordashOf(env)).addToCart(input, who),
      cart: async () => (await doordashOf(env)).cart(),
      turnStarted: async (who) => (await doordashOf(env)).turnStarted(who),
      heard: async (who, id) => (await doordashOf(env)).heard(who, id),
    },
    skipTerms,
    now,
  };
}

/** Skippy's DoorDash tools (#1195), loaded only when one runs. */
async function doordashOf(env: Env) {
  return (await import("../../_haven/doordash/live.js")).doordashVoice(env);
}

const WHERE_WORDS: Record<string, string> = { n: "north wall", s: "south wall", e: "east wall", w: "west wall", ne: "north-east corner", nw: "north-west corner", se: "south-east corner", sw: "south-west corner" };

/** The lights (#931), loaded only when a lights tool runs; a stand-in that says so when their keys aren't set. */
async function lightsOf(env: Env) {
  const { lightsFromEnv } = await import("../../_haven/lights/live.js");
  const got = lightsFromEnv(env);
  if (got) return got;
  const no = { ok: false as const, code: "not-set-up" as const, say: "The lights aren't set up on this copy yet." };
  return {
    view: async () => ({ vendors: { switchbot: "waiting" as const, govee: "waiting" as const }, lights: [], scenes: [], remotes: [] }),
    byName: async () => null,
    set: async () => no,
    scene: async () => no,
  };
}

/** The pending taps' store, or null without the private store. */
export const livePending = (env: Env = process.env) => {
  const blob = pickBlob(env);
  return blob ? new BlobPending(blob) : null;
};
