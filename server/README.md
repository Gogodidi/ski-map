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

```bash
npm ci && npm test                       # against Azurite
npx azurite-table --inMemoryPersistence & npm run dev   # local API on port 7071
./deploy.sh --create                     # first time
./deploy.sh                              # later updates
node smoke-test.mjs https://<host>/api   # check the live service
```

In `{code}` the team's own address (`team.id` in every answer) is used. It is the first invite code and never changes; `team.code` is the code that works for joining right now.
