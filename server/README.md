# Team location service

Lets a ski team see each other's name, avatar and last position in the iPhone and Android apps.
Azure Functions (Flex Consumption, Node) and one Azure Table. No Firebase, no accounts.

- **Who can read a team:** only its members. Joining with the 6-character invite code gives that phone its own random token; the server keeps only the token's hash.
- **What is kept:** each member's name, avatar and *last* position. There is no track history. A position is deleted when its owner stops sharing or leaves, and after 24 hours at the latest. Teams nobody opens for 90 days are deleted.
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
