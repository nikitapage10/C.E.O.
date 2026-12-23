import type { RoomTool } from "@ceo/engine/tools";

/**
 * Skippy's own tools on Today (#646): his private memory of Nikita, behind the passkey (api/_skippy/agent/memory.ts).
 * Looking things up (and at the screen, #1027) changes nothing; saving or forgetting a fact waits for Nikita's Yes tap. And the Things to buy list
 * (#735, api/_haven/list.ts), shown with every list on Today. Data only.
 */
export const TOOLS: readonly RoomTool[] = [
  {
    name: "buy_add",
    room: "today",
    title: "Add to Things to buy",
    description:
      "Put things that aren't groceries on the Things to buy list (his Amazon list: a phone charger, batteries, a desk lamp), one item per entry, in plain words. Use it when he says Amazon, \"things to buy\" or \"I need to buy\" something that isn't food. Groceries go on kitchen_add. Nothing is bought.",
    input: { type: "object", properties: { items: { type: "array", items: { type: "string", maxLength: 60 }, maxItems: 12 } }, required: ["items"], additionalProperties: false },
    effect: "write",
  },
  {
    name: "look_at_screen",
    room: "today",
    title: "Looked at the screen",
    description:
      "See the page Nikita is looking at, as a picture. <screen> already says the room, the tab and the open item: use it first, and call this only when that isn't enough: he points at something visual (\"this glitch\", \"that weird box\", \"what's wrong here\", \"why does this look off\"), or \"this\" can't be worked out from <screen>. Always call it before filing a fix for something on his screen with implement_it, so the Builder gets the picture. The page is captured in his browser without asking him and kept privately; never on the phone shortcut or a call.",
    input: { type: "object", properties: {}, required: [], additionalProperties: false },
    effect: "read",
  },
  {
    name: "memory_lookup",
    room: "today",
    title: "Looked in my memory",
    description:
      "Search your private memory of Nikita (knowledge pages by topic and facts he confirmed) when an answer depends on who he is, what he likes, what he told you before or what was decided. Returns matching titles and summaries with their ids; call memory_read with an id for the whole page. Never needed for live room data.",
    input: { type: "object", properties: { query: { type: "string", maxLength: 120, description: "A few words: the topic or the thing to find." } }, required: ["query"], additionalProperties: false },
    effect: "read",
  },
  {
    name: "memory_read",
    room: "today",
    title: "Read a memory page",
    description: "Read one whole knowledge page or fact from your memory, by the id memory_lookup gave.",
    input: { type: "object", properties: { id: { type: "string", maxLength: 24 } }, required: ["id"], additionalProperties: false },
    effect: "read",
  },
  {
    name: "list_remove",
    room: "today",
    title: "Took it off the list",
    description:
      "Take things off one of his lists when he asks (\"take the rain jacket off my Amazon list\", \"remove milk from the groceries\", \"I already bought the charger\"): list \"buy\" is Things to buy (his Amazon list), \"kitchen\" is the grocery list. Items in plain words; close matches are found. The closet's wish list has its own tool (closet_wish). He can put one back from the list for ten minutes.",
    input: {
      type: "object",
      properties: { list: { type: "string", enum: ["buy", "kitchen"] }, items: { type: "array", items: { type: "string", maxLength: 60 }, maxItems: 12 } },
      required: ["list", "items"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "drive_find",
    room: "today",
    title: "Searched his Drive",
    description:
      "Find files in his Google Drive by a word in their name or their text (\"the apartment checklist\", \"pitch deck\"), or with words \"\" the files he touched last. Names, kinds and dates only, newest first, each with an id for drive_read. Read only. Files about money, legal or health matters and identity papers are kept out and only counted.",
    input: { type: "object", properties: { words: { type: "string" } }, required: ["words"], additionalProperties: false },
    effect: "read",
  },
  {
    name: "drive_read",
    room: "today",
    title: "Read a file in his Drive",
    description: "Read one file from his Google Drive as text, by the id drive_find gave: a Google Doc, Sheet or Slides file, or a plain text file (not a PDF or an image). Read only: nothing in Drive can be changed. A file about money, legal or health matters stays out.",
    input: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    effect: "read",
  },
  {
    name: "drive_time",
    room: "today",
    title: "Looked up the drive",
    description:
      "How long a drive usually takes by car, in minutes, looked up on the web. Call it before blocking any drive on the calendar: never guess a drive. Give each end as a town, airport or landmark with its state (\"West Orange, NJ\", \"LaGuardia Airport\"), never a street address or a person's name. It reads the web in a room of its own, so calendar_add still works after it.",
    input: {
      type: "object",
      properties: {
        from: { type: "string", maxLength: 80, description: "Where the drive starts: a town, airport or landmark. No street address." },
        to: { type: "string", maxLength: 80, description: "Where it ends: a town, airport or landmark. No street address." },
        leaveAt: { type: "string", maxLength: 16, description: "When he would leave, local to his calendar, as YYYY-MM-DDTHH:MM, so the traffic for that hour is used. Left out: now." },
      },
      required: ["from", "to"],
      additionalProperties: false,
    },
    effect: "read",
  },
  {
    name: "flight_status",
    room: "today",
    title: "Checked the flight",
    description: "A flight's live status and when it is due at the gate, by its flight number (\"UA1234\"). near is the local time he expects it, as YYYY-MM-DDTHH:MM, so the right day's flight is found. Call it before timing anything around a flight: never trust a time he remembers over the live one, and tell him when they differ.",
    input: {
      type: "object",
      properties: {
        flight: { type: "string", maxLength: 10, description: "The flight number, airline code first: UA1234." },
        near: { type: "string", maxLength: 16, description: "Roughly when it lands, local to his calendar, as YYYY-MM-DDTHH:MM." },
      },
      required: ["flight", "near"],
      additionalProperties: false,
    },
    effect: "read",
  },
  {
    name: "trip_add",
    room: "today",
    title: "Added the trip and set a watch on it",
    description:
      "Put a trip he has to drive to on his calendar, all in one step: an airport pickup, an appointment across town, anything at a set time somewhere else. It checks the flight's live arrival (when he is meeting one) and uses it as the start, looks up the drive for the hour he would leave, adds the entry with the drive blocked, and sets a watch that keeps the leave time right and pings him if it moves. Use this, not calendar_add, whenever there is a drive. start is local, as YYYY-MM-DDTHH:MM (for a flight, when he expects it to land). from and to are a town with its state, an airport or a landmark, never a street address: for his own places give the town. Say back what it returns: the flight, the real drive time and whether it allows for traffic, when to leave, and that it is watched.",
    input: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 120, description: "The entry's title, e.g. \"Pick up Sam at the airport\"." },
        start: { type: "string", maxLength: 16, description: "Local start, as YYYY-MM-DDTHH:MM. For a flight: when it is expected to land. When he gave a flight but no landing time: the day at 12:00, with findTime true." },
        findTime: { type: "boolean", description: "True when he named a flight and did NOT say when it lands: the landing time is then the flight's own, looked up now or dug out in the background. Never ask him for the time first." },
        minutes: { type: "integer", minimum: 5, maximum: 720, description: "How long he is there. Left out: an hour." },
        from: { type: "string", maxLength: 80, description: "Where he drives from: a town with its state. No street address." },
        to: { type: "string", maxLength: 80, description: "Where he drives to: a town, airport or landmark." },
        flight: { type: "string", maxLength: 10, description: "The flight he is meeting, airline code first: UA1234. Left out when there is none." },
        who: { type: "string", maxLength: 80, description: "Who it is with or for." },
      },
      required: ["title", "start", "from", "to"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "dig_out",
    room: "today",
    title: "Started digging it out",
    description:
      "Keep looking for a fact after this turn ends. Use it when a lookup of yours (web_search, a status, a room's read) came up empty or there is no time left, and the answer exists out in the world: a time, a price, a schedule, a score, whether something is open. It is searched for in the background for minutes, with every source, again and again; when it is found his phone is pinged and the page shows and says it. Never for something a tool of yours can do right now, and never for anything about his health, money or home address.",
    input: {
      type: "object",
      properties: {
        question: { type: "string", maxLength: 300, description: "The whole question, standing on its own as a web search would need it: what, where, which day. Towns and public names only." },
        what: { type: "string", maxLength: 60, description: "What it is in a few words, for the page: \"the ferry timetable\"." },
      },
      required: ["question", "what"],
      additionalProperties: false,
    },
    // It only keeps a question to be searched for: the same reach as web_search itself, so it may follow one.
    effect: "read",
  },
  {
    name: "trips_watched",
    room: "today",
    title: "Looked at the trips being watched",
    description: "The trips you are watching for him right now: each one's start, when to leave, the drive time it is on, its flight, and when it is looked at next. For \"what are you watching\", \"when do I leave\", \"is the pickup still on time\".",
    input: { type: "object", properties: {}, required: [], additionalProperties: false },
    effect: "read",
  },
  {
    name: "trip_watch",
    room: "today",
    title: "Set a watch on the trip",
    description:
      "Keep the leave time right for a trip that is ALREADY on his calendar (a new one goes through trip_add, which sets its own watch). It times the drive now with traffic, sets the drive block on the calendar to the real time, and then checks again by itself, more often as it nears: when the flight or the traffic moves the leave time, the calendar entries move and his phone is pinged. title is the entry's title exactly as you added it, start its start. from and to are towns, airports or landmarks, never a street address. Give flight when he is meeting one. Say back what it returns: the real drive time, when to leave, and that it is being watched.",
    input: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 120, description: "The calendar entry's title, exactly as added." },
        start: { type: "string", maxLength: 16, description: "The entry's start, local, as YYYY-MM-DDTHH:MM." },
        from: { type: "string", maxLength: 80, description: "Where he drives from: a town with its state. No street address." },
        to: { type: "string", maxLength: 80, description: "Where he drives to: a town, airport or landmark." },
        flight: { type: "string", maxLength: 10, description: "The flight he is meeting, as UA1234. Left out when there is none." },
        travelMinutes: { type: "integer", minimum: 0, maximum: 180, description: "The drive minutes you blocked with calendar_add, when you did." },
      },
      required: ["title", "start", "from", "to"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "calendar_read",
    room: "today",
    title: "Looked at the calendar",
    description:
      "Read Nikita's Google Calendar: what is on between two local times (the next seven days when left out). It also says what day and time it is now on his calendar, so call it before working out a date like \"next Thursday\" and before every calendar_add, to see what is already on that day.",
    input: {
      type: "object",
      properties: {
        from: { type: "string", maxLength: 16, description: "Local start, as YYYY-MM-DDTHH:MM. Left out: now." },
        to: { type: "string", maxLength: 16, description: "Local end, as YYYY-MM-DDTHH:MM. Left out: seven days after the start." },
      },
      required: [],
      additionalProperties: false,
    },
    effect: "read",
  },
  {
    name: "calendar_add",
    room: "today",
    title: "Added to the calendar",
    description:
      "Add an appointment to Nikita's Google Calendar when he asks for one. Only once you know the day, the time and, for anything away from home, where: ask him for what is missing first, in one short question, and never guess a time. travelMinutes blocks the drive before and after as their own two entries; use what he says, what a rule of his or your notebook says for that place, or ask how long the drive is when it is somewhere new. Runs at once on his words; say back the day, the time and the drive you blocked.",
    input: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 120, description: "What it is, short: \"Haircut\"." },
        start: { type: "string", maxLength: 16, description: "Local start, as YYYY-MM-DDTHH:MM, worked out from the date calendar_read gave." },
        minutes: { type: "integer", minimum: 5, maximum: 720, description: "How long it runs. Left out: an hour." },
        where: { type: "string", maxLength: 160, description: "The place, when he gave one." },
        who: { type: "string", maxLength: 160, description: "Who it is with, when he said." },
        notes: { type: "string", maxLength: 400 },
        travelMinutes: { type: "integer", minimum: 0, maximum: 180, description: "Minutes to block before and after for the drive. 0 or left out: none." },
      },
      required: ["title", "start"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "calendar_remove",
    room: "today",
    title: "Took it off the calendar",
    description:
      "Take one appointment off Nikita's Google Calendar when he asks (\"remove that from my calendar\", \"cancel the haircut\", or when something you added should have been a to-do). Name it by its title; from and to narrow the stretch when more than one could fit (left out: today and the next two weeks). The drive blocks you added around it go too. It never guesses between two: it tells you to ask him which. He can bring it back from Google Calendar's bin for 30 days; say what you removed.",
    input: {
      type: "object",
      properties: {
        title: { type: "string", maxLength: 120, description: "The appointment's title, or the words in it." },
        from: { type: "string", maxLength: 16, description: "Local start of the stretch to look in, as YYYY-MM-DDTHH:MM." },
        to: { type: "string", maxLength: 16, description: "Local end of the stretch, as YYYY-MM-DDTHH:MM." },
      },
      required: ["title"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "todo_read",
    room: "today",
    title: "Looked at the to-do list",
    description: "Read Nikita's open to-dos, the list Today and the Haven show, with what is due when. For \"what do I have to do\", \"what's on my list\", and before ticking one off when you aren't sure of its words.",
    input: { type: "object", properties: {}, required: [], additionalProperties: false },
    effect: "read",
  },
  {
    name: "todo_add",
    room: "today",
    title: "Added to the to-do list",
    description:
      "Put things on Nikita's to-do list: anything he needs to do, remember or get done (\"I need to drop off my laundry\", \"remind me to\", \"add to my to-dos\", \"my tasks for tomorrow\"). One item for each thing, short and in his words with his slips cleaned up (\"Drop off laundry\", \"Find the Apple TV\", \"Pack for the trip home\"). When he says when, end the item with it in plain words (\"tomorrow\", \"tomorrow morning\", \"Friday at 3\") and it becomes due then and reminds him. Things to do are to-dos, not calendar entries: the calendar is only for things at a set time with a start and an end. Runs at once on his words; say back what you added.",
    input: {
      type: "object",
      properties: { items: { type: "array", items: { type: "string", maxLength: 200 }, maxItems: 12 } },
      required: ["items"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "todo_done",
    room: "today",
    title: "Ticked it off",
    description: "Tick off to-dos he says are done or no longer needed (\"I dropped off the laundry\", \"take packing off my list\"), named in plain words; close matches are found, and two that fit are asked about. A ticked one stays on the Desk for a week in case he wants it back.",
    input: {
      type: "object",
      properties: { items: { type: "array", items: { type: "string", maxLength: 200 }, maxItems: 12 } },
      required: ["items"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "conversation_search",
    room: "today",
    title: "Looked back through our conversations",
    description:
      "Search every conversation you and Nikita have had, kept for good, when he asks what was said, asked or decided before (\"what did we say about…\", \"when did I ask you…\", \"that thing from last month\") and the conversation so far, <core> and your notebook don't already answer it. Returns the best matching turns with their dates. Not for who he is or what he likes (memory_lookup).",
    input: {
      type: "object",
      properties: {
        query: { type: "string", maxLength: 120, description: "A few words that would have been said." },
        month: { type: "string", maxLength: 7, description: "Optional: only this month, as YYYY-MM." },
      },
      required: ["query"],
      additionalProperties: false,
    },
    effect: "read",
  },
  // The Desk's own library (#1141): the repo's public docs, lore, room manifests and dossiers, and the Foundry's open issues.
  {
    name: "desk_lookup",
    room: "today",
    title: "Looked in the Desk's library",
    description:
      "Search the Desk's own library when Nikita asks about C.E.O. itself: its lore (the Syntherion, the Lattice, Ilyr, the Houses, the cast and their dossiers, the subminds, pets, costumes), the rooms and what each does, how it is designed and built (the Azure setup, security, the Foundry's workflow, Skippy's own wiring, schemas and endpoints), and what is planned (the Foundry's open issues). Returns the top sections' titles, ids and short excerpts; call desk_read with an id for the whole section. Not for live numbers (a room's read) or Nikita himself (memory_lookup).",
    input: { type: "object", properties: { query: { type: "string", maxLength: 160, description: "A few keywords: the thing to find (\"Rocky Foundry\", \"Kernel subminds\", \"Azure deploy\")." } }, required: ["query"], additionalProperties: false },
    effect: "read",
  },
  {
    name: "desk_read",
    room: "today",
    title: "Read the Desk's library",
    description: "Read one section of the Desk's library in full (capped), by the id desk_lookup gave. A long section says the next part's id.",
    input: { type: "object", properties: { id: { type: "string", maxLength: 64 } }, required: ["id"], additionalProperties: false },
    effect: "read",
  },
  {
    name: "remember",
    room: "today",
    title: "Remember a fact",
    description:
      "Propose a fact about Nikita to keep in memory, when he says \"remember that…\" or tells you something lasting about himself. One plain sentence in his words. Saved at once on his words, and shown in the Cortex where he can fix or forget it. Never money, legal matters, IDs, account numbers or passwords.",
    input: {
      type: "object",
      properties: {
        fact: { type: "string", maxLength: 300, description: "The fact, one plain sentence." },
        topic: { type: "string", maxLength: 40, description: "One or two words: the topic it files under." },
      },
      required: ["fact", "topic"],
      additionalProperties: false,
    },
    effect: "write",
  },
  {
    name: "forget",
    room: "today",
    title: "Forget a fact",
    description: "Propose deleting one fact from your memory, by the id memory_lookup gave, when Nikita asks you to forget it. It is deleted only after he taps Yes.",
    input: { type: "object", properties: { id: { type: "string", maxLength: 24 } }, required: ["id"], additionalProperties: false },
    effect: "delete",
  },
];
