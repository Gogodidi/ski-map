# Niseko United 3D Scene Pack — Data Schema (`ski3d-pack-v1`)

This document describes the verified binary and JSON formats stored locally in `public/packs/niseko-united/` (source pack version `2026-12-21.2`, total 6.65 MiB including the 4 piste-map JSONs and reference HTML). It serves as the contract for both the clean-room Three.js viewer and a future self-hosted GIS pipeline (GSI DEM + OSM Overpass).

## 1. Directory Layout

```text
public/packs/niseko-united/
├── manifest.json          # Pack metadata, origin, bbox, terrain grids, camera presets
├── near.bin               # 513×513 uint16-dm high-res heightmap (±4096 m)
├── far.bin                # 513×513 uint16-dm backdrop heightmap (±32000 m)
├── peak.bin               # 257×257 uint16-dm Mount Yotei detail patch (8000 m)
├── near.webp              # High-res baked terrain texture for near mesh (4096×4096)
├── overview.webp          # Lighter terrain texture (mobile tier, 2048×2048)
├── far.webp               # Baked terrain texture for far & peak meshes (2048×2048)
├── snow.webp              # Tileable snow micro-grain texture (1024×1024)
├── birch.webp             # 4×4 RGBA tree sprite atlas (1024×1024)
├── tiles/                 # 8×8 high-res terrain overlay pyramid (136 WebP files)
│   ├── mid00–mid77.webp   # 64 tiles (516×516 px, 2 px border pad)
│   ├── hd11–hd66.webp     # 36 core tiles (1032×1032 px, 4 px pad; alpha = water/hollow)
│   └── trace11–trace66.webp # 36 core tiles (1032×1032 px, 4 px pad; snow tracks)
├── grove.bin              # 1024×1024 uint8 bit-packed forest canopy grid (8 m spacing)
├── winter-patches.bin     # 325,628 B packed winter patch buffer
├── vegetation.json        # Vegetation class names, grid size, spacing, treeline
├── landmarks.json         # Named mountain peaks (16 entries)
├── buildings.json         # OSM extruded building footprints (1,410 entries)
├── pois.json              # Lodging (453) & parking (43) POIs (496 entries)
└── pistes/
    ├── niseko-annupuri.json
    ├── niseko-village.json
    ├── niseko-grand-hirafu.json
    └── niseko-hanazono.json
```

## 2. World Coordinate System & Projection

- **Origin (`manifest.origin`)**: `lat = 42.867`, `lon = 140.67`
- **Axes**: Right-handed Y-up (`+X = East`, `+Z = South`, `+Y = Elevation Up`, meters)
- **Local tangent-plane projection** (verified against `pois.json` coordinates to `<0.01%` error):

```ts
const METERS_PER_DEG_LAT = 110_950;
const METERS_PER_DEG_LON = 111_320 * Math.cos((origin.lat * Math.PI) / 180); // ~81,590 m/deg at 42.867°N

x = (lon - origin.lon) * METERS_PER_DEG_LON;
z = (origin.lat - lat) * METERS_PER_DEG_LAT;
```

## 3. Binary Layouts

### 3.1 Heightmaps (`near.bin`, `far.bin`, `peak.bin`) — `uint16-dm`
- Encoding: Little-endian unsigned 16-bit integer array (`Uint16Array`).
- Vertical conversion: `elevationMeters = rawValue * 0.1` (0.1 m vertical precision).
- Memory layout: Row-major, **row 0 = North (min Z)**, **col 0 = West (min X)**.
- This aligns 1:1 with `THREE.PlaneGeometry(size, size, w - 1, h - 1).rotateX(-Math.PI / 2)` and standard `flipY = true` WebP textures.

| File | Grid | Byte Size | World Coverage (X, Z) | Elevation Range |
| --- | --- | --- | --- | --- |
| `near.bin` | `513 × 513` | `526,338` | `[-4096, +4096] × [-4096, +4096]` (8192 m) | `130.3 – 1305.5 m` |
| `far.bin` | `513 × 513` | `526,338` | `[-32000, +32000] × [-32000, +32000]` (64000 m) | `0.0 – 1898.0 m` |
| `peak.bin` | `257 × 257` | `132,098` | `[7250, 15250] × [500, 8500]` (8000 m, NW corner `(7250, 500)`) | `254.9 – 1898.0 m` |

> **Z-fighting rule**: On the `far` mesh, sink vertices inside `|x| < 3950 && |z| < 3950` and inside `[7400, 15100] × [650, 8350]` by `-30 m` so `near` and `peak` sit cleanly above `far`. Map `peak` UVs directly into `far.webp`: `u = (worldX + 32000) / 64000`, `v = 1 - (worldZ + 32000) / 64000`.

### 3.2 Forest Grid (`grove.bin`) — Bit-Packed `uint8`
- Size: `1024 × 1024 = 1,048,576` bytes (`spacing = 8 m`, covering `[-4096, +4096]`).
- Observed encoding (from byte histogram & elevation cross-check):
  - `0`: Open / non-forest (`74.36%` of cells).
  - Non-zero byte:
    - **Low 5 bits (`b & 0x1F`)**: Tree height in meters (`3 – 23 m`).
    - **High 3 bits (`b >> 5`)**: Canopy/species bucket:
      - `0` (`0b000`, 175,384 cells): Broadleaf / birch dominant (avg 526 m, max 930 m).
      - `2` (`0b010`, 53,211 cells): Birch / mixed forest (avg 546 m, max 925 m).
      - `4` (`0b100`, 12,392 cells): Larch / lower plantation (avg 397 m).
      - `7` (`0b111`, 27,908 cells): Conifer plantation / snow-laden evergreens (avg 472 m).
- Note: `vegetation.json` defines `treelineMetres: 980.0` and a `classes[]` list for reference taxonomy.

### 3.3 High-Res Terrain Overlay Tiles (`tiles/`) & `birch.webp` Atlas
- Each cell `(e, t)` (`0 ≤ e, t ≤ 7`) covers `1024 × 1024 m` centered at `cx = (e - 3.5) * 1024`, `cz = (t - 3.5) * 1024`.
- Padded UV mapping (identical ratio for `516 px` 2 px-pad and `1032 px` 4 px-pad): `uv = (vMapUv * 1024.0 + 4.0) / 1032.0`.
- `mid{e}{t}.webp`: 8×8 = 64 mid-resolution albedo tiles.
- `hd{e}{t}.webp`: 6×6 = 36 core tiles (`1 ≤ e, t ≤ 6`); `hd.a` encodes water / snowed-over hollow shading.
- `trace{e}{t}.webp`: 6×6 = 36 core tiles (`1 ≤ e, t ≤ 6`); snow-track micro-contrast centered around `0.502`.
- `birch.webp`: `1024 × 1024` RGBA 4×4 sprite atlas (`flipY = true`):
  - GL row `3` (top): 4 dense frosty deciduous birches
  - GL row `2`: 4 dense snow-laden evergreen conifers
  - GL row `1`: 4 sparse leafless white birch saplings
  - GL row `0` (bottom): cols `0–1` dense birches, cols `2–3` snow-laden conifers

## 4. JSON Schemas

### 4.1 `manifest.json`
- `origin`: `{ lat, lon }`
- `bbox`: `{ west, east, south, north }`
- `resortSlugs`: `string[]` (`["niseko-annupuri", "niseko-village", "niseko-grand-hirafu", "niseko-hanazono"]`)
- `packVersion`: `"2026-12-21.2"`
- `contract`: `"ski3d-pack-v1"`
- `cameraPresets`: `{ id, labelKey, position: [x,y,z], target: [x,y,z], fov, labels[] }[]`
- `terrain`: `heightmap`, `tiers.{phone,desktop}`, `backdrop` (including `detail` patch for `peak.bin`)
- `layers`, `attribution`, `sizes`

### 4.2 `landmarks.json`
Array of 16 mountain peaks/landmarks:
```json
{ "source": "osm", "kind": "peak", "tier": 1, "x": 11156.7, "z": 4442.7, "elevation": 1898.0, "ja": "羊蹄山", "en": "Mount Yotei", "zh": "羊蹄山" }
```

### 4.3 `buildings.json`
Array of 1,410 building footprints (single outer ring for 1,409 items, 1 multi-ring item), heights `3.2 – 51.2 m`:
```json
{ "source": "osm", "rings": [[[-2213.0, 2239.7], ...]], "height": 6.4, "floors": 2, "estimated": true, "roof": null, "type": "yes" }
```

### 4.4 `pois.json`
Array of 496 POIs (`453 lodging`, `43 parking`):
```json
{ "id": "node/10006406779", "x": 2617.4, "z": 803.3, "lat": 42.85976, "lon": 140.70208, "name": { "ja": "...", "en": "...", "zh": null, "ko": null }, "kind": "lodging", "type": "hotel", "stars": null, "rooms": null, "website": "..." }
```

### 4.5 `pistes/<slug>.json`
For linked resorts (`niseko-united`), each slug returns the full shared GeoJSON bundle (205 pistes: 185 `LineString` + 20 `Polygon`; 29 lifts: `LineString`). Always deduplicate by `feature.id`.
- **Piste properties**: `name`, `names`, `difficulty` (`easy | intermediate | advanced | expert | freeride`), `pisteType` (`downhill`, etc.)
- **Lift properties**: `name`, `names`, `liftType` (`chair_lift | gondola | mixed_lift | magic_carpet`), `occupancy`, `durationSeconds`, `bubble`

## 5. Attribution & Future Self-Hosted Pipeline
Upstream public data attributions declared in `manifest.json`:
- Terrain: Geospatial Information Authority of Japan (**GSI**)
- Trails / Lifts / Buildings / POIs: **OpenStreetMap** (`ODbL-1.0`)
- Vegetation: Ministry of the Environment (**MOE**, Japan)
- Place names: **Wikidata** (`CC0`)

To replace this test pack with 100% self-generated packs for any resort worldwide:
1. Fetch DEM tiles (GSI DEM5A/10B in Japan, or Copernicus GLO-30 globally), mosaic & resample to `513×513` (`near.bin`, `far.bin`) and optional `257×257` (`peak.bin`), encode as little-endian `uint16` decimeters.
2. Bake hillshade + slope + winter albedo WebP textures (`near.webp`, `far.webp`).
3. Query OSM Overpass API for `piste:type`, `aerialway`, `building`, `tourism`, `amenity=parking`, and `natural=peak` to generate `pistes/*.json`, `buildings.json`, `pois.json`, and `landmarks.json`.
4. Rasterize landcover/forest polygons into `1024×1024` `grove.bin` (same bit-packed format).
