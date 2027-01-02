# Team location service

Lets a ski team see each other's name, avatar and last position in the iPhone and Android apps.
Azure Functions (Flex Consumption, Node) and one Azure Table. No Firebase, no accounts.

- **Who can read a team:** only its members. Joining with the 6-character invite code gives that phone its own random token; the server keeps only the token's hash.
- **What is kept:** each member's name, avatar and *last* position. There is no track history. A position is deleted when its owner stops sharing or leaves; until the phone can reach the service, teammates still see the last one. After 24 hours it is no longer shown, and an hourly clean-up deletes it. Someone whose phone has not been in touch for 90 days is removed, and a team without members is deleted.
- **Invite code:** whoever has it can join and see everyone. Removing a member changes the code. Wrong codes are limited to 20 per address in 10 minutes.
- **Secrets:** none in the apps or in this repository. The Function reads its table with a managed identity.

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

`GET conditions/paradiski` says which lifts and runs of Les Arcs and La Plagne are open now, read from the two resorts' own websites. Each source also has `snow`: depth, fresh snow, avalanche level (1 to 5) and webcam links, with `null` for what the website does not say. `dated` is true when `at` is the website's own update time, false when it is only when we read it. A run has `groomedOn` when La Plagne says on which day it was groomed; few downhill runs do. No account and no key. It keeps one answer for 5 minutes, so the websites get few requests however many phones ask.

- **Status:** `open`, `part` (partly), `soon` (planned for today, not open yet), `closed` or `unknown`. La Plagne does not say before opening time whether a closed line will open, so that is `unknown`.
- **Age:** every source carries the time it was read (`at`). If a website fails or changes, the last good answer stays with its old time, and the app shows `unknown` once it is too old.
- **Terms:** both websites reserve their content. If a resort asks to stop, remove its entry from `SOURCES` in `src/conditions.js` and deploy; the apps then show `unknown`.

```bash
node build-maps.mjs                      # maps of the family page
npm ci && npm test                       # against Azurite
npx azurite-table --inMemoryPersistence & npm run dev   # local API on port 7071
./deploy.sh --create                     # first time
./deploy.sh                              # later updates
node smoke-test.mjs https://<host>/api   # check the live service
```

In `{code}` the team's own address (`team.id` in every answer) is used. It is the first invite code and never changes; `team.code` is the code that works for joining right now.
