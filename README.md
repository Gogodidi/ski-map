# Ski Map

Offline 3D ski map of Paradiski (Les Arcs and La Plagne, France), for iPhone, Android and the web.

This is a modified version of **3D Ski Resort Map by Che-An Lee**
([web](https://github.com/cheanlee0321/3d_ski_resort_map_web),
[iOS](https://github.com/cheanlee0321/3d_ski_resort_map_ios),
[Android](https://github.com/cheanlee0321/3d_ski_resort_map_android)).
The original history is kept in this repository. Changes were made from January 2027 on.

| Folder | What it is |
| --- | --- |
| `web/` | React and Three.js map, and the scripts that build the map data |
| `ios/` | SwiftUI app that embeds the web map |
| `android/` | Jetpack Compose app that embeds the web map |
| `avatars/` | Avatar pictures for both apps, and the script that makes them |

## Main changes

- Paradiski: terrain, runs, lifts, forests and two-way route planning across the Vanoise Express
- French local time, blue runs, and filters for European grades
- Emergency numbers for France (112) and the two ski patrols
- Day routes: tap the lifts and runs of the day on the map, save and preview them, follow your position along the route and change it while skiing
- Legend rows can be switched off: that difficulty fades on the map and is left out of planning
- One bottom drawer for forecast, last lift, routes, layers and terrain; dark mode on the map
- Offline download on the web; Paradiski is bundled in both apps
- The apps use their own names and IDs, and no longer check the original release feed
- Ski days from a Garmin watch: connect your own Garmin Connect account with a personal API key, and they join the records (made for the fēnix 8)
- The Android app updates itself from its own download page (`android/site/`)

## Build

```sh
# Web
cd web && npm ci && npm run build

# iOS (Xcode 26 or later, XcodeGen)
cd ios && python3 scripts/sync_web_assets.py --mode trip --web-root ../web && xcodegen generate

# Android (JDK 17 or later, Android SDK 36)
cd android && python3 scripts/sync_web_assets.py --mode trip --web-root ../web && ./gradlew assembleRelease
```

To install on your own devices, set your own bundle ID, application ID and signing keys.

## License and data

Code: [GPL-3.0](LICENSE), © 2026 Che-An Lee and contributors.
Map data: © OpenStreetMap contributors ([ODbL](https://www.openstreetmap.org/copyright)); extra lodging and restaurants: Overture Maps Foundation ([CDLA-Permissive-2.0](https://cdla.dev/permissive-2-0/)), Foursquare (Apache-2.0);
terrain and aerial imagery: IGN ([Etalab 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/)).
The Japanese resorts use the original project's data and credits; see `web/README.md`.

Avatar pictures: Microsoft Fluent Emoji (MIT), and Open Peeps, Lorelei and Notionists (CC0); see
[`avatars/library/LICENSES.txt`](avatars/library/LICENSES.txt).

The map is no substitute for piste signs, closures or ski patrol instructions.
