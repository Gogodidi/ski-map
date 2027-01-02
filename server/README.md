# Team location service

Lets a ski team see each other's name, avatar and last position in the iPhone and Android apps.
Azure Functions (Flex Consumption, Node) and one Azure Table. No accounts. Push messages go through Google and Apple, if their keys are set.

- **Who can read a team:** only its members. Joining with the 6-character invite code gives that phone its own random token; the server keeps only the token's hash.
- **What is kept:** each member's name, avatar and *last* position. There is no track history. A position is deleted when its owner stops sharing or leaves; until the phone can reach the service, teammates still see the last one. After 24 hours it is no longer shown, and an hourly clean-up deletes it. Someone whose phone has not been in touch for 90 days is removed, and a team without members is deleted.
- **Invite code:** whoever has it can join and see everyone. Removing a member changes the code. Wrong codes are limited to 20 per address in 10 minutes.
- **Secrets:** none in the apps or in this repository. The Function reads its table with a managed identity. The two push keys are only in the Function's settings.

| Call (under `/api`) | Does |
|---|---|
| `POST teams` | Create a team and join it as captain |
| `POST teams/{code}/members` | Join |
| `POST teams/{code}/sync` | Send my position (optional), get everyone's |
| `PUT teams/{code}/me` | Change my name or avatar |
| `GET teams/{code}/members/{id}/photo` | A member's photo (JPEG) |
| `DELETE teams/{code}/me/location` | Stop sharing |
| `DELETE teams/{code}/me` | Leave |
| `POST teams/{code}/captain`, `DELETE teams/{code}/members/{id}`, `DELETE teams/{code}` | Captain: hand over, remove, disband |

## Finding each other over Bluetooth

Each answer carries `team.rope`, a random key that only members get, and a number (`slot`, 0 to 31) for each member. The apps use them to recognise each other without a signal. The key is not the invite code: every Bluetooth packet contains part of its hash, and from that a 6-character code could be worked out. It changes together with the invite code when someone is removed. Teams from before get a key with their next sync. Packets are not encrypted, so someone within Bluetooth range can read the position in them.

A sync can carry `sos`, with or without a position: that member calls the team for help. Each member has `saidAt`, when they last shared, called or stopped. The apps ignore what Bluetooth heard from them before that. `sosAt` is when the present call began, so a phone alerts once for each call. Push messages go to everyone else in the team when a call begins and when it ends, but not with each position. They can fail or be switched off, so the apps never promise that a teammate has seen it.

## Ski trips

A trip is a team with a resort and dates, so joining, leaving, removing and the invite code work the same. Being in a trip or a team never shares a position by itself: apps newer than 1.4 send it only while a day is recorded, or while someone calls the team for help.

- **Lodging** belongs to each member (one place, and other places for single days). Only people in the trip see it.
- **Days** hold one note and one planned route for the whole group. A route never carries its author's start and end, which are usually their lodging. `rev` guards against overwriting a plan that someone else just changed.
- **Leaderboard:** whoever joins a trip shares totals with the others in it, after the app has said so; a switch in the settings turns it off. The phone sends runs, vertical, distance, time skiing down and top speed of each day of the trip, the same for each season with the number of days and the vertical and distance of the best one, and separately what was filled in by hand. No route, no places, no time of day. Turning it off deletes the totals at once, leaving does too.
- **Invite link:** `/api/join#<code>`. The page shows the trip's name, resort, dates and the number of people, and how to get the app. It never shows who is in the trip. When TestFlight has an open link, put it in `join/text.js`.
- **How long:** members of a trip stay until 90 days after it ends, even if they don't open the app before it.

| Call (under `/api`) | Does |
|---|---|
| `POST teams` with `trip: {resort, start, end}` | Create a trip |
| `GET invite/{code}` | What an invite leads to |
| `GET join`, `GET join/…` | The invite page |
| `GET teams/{code}/trip` | Trip, days, members and their lodging |
| `PUT teams/{code}/trip` | Captain: name, resort, dates |
| `PUT teams/{code}/trip/days/{date}` | Note and route of a day |
| `PUT teams/{code}/me/lodging` | Where I stay |
| `PUT teams/{code}/me/scores` with `days`, `seasons` and, the first time, `join: true` | Share my totals, or update them |
| `DELETE teams/{code}/me/scores` | Stop sharing and delete my totals |

## Meeting points

A member picks a place, a time and teammates. Only those people see it; each can accept or decline.

- **Delivery:** a phone gets invitations with its next `sync`, so right away while it records or shows the team. A push message wakes it when the app is closed. `seen` tells the person who asked which version has reached each phone.
- **Changes:** only the person who asked can change or cancel. A new time or place raises `rev` and keeps the answers.
- **Reminders** are set on the phone itself and need no connection.
- **When it ends:** three hours after the meeting time it is no longer sent, and the hourly clean-up deletes it.

| Call (under `/api`) | Does |
|---|---|
| `PUT teams/{code}/meetups/{id}` | Create or change; the phone makes the id, so repeating a call is safe |
| `DELETE teams/{code}/meetups/{id}` | Cancel |
| `POST teams/{code}/meetups/{id}/answer` | Accept, decline, or only report what has arrived |
| `PUT teams/{code}/me/push`, `DELETE teams/{code}/me/push` | Where to send this phone's push messages |

Every team answer carries `meetups`. Older apps ignore it.

### Push messages

- **What Google and Apple see:** Android gets only "ask the service", and writes the notification itself; for a call for help also the member's random id. An iPhone notification holds the name of the person and the time, never the place.
- **Keys:** `./set-push-keys.sh <folder>` stores them in the Function's settings. Without them everything else works; `PUT me/push` then answers `push: false`, and the app says that invitations arrive when it is open.
- **A phone's push address** is kept with its member and deleted with it, never shown to others, and forgotten when Google or Apple say it is gone.
- Apple's key is for Production, which is what TestFlight and App Store versions use. Builds put on a phone by Xcode get no push.

## Page for family

During a safety watch a skier can send family a link. Without the app it shows, on a map, the skier's last position, how old it is, the planned return, and whether they are overdue or asked for help.

- **The link:** `/api/family#<key>`. The phone makes the key itself (128 random bits). It comes after `#`, so browsers never send it in an address; the page passes it on in a header. The table holds only its hash. Whoever has the link can look, nothing else: sending and ending need a second secret that stays on the phone.
- **What is kept:** the name, note, planned return, battery level and *last* position. No route. An older position never replaces a newer one.
- **When it ends:** the position is deleted at once when the skier ends the watch or stops sharing, or as soon as the phone has a connection again. Otherwise the link stops 24 hours after the planned return, because the last position helps a search, and the hourly clean-up deletes the row. After "back safely" the page says just that, for 24 hours. While someone is asking for help, the 24 hours count from their phone's last contact.
- **Never shown as live:** the page always gives the age of the position, and draws it hollow and grey after 10 minutes.
- **Maps:** the page uses only its own files. `build-maps.mjs` makes them from `web/`; `deploy.sh` and `npm run dev` need them in `family/maps`.

| Call (under `/api`) | Does |
|---|---|
| `GET family`, `GET family/…` | The page and its files |
| `PUT watch/{id}` | Phone: send the whole state; also creates the watch |
| `POST watch/{id}/end` | Phone: delete the position and stop the link |
| `GET watch` | Page: what family sees |

## What is open today

`GET conditions/{resort}` says which lifts and runs are open now, read from the resort's own website. `paradiski` covers Les Arcs and La Plagne; the Japanese resorts go by the ids of the app's maps, such as `madarao`. A resort that we don't read is a 404. Each source also has `snow`: depth, fresh snow, avalanche level (1 to 5) and webcam links, with `null` for what the website does not say. `at` is when we read it; `statedAt` is the update time that the website shows, which is not when the snow was measured. A run has `groomedOn` when La Plagne says on which day it was groomed; few downhill runs do. No account and no key. It keeps one answer for 5 minutes, so the websites get few requests however many phones ask.

- **Status:** `open`, `part` (partly), `soon` (planned for today, not open yet), `closed` or `unknown`. La Plagne does not say before opening time whether a closed line will open, so that is `unknown`.
- **Age:** every source carries the time it was read (`at`). If a website fails or changes, the last good answer stays with its old time, and the app shows `unknown` once it is too old.
- **Japan:** `src/conditionsJapanSites.js` has one entry for each website: where its lists stand and how its names match the map's. `src/conditionsJapan.js` has the rules they share. A page that states another day than today says nothing about now, so its lifts are `unknown`; so is every "closed" before the first lift. Some sites only publish the snow, or only the lifts.
- **Check:** `node check-conditions.mjs [resort …]` reads the live websites and prints what we make of them. Run it during the day in Japan: at night every page shows closed.
- **Terms:** the websites reserve their content. Sapporo Teine and Kawaba forbid reuse in their terms, and are read because the app's owner decided so. The Prince Hotels resorts forbid it too and keep programs out, so the app only links to them. If a resort asks to stop, remove its entry from `SITES` (or `SOURCES` in `src/conditions.js`) and deploy; the apps then show `unknown`.

```bash
node build-maps.mjs                      # maps of the family page, resort names of the invite page
npm ci && npm test                       # against Azurite
npx azurite-table --inMemoryPersistence & npm run dev   # local API on port 7071
./deploy.sh --create                     # first time
./deploy.sh                              # later updates
node smoke-test.mjs https://<host>/api   # check the live service
```

In `{code}` the team's own address (`team.id` in every answer) is used. It is the first invite code and never changes; `team.code` is the code that works for joining right now.
