# Home devices: the vacuum, the cat's feeders and fountain, the Litter-Robot, the thermostat

Since #637 also the Google Nest thermostat and Google Tasks' "Shopping" list, and since #664 Send to King Soopers (see
["Nest, Google Tasks and King Soopers"](#nest-google-tasks-and-king-soopers) below). Since #1195 the Kitchen also signs
in to DoorDash, through DoorDash's own CLI (see ["DoorDash"](#doordash) below).

Nikita's home devices, read and run straight from the Azure Function App (#632; Nikita, 2026-11-04: "integrate
directly, not through Home Assistant", "Vacuum, go clean the kitchen", "Feed the cat a portion", "Run a litter clean
cycle"). **Azure copy only**: every login lives in its Key Vault or sealed in its private store, and nothing here
runs on Vercel.

| Device | Vendor client | How it signs in | How it talks |
| --- | --- | --- | --- |
| Roborock Qrevo (vacuum, dock in the Hall) | [`api/_haven/devices/roborock.ts`](../api/_haven/devices/roborock.ts) | **Connect Roborock** on the Desk: an emailed code | Roborock's cloud API for the home and room names, then its MQTT broker over TLS, each message AES-encrypted with the device's own key |
| Petlibro dry food feeder, wet food feeder, water fountain (kitchen) | [`api/_haven/devices/petlibro.ts`](../api/_haven/devices/petlibro.ts) | Email and login digest (MD5, made at setup), Key Vault secrets | Petlibro's cloud REST API (US region) |
| Whisker Litter-Robot 5 Pro (Corridor, by the Studio) | [`api/_haven/devices/whisker.ts`](../api/_haven/devices/whisker.ts) | Email and SRP digest (made at setup), Key Vault secrets, signed in with Cognito SRP ([`cognito.ts`](../api/_haven/devices/cognito.ts)) | Whisker's Litter-Robot 5 REST API |

None of the three has an official public API. The clients follow the paths the open-source Home Assistant
integrations use (python-roborock, the Petlibro integration, pylitterbot's LR5 support), ported to TypeScript with no
new npm packages (the MQTT client is a few dozen lines over `node:tls`, [`mqtt.ts`](../api/_haven/devices/mqtt.ts)).

## What each device can read and do

| Device | Reads | Actions |
| --- | --- | --- |
| Thermostat (Nest) | inside temperature, humidity, mode, set point(s), eco, heating or cooling | **±1°**, **mode** (only the modes it offers) |
| Vacuum | state (docked, cleaning, returning, paused, charging…), battery, alerts (bin missing, dock bin problems, clean water tank empty or low, dirty water tank full, "needs a look" for any other error code), its map's room names | Start, Pause, Dock, **clean named rooms** (`app_segment_clean` with the map's segment ids, matched to the room names from the Roborock app); an optional mode word for a start or rooms clean: quiet or max suction, vacuum only or mop too |
| Dry food feeder | online, food low, last feed, manual portions today and the cap; today's amount (in the app's unit; a portion is 1/12 cup) and feedings, and today's schedule (time, portions, on or off, served / skipped / next) (#685) | **Feed N portions** (`portions`, 1 to 6; every portion counts against the cap) |
| Wet food feeder | online, lid open or closed, which bowl is in front, its three bowls always drawn (the one in front, and each bowl's meal from the Petlibro plan: served / feeding now / next / later with its window and name; "No schedule visible to the Haven's account" when the plan doesn't come back, with the device list's own next meal when it sends one), a folded **Plan read** line for the signed-in Desk (the plan read's counts and key names, never a value), openings today and the cap; today's eating visits and eating time when the feeder reports them (#685) | **Open for 2 hours** (opens the bowl in front; it closes itself two hours later, #713), **Two more hours** while it's open, **Close** (shuts it now), **Next bowl** / **bowl N** (`wet.rotate`), **Close the lid** (`wet.close`); asking Skippy what's in the wet feeder still answers (`wet.status`) |
| Fountain | online, water level, filter life left, alerts (water low, filter due, needs a clean); today's intake (mL, shown in oz), visits and average visit, and the days until the filter change and the clean (overdue in ember) (#685) | none |
| Litter-Robot 5 Pro | state (ready, cycling, cat inside, drawer full, paused, offline…), waste drawer %, litter level %, last visit, alerts (drawer full, drawer out, bonnet off, sensors need a wipe, litter low) | **Clean now** (a clean cycle) |

On the Desk's Haven (#718, #1377), tapping a device's card in the console opens its controls beside it: Roborock (the rooms
picked on the floor plan, a mode word, clean everywhere, pause, dock), Petlibro (the dry feeder's portions, the wet
tray's open, next bowl, close and what's in it, the fountain's readings) and Whisker (a clean cycle). They are the
actions below, nothing new, through the same rails. The Climate dial holds a change three seconds after the last turn
or tap and sends it once, with Cancel and Send now while it waits.

## The API

- `GET /api/haven/devices`: a passkey session or a phone key in `x-ceo-phone-key` ([HEY-SKIPPY.md](HEY-SKIPPY.md)). Every device's
  reading, each vendor's state (`waiting`, `live`, `down`) and the feed cap.
- `GET /api/haven/devices?view=status`: public. Each vendor's state and each device's kind and state; never a name,
  model, place, room or serial.
- `POST /api/haven/devices/action` `{ action, device?, rooms? }`: a passkey session or a phone key. `action` is one of
  `vacuum.start`, `vacuum.pause`, `vacuum.dock`, `vacuum.rooms`, `feeder.feed`, `wet.open`, `wet.rotate`, `wet.close`,
  `wet.status`, `litter.clean`, `thermostat.set`, `thermostat.mode`. Their own fields: `portions` (dry feeder),
  `plate` (wet.rotate, 1 to 3), `suction` (`quiet`, `max`) and `water` (`off`, `on`) for the vacuum, `tempF` (or
  `heatF` and `coolF` in heat-and-cool) and `mode` for the thermostat. Answers
  `{ ok, say, code? }`: 200 done, 409 a rail said no, 502 the vendor failed, 503 not connected.
- `POST /api/haven/devices/connect`: passkey session only (a bearer is refused). Connect Roborock: `send` (email),
  `code`, `disconnect`.
- `GET /api/haven/devices/map?device=<id>`: passkey session only (a bearer or phone key is refused). The vacuum's live
  run (#814): `{ state: "idle" }` when it isn't out, else `{ map }` (rooms, walls, path, robot, dock), decoded from
  `get_map_v1` ([`roborockMap.ts`](../api/_haven/devices/roborockMap.ts)). It is the home's floor plan: read on request
  while the Hall is open and the vacuum is out (every 4 s), never stored or logged. The Hall page draws it
  ([`LiveRun.tsx`](../rooms/haven/web/LiveRun.tsx)) and shows nothing when there is no run. The 3D house reads it too
  (#1358), only while it is on screen with nothing open over it and the vacuum is out: the page lines the map up with the
  floor plan by the rooms' names ([`vacuumPlace.ts`](../rooms/haven/web/vacuumPlace.ts)) and the robot drives from
  reading to reading ([`vacuumLive.ts`](../rooms/haven/web/vacuumLive.ts)).
  With `&last=1`: what it remembers on its dock, `{ log, map? }` ([`vacuumLog.ts`](../api/_haven/devices/vacuumLog.ts)): its last
  clean, totals and parts from `get_clean_summary`, `get_clean_record` and `get_consumable`, and its map with the path it last
  drove. Read-only, once when the Hall opens on a docked vacuum, as private as the live map. What it didn't say is left out.
- `GET /api/haven/sky`: passkey session only. The weather outside now where Nikita is, for every page (#1358, #1386,
  [`sky.ts`](../api/_haven/sky.ts)): the nearest National Weather Service station's latest observation, Open-Meteo when
  there is none and for snow on the ground. No key, no new setting; kept 10 minutes. Only a place's rounded coordinates
  go out, never an address. The answer is `{ sky, here, homeSky? }` (`homeSky`, his home's own, only while he is away; the Haven shows that one): `sky` is null when nothing answers, `here` is the place to a
  tenth of a degree, its time zone and how it is known ([`here.ts`](../api/_haven/here.ts): his phone's position, else his
  phone's clock with today's trip, else today's trip, else home).
- `POST /api/haven/sky`: passkey session only, `{ lat, lon, zone }`, from his phone or Mac. The position is rounded to a
  tenth of a degree (a town) before it is stored, only the latest is kept (`desk/here.json`, 48 hours), never a trail.
  A page sends a position only when he has already allowed it in that browser; otherwise a phone sends its time zone alone.
- Every surface reaches the devices through Skippy's one brain (#926, [SKIPPY.md](SKIPPY.md), "One brain on every
  surface"): the phone, hold L or the mic on any Desk page, the Senate's floor and a Talk call. Plain words ("vacuum
  the kitchen", "vacuum, go home", "pause the vacuum", "feed the cat 2 portions", "dispense one portion of dry food",
  "give the cat wet food", "next bowl", "switch the wet feeder to tray 2", "what's in the wet feeder", "open the
  wet-food feeder", "close the wet feeder", "clean the kitchen on max, vacuum only", "run a litter clean cycle") run
  with no model call (the rules tier, [`api/_skippy/agent/words.ts`](../api/_skippy/agent/words.ts), from Hey Skippy's
  [`classify.ts`](../api/_haven/classify.ts)); anything else is the fast pass's `home_device` tool, which runs on
  Nikita's own spoken words. Typed in the Desk's chat, a device still waits for the Yes tap.
- `home_status` (and `read_haven` on a Talk call) reads the home in a few lines, the thermostat first ("It's 71°F
  inside with 40% humidity; the heat is set to 70°F"): the live view inside 1.5 s, else the last good lines kept in the
  private store (`haven/devices/home-lines.json`, at most once a minute), said with their age past two minutes.

## Safety rails

Checked on the server, before the vendor is called, whoever asks ([`rails.ts`](../api/_haven/devices/rails.ts)):

- **Feeding.** At most `HOME_FEED_CAP` manual feeds a Mountain day **per feeder** (2 by default, 0 to 6): each dry
  portion counts as one (so "3 portions" takes three, and an ask past the cap is refused whole, with how many are
  left), one opening each on the wet feeder, counted separately. The count is taken before the vendor is called and
  given back if the call fails. Scheduled meals in the Petlibro app are not touched or counted.
- **The wet tray.** A turn (`platePositionChange`, one bowl counter-clockwise per call, 2 seconds apart, at most two
  turns) happens only with the lid closed; with it open the answer is "close it first" (`wet.close`, `stopFeedNow`).
  A turn serves nothing, so it isn't counted. The Function App keeps a small private note (`haven/wet-tray.json`:
  the bowl in front and the bowls opened from here today) and reads the plan from the Petlibro app; after a turn or an
  opening the reply warns when the next scheduled meal would open the wrong bowl or one already served today ("Heads
  up: bowl 3 is in front, but the next scheduled meal at 6pm is set for bowl 2."). It warns rather than turning back
  by itself, so a cat mid-meal never sees the tray move. Meals the schedule opened on its own aren't known to it.
- **The wet tray's two hours (#713; Nikita, 2026-11-04: "when I request to open the wet food tray, it opens it up for
  2 hours and then closes it").** An opening from here (`wet.open`, `manualFeedNow`) closes itself two hours later,
  rounded up to the next five minutes, and Skippy says when ("The wet food feeder's lid is open. It closes at
  6:15pm."). The phone speaks that line rather than staying quiet. The Function App keeps one private note
  (`haven/devices/wet-close.json`: the feeder's opaque id, the opening's `feedId` from the plan's `manualFeedId`
  just after the open, and the times), and the `haven_tasks` timer, every five minutes, closes it with `stopFeedNow`
  once it is due. Nothing waits in memory, so a restart or a cold start loses nothing. The Haven's wet feeder card
  reads "Open, closes at 6:15pm" (Mountain time). **Close** (or "close the wet feeder") shuts it now and cancels the
  timer. Asking to open again while it's open starts the two hours over, with no new opening and nothing counted. An
  open lid that came from the schedule or the Petlibro app is theirs: "open" is refused and nothing is timed. If a
  scheduled meal starts inside the two hours, the schedule wins and the auto-close is dropped, both when the tray opens
  and again at close time (a meal added in the app meanwhile). A close that can't get through (offline, Petlibro down)
  is tried on each tick for an hour, then dropped. Every auto-close is kept in the Council.
- **Thermostat.** Set points only from 60 to 80 °F in whole degrees (anything outside is refused before Google is
  called, so Nest never gets one), the cool point at least 3 °F above the heat point, only the modes it offers,
  nothing while it is off or in eco.
- **Litter.** A clean cycle starts only when the robot itself reports it is ready: online, idle, no cat inside (or in
  its wait after a visit), the drawer not full and the bonnet on. Otherwise Skippy says why.
- **Vacuum.** Start, pause, dock, and rooms only by the names on its map. An unknown or ambiguous room name is refused
  and Skippy lists the rooms it knows.
- **Every action is logged to the Council** (the Kernel's room log, marked from the Desk or the phone) and Skippy's
  `say` confirms it ("One portion is coming out of the dry food feeder. That's 1 of 2 today.").

## Privacy

- Device locations (Hall, kitchen, Corridor) and models are private metadata: the signed-in Desk shows them (masked by
  Hide), the public view and the Lattice never do.
- A device is named by an opaque id (an HMAC of the vendor and serial under a key derived from `HOME_TOKEN_KEY`),
  never its serial; serials, local keys and duids stay on the server.
- Logins and tokens: Petlibro and Whisker email and login digest only in the Key Vault (the passwords never reach
  Azure) (never settable from the Desk's
  Keys form); the Roborock login and every session token sealed with AES-256-GCM in the private store
  (`haven/devices/*.json`). No log line holds a credential, token, code, email, serial or device name.

## Nikita's one-time setup

After this change is deployed (the template adds the five Key Vault references and `HOME_FEED_CAP` on every deploy).

### 1. Azure Cloud Shell: the sealing key and the two logins (one paste)

> **What this does.** Services: Azure (the Key Vault and the Function App) and Whisker's sign-in service. It makes
> `home-token-key` (a random key that seals the device logins and names devices by an opaque id) if it isn't there
> yet. It asks for the Petlibro and Whisker email and password (passwords typed hidden, never printed or stored) and
> turns each password into the one-way digest that vendor's sign-in takes (Petlibro: MD5; Whisker: SRP's SHA-256
> digest, after asking Whisker for the account's sign-in id). It stores the emails and digests in the Key Vault, then
> restarts the Function App. Undo: delete the secrets in the vault and restart.

Open <https://shell.azure.com> (Bash) and paste:

```bash
KV=kv-ceo-besgu7fnckib2; if [ -n "$(az keyvault secret show --vault-name $KV -n home-token-key --query value -o tsv 2>/dev/null)" ]; then echo "kept home-token-key"; else az keyvault secret set --vault-name $KV -n home-token-key --value "$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')" -o none && echo "set home-token-key"; fi; read -rp "Petlibro email: " PE; read -rsp "Petlibro password: " PP; echo; read -rp "Whisker email: " WE; read -rsp "Whisker password: " WP; echo; if [ -n "$PE" ]; then PD=$(printf '%s' "$PP" | md5sum | cut -d' ' -f1); az keyvault secret set --vault-name $KV -n petlibro-email --value "$PE" -o none && az keyvault secret set --vault-name $KV -n petlibro-login-digest --value "$PD" -o none && echo "set petlibro"; fi; if [ -n "$WE" ]; then WU=$(curl -s https://cognito-idp.us-east-1.amazonaws.com/ -H 'Content-Type: application/x-amz-json-1.1' -H 'X-Amz-Target: AWSCognitoIdentityProviderService.InitiateAuth' -d "$(jq -nc --arg u "$WE" '{AuthFlow:"USER_SRP_AUTH",ClientId:"4552ujeu3aic90nf8qn53levmn",AuthParameters:{USERNAME:$u,SRP_A:"02"}}')" | jq -r '.ChallengeParameters.USER_ID_FOR_SRP // empty'); if [ -n "$WU" ]; then WD=$(printf '%s%s:%s' rjhNnZVAm "$WU" "$WP" | sha256sum | cut -d' ' -f1); az keyvault secret set --vault-name $KV -n whisker-email --value "$WE" -o none && az keyvault secret set --vault-name $KV -n whisker-srp-digest --value "$WD" -o none && echo "set whisker"; else echo "Whisker didn't answer with a sign-in id for that email; whisker skipped"; fi; fi; unset PP WP PD WD; az functionapp restart -g rg-ceo-prod -n func-ceo-besgu7fnckib2 -o none && echo "restarted; home devices reading"
```

The passwords never reach Azure: the Function App only ever holds the digests, which each vendor's sign-in accepts in
their place (so treat them like passwords; they are Key Vault secrets the site can't set or read back). Change a
password in the vendor's app, and run the paste again.

Leave an email empty to skip that vendor (it stays "waiting"). Petlibro lets one phone stay signed in per account,
so the app on the phone may be signed out once the Function App signs in; to keep both, make a second Petlibro
account, share the three devices to it from the app, and use that one here.

**When Petlibro or Whisker reads "down"** (#672), Boiler Room > Controls says why, signed in only (the public pages
keep the state alone), in fixed words, never the vendor's own answer:
- *no such account*: Petlibro answered 1101 (`MEMBER_NOT_EXIST`) for the email in the Key Vault. An account made with
  Apple or Google sign-in (or behind an Apple relay address) has no email and password to match: give it a password
  in the app, or use a second account, and run the paste again.
- *sign-in refused*: any other refusal of the digest (the password changed, or it is over Petlibro's 18 characters).
  Run the paste again. A refused sign-in is held off for 15 minutes, so a wrong digest never hammers the login.
- *signed out*: a fresh sign-in was taken back at once and no newer token is stored, so something outside C.E.O.
  holds the account's one session (the phone app, or another integration such as Home Assistant on the same
  account). Use a second account shared to the feeders, as above. A lapsed token (1009) on its own is not a fault:
  the client first takes a newer token another Function App instance stored, then signs in again. Only one instance
  signs in at a time (#683): it takes a 20-second lease in the private store (`haven/devices/petlibro.lease.json`,
  a time only), and the others wait for the token it stores instead of signing in over it, since every sign-in
  cancels the tokens before it.
- *no answer*: the vendor's cloud didn't answer; it tries again on the next read.

### 2. The Desk: Connect Roborock

> **What this does.** Service: Roborock. On the Desk (signed in with your passkey), **Today → Home → Connect
> Roborock**: enter the Roborock account email, Roborock emails you a code, enter it. The login comes back to the
> Function App, is sealed in the private store and never shown. **Disconnect** forgets it.

If Roborock says to accept its user agreement, open the Roborock app once, accept, and try again.

### The feed cap

`HOME_FEED_CAP` is a plain app setting (2 by default). To change it, set it on the Function App
(**Configuration → Application settings**, 0 to 6); each deploy keeps the live value.

## Nest, Google Tasks and King Soopers

Three more connections from the Function App (#637, #664), Azure only, each "waiting" on the Desk and in Systems until it
is set up (never a made-up reading):

| Connection | Code | What it does |
| --- | --- | --- |
| Google Nest thermostat | [`api/_haven/google/nest.ts`](../api/_haven/google/nest.ts) | Reads the thermostat through Google's Smart Device Management API and sets it, inside the rails above; every change, done or refused, goes to the Council. It sits on the Home chip beside the other devices. |
| Google Tasks quick-add | [`api/_haven/google/tasks.ts`](../api/_haven/google/tasks.ts) | Every five minutes, the open tasks in the Tasks list called "Shopping" (the name can be changed on the Desk) go onto the Kitchen list, then are marked completed in Tasks so they come over once. "Hey Google, add oat milk to my Shopping list in Google Tasks." |
| Send to King Soopers | [`api/_haven/kroger/`](../api/_haven/kroger/) | On the Haven's Kitchen page, each open list item is matched to a product at your home King Soopers through Kroger's public API (price and stock), you swap any pick, and **Send to King Soopers** adds the shown picks to your King Soopers cart and opens it. You check out (pickup or delivery) in the King Soopers app: nothing is bought from here. See ["King Soopers"](#king-soopers) below. |

- **Keys.** The Google OAuth client (`haven-google-client-id`, `haven-google-client-secret`), the Device Access
  project id (`haven-nest-project-id`) and the Kroger app (`kroger-client-id`, `kroger-client-secret`) live only in the Key Vault
  `kv-ceo-besgu7fnckib2`, read by the Function App; the Desk's Keys form can't set or read them. The two Google grants
  (Connect Nest, Connect Google Tasks) and the King Soopers cart grant are made on the Desk in a passkey session and sealed with `home-token-key` in
  the private store; the browser never sees a token, and no log line holds one.
- **Private.** Signed out, the Desk, `GET /api/haven/google?view=status` and `GET /api/haven/kroger?view=status` show
  each connection's state only (`waiting`, `live`, `down`) and counts; temperatures, list names, the ZIP, the store,
  items, prices and links need the passkey.
- **API.** `GET /api/haven/google` (passkey) and `POST /api/haven/google` `{ action: "connect" | "disconnect", grant:
  "nest" | "tasks" }`, `{ action: "tasks-list", title }`, `{ action: "tasks-sync" }`; Google comes back to
  `/api/haven/google-callback`. King Soopers is `GET`/`POST /api/haven/kroger` (actions in
  [`api/_haven/kroger/route.ts`](../api/_haven/kroger/route.ts)); Kroger comes back to `/api/haven/kroger-callback`.

### Nikita's setup for Nest and Google Tasks (browser and Cloud Shell only)

About fifteen minutes, from the PC's browser, signed in to Google as the account the Nest and Google Tasks belong to.
Nothing to install, no checkout.

#### A. Google Cloud: turn on two APIs and make the OAuth client (clicks)

> **What this does.** Service: Google Cloud, in the `CEO Relay` project Relay's Gmail already uses (any project works).
> It turns on the Smart Device Management and Google Tasks APIs and makes one more OAuth client, only for the Haven,
> whose id and secret go to the Key Vault in step C. Free; nothing is shared until you press Connect on the Desk.
> Undo: delete the client and turn the APIs off.

1. Open <https://console.cloud.google.com>, pick the `CEO Relay` project (top bar).
2. Top search bar: `Smart Device Management API` → **Enable**. Then `Google Tasks API` → **Enable**.
3. Left menu (☰) → **APIs & Services** → **OAuth consent screen** → **Data Access** → **Add or remove scopes** →
   filter `sdm.service`, tick `.../auth/sdm.service`; filter `tasks`, tick `.../auth/tasks` → **Update** → **Save**.
4. Left menu → **Clients** → **+ Create client** → Application type **Web application**, name `C.E.O. Haven` →
   **Authorized redirect URIs** → **+ Add URI** `https://ceo.nikita.page/api/haven/google-callback`, and **+ Add URI**
   `https://thankful-forest-019308c1e.5.azurestaticapps.net/api/haven/google-callback` → **Create**. Keep the **Client
   ID** and **Client secret** for step C (the secret is shown once); paste them nowhere else.

While the app is in **Testing**, Google ends a grant after 7 days and the Desk says "Reconnect". To stop that, as for
Relay: **Audience** → **Publish app** → **Confirm**, then click past "Google hasn't verified this app" when connecting.

#### B. Device Access (clicks)

> **What this does.** Service: Google's Device Access program. It lets your own OAuth client reach your own Nest;
> Google charges a **one-time, non-refundable US$5** for it. Undo: delete the Device Access project.

1. Open <https://console.nest.google.com/device-access>, accept the terms and pay the US$5 fee.
2. **Create project** → name `C.E.O.` → **OAuth client ID**: paste the Client ID from step A → skip **Events**
   (leave Pub/Sub off) → **Create project**. Copy the **Project ID** (a long id with dashes) for step C.
Skip it to leave the Nest "waiting".

#### C. Azure Cloud Shell: the three secrets (one paste)

> **What this does.** Services: Azure (the Key Vault and the Function App). It asks for the Google client ID, the
> client secret (typed hidden) and the Device Access project ID, stores each one
> that isn't empty in `kv-ceo-besgu7fnckib2`, points the Function App's settings at them and restarts it. Nothing is
> printed or written to a file. Free. Undo: delete the secrets and restart.

Open <https://shell.azure.com> (Bash) and paste:

```bash
KV=kv-ceo-besgu7fnckib2; RG=rg-ceo-prod; APP=func-ceo-besgu7fnckib2; read -rp "Google client ID: " GID; read -rsp "Google client secret: " GSEC; echo; read -rp "Device Access project ID: " NPID; S=(); put() { if [ -n "$3" ]; then az keyvault secret set --vault-name $KV -n "$1" --value "$3" -o none && S+=("$2=@Microsoft.KeyVault(VaultName=$KV;SecretName=$1)") && echo "set $1"; fi; }; put haven-google-client-id HAVEN_GOOGLE_CLIENT_ID "$GID"; put haven-google-client-secret HAVEN_GOOGLE_CLIENT_SECRET "$GSEC"; put haven-nest-project-id HAVEN_NEST_PROJECT_ID "$NPID"; unset GSEC; [ ${#S[@]} -gt 0 ] && az functionapp config appsettings set -g $RG -n $APP --settings "${S[@]}" -o none; az functionapp restart -g $RG -n $APP -o none && echo "restarted; Haven connections ready to connect"
```

Leave a prompt empty to skip it. The deploy template writes the same Key Vault references on every run
(`infra/resources.bicep`), so nothing changes then. `home-token-key` (from the devices' setup above) must already be
there: it seals the Google grants.

#### D. The Desk: Connect Nest and Connect Google Tasks

> **What this does.** Service: Google. On the Desk, signed in with your passkey, **Today → Home**: **Connect Nest**
> opens Google's Partner Connections page, where you pick the home and tick the thermostat to share; **Connect Google
> Tasks** opens Google's consent page for Tasks only. Each grant comes back to the Function App, sealed; **Disconnect**
> revokes and forgets it.

1. **Today → Home → Connect Nest** → pick your Google account → if Google says the app isn't verified, **Continue** →
   pick the home, turn on the thermostat → **Next** → **Allow**. Back on the Desk, the thermostat shows within a minute.
2. **Connect Google Tasks** → pick the account → **Continue** → **Allow**. The list read is "Shopping"; change the name
   under it if yours is called something else. **Check now** runs it at once; otherwise every five minutes.

3. **Connect Google Calendar** (Boiler Room → Controls → the house setup) → pick the account → **Continue** → **Allow**.
   One permission, `calendar.events`: Skippy reads what is on his own calendar and adds appointments when asked
   (`api/_haven/google/calendar.ts`, tools `calendar_read` and `calendar_add`). The Google Calendar API must be enabled
   in the Google Cloud project, and the scope added to its consent screen. Events about money or legal matters are read
   back as "Busy" with no words, and Skippy won't add one. `GET /api/haven/calendar?days=7` (passkey) gives the Desk's
   pages the days ahead, `?q=` searches a year each way, and `POST` (passkey) carries his own changes from the calendar
   page (`api/_haven/google/calendarPage.ts`, #1395): one entry at a time, never one that other people are on, and
   always without telling anyone.

If "Hey Google, add … to my shopping list" lands in Google Keep instead of Tasks for your account, say "… to my
Shopping list in Google Tasks", or make Tasks the default shopping list in the Google Home app if it offers it.

### King Soopers

Send to King Soopers (#664) uses Kroger's free public API (developer.kroger.com), since Instacart's developer platform
closed and MealMe offered only King Soopers here. Kroger's app **CEO Haven** is registered (Production; Cart,
Locations, Products and Profile) with both redirect URIs, `https://ceo.nikita.page/api/haven/kroger-callback` and
`https://thankful-forest-019308c1e.5.azurestaticapps.net/api/haven/kroger-callback`. Its id and secret are the Key
Vault secrets `kroger-client-id` and `kroger-client-secret`, read through the app settings `KROGER_CLIENT_ID` and
`KROGER_CLIENT_SECRET` (Key Vault references in `infra/resources.bicep`, so each deploy keeps them). Until both are
in, King Soopers shows "waiting".

On the Desk, signed in with your passkey. Setup is in **Boiler Room → Controls → Connections** (the house block):

1. Under **King Soopers**, type your ZIP → **Find stores** → **Use this** on your home store. The ZIP and the store
   stay in the Haven's private store, read only by your passkey; picking another store starts the picks over.
2. **Connect King Soopers** once: Kroger's sign-in, for the cart only. Kroger sends you back to Controls. The refresh
   token is sealed with `home-token-key`; **Disconnect** forgets it.

Then **Haven → Kitchen** (or **Order at King Soopers** on Today's Kitchen chip):

3. **Match N items at this store**: each open item gets the first in-stock product at that store, with its price (the sale price
   when there is one) and stock. **Swap** shows the other matches, or searches another way; untick an item to leave it
   out. A match is kept, so an item is looked up once (again after three days unless you chose it yourself).
4. **Quantities are checked** (#761, `api/_haven/kroger/review.ts`): once everything is matched, one Claude Haiku call
   reviews every pick against its list line ("garlic 30 cloves" against "Garlic · 1 ct" is ×3, "1 head ≈ 10 cloves"),
   flags anything short, way over or the wrong product, and may suggest a better pick from the matches already fetched.
   Only the list lines and the products' descriptions and sizes go to the model; it is counted in Skippy's month
   (`SKIPPY_BUDGET_USD`) and costs well under a tenth of a cent a list. Without the key, past the cap or on a failed call,
   plain unit math decides. **−/+** changes a count; **Re-check** asks again.
5. **Send N to King Soopers** adds exactly the picks shown, in those quantities, to your King Soopers cart and opens it.
   Pick pickup or delivery and check out in the King Soopers app. Nothing is bought from the Desk.

Each Shopping tab has a two-tap **Clear** ("Clear? Yes"). On King Soopers it forgets the matches only; what was already
sent stays in the King Soopers cart, which Kroger's API can add to but not empty. On List it clears the list and the
matches, and the week goes back to Plan with Finalize open again. Any change to the plan after finalizing also reopens
Finalize; matches for lines the changed plan no longer asks for are marked "plan changed" until the week is finalized
again, which takes those lines off the list.

Calls happen only on those taps (Kroger's limits: 10,000 product calls and 1,600 location calls a day, 5,000 cart calls
a day), never on a timer. `MEALME_API_KEY` (Key Vault `haven-mealme-key`) stays on the Function App, unread, from
before King Soopers replaced MealMe.

## DoorDash

DoorDash ordering from the Haven (#1195) is built in phases: **phase 0, Connect** (the sign-in), **phase 1,
Order** (now the Haven's own **DoorDash** tab, below), **phase 2, order-in in the meal plan** and **phase 3, DoorDash in
Shop** (below) are in. Nikita chose Azure for it: DoorDash's own beta CLI, `dd-cli` v0.2.6, runs inside the
existing Function App (Linux Flex Consumption, x86_64). No VM and no Mac. Decided for the ordering phases: a cap of
$1,000 per order and no weekly cap (Nikita, 2026-11-17).

- **The CLI.** [`scripts/fetch-dd-cli.sh`](../scripts/fetch-dd-cli.sh) downloads the release asset
  `dd-cli-v0.2.6-linux-amd64.tar.gz` from github.com/doordash-oss/doordash-cli in Deploy to Azure, refuses it unless
  its sha256 is the pinned `b6abad40…5ff051`, and unpacks it into `azure/vendor/dd-cli/` (gitignored, about 33 MB: the
  PyInstaller executable beside its `_internal/`). `azure/build.mjs` copies it into the package as `bin/dd-cli/`, and
  only warns when it isn't there, so a local build still works (DoorDash then shows "not set up").
- **The runner.** [`api/_haven/doordash/cli.ts`](../api/_haven/doordash/cli.ts) copies the folder to `/tmp` once per
  instance (the package mount may be read-only or noexec), makes it executable, and runs it with `execFile` (no
  shell): `--json-output` first, then the command, then `--intent "<plain goal>"` for a command that calls DoorDash
  (the sign-in and `auth` commands take none). The environment is PATH, a fresh HOME under `/tmp` for that one call,
  and `DD_CLI_ACCESS_TOKEN` only when a call needs the token. Logs carry the command and its exit code only.
- **Sign in to DoorDash** (Haven → Kitchen, the DoorDash card, your passkey): the button opens DoorDash's sign-in page
  in a new tab (`export-token --start`; only an https URL on `identity.doordash.com` is ever opened). Sign in there;
  the page ends on "localhost refused to connect", which is expected. Copy that page's whole address, paste it in
  **Paste the address the page landed on** and tap **Finish** within 10 minutes (`export-token --finish -`, the
  address on stdin). The card then says "Signed in, expires <time>", with **Sign out**.
- **Where it lives.** The token (about 72 hours; the CLI can't renew it without a browser, so sign in again when the
  card says expired) and its expiry are sealed with `home-token-key` in the private store
  (`haven/devices/doordash.json`). Between start and finish the CLI keeps its pending sign-in on the instance's disk
  (`~/.config/dd-cli/pending-login.json`: the PKCE verifier and state), and Flex may send the finish to another
  instance, so start seals that file in the private store (`haven/devices/doordash-pending.json`) for its 10 minutes
  and finish puts it back first. No new Key Vault secret.
- **API.** `GET /api/haven/doordash?view=status` is public and gives the state only (`not-set-up`, `signed-out`,
  `live`, `expired`); with a passkey session, and at `GET /api/haven/doordash`, also `expiresAt`. `POST
  /api/haven/doordash` (passkey session only; a phone key or bearer is refused) takes `{ action: "signin-start" }` →
  `{ url, until }`, `{ action: "signin-finish", pasted }` and `{ action: "signout" }`
  ([`api/_haven/doordash/route.ts`](../api/_haven/doordash/route.ts)). Trust boundary TB13 in
  [THREAT-MODEL.md](THREAT-MODEL.md).

### Order: the DoorDash tab (phase 1)

**DoorDash** (`/haven/kitchen/doordash`) is the other half of the kitchen, one word away in its title (**Meal prep /
DoorDash**) on the computer and the phone, and it never waits on the week's plan (Nikita, 2026-12-24). It wears the
kitchen's look (`ddtab.css`); only **Place order** is DoorDash's orange.

- **A meal.** Search and cuisines; then up to four past orders worth repeating now, each with its reason ("Your
  Wednesday place, 3 times"; [`picks.ts`](../api/_haven/doordash/picks.ts) reads the order history, no AI); **New to
  you** (well-rated places nearby he hasn't ordered from); **Order again**; and everything **Nearby**
  (`find-nearby-stores --max 16`, kept 20 minutes in the sealed file). A store's page has its picture, deals and menu.
- **Anything else.** Any grocery, drug or corner store that delivers (`grocery-stores`, kept 20 minutes): search it
  (`shop-find`, the CLI's `find-items`), tap an aisle, or tap a line of the Kitchen list. A list line bought this way is
  ticked off when the order is placed.
- **The cart** stays open beside the page on a computer, and is a bar and a sheet on a phone. **− / +** change a
  quantity (`qty`): more adds the difference, fewer takes the line out and adds it back with the choices it was made
  with (`made` on the stored cart), so a dish whose choices the Desk never saw can only be taken out. **Goes with it**
  offers what he had from there before, then the place's favorites, then sides and drinks. One cart at a time: adding
  from another store asks first.
- An order on its way shows on top (`order status`, every 15 s while it's processing, then every minute, half an hour
  at most, only on screen). **Orders** has the receipts.

Pictures are DoorDash's own: `parse.ts` looks under several field names (a store's `cover_image_url`, `cover_img_url`,
`header_image_url`, `image_url` and near ones, its `logo_url`, a dish's `image_url`, `img_url`, `photo_url`, an
`images` list, or an object with a `url`) and keeps only https on DoorDash's hosts or its `doordash-static` S3 bucket;
the page loads them lazily with no referrer. `?store=<id>` opens a store and `?shop=<id>` a shop. The meal plan's
order-in meals link here with `?slot=sat-dinner&week=<Monday>` (and `store` when one is remembered for that meal): the
tab says "Ordering for Saturday dinner", and a store's page offers **Remember for Saturday dinners** (the planner's
`order-store` edit). Signed out or expired, it shows the Sign in to DoorDash card in place of everything else. Every call is `POST /api/haven/doordash/order` (passkey session only; a phone key or
bearer is refused; [`api/_haven/doordash/order.ts`](../api/_haven/doordash/order.ts)), and each one runs one or two
CLI commands with a short `--intent` ("Nikita choosing a meal to order for himself from his home dashboard", and so on).

- **Tonight.** A search box (`search -q … --address-id <the default address>`; without a default address the tab says
  so instead of letting the CLI fall back to a location far away) and **Usuals**: the places in `order history` (180
  days) ordered from most, each with **Reorder** (`order reorder`, then straight to the preview, naming anything that
  fell off the old order) and **Menu**.
- **A store.** `menu` gives the sections and items (unavailable ones greyed, "schedule ahead" marked); tapping one reads
  its choices (`restaurant-item-details`), with each group's minimum and maximum, and a quantity. **Add to cart** runs
  `cart add-items` with the item and its option ids. Before the first add at a store, `cart list --store-id` checks for
  a cart Nikita already has open there (DoorDash allows one per store) and asks: **Use that cart** or **Start fresh**
  (`cart delete` first).
- **Cart.** `cart show`; **Remove** per line (`cart remove-item`; the CLI has no set-quantity, so a quantity changes by
  removing the line and adding it again); a promo code (`promo apply`); **Start over** (`cart delete`).
- **Preview.** `order preview`: the items, DoorDash's own breakdown (subtotal, fees, tax, credits), the total before tip
  (`net_total_before_tip`), **Delivery / Pick-up** (`--fulfillment`), **ASAP / Schedule** with DoorDash's delivery
  windows (`--scheduled-time`, the window's midpoint in UTC), **Standard / Priority** when the cart offers Priority
  (`--priority`), the tip (DoorDash's suggestions, no tip, or an amount; none on pick-up), the card by its name ("Visa
  ending in 4242"; a scheduled order names the default card from `payment-method list`), the address by its label, the
  ETA, and a PIN note when the drop-off needs one. One button: **Place order, $NN.NN**. A price holds 5 minutes, then
  the button becomes **Price it again**.
- **Place order.** The server takes it only for a preview it made in the last 5 minutes for the cart as it is now (any
  cart change drops the previews), with the same total (preview plus tip), and never over **$1,000** (Nikita's per-order
  cap). It takes a lease (`haven/devices/doordash-place.lease.json`) so two taps can't run together, prices the cart
  again with the same flags and card and refuses if the total or the card changed (showing the new price), marks the
  preview and the browser's one-time key spent, then runs `order submit --cart-uuid … --tip-cents N [--fulfillment]
  [--scheduled-time] [--priority] [--card-id <the previewed card>, ASAP only] --yes`. A second request with the same key
  gets the first outcome. Exit 5, a timeout, a service error, or a success with no order id may still have placed the
  order: it is **never retried**; the server reads `order history` once, says "placed" if it finds the order and "may
  have gone through, check Orders" if not, and holds that cart (no preview or Place from it) until **Start over**. A
  refusal (exit 7, an age-restricted item, an expired sign-in) places nothing and says why.
- **Orders.** `order history`; a recent order shows its `order status`; **Receipt** (`order receipt`: lines, totals and
  the card's last 4); **Reorder**. After Place, the tab follows the order with `order status` every 15 s while it's
  processing, then every minute, for at most half an hour and only while it's on screen, and shows **Open in
  DoorDash** when the CLI gives a tracking link (only https on doordash.com).
- **What's kept.** The open cart, the recent previews (with the priced card's id), a day of placements, the default
  address's id and label and an hour's history cache are sealed in the private store
  (`haven/devices/doordash-order.json`). The browser never gets the token, a card's id, the full address or the CLI's
  raw output: [`api/_haven/doordash/parse.ts`](../api/_haven/doordash/parse.ts) reads every answer as untrusted data
  (closed sets, capped strings, whole cents, https links only on DoorDash's hosts, pictures only on its hosts or its image bucket, `widget_type` and
  `assistant_instructions` ignored) and, when an answer can't be read, shows the CLI's plain-text message instead.
  Logs carry the command's words (never a flag's value) and its exit code. The public status, the Lattice and the
  Desk's Systems say nothing about orders.
- **Not here yet.** Skippy's `meals_night` tool doesn't offer the order-in reason yet; ordering through Skippy is phase 4, below.

### Order-in in the plan (phase 2)

"Order out for this meal, on the weekends": any meal in the week can be ordered in from DoorDash instead of cooked.
It builds on Skip (#788): order-in is a skip reason, **Order in** (`skip.dinner` / `skip.lunch` = `"order"` in the
planner file, `SKIP_REASONS` in `api/_haven/mealShape.ts`), so like any skipped meal it stays planned underneath, adds
nothing to the week's shopping (the Kitchen list, King Soopers and Shop's DoorDash tab all build from that list) and
nothing to cook, and Undo or the switch has it cooked again. No new way to place an order: Order now only opens the
Haven's DoorDash tab.

- **Plan.** A dinner's or a lunch's switches have **Order in** beside Skip and Skip day, and a skipped meal's reasons
  are Order in, Eating out and Leftovers. On the week's grid an order-in meal shows a quiet gold mark in its photo's
  place and the store remembered for it (else "DoorDash"); the header counts "N ordered in" apart from "skipped".
- **Order in on weekends** (Plan, under the week with no meal open; `orderIn.weekends` in the taste profile). **On by
  default**: every week planned from now on (Plan next week, + a week) has **Saturday's and Sunday's dinners** ordered
  in; lunches and weekdays are cooked as before. Turning it on orders in the weekend dinners of the draft weeks that
  are still cooked (not a HelloFresh night or one skipped for another reason); turning it off cooks the draft weeks'
  order-in weekend dinners again. A finalized week stays as it was shopped. With it on and the week shown still
  cooking a weekend dinner, **Order in every draft weekend** does the same without turning it off and on. Undo takes
  either back. A week planned before this change keeps its weekend as it was.
- **Cook.** Each order-in meal has a card on its day (today's is marked as before): "Dinner · Order in", the store
  remembered for it (else "Pick a place when you order") and **Order now** (not on a day gone by). The open meal in
  Plan has the same Order now.
- **Order now** is a link to the Haven's DoorDash tab, `/haven/doordash?slot=sat-dinner&week=<Monday>&store=<id>`
  (`orderInHref` in `rooms/haven/web/orderIn.ts`): `slot` is the day and meal, `week` the week's Monday, and `store`
  the store remembered for that meal, only when there is one, so the tab can open on its menu. The cart, preview and
  **Place order** are the DoorDash tab's own, with every rule above (passkey session, 5-minute preview, same total,
  $1,000 cap, lease, one-time key, never retried).
- **A store per meal.** The planner keeps one DoorDash store per day and meal (`orderIn.stores["sat-dinner"]`: the
  store's numeric id and its name, nothing else), set or dropped with the `order-store` edit. It's a preference: it
  doesn't change the plan or take the Undo. The DoorDash tab is where it gets picked (Remember this store for
  Saturday dinners); the Kitchen shows it on the meal's tile and card.
- **The edits** (`POST /api/haven-meals`, passkey only, the planner's closed set): `{ op: "night", day, skipDinner |
  skipLunch: "order" }`, `{ op: "order-in", weekends }` and `{ op: "order-store", day, course, store: { id, name } |
  null }`.

### DoorDash in Shop (phase 3)

The Shop step's Shopping card has a third tab, **DoorDash**, beside List and King Soopers: the other store for the
week's shopping. Signed out or expired, it shows the same Sign in to DoorDash card. It uses the Order route's
`grocery-*` actions (same passkey-only rules) and ends in the DoorDash tab's own preview and Place, not a copy of them.

- **The store.** **Pick a store** lists nearby grocery stores (`find-nearby-stores --vertical grocery --max 12`). The
  pick is remembered for the week the planner shows (its start date; this week's Monday when no week is shown) and as
  the last one, so a new week starts with the last store; **Change store** picks again for that week. The last 8 weeks
  are kept.
- **Build.** **Build the cart from the list** reads the open Kitchen list on the server (never a list from the
  browser; ticked items left out, repeats once, at most 60) and runs `build-grocery-list --items-json [{name}]
  --store-id <the store>` in one call (90 s at most). Its `menu_id` is kept for the add.
  DoorDash is asked for the thing without its amount, and `packs.ts` then picks how many of the item it matched cover
  the amount, from the size in the item's name (1½ lb of beef from 1 lb packs is two; one when it can't tell).
- **Review.** What it matched, each with its price, a quantity (− / +; weight-priced lines keep DoorDash's weight) and
  **Drop**; what's **out of stock**, with DoorDash's suggested swaps (**Swap**) or left out; and what it **couldn't
  find** (read from its "couldn't find: …" message), each with **Find** (`find-items --store-id … -q …`, pick one) or
  **Skip**. "About $NN before fees" adds up the kept lines.
- **Add, then Place.** **Add N to the DoorDash cart** runs `cart add-items --store-id --menu-id --items-json` with the
  kept lines (if the build gave no menu id, `item-details` on the first item supplies it), asking **Use that cart /
  Start fresh** when Nikita already has a cart open at that store, then prices it with `order preview`. The preview is
  the DoorDash tab's: pick a delivery window under **Schedule** (or keep ASAP), the tip, and **Place order, $NN.NN**, with
  every Place rule above (5-minute preview, same total, $1,000 cap, lease, one-time key, never retried). Orders,
  status and receipts stay in the DoorDash tab.
- **Not here.** Pricing the same list at both King Soopers and DoorDash side by side; the King Soopers tab is unchanged.

### Skippy orders by voice or chat (phase 4)

Nikita, 2026-11-17: "hey Skippy, order my usual from whatever… Please respond to confirm… I'll confirm." The Desk's
chat, a room's mic (hold L) and Hey Skippy on the phone can order; Skippy's tools are in `rooms/haven/tools.ts` and
run in [`api/_haven/doordash/voice.ts`](../api/_haven/doordash/voice.ts), on the Order tab's own cart, preview and
placement ([`order.ts`](../api/_haven/doordash/order.ts) `placeCore`, one path for both).

- **Reads.** `doordash_search` (stores near home), `doordash_usuals` (the usuals and recent orders he can repeat),
  `doordash_status` (the order placed from the Desk, in words) and `doordash_recent` (the last few orders). Words only:
  no order id, card id or address.
- **Prepare.** `doordash_prepare_order` builds the cart: `store` alone repeats his newest order there ("order my usual
  from Ramen Bar"), `store` with `items` adds those menu items (each must match one item with no required choices;
  anything with choices is picked in the DoorDash tab), `cart` prices the cart already open there. It asks about a
  cart already open at that store (`open_cart`). Delivery as soon as possible, with DoorDash's suggested tip unless he
  names one in whole dollars. The fresh preview becomes one pending confirmation, sealed in
  `haven/devices/doordash-voice.json`, and its read-back is the turn's reply, word for word, in two short sentences:
  "Ramen Bar, 2 Tonkotsu, Gyoza: $44.40 with fees and a $6.20 tip, on the card ending 4242, here in about 25 to 35
  minutes. Say confirm to place it." Over $1,000 nothing is set up.
- **Confirm.** `doordash_confirm_order` places it only when the server's rules all hold: the same principal (passkey,
  or the phone's key) and channel that prepared it; its read-back went out (the end of that turn) no more than 2
  minutes ago; this is the very next turn there and Nikita's words are an explicit confirm ("confirm", "yes, place
  it"; a bare "yes" or a question is not); not the turn that prepared it. Any other words in between drop it. It is
  taken before the placement and placed with its own one-time key, so a repeat never orders twice. `placeCore` prices
  the cart again: a changed total or card places nothing and Skippy reads back the new total and asks again; the cap,
  the lease and never retrying an unclear submit hold as in the Order tab. The reply is the placement's own words:
  "Placed: …, here in about 25 to 35 minutes; it's tracking in the DoorDash tab", only with an order id.
- **Not on a Talk call.** A call's quick answer has a few seconds, which a fresh price and a submit don't fit; there it
  says to use Hey Skippy on the phone or the Desk's chat.
- **Add to the cart, no order (#1207).** Nikita, 2026-11-18: "add the empanadas from the usual spot" got "yeah, we'll
  do that on DoorDash" and an empty cart. `doordash_add_to_cart` puts named items (`items`) or his newest order there
  (no `items`; `order reorder` with no preview) in the same server-side cart the DoorDash tab shows. No `store`, or
  "my usual spot", is the place he orders from most in his history (`usualsOf`), and when several menu items fit a
  word ("the empanadas"), the one he ordered there before settles it. It never prices or places and keeps no pending
  confirmation; like the lights it runs on Nikita's own words to add ("add", "get", "order", "put"; a question or a
  "don't" never counts, `spokenAdd`): typed, words that didn't ask get the Yes tap; said, nothing runs. An item with
  required choices (a size, a flavour) adds nothing and says so. Its reply is the turn's reply word for word: "Added
  2 Beef Empanada from La Esquina to your DoorDash cart: $9.00 so far before fees (2 items). It's in your DoorDash
  cart in the Kitchen; nothing is ordered…". `doordash_cart` reads the cart back. The DoorDash tab's opening read
  (`home`) now carries the cart's lines (`cart show`), so what Skippy added shows at once.
- **No claimed add without a tool (#1207).** Skippy's quick pass names DoorDash as Desk work, never the world or his
  memory. A quick-pass answer that says something was or will be added or ordered on DoorDash
  (`claimsDoorDash`), when no DoorDash tool added, set up or placed anything that turn, isn't taken: the ask goes to
  the deeper tier with the tools. Any reply that still claims it is replaced in the chat (api/skippy.ts) with "I didn't
  put anything in your DoorDash cart…".
- **A spoken add always ends in the cart (#1210).** By the Haven's mic, after #1209, "re-order those empanadas that we
  had recently" (the transcript doubled) got "let me see what your usual spot has in the cart, and I'll put them in if
  the order is clear" and nothing went in: a waiting line isn't a claim, so the quick pass's answer stood, and on a
  spoken surface no next turn comes. Now: a waiting line about DoorDash (`pendsDoorDash`) hands up like a claim; and
  when Nikita's own words plainly ask for food from DoorDash (`doordashAddAsk`, api/_skippy/agent/words.ts: an add word
  plus the usual spot, "that one spot", a re-order or "we had recently", never a list, a reminder or "now") and no
  DoorDash tool changed anything that turn, the chat runs `doordash_add_to_cart` itself through the same words check
  (`spokenAdd`), on every surface but a Talk call, and its "Added …" line is the reply. A doubled transcript reads as
  one, "that one spot" is the usual spot, and named items with no store go to the most recent order that had them.
  When the item is on no menu there and in no order he had, but close to one he did ("bananas" for "empanadas"), it
  asks ("Did you mean the Beef Empanadas from La Esquina?") and adds nothing. The Haven's list and to-do rules leave
  such words to Skippy (`doordashWords`, api/_haven/classify.ts). An add's turn is kept in the room log, journal and
  chats in words with no money or store ("Added Beef Empanada to your DoorDash cart; nothing is ordered."); an
  order's still isn't. Nothing here prices or places.

## Lights: SwitchBot and Govee (#931)

Google Home gives outside apps no way to switch its lights or start its automations, so the Haven reaches the lights
through their own clouds: SwitchBot's API v1.1 (through the Hub Mini) and Govee's Developer API v2, both from Azure
only (`api/_haven/lights/`).

- **The keys**: `switchbot-token` and `switchbot-secret` (SwitchBot app → Profile → Preferences → tap the app version
  ten times → Developer Options) and `govee-api-key` (Govee Home app → Profile → Settings → Apply for API Key, sent
  by email). Key Vault references in `infra/resources.bicep` (`SWITCHBOT_TOKEN`, `SWITCHBOT_SECRET`,
  `GOVEE_API_KEY`), settable on the Desk's Keys form (Boiler Room → Controls → Keys). Either vendor alone is enough;
  the ids also need `HOME_TOKEN_KEY`, which the other devices already use.
- **What the Haven shows** (passkey only): the Lights panel down the left, plain by default (#1002): the Rooms
  (SwitchBot's switches, each a tile with a small view of that spot in the 3D house) and the Lamps (Govee's lights) as one switch each with its state, then the Scenes row (each
  SwitchBot manual scene as a one-tap button, "Turn off lights", and the infrared remotes, the projector, as On and
  Off). "Edit" opens a Govee light's colour, Place or Move, and the apps' groups. The lights Nikita doesn't use
  (`HIDDEN_LIGHTS` in `rooms/haven/web/lights.ts`) are left out of the panel and the house; Skippy can still switch
  them. On the house, a small lamp hangs over each placed light: glowing on, dim off, hollow when its state is
  unknown; a tap switches it. A SwitchBot switch is its room's own lights: the whole room glows while it's on and is
  dark at night while it's off, and the laundry's switch counts as the hall's.
- **Where a light hangs**: the private plan's `lights` (`[{ "name": "Kitchen", "x": …, "y": … }]`, matched to the
  app's name ignoring case), else the room its name names ("Kitchen"; "Left Living Room" on the left half of the
  living room), else it is listed apart. Positions live in the private plan only, never the repo.
- **What a light is drawn as** (#1007, #1020, `rooms/haven/web/fixtures.ts`): a SwitchBot switch that is a run of
  fittings is drawn as that fixture, not as a whole room's lights, and as the light it gives, with no markers, pucks or
  beams over it (Nikita, 2026-11-11: switch and move them from the Lights panel). By name: **Left Living Room** and
  **Right Living Room** are the overhead lights, each a soft, even light over its area of the open kitchen: the first
  from the cabinet run to the island's middle, the second from there on through the dining room next door. **Kitchen**
  is the backlight behind the cabinet run's back panelling (its glow only), **Laundry** a soft glow at the hall's far
  end. A spot's `kind` in the private plan (`spots`, `backlight` or `glow`) overrides the name. With no saved spot the
  house places them itself. To set one exactly, **Edit → Move** in the Lights panel: a row or a strip takes two taps
  (where its area starts, where it ends), saved as `x`, `y`, `x2`, `y2` on the private plan; any other light takes
  one. A floor lamp in the Studio with no saved spot stands in a corner: the first (or one named "right") over the DJ
  decks, the second (or "left") behind the sofas. Every other SwitchBot switch still lights its room (#1002). The
  living room is never dark while the kitchen's lights are on: their spill lights it dimly and its lamp glows with it,
  unless a light of its own lights it. The house's element carries `data-lights` / `data-lights-on` (how many lights
  are drawn, how many on) for the tests.
- **House scenes (#1351, `api/_haven/lights/houseScenes.ts`)**: the Haven's own, first in the Scenes row. **Movie
  night** keeps the kitchen light and the island glow on (deep, dim green when that light takes a colour), turns every
  other light the Haven shows off, and turns the TV on once the SwitchBot app has exactly one infrared remote of type
  TV. If neither kept light answers, nothing goes off. While it runs the button reads **Movie over**, which puts each
  light back as it was (never the TV); that is kept in the private store (`haven/scene-before.json`) for 12 hours, so
  any device can end it. It runs through the same `{ op: "scene", id }`, whose answer adds `set` (what each light was
  set to). To Skippy: "movie night", "the movie's over". A new scene is one more entry in `HOUSE_SCENES`.
- **Skippy**: `lights_list` (any surface), `lights_set` (a light or a remote, by name) and `lights_scene` (by name),
  the last two on the Desk after Nikita's Yes.
- **The API**: `GET /api/haven/lights` (`?fresh=1` for a read no older than 4 s) and `POST /api/haven/lights`
  (`{ op: "set", id, on }` or `{ op: "scene", id }`), passkey session only. The device list is kept ten minutes and the
  states 20 s; past 7,000 state reads in a day (UTC) they're kept three minutes, inside each vendor's 10,000 calls a
  day. A switch updates the kept state without reading back; a scene drops it, so the next read is the vendor's.
- **Live sync (#1020, #1077).** The Haven reads the lights every 20 s while the Lights panel is on screen, every
  2 minutes while the tab is visible otherwise, and never while it's hidden (a read when it comes back); fresh 3 s
  after a SwitchBot switch, and 2.5 s and 8 s after a scene. A Govee switch, colour or mood shows at once and is not
  read back.
- **Govee's limit (#1077).** Govee's states are read only for the lamps the Haven shows (never a hidden light or a
  group), kept 18 s while the panel is on screen (`?live=1`) and 115 s otherwise, in one cache that the Desk's tabs,
  Skippy and the house check-in all share; no timer reads them. Every Govee call is counted (8,000 a day at most,
  spread over the hours left when it runs short). A 429, as HTTP or as Govee's own code, stops every Govee call until
  its reset header says, else midnight UTC. While Govee is down, its lamps stay listed from the last good list, kept
  in the private store (`haven/lights-govee.json`, with the pause and the day's count), as unreachable, on their spots. A scene that turns lights off ("Turn off lights", "All off") shows every SwitchBot switch off at once, in the
  panel and on the house, until those reads agree or say otherwise. A switch flipped on the wall or in the SwitchBot
  app shows within about 25 s. SwitchBot's webhooks could make that instant, but they come unsigned and need a public
  endpoint and a registration call; not done.

## The meal planner

The Kitchen page is the meal planner (#678, redone in #1357): the week as a table of plates, cooking, and shopping, all
described under "The kitchen page" below. Every week plans as cook-yourself; a night can be ordered in or skipped (it buys
nothing). Server side: [`api/_haven/meals.ts`](../api/_haven/meals.ts); the shapes and every edit, pure and shared by
the server, the Desk and Skippy's tools: [`api/_haven/mealShape.ts`](../api/_haven/mealShape.ts).

- **Where.** One file in the private store, `haven/meals.json`: the taste profile (protein goal, top-up, avoid rules
  with an `unless`, likes, rules, and the budget, which is only ever there), the catalog (each meal's ingredients, its
  swappable `parts`, macros as built, a photo id, times had, passed, and its `course`: a dinner, or a quick lunch) and
  the week (seven slots: meal, two backups, lunch, for two, HelloFresh, in the cart, `custom`, the night's own `photo`),
  and `ahead`, the weeks planned past it (up to three, #721; a file without it reads as it is). Nothing of it is in the repo; signed out,
  `/api/haven?view=status` carries `meals: { planned, cooking, helloFresh, confirmed }` only.
- **The swap model.** A meal's protein, carb and side are parts pointing into a component library (`COMPONENTS`, plus
  any the file adds): each component has its own ingredients and macros for one portion. A swap takes the old
  component's ingredients out and the new one's in and moves the macros by the difference, so the ring and the week's
  shopping follow at once. A night's `custom` is `{ parts: { "<part index>": "<component id>" }, portion, spice }`.
- **Lunches (#719).** Each day has a lunch: last night's leftovers (that dinner is cooked one portion bigger and the
  lunch counts as one more portion of it, as customized), or a quick lunch from the catalog (`course: "lunch"`:
  high-protein salads and a few cook-yourself lunches, with two backups, macros, a recipe and cook mode, bought for
  one). A planned week gives Monday (no leftovers yet) and the taste profile's `lunchDays` a quick lunch, the rest
  leftovers. The day cards show the lunch under the dinner; the open day's drawer has a Lunch panel to swap it; the
  catalog has Dinners and Lunches. A file from before lunches (no `course`, lunches as text) still reads as it was.
- **Edits** (`MealEdit`, the one closed set; `POST /api/haven-meals { action: "edit", edit }` answers `{ meals,
  changes }`, and Undo holds the state before the last edit):

  | Edit | Does |
  | --- | --- |
  | `{ op: "swap", day, meal }` | puts a catalog meal on a night (a backup trades places) |
  | `{ op: "nope", day }` | Not for me: passes on the meal, its first usable backup goes on |
  | `{ op: "customize", day, part?: { index, option }, portion?: 0.75 \| 1 \| 1.25 \| 1.5, spice?: "mild" \| "medium" \| "hot", reset? }` | changes a part, the portion or the spice; `reset` puts it back as written |
  | `{ op: "night", day, helloFresh?, forTwo?, inCart? }` | the night's switches |
  | `{ op: "lunch", day, meal }` / `{ op: "lunch", day, leftovers: true }` | a quick lunch on a day (what was there becomes a backup), or last night's leftovers (not Monday) |
  | `{ op: "avoid", term, unless? }` / `{ op: "unavoid", term }` | a taste rule; every night that breaks it is swapped for a backup without it |
  | `{ op: "like", term, liked }` | a like in the taste profile (or taken off); a meal with it is planned first among equals |
  | `{ op: "heat", spice \| null }` | the house heat: every night cooked mild, medium or hot unless the night says otherwise (null: as written). It isn't a customization, so it never asks for a photo |
  | `{ op: "goal", protein }`, `{ op: "pass", meal, passed }` | the protein goal; pass on (or bring back) a catalog meal |
  | `{ op: "next-week" }` | counts the cooked nights as had and moves on to the first week planned ahead, or plans the next week from the catalog |
  | `{ op: "plan-ahead" }` | plans one more week after the last one planned, up to three ahead |
  | `{ op: "confirm" }`, `{ op: "photo", day \| meal, photo }`, `{ op: "undo" }` | see below; the photo library's id; Undo |

  Any change to the plan makes a confirmed week a draft again. Any edit takes `week` (its Monday) to change a week
  ahead instead of this one; Undo puts it back the same way. An avoid, a pass or the house heat reaches every week.
- **Confirm week** (the Kitchen's "Finalize the week"). `POST /api/haven-meals { action: "confirm", week? }` confirms the week, puts its shopping (cooked nights
  in the cart, by portions: for two, plus one for each lunch left over, staples left out) on the Kitchen list with
  source `meals`, where the King Soopers rail matches and sends it, and queues the customized nights in
  `week.photoQueue` (`photoJobs`). The Desk then hands those nights to the photo library (`POST /api/haven-photos
  { action: "confirm", meals }`, below, with the components as customized) and writes each id back with the `photo`
  edit; a night shows its own photo once the library says `ready`, its meal's photo (or a placeholder) until then.
- **Seeding.** `PUT /api/haven-meals { meals, replace? }` with the feed key (counts back), or the Kitchen's "Load a
  planner file" when nothing is loaded. Without `replace` it never overwrites a planner that's there.
  `PUT /api/haven-meals { meals, merge: "lunches" }` (feed key) adds only the file's lunches to the planner that's
  there (`addLunches`: new quick lunches, the lunch days, and a lunch plan when the week has none), leaving the
  dinners and every edit alone, with Undo; a second run changes nothing. Counts back.
- **Upgrading the written steps (#1041).** `PUT /api/haven-meals { merge: "steps", steps: { [mealId]: [step, …] } }`
  with the feed key replaces only the named catalog recipes' `steps`, in the file as stored, and nothing else: the
  weeks and their finalized state, the nights' own recipe edits, likes, photos, and never the Kitchen list or the cart
  (they aren't read). Each recipe's steps are checked like a recipe edit's (`readStepRewrite`: 1 to 16 plain steps of
  at most 240 characters; one bad step refuses the whole body), and no other field may come with it (`meals` or
  `replace` is a 400). A recipe it doesn't have is counted, not added. It answers and logs counts only (`updated`,
  `unchanged`, `missing`); running it again changes nothing. It is how the Builder rewrites saved recipes to the bar without
  `replace` on the whole planner.
- **Writing a recipe (#1036).** The recipes are written by whoever writes the planner file (the Builder's seed; no
  model in the planner writes one) and by Skippy's `meals_recipe` for a night. The bar (`RECIPE_RULES` in
  [`api/_haven/cookSteps.ts`](../api/_haven/cookSteps.ts), also in `meals_recipe`'s step description): a dinner in
  about 5 to 8 steps (combining actions in a step is fine where it reads naturally), each at most 240 characters
  (`STEP_MAX`; a recipe keeps at most 16, `RECIPE_STEPS_MAX`); every part the dish uses is cooked in some step (the
  pasta boiled in well-salted water with its time and a cup of pasta water saved, the rice simmered, the potatoes
  roasted, the tortillas warmed, the protein seared or browned; a raw side served); each cooking step gives the heat,
  the time and a doneness cue ("over medium-high heat until browned, 6–8 min"); and each part goes by its name in the
  recipe ("the rigatoni", "the chicken thighs"), so a swap renames it, a part left out skips its step and `usesOf`
  finds the amounts. The steps run in cooking order (#1041), so the parts finish together and the cook never waits:
  what takes longest starts first, as its own first step (the pasta water put on to boil, the oven heated, the rice
  or the potatoes started, the protein marinated), and each part is cooked when it should be ("Drop the rigatoni into
  the boiling water and cook …" while the sauce simmers). The made-up fixture's recipes ([`meals.fixture.ts`](../api/_haven/meals.fixture.ts)) are written
  to it, and a test holds them there.
- **Recipes that skip a part (#1036).** `uncooked` finds a part no step cooks: one step has to name it (cook mode's own
  matcher) and say how it's cooked for what it is (`kindOf`: pasta, rice, potatoes, flatbread, meat and fish, beans, a
  raw side that only has to be served). Every dish the planner shows (`dishOf`: the Kitchen, cook mode, its step
  pictures, Skippy's `recipeWords`) runs `completeSteps`, which writes the missing step for each such part, with its
  heat, time and doneness cue, where it belongs: rice and potatoes first, the pasta or tortillas just before the step
  that first uses them, a raw side last. It is a repair, not a second model call: nothing in the planner asks a model
  to write recipes, so there's nothing to ask again. The stored recipe is never rewritten, so a week already planned
  reads complete on its next read, whatever its stage: steps are never part of the shopping, so a finalized or
  cooking week's Kitchen list, cart and Finalize stay exactly as they were. A night's own edited steps are completed the same way,
  except for a part the night's edits took out whole. The seed's answer counts the recipes it had to complete or
  reorder (`completed`), so the writer knows to write those out in full.
- **Cooking order (#1041).** A pasta part `completeSteps` adds comes as two steps: the pot of water put on as the first
  step ("Fill a large pot with water, salt it well and set it over high heat to come to a boil."), and "Drop the
  rigatoni into the boiling water and cook …" just before the step that tosses it (a pork tenderloin likewise gets
  "Heat the oven to 425°F." first); with room for only one more step it stays one. Then `orderSteps` runs on every
  dish: a "bring the water to a boil" or "heat the oven" that opens a sentence in a later step becomes its own first
  step (a second one of the same is dropped), and the rest of that step stays where it was; a later step that is a
  long-lead start on its own (it only cooks the rice, quinoa or potatoes and says 15 min or more, or it marinates)
  moves up whole. Nothing else moves, it never goes past 16 steps, and a recipe already in order comes back as it was,
  so running it twice changes nothing. 
- **The kitchen page (#1357).** [`rooms/haven/web/kitchen/`](../rooms/haven/web/kitchen/) is the whole Kitchen, styled
  only by its own `kitchen.css` (everything inside `.kt`), and it has no menu of its own: the week is the page, "N to
  buy" opens the shopping (`/haven/kitchen/shopping`), and `/haven/kitchen/screen` is for a tablet on the counter.
  - *The table* (`Table.tsx`, `useDrag.ts`, `week.ts`). Seven days of plates over a rack of every dish. A dish drags up
    to a day, or tap the dish and then the day. A plate dropped on a taken place trades with it (`move`), a dish from the
    rack replaces what's there (`table`), and a plate dragged off the table comes off, with Undo. Fill my week and Repeat
    last week only touch places still open from today on. A day that's over takes nothing. An extra portion becomes the
    next day's lunch.
  - *Cooking* (`Cook.tsx`, `cooking.js`, `method.js`, `acts3d.js`, `dish3d.js`). One view from the ingredients to "Eat."
    Each recipe in the book (`recipes.js`, and the fifty in `more.js`) is 1 to 6 steps of short lines (`groupsOf`), and each line is acted out in 3D by one of
    about 40 actions written in code, at most three pictures to a step (`picsOf`). Every line's number is on a picture;
    lines that share a pan share a picture and take turns. Portions, heat, a swap or something left out rewrite the
    amounts, the steps and the pictures on the spot, and are saved to the plan as ordinary edits (`book.ts`). "Tell
    Skippy" reads plain changes on the device (`hear.ts`) and sends the rest to him. A dish that isn't in the book
    shows its own written steps with no pictures. Playing it costs nothing: no image or model call.
  - *After eating*, "Make it again" puts the dish on his likes and "Not for me" passes on it (`pass` with `eaten`, so the
    day it was eaten keeps it). Tonight also says when to start, what's still to buy and what to thaw (`evening.ts`).
  - *No blank picture*: tonight's first step is prepared on the graphics card while he looks at the week, and each next
    step while he does this one (`warm` in `dish3d.js`, `stage.ts`). The photo stays until the first scene is drawn.
  - *Wet hands*: a second tap on Next within a third of a second does nothing, a step's timer button is its countdown, a
    stopped timer can be brought back for 7 seconds, and a ringing one stops with a tap anywhere on its bar. After Done,
    Tonight says "Cooked and eaten." (`EATEN` in `places.ts`, kept on that phone for half a day).
  - *In the shop* (`basket.ts`): on a phone a ticked thing keeps its place with a line through it for the length of a trip
    (4 hours, on that phone), and a second tap puts it back. "Add" writes to the Kitchen list, several things by comma.
  - *Shopping* (`Shop.tsx`). What the rest of the week still needs, less what's in the house (`needsOf`, `stock`: plenty,
    low or gone, moved by ticking the list and by cooking). "Order it on DoorDash" finalizes the week, puts it on the
    Kitchen list and opens the DoorDash shop; King Soopers is the second choice.
    The list is matched at the week's store as it opens. Once the order is placed (never on a "maybe"), the lines it
    covers tick themselves off and count as in the house (`listed` on the cart, `tickListed` in `doordash/order.ts`).
    A cancelled order doesn't untick them.
  - *A recipe of his own* for a dish is kept with `keep` (`Meal.mine`), and the rack opens the dish that way.
  - *Straight to cooking.* A Cook button opens the first step, or the one he'd reached; tapping the plate opens what's in
    it. While a dish is underway (`stove` in `places.ts`, four hours, gone on Close or Done), opening the kitchen lands on
    its step.
  - *Hands-free* (`useEar.ts`, `order.ts`): the round button by Next. It listens until it's turned off or cooking closes.
    "Next", "back", "read it", "start the timer", "10 minute timer", "how long left" and "stop" count on their own, read on
    the device. Anything else needs his name first ("Skippy, no garlic"): a plain change is made at once, the rest goes to
    the Steward and is answered out loud. Everything else said in the room is ignored and sent nowhere by the page.
  - *Timers* (`timers.ts`) ring every few seconds until stopped, for two and a half minutes. A phone that is locked or on
    another app can't ring until he comes back to the page.
  - *On a phone* (`Phone.tsx`, `Sheet.tsx`; `handheld.ts` says what a phone is, on its side too) it is its own layout, not
    the table made small. Tonight comes first, with Cook tonight under the thumb, then the days ahead as rows. A tap on a
    place opens a sheet with every dish and the night's options; a plate held for a moment is carried to another day, and
    a whole row counts as the day. Cooking takes the whole screen: the picture on top, large lines, a tall Next (or a
    swipe), timers under the progress, and portions, size, heat, swaps and "Tell Skippy" behind Adjust. The step he
    reached is kept on the device for half a day (`places.ts`). Every step of every recipe has to fit a 390 by 664 screen
    without scrolling. The lines grow to the largest
    size the step has room for, to be read from a step back. It adds no bar of its own, and the room's floating mic is off here on a phone.
  - *Finding a dish* (`find.tsx`). The rack and the phone's sheet share a search (a dish's name, where it's from, or
    what's in it) and a row of kinds: Just added, 20 min, Beef, Chicken, Shellfish, Pasta, Asian, Mexican and so on.
  - To add a recipe to the book: a row in `MORE` and its steps in `MORE_METHOD` (`more.js`), and a plate picture in
    `apps/world/public/kitchen/` as `<id>.webp` (760 px) and `<id>-s.webp` (300 px). The server puts it in his private
    catalog by itself (`api/_haven/cookbook.ts`): his own dishes stay first and untouched, and times had, "Not for me"
    and his own version of a dish are kept while the recipe follows the book. A food the kitchen hasn't drawn yet needs a
    line in `LOOK` (`acts3d.js`), one the shop calls something else a line in `shop.ts`. `kitchen.test.ts` and
    `cookbook.test.ts` check the numbering, the lengths, the pictures and the looks.
  - A dish over 90 minutes (the birria) is never planned on its own while another is left, and Fill my week keeps it to a
    weekend.
- **Step pictures (#1010, #1016): off since #1357.** The kitchen acts its steps out in 3D, so no step picture is made any
  more: finalizing doesn't queue them and the hourly backfill (#1026) is gone. The code in
  [`api/_haven/stepShots.ts`](../api/_haven/stepShots.ts) and the pictures already made stay, unused.
- **Talking to it (#698).** Nikita edits the week by talking to Skippy: his chat on the Desk, a room's mic (the Haven's
  Steward, or Skippy on Today) or Hands-free. The Haven's tools (rooms/haven/tools.ts, run in
  `api/_skippy/agent/tools.ts`) make the same edits, each through `readEdit` first, so a tool can only make an edit the
  closed set allows:

  | Said | Tool | Edit |
  | --- | --- | --- |
  | "what's for dinner this week?" | `meals_week` | reads the week (never the budget) |
  | "swap Tuesday for the kofta", "not for me" | `meals_swap` | `swap` by the meal's name, or `nope` |
  | "steak salad for Thursday's lunch", "leftovers Wednesday" | `meals_swap` with `lunch` | `lunch` by the lunch's name, or leftovers |
  | "quinoa instead of rice on Monday", "no carb Friday", "a bigger portion Thursday", "make Wednesday hot" | `meals_customize` | `customize`: a part by name (`componentFor`), portion, that night's spice, reset |
  | "Friday's a HelloFresh night", "Saturday for two" | `meals_night` | `night` |
  | "I don't like mushrooms", "mushrooms are fine again" | `meals_avoid` | `avoid` / `unavoid` |
  | "I love salmon", "more spicy", "protein goal 210" | `meals_taste` | `like`, `heat`, `goal` |
  | "undo that" | `meals_undo` | `undo` |
  | "put the week on the list" | `meals_send` | the week's shopping onto the Kitchen list |
  | "send it to King Soopers" | `meals_cart` | waits for Nikita's Yes tap in the Desk's chat (it sends), then adds the matched picks the Kitchen shows to the cart (`sendPicks`, the Send button's own path); never on a mic or a call |
  | "plan next week" | `meals_next_week` | `next-week` |

  In the Haven, meal talk always goes to Skippy, never the to-do or shopping rules (`mealTalk` in
  api/_haven/classify.ts: "swap Tuesday for tacos" is a swap, not a to-do). The Kitchen page follows at once: each
  answer names the tools that changed something (`wrote`, docs/SKIPPY.md), and the planner reads itself again, opens
  the night that changed and says "Skippy changed it: …". Confirm week stays a tap on the Kitchen page (it starts the
  customized nights' photos).

## The meal photo library

The Kitchen's meal planner (#678) shows a photo on every night; this is where they live and how a customized meal gets
its own (#687, [`api/_haven/photos.ts`](../api/_haven/photos.ts), shapes in
[`api/_haven/photoShape.ts`](../api/_haven/photoShape.ts)). Azure only.

The Gym's exercise art (#718) was made here too, in the style `workout`. Since #729 the Gym no longer asks for it
(Nikita: the generated pictures were a waste): the style stays in the library and the pictures already made stay in
the private store, untouched, but nothing requests or shows them. The Gym is Monkey Bars now (#1382), which draws its
coach in 3D, so the photographed exercise reference is gone too.

- **Where.** The private container `haven-meals` in the storage account (`stceobesgu7fnckib2`; infra/resources.bicep,
  no public access, no account keys), reached only with the Function App's identity: `catalog.json` (every photo's
  id, meal, key, prompt, style `plate` or `prep`, source `openai`, `upload` or `seed`, state and times),
  `full/<id>.png|jpg` (as made or uploaded) and `720/<id>.jpg` (the Desk's copy, 720 px wide). Nothing is in the repo
  and no blob URL is ever handed out: a photo comes back only through `GET /api/haven-photos` to the passkey session.
  The template makes the container; until the deploy can apply it (the role paste, docs/AZURE.md) the first write
  makes it instead, private (azure/src/blob.ts, #711).
- **Made.** OpenAI's images API with the Studio's key (Key Vault secret `openai`, `OPENAI_STUDIO_KEY`). gpt-image-2
  shuts off on 2027-02-10, so since #1016 a recipe's photo (`plate`, `prep`) is `gpt-image-2.6-sunburst` (OpenAI's
  quality model), 1024 × 1536, quality **high** first (Nikita: "the recipes could be higher quality"), then medium,
  then low once, streamed with one partial image (the final `image_generation.completed` event's image is kept). The
  Gym's art (`workout`) is the same model at medium, then low. The prompt is the demo's two
  styles (plated on off-white ceramic in daylight; meal-prep containers on grey stone) with the dish's name,
  description and components after Customize ([`api/_haven/photoGen.ts`](../api/_haven/photoGen.ts)).
- **Step pictures (#1010; none made since #1357).** Style `step`, for the old cook mode: `gpt-image-2.6-flare` (the fast, cheap model, #1016),
  1024 × 1024 (the smallest it takes: 512 × 512 is refused as below its minimum pixel budget) at low quality, no
  partial image, one try (no medium), counted at $0.03 each, in the same food-blog daylight as the plates (off-white ceramic, light stone or wood, no people or
  hands). Its key adds the step's words to the meal, components and style, so each step is its own picture and a
  step that names a swapped part gets a new one; the other styles' keys are unchanged. A five-step recipe counts
  about $0.15 against the steps' share, once.
- **The cap.** The project's OpenAI images cap, **$10 a month**, in the ledger `openai/images-<YYYY-MM>.json` in the
  private store. The cook steps have their own **$3 a month** inside it (#1016, `STEP_CAP_USD`, `stepUsd` in the same
  ledger): step pictures stop there (about 100 a month) and wait as `budget`, while recipes' photos carry on, so they
  always keep at least $7. OpenAI prices the 2.6 models by token ($30 per million image output tokens, $5 per million
  text input; no per-image table), so each attempt is counted before the call conservatively: $0.30 high, $0.10
  medium, $0.05 low for a 1024 × 1536 photo, $0.03 for a low 1024 × 1024 step (measured 824 output tokens, about
  $0.025). A counted attempt is handed back only when OpenAI answered with an error status. A recipe's photo counts
  $0.30 when high works first time; past the cap nothing is called and the waiting photos read `budget` until the
  month turns and the week is confirmed again.
- **One at a time.** Photos are made after the answer, recipes' photos before cook steps, then oldest first, one run
  at a time under a lease in the catalog;
  the timer `haven_photos` runs every ten minutes while anything waits, so a run cut short is picked up again.
- **Idempotent.** A photo's `key` is the SHA-256 (16 hex) of its meal id, its components as a set (case and order don't
  matter) and its style; its id is `<meal>-<first 8 of the key>`. Confirming the same week again returns the same ids
  and makes nothing; a `failed` or `budget` photo is tried once more. A `ready` photo with the same key wins, an
  upload included.
- **Logs** say counts and states only, never a meal, a prompt or the key.

### The contract (for the planner's UI and Talk to edit)

Every call is the Desk's passkey session except the feed key's PUT. A meal to photograph (`MealToShoot`):

```json
{ "meal": "gochujang-chicken-bowl", "name": "Gochujang chicken bowl",
  "description": "Sticky chicken thighs over rice with a crunchy slaw.",
  "components": ["Chicken thighs", "Quinoa", "Cabbage slaw"], "style": "plate" }
```

`meal` is the planner's meal id (`/^[a-z0-9][a-z0-9-]{1,47}$/`), `components` the component names as customized (up to
8), `style` `plate`, `prep` or `step` (a cook-mode step: `description` is the step's words, `components` what it uses). Text is taken as untrusted: control characters and `<>{}` are dropped and each field
capped.

| Call | Answer |
| --- | --- |
| `POST /api/haven-photos { action: "confirm", meals: MealToShoot[] }` (1–14 meals): the confirm-week hook | `{ photos: [{ meal, key, id, status }], budget }` at once. `status` is `queued`, `making`, `ready`, `failed` or `budget`; put `id` on the night (`slot.photo`) and show it once `ready`. |
| `POST /api/haven-photos { action: "generate", meal: MealToShoot }`: one meal | `{ photo: { meal, key, id, status }, budget }` |
| `POST /api/haven-photos { action: "find", meals: MealToShoot[] }` (1–14): cook mode's read (#1016) | `{ photos: [{ meal, key, id, status } \| null] }`, in order, null where the library has none. Never queues or makes anything. |
| `GET /api/haven-photos?view=catalog[&ids=a,b,…]`: poll the tickets (up to 50 ids) or list the library | `{ photos: PhotoEntry[], budget, ready }`; `ready` is false until the OpenAI key is set |
| `GET /api/haven-photos?id=<id>[&size=full]`: the photo (`photoUrl(id)` in photoShape.ts) | the 720 px JPEG (or the original), `Cache-Control: private, max-age=3600`; 404 when there is none |
| `POST /api/haven-photos { action: "upload", meal, image, id?, name?, style?, components?, source? }` | `{ photo: PhotoEntry }`. `image` is base64 PNG or JPEG (a `data:` prefix is fine), at most 4 MB decoded; the id is `id` or the meal's own, and an upload under an id already there replaces it. |
| `POST /api/haven-photos { action: "remove", id }` | `{ ok: true }`, or 404 |
| `PUT /api/haven-photos { meal, image, id?, name?, style?, components? }` with the feed key (`x-ceo-room-key` or `Authorization: Bearer`), no query | `{ ok, id, bytes }` only, source `seed`: the Builder loads photos with no tap. Neither room key can read a photo. |

`budget` is `{ month, images, usd, capUsd, left, reached, stepUsd, stepCapUsd, stepReached }`. Errors: 401 without the session, 400 `bad-meals`,
`bad-photo` (the bytes aren't an image it can read) or `bad-request`, 413 `too-big`, 503 `not-set-up` or `store`
(an upload the library couldn't keep; the log says the error's class and code, never the photo or its meal).

## Vendor limits

- **No official APIs.** Each vendor can change its cloud without notice; a change shows as that vendor "down" on the
  Desk and in Systems, and the others carry on.
- **Roborock.** Only the cloud path (no local LAN control from Azure). The home's device list is read at most every
  six hours to stay well under Roborock's rate limits; the status and map are read live. Only the V1 protocol
  (`pv 1.0`) is spoken, which the Qrevo line uses; the email code is the only sign-in (no password is ever stored).
- **Petlibro.** The US region only (`api.us.petlibro.com`). One session per account (see above). The wet feeder opens
  the current plate's lid; it can't choose a tray or a portion size.
- **Petlibro's day (#685).** Read only, from the endpoints the community integration uses: `todayDrinkData` (the
  fountain), `grainStatus` (feeders), `feedingPlan/list` and `feedingPlan/todayNew` (the dry schedule), and the wet
  plan's windows. Each field is taken only when it has the expected shape and hidden otherwise; a side read Petlibro
  refuses leaves only its part out. The app's optional daily water goal has no known field in the API and isn't
  shown. These are private readings: the public face stays each device's kind and state.
- **Whisker.** The Litter-Robot 5 and 5 Pro are supported through pylitterbot's LR5 REST path; a Litter-Robot 4 (a
  different, GraphQL API) is not implemented. Night light, sleep mode and cycle delay are not exposed.
- **Petlibro's wet tray.** `platePositionChange` and `stopFeedNow` come from the community integration, not a
  published API; the plan's bowl per meal is read when the app sends it, and only meals opened from here are counted
  as served.
- **Nest.** Through Device Access only (no local control); eco mode can't be changed through SDM, so the Desk says to
  change it in the Home app.
- **Google Tasks.** It reads the one list by name; Google Keep lists have no API.
- **Pace.** Readings are cached 30 seconds per warm instance, and callers at once share one read; a phone key's device
  calls share its 30 an hour. After a command, its vendor's reading is taken as the command left it for 20 seconds
  instead of being read again (the Nest's set point and mode; Google SDM rate-limits reads per user), and a read that
  fails in passing (429, a 5xx, a timeout) keeps the vendor's last good reading, marked stale, for up to 10 minutes
  before it reads "down" (#681). A refused login is down at once.

## The plants (#1352)

`/haven/plants` keeps the water routine for the plant cabinet, the office plants and the cabinet's humidifier. There is no
device behind it: the pots have no sensor, and the humidifier (an AC Infinity CLOUDFORGE) has no Wi-Fi of its own and never
reports its tank, so every level is counted from the last fill.

- **Store.** `haven/plants.json`: the days between fills and a log of fills and "still damp"s. Dates and levels are worked
  out from the log (`api/_haven/plantShape.ts`), so Undo only removes an entry. Days are Mountain time, due at 9 AM.
- **Routes.** `GET /api/haven?view=plants`; `POST /api/haven` with `plant-fill`, `plant-wait` (asks again in three days),
  `plant-repot` (moved to a new pot), `plant-undo` and `plant-every`, passkey only. `PUT /api/haven { plants: { <id>: day } }` with the feed key adds a first
  date where there is none, `{ potted: … }` does the same for the day a plant came in its pot, and `{ absent: [...] }` and
  `{ journeys: … }` replace the private stories. `{ tale: { id, job } }` files a tale's recording (`api/_haven/tales.ts`), which
  plays only in a passkey session.
- **A bigger pot.** easyplant says at least 18 months a pot, and spring is the time to move a plant, so `repotOf` says to look
  at the roots in the spring before the 18 months are up. One to-do on Today for all of them, made only ahead of its day.
- **Reminders.** `syncPlants` (`api/_haven/plants.ts`) keeps one to-do a group on Today, hidden until its morning, when the
  hourly ping has it. Ticking it off logs the fill two minutes later at the soonest, so Today's Undo still works; the
  five-minute `haven_tasks` timer, the page and every change run the sync.
- **Dates that move by themselves** (`plantPace.ts`, `plantLight.ts`). A day counts for more or less than one by Denver's
  sun: Open-Meteo's measured total for each day gone (once a day, `haven/plant-light.json`), the season's average
  otherwise. A pot that was still damp on its day gets what it really lasted, a mean of its last three. The office pair
  waits up to 10 days for the cabinet's day and the humidifier one, so near days are one trip. `why` says what moved it.
- **The camera** (`plantCam.ts`, `PlantFilm.tsx`), off until `ECOWITT_CAMERA` is set. An Ecowitt WittCam HP10 sends stills to
  its maker's cloud; the Desk takes one after 1 PM, cuts it to the plants (`PUT /api/haven { plantCut }`), and `gpt-4.1-mini`
  compares it with one a week older. The same trouble two days running makes one to-do on Today, then that plant is
  quiet for two weeks. The page plays the days as a film once there is one.
- **Skippy.** `plants_read`, and `plants_fill` for what he says he did: one plant, a group, all, or the ones due, filled or still damp.

## The machines in 3D (#1369)

`rooms/haven/web/machines/` draws the real devices in code, one unit to 10 cm: the Litter-Robot 5 Pro (`litterRobot.ts`), Petlibro's
Granary (`granary.ts`, dry food), Polar (`polar.ts`, wet food) and Dockstream (`dockstream.ts`, the fountain), and the Roborock
Qrevo with its dock (`qrevo.ts`). Shapes and sizes come from the makers' photos and dimensions; no photo or logo is in the repo.
Each is a `Machine`: `set(state)` from its reading, `open(on)` to show its inside, `step(dt)` which says whether it is still moving.
`kit.ts` holds the materials, the studio light and the shape tools. The pop-ups' pictures (`public/desk/haven/*.webp`) are rendered
from the same models; `plates.ts` says where a reading sits on each.

## The Pets page

`/haven/pets` is the cat's own dining room at night: a white fluted wall (his walls are white) with four brass-trimmed niches, a machine in each and its
main reading over it in brass. A niche's lamp is lit while its machine answers. Tapping one walks the camera to it, opens the
machine and puts its day and buttons beside it. A phone starts on the first machine that needs a look. `petBooths.ts` holds the
words, the niches and the camera (pure, tested), `petStage.ts` draws (on a phone or a Mac at 30 frames a second while he sits, with shadows and reflection on alternate frames), `sheen.ts` is the polished floor's reflection (left out in
the light version), `PetsPage.tsx` has the controls. The fountain runs only while it flows, the wet feeder's lid is open only while
it really is, and two eyes show in the globe only while the Litter-Robot says the cat is inside. With no reading the line over a
niche says "waiting" and nothing else is put up.

In the light version (his 2019 Mac, where the page didn't work at all) and where a browser can't draw 3D, the page is pictures of the
same room, `PetsStill.tsx`, and three.js is never loaded. The pictures come from the real stage (`node scripts/pets-stills.mjs`, run it again
after changing the stage, a machine or how Myshka sits). `petStills.ts` picks them: each machine has a picture for each state its reading can
be matched to exactly (food low, lid open, water running), and every number, the lamps and the buttons are the page's own, live.

Myshka is the Lattice's own model on the Lattice's own rig (`myshkaHouse.ts`, `apps/world/src/pets/myshkaPose.ts`: his walk, run
and washing are real cat clips baked onto him by `scripts/retarget-cat.mjs`, one fix for every page that has him), 13.4 times his size in the house, which is his true size
beside the machines. `catWalk.ts` (pure, tested) plans each walk: a curve that leaves the way he faces and arrives the way he will
stand, slower in the bends. The rig is always given the speed he is really doing, which is what keeps his paws on the floor.
`catRounds.ts` (pure, tested) is what he does with himself: sits, washes, naps and stretches, now and then a dash. What really happens comes
first: he goes to the bowl that was filled, the fountain that was drunk from or the Litter-Robot while it turns. Tapped, he comes to the front and looks up.

His legs (2026-12-23): Meshy's rig put the elbow at the front of the foreleg and spread each paw over three bones, so joints folded like tubes. The skin weights
were repainted: each leg bends at the elbow at its back, the wrist, the knee and the hock, and a paw is one solid piece. His walk moves those joints by turning
*and* placing the leg bones, so its position tracks must stay. When he sits or washes, a paw near the floor is levelled onto it and his tail lies on the floor, not through it. `scripts/retarget-cat.mjs` alone
would undo this: it writes clips but knows nothing of the leg fix.

How he sits (2026-12-24, Nikita: "his chest is super far forward"): the sit came from a cat of another build, whose paws ended up under his belly.
His back is raised, his forelegs stand straight under his chest and his head stays level, in the sit and while he washes. The washing itself is unchanged.
Look at any new pose from the side, beside photos of real cats, before it ships: chest and nose above the toes, paws flat, forelegs upright (matched that way later the same day).

## The Hall page

`/haven/hall` is the apartment as an architect would model it, from the private plan, in the last light of the day: its own floors,
white walls capped in brass, and its real furniture (`maquette.ts`, the 3D house's models cast in three tones of bronze, nothing taller than the
floor behind it can bear). The furniture and walls
come from `dressed()` (house.ts), so the Hall always shows the rooms the 3D house shows. The page opens on the whole apartment, never on a
close-up. The white Qrevo on its dock is drawn larger than life so it can be found, with a gold ring round it while it is out. Tapping rooms lights and polishes
their floor and they are cleaned together. The vacuum's turret sweeps a line of light: `lidar.ts` works out how far it sees from
the home's own walls (tested), so it goes out through doorways and stops at walls; brisk on a run, slow on the dock, dark while
offline or with reduced motion. While it cleans, the robot stands where its own map puts it (about one reading behind) and leaves a
shining lane. Docked, the panel says when it goes out next (the Roborock app's schedule), when it last cleaned and which rooms
(those its path covered a quarter of), its past week as a brass bar a day (`get_clean_record`, at most 14 read, kept nowhere) and how worn its
parts are (`vacuumLog.ts`, tested), and its last route lies on the floor in fine gold; "Replay last clean" drives it once more in 22
seconds. `floorPlace.ts` (pure, tested) finds the rooms and the dock's wall, `floorStage.ts` draws, `HallPage.tsx` has the
controls. With no plan it is a plain floor that says why, and the rooms are chips in the panel.

## Upkeep on Today

`api/_haven/devices/upkeep.ts` reads the machines once an hour, 9 AM to 9 PM Mountain, on the `haven_tasks` timer, and the vacuum's
parts once a day. A need that is still there on the next read (drawer full, food, litter or water low, a filter or a wash due, the
dock's tanks, a worn brush) becomes one to-do on Today, due then, so it pings once. When the machine says it's done, the to-do ticks
itself off. Ticked off by hand, it stays quiet for a while, because the fountain's countdowns only restart from the Petlibro app. A
machine that is offline changes none of its needs, but offline for 20 hours it becomes a to-do itself, because nothing else would say so.
The vacuum's schedule is watched too: when a scheduled clean hasn't begun 90 minutes after its time (a clean up to three hours earlier counts), one
to-do says so and ticks off with the next clean. A time from before the schedule was last changed never counts. The note it keeps
(`haven/upkeep.json`) holds job names, times and the schedule's own times only.

The same hourly read learns what is usual for Myshka (`api/_haven/devices/habits.ts`, two weeks of the fountain's count by the hour in
`haven/habits.json`). After five days it can say whether he has drunk his usual by now, and the open fountain shows his week as seven glasses. Two things
become a to-do, "Check on Myshka": a day without the litter box (from the Litter-Robot's own cat visits; past three days he is away, not unwell), and, from
6 PM, less than a third of the water he has usually drunk by then. Both tick themselves off. Only a passkey session gets the `habit` field.

## The package room (#1353)

`/haven/packages` shows what waits in the building's Parcel Pending lockers, with each pickup code as the kiosk's barcode.

- **What arrives.** The Gmail minute hands over parcel notices (`api/_haven/packageMail.ts`). A reminder comes every 24 hours
  while a parcel is still there, so it renews the same package and never adds one. One code can cover several packages.
- **What leaves.** No mail says "picked up". A package clears when Nikita taps Got it; when the parcel account lists it as
  collected (matched by delivery time, `api/_haven/parcelAccount.ts`); or, 45 minutes after a reminder should have come and
  didn't, worded as "Looks picked up". Undo brings it back.
- **The parcel account.** Its web API is unofficial. Nikita types the login once on the page; it is tried first, then sealed as
  `parcel-account` in the home vault. Only the sign-in, the parcel list and the locker plans (for vacation mode) are ever called, all reads, and only while something waits:
  twice a day, 20 minutes after a code was up at the kiosk, just before a fee question, and when a reminder is late. One
  refused sign-in forgets the login, so it never locks him out.
- **History.** The page lists the last 30 days. The first run reads 31 days of parcel mail in one go; the account then gives the
  real pickup times, and adds a parcel no mail told of with its times only.
- **On the way.** Amazon's and eBay's own shipping mail (`api/_haven/shipMail.ts`: exact senders and subjects, by rule, no model)
  says what is coming, how far it is and when it is due. The mail still goes to Relay like any other. The first run reads ten
  days of it once, and the month's delivery mail. Only a hash of the shop's number is kept; a shipment to another town is left out.
  It moves forward only, and drops off after 12 quiet days, or 2 once it was out or delivered.
- **Probably inside.** A shop's "delivered" mail from 15 minutes before to an hour after a locker notice, with the same kind
  of carrier, names what is in that parcel. If it could be either of two parcels it names neither. A delivery with no notice to match
  after an hour is listed as "no locker notice came".
- **From afar.** "Have someone else pick it up" hands the place, code and time to the phone's own share sheet (the clipboard on a
  computer); nothing is sent by the Desk, and the words never name the building. A day's price after the free ones is said only when the mail said it.
- **Vacation mode.** The account read also brings the lockers' vacation dates (`readVacation`; the rest of that answer, which holds an
  address, is dropped). While it is on, `holdFees` marks each waiting package and `feeAt` moves to the end of the day after it ends, so the
  page, the to-do, the pings and Skippy stop warning together. It has no row on the page (his ask), but for one case: when the
  account can't be read, a switch there is his own word for it (`by: "hand"`, 30 days at most). It changes nothing at Parcel Pending. A missing reminder clears nothing while it is on.
- **Who brought it.** The carrier's own logo (`rooms/haven/web/carriers.ts`, `CarrierMark.tsx`), from the mail's "Delivered by" line; one with no logo is named in words.
- **Store.** `haven/packages.json`, sealed whole (AES-256-GCM, `GMAIL_TOKEN_KEY`, purpose `packages`). Codes are dropped when a
  cleared package can no longer be undone. Disconnecting Gmail deletes it.
- **Routes.** `GET` and `POST /api/haven-packages` (`picked`, `undo`, `opened`, `vacation`, `signin`, `signout`), passkey only.
- **Today and Home.** One to-do stands for what waits, due when the first starts to cost (`api/_haven/packageTodo.ts`). It ticks itself
  off when they are gone; ticked by hand, the shelf clears the packages it stood for. A count and a time only, and no ping of its own.
- **Pings.** Arrived (with when free pickup ends and what a day costs then), free pickup ending, "Did you get your package?" (Got it / Not yet), storage now charging. Counts only.
- **Skippy.** `packages_read` and `packages_picked`; neither ever holds a code.

## The bookcase (#1393)

Nikita's Audible library, for a bookcase in the Haven. Audible has no public API for a library, so `api/_haven/audible.ts`
makes the same calls the Audible phone app does, as the open-source audible-cli tool worked them out (our own code, none of
theirs). Audible doesn't sanction it and it can stop without notice.

- **Sign-in.** Boiler Room → Controls → Connections → Connect Audible opens Amazon's own page. It ends on
  `https://www.amazon.com/ap/maplanding?…`, which looks broken; that address is pasted back and its one-time code registers a
  device ("Audible for iPhone") on his account. His password never reaches the Desk. A sign-in lasts 20 minutes.
- **Kept.** The signing key and the refresh token, sealed in the home vault (`audible`). Cookies and customer details in Amazon's answer are
  dropped. The books are in `haven/library.json`: title, people, series, cover address, length, progress.
- **Read.** Once a day on the five-minute timer (`runLibraryTick`); an hour after a failure; never again after a refusal until he
  reconnects. A failed read keeps the books it had. Podcasts are left out.
- **Routes.** `GET` and `POST /api/haven-library` (`start`, `finish`, `refresh`, `disconnect`), passkey only.
- **GraphicAudio (`api/_haven/graphic.ts`).** It offers no way to read a library, so the books come from its order emails (`sales@graphicaudio.net`,
  "GraphicAudio: New Order # …"), read by rule in the Gmail minute: every past order once, then each new one. Only the title, the product
  code and the date are kept, in `haven/graphic.json`. The emails have no covers and no progress; a thread may add those with
  `PUT /api/haven-library` (feed key). A volume with 20 minutes or less left counts as finished: that is the credits.
  A title sold in several volumes stands on the shelf once (`joinParts` in `api/_haven/libraryShape.ts`, his rule), finished when
  every volume he has is.
- **Tall covers (`api/_haven/jackets.ts`).** Audiobook art is square, so each book's printed cover is looked up once in Open Library by its title
  and first author, and nothing else is sent (Nikita's OK, 2026-12-30). A few books a turn on the same timer, one request at a time. Only
  an English edition with that title, shaped like a book, counts. The pictures are kept in `haven/jackets/` and served from the Desk, passkey only. A
  book with none is asked about again after 30 days.
- **Disconnect** deregisters this one device at Amazon and forgets everything.
