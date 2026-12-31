"""Build Shiga Kogen Central & Hasuike expansion for the offline 3D ski resort pack.

Adds five modular piste-map JSONs matching public/pistes/shiga-kogen-yakebitaiyama.json:
  - public/pistes/shiga-kogen-ichinose-diamond.json  (一の瀬ダイヤモンド + 一の瀬山の神)
  - public/pistes/shiga-kogen-ichinose-family.json   (一の瀬ファミリー + タンネの森 オコジョ)
  - public/pistes/shiga-kogen-takamagahara.json      (高天ヶ原マンモス)
  - public/pistes/shiga-kogen-higashidateyama.json   (東館山 + 寺小屋 + 西館山 + 発哺ブナ平 + ジャイアント)
  - public/pistes/shiga-kogen-hasuike.json           (蓮池 + Giant-Hasuike connectors)

Extends public/packs/shiga-kogen/peak.bin (513x513 uint16-dm, x=-3750, z=4250, size=10000)
from GSI DEM10B PNG tiles, bakes public/packs/shiga-kogen/peak.webp (2048x2048),
merges southern buildings & POIs, and updates manifest.json.
"""

from __future__ import annotations

import datetime as dt
import io
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PACK_DIR = ROOT / "public" / "packs" / "shiga-kogen"
PISTES_DIR = ROOT / "public" / "pistes"

ORIGIN_LAT = 36.761
ORIGIN_LON = 138.52
METERS_PER_DEG_LAT = 110_950.0
METERS_PER_DEG_LON = 111_320.0 * math.cos(math.radians(ORIGIN_LAT))

# Exact multiples of far mesh cell size (64000 / 256 = 250 m)
DETAIL_X0 = -3750.0
DETAIL_Z0 = 4250.0
DETAIL_SIZE = 10000.0
DETAIL_WIDTH = 513
TEX_SIZE = 2048

USER_AGENT = "SkiResort3DMapViewer/1.0 (https://github.com/cheanlee0321)"
OVERPASS_URL = "https://overpass-api.de/api/interpreter"
GSI_DEM_URL = "https://cyberjapandata.gsi.go.jp/xyz/dem_png/14/{x}/{y}.png"

# Target OSM winter_sports way IDs grouped into modular piste-map JSON files
SLUG_GROUPS: dict[str, list[int]] = {
    "shiga-kogen-ichinose-diamond": [
        937384807,  # 志賀高原 一の瀬ダイヤモンドスキー場
        937384806,  # 志賀高原 一の瀬山の神スキー場 (link to 燒額山)
    ],
    "shiga-kogen-ichinose-family": [
        937384808,  # 志賀高原 一の瀬ファミリースキー場
        937384809,  # 志賀高原 タンネの森 オコジョスキー場
    ],
    "shiga-kogen-takamagahara": [
        937384810,  # 志賀高原 高天ヶ原マンモススキー場
    ],
    "shiga-kogen-higashidateyama": [
        937398575,  # 志賀高原 東館山スキー場
        937398576,  # 志賀高原 寺小屋スキー場
        937384811,  # 志賀高原 西館山スキー場
        937398574,  # 志賀高原 発哺ブナ平スキー場
        937398573,  # 志賀高原 ジャイアントスキー場 (incl. 志賀高原リゾートゴンドラ)
    ],
    "shiga-kogen-hasuike": [
        937398571,  # 志賀高原 蓮池スキー場
    ],
}

# Explicit Giant-Hasuike connecting ways to include in hasuike
HASUIKE_EXTRA_WAYS = {
    538112888,
    538112889,
    538112890,
    538112891,
    538112892,
    538112893,
    538112894,
    538112895,
    1347039229,
}

EXCLUDED_AREA_IDS = {
    954656377,  # 竜王スキーパーク
    937398568,  # 志賀高原 サンバレースキー場
    937398570,  # 志賀高原 丸池スキー場
}

EXISTING_AREA_IDS = {
    937384804,  # 奥志賀高原スキー場
    937384805,  # 志賀高原 焼額山スキー場
}

VALID_LIFTS = {
    "chair_lift",
    "gondola",
    "cable_car",
    "mixed_lift",
    "drag_lift",
    "t_bar",
    "j_bar",
    "platter",
    "rope_tow",
    "magic_carpet",
}


def to_xz(lat: float, lon: float) -> tuple[float, float]:
    return (
        (lon - ORIGIN_LON) * METERS_PER_DEG_LON,
        (ORIGIN_LAT - lat) * METERS_PER_DEG_LAT,
    )


def xz_to_latlon(x: float, z: float) -> tuple[float, float]:
    return (
        ORIGIN_LAT - z / METERS_PER_DEG_LAT,
        ORIGIN_LON + x / METERS_PER_DEG_LON,
    )


def overpass_query(query: str, retries: int = 3) -> dict:
    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(
                OVERPASS_URL,
                data=body,
                headers={
                    "User-Agent": USER_AGENT,
                    "Accept": "application/json",
                    "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                },
            )
            with urllib.request.urlopen(req, timeout=60) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as exc:
            last_err = exc
            print(f"Overpass attempt {attempt + 1} failed: {exc}", flush=True)
            time.sleep(2.0 * (attempt + 1))
    assert last_err is not None
    raise last_err


def pt_in_poly(x: float, y: float, poly: list[tuple[float, float]]) -> bool:
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi):
            inside = not inside
        j = i
    return inside


def dist_pt_seg(px: float, py: float, ax: float, ay: float, bx: float, by: float) -> float:
    dx, dy = bx - ax, by - ay
    d2 = dx * dx + dy * dy
    t = 0.0 if d2 == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / d2))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def min_dist_to_poly_xz(pts_xz: list[tuple[float, float]], poly_xz: list[tuple[float, float]]) -> float:
    best = float("inf")
    for px, pz in pts_xz:
        if pt_in_poly(px, pz, poly_xz):
            return 0.0
        for i in range(len(poly_xz) - 1):
            d = dist_pt_seg(px, pz, poly_xz[i][0], poly_xz[i][1], poly_xz[i + 1][0], poly_xz[i + 1][1])
            if d < best:
                best = d
    return best


def normalize_difficulty(val: str | None) -> str | None:
    if not val:
        return None
    v = val.strip().lower()
    if v in ("novice", "easy", "intermediate", "advanced", "expert", "freeride"):
        return v
    if v == "extreme":
        return "expert"
    return None


def extract_names(tags: dict) -> dict[str, str]:
    names: dict[str, str] = {}
    mapping = {
        "name:en": "en",
        "name:ja": "ja",
        "name:zh-Hant": "zh-Hant",
        "name:zh-TW": "zh-Hant",
        "name:zh": "zh",
        "name:ko": "ko",
    }
    for osm_k, out_k in mapping.items():
        v = tags.get(osm_k)
        if v and out_k not in names:
            names[out_k] = v
    return names


def parse_int(val: str | None) -> int | None:
    if not val:
        return None
    try:
        return int(round(float(val)))
    except ValueError:
        return None


def parse_duration_seconds(val: str | None) -> int | None:
    if not val:
        return None
    v = val.strip()
    if ":" in v:
        parts = v.split(":")
        try:
            nums = [int(p) for p in parts]
            if len(nums) == 2:
                return nums[0] * 60 + nums[1]
            if len(nums) == 3:
                return nums[0] * 3600 + nums[1] * 60 + nums[2]
        except ValueError:
            return None
    try:
        return int(round(float(v) * 60.0)) if float(v) < 30 else int(round(float(v)))
    except ValueError:
        return None


def make_area_feature(el: dict) -> dict:
    tags = el.get("tags", {})
    coords = [[round(p["lon"], 5), round(p["lat"], 5)] for p in el["geometry"]]
    if coords[0] != coords[-1]:
        coords.append(coords[0])
    names = extract_names(tags)
    if "ja" not in names and tags.get("name"):
        names["ja"] = tags["name"]
    return {
        "type": "Feature",
        "id": f"way/{el['id']}",
        "geometry": {"type": "Polygon", "coordinates": [coords]},
        "properties": {
            "name": tags.get("name"),
            "names": names,
            "sharedWith": [],
        },
    }


def make_piste_feature(el: dict) -> dict:
    tags = el.get("tags", {})
    geom = el["geometry"]
    coords = [[round(p["lon"], 5), round(p["lat"], 5)] for p in geom]
    is_area = tags.get("area") == "yes" and len(coords) >= 4
    if is_area:
        if coords[0] != coords[-1]:
            coords.append(coords[0])
        geometry = {"type": "Polygon", "coordinates": [coords]}
    else:
        geometry = {"type": "LineString", "coordinates": coords}
    return {
        "type": "Feature",
        "id": f"way/{el['id']}",
        "geometry": geometry,
        "properties": {
            "name": tags.get("name"),
            "names": extract_names(tags),
            "difficulty": normalize_difficulty(tags.get("piste:difficulty")),
            "pisteType": tags.get("piste:type") or "downhill",
        },
    }


def make_lift_feature(el: dict) -> dict:
    tags = el.get("tags", {})
    coords = [[round(p["lon"], 5), round(p["lat"], 5)] for p in el["geometry"]]
    bubble_tag = tags.get("aerialway:bubble")
    bubble = True if bubble_tag == "yes" else (False if bubble_tag == "no" else None)
    return {
        "type": "Feature",
        "id": f"way/{el['id']}",
        "geometry": {"type": "LineString", "coordinates": coords},
        "properties": {
            "name": tags.get("name"),
            "names": extract_names(tags),
            "liftType": tags.get("aerialway"),
            "occupancy": parse_int(tags.get("aerialway:occupancy")),
            "durationSeconds": parse_duration_seconds(tags.get("aerialway:duration")),
            "bubble": bubble,
        },
    }


def build_pistes_and_lifts() -> tuple[list[dict], list[dict], dict[int, list[tuple[float, float]]]]:
    print("Querying Overpass for Shiga Kogen Central & Hasuike pistes/lifts...", flush=True)
    q = """[out:json][timeout:45];
(
  way["landuse"="winter_sports"](36.710,138.485,36.748,138.540);
  way["piste:type"~"^(downhill|connection)$"](36.710,138.485,36.748,138.540);
  way["aerialway"](36.710,138.485,36.748,138.540);
);
out geom tags;"""
    data = overpass_query(q)
    elements = data["elements"]
    print(f"  Received {len(elements)} elements from Overpass.", flush=True)

    # Load existing way IDs so we never duplicate Yakebitai/Okushiga features
    existing_piste_ids: set[str] = set()
    existing_lift_ids: set[str] = set()
    for slug in ("shiga-kogen-yakebitaiyama", "shiga-kogen-okushiga"):
        d = json.loads((PISTES_DIR / f"{slug}.json").read_text("utf-8"))
        for f in d["pistes"]["features"]:
            existing_piste_ids.add(f["id"])
        for f in d["lifts"]["features"]:
            existing_lift_ids.add(f["id"])

    areas_by_id: dict[int, dict] = {}
    area_polys_xz: dict[int, list[tuple[float, float]]] = {}
    for el in elements:
        t = el.get("tags", {})
        if t.get("landuse") == "winter_sports" and el.get("geometry"):
            areas_by_id[el["id"]] = el
            pts = [to_xz(p["lat"], p["lon"]) for p in el["geometry"]]
            if pts[0] != pts[-1]:
                pts.append(pts[0])
            area_polys_xz[el["id"]] = pts

    # Map area_id -> slug
    area_to_slug: dict[int, str] = {}
    for slug, ids in SLUG_GROUPS.items():
        for aid in ids:
            area_to_slug[aid] = slug
            if aid not in areas_by_id:
                raise RuntimeError(f"Missing expected winter_sports area way/{aid} for {slug}")

    included_area_ids = set(area_to_slug.keys())
    slug_data: dict[str, dict] = {
        slug: {"areas": [make_area_feature(areas_by_id[aid]) for aid in ids], "pistes": [], "lifts": []}
        for slug, ids in SLUG_GROUPS.items()
    }

    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    attribution = {
        "label": "© OpenStreetMap 貢獻者",
        "url": "https://www.openstreetmap.org/copyright",
        "license": "ODbL-1.0",
    }

    all_new_pistes: list[dict] = []
    all_new_lifts: list[dict] = []
    skipped_existing = 0
    skipped_excluded = 0

    for el in elements:
        t = el.get("tags", {})
        geom = el.get("geometry") or []
        if not geom or t.get("landuse") == "winter_sports":
            continue
        wid = el["id"]
        fid = f"way/{wid}"

        is_lift = "aerialway" in t
        if is_lift:
            if t["aerialway"] not in VALID_LIFTS:
                continue
            if fid in existing_lift_ids:
                skipped_existing += 1
                continue
        else:
            if fid in existing_piste_ids:
                skipped_existing += 1
                continue
            if len(geom) < 2:
                continue

        pts_xz = [to_xz(p["lat"], p["lon"]) for p in geom]
        mid_x, mid_z = pts_xz[len(pts_xz) // 2]

        # Explicit Hasuike connector override
        if wid in HASUIKE_EXTRA_WAYS:
            target_slug = "shiga-kogen-hasuike"
        else:
            # First check midpoint inside an included polygon
            target_slug = None
            for aid in included_area_ids:
                if pt_in_poly(mid_x, mid_z, area_polys_xz[aid]):
                    target_slug = area_to_slug[aid]
                    break

            if target_slug is None:
                # Check if midpoint is strictly inside an excluded/existing area (Ryuoo / Sun Valley / Maruike / Yakebi)
                in_excluded = any(
                    pt_in_poly(mid_x, mid_z, area_polys_xz[aid])
                    for aid in (EXCLUDED_AREA_IDS | EXISTING_AREA_IDS)
                    if aid in area_polys_xz
                )
                if in_excluded:
                    skipped_excluded += 1
                    continue

                # Nearest distance to any included polygon vs excluded polygon
                best_inc_aid = None
                best_inc_d = float("inf")
                for aid in included_area_ids:
                    d = min_dist_to_poly_xz(pts_xz, area_polys_xz[aid])
                    if d < best_inc_d:
                        best_inc_d = d
                        best_inc_aid = aid

                best_exc_d = min(
                    (
                        min_dist_to_poly_xz(pts_xz, area_polys_xz[aid])
                        for aid in EXCLUDED_AREA_IDS
                        if aid in area_polys_xz
                    ),
                    default=float("inf"),
                )

                if best_inc_aid is not None and best_inc_d <= 80.0 and best_inc_d < best_exc_d:
                    target_slug = area_to_slug[best_inc_aid]
                else:
                    skipped_excluded += 1
                    continue

        if is_lift:
            feat = make_lift_feature(el)
            slug_data[target_slug]["lifts"].append(feat)
            all_new_lifts.append(feat)
        else:
            feat = make_piste_feature(el)
            slug_data[target_slug]["pistes"].append(feat)
            all_new_pistes.append(feat)

    print(
        f"  Assigned: {len(all_new_pistes)} pistes, {len(all_new_lifts)} lifts "
        f"(skipped {skipped_existing} existing Yakebi/Okushiga, {skipped_excluded} outside/excluded).",
        flush=True,
    )

    for slug, payload in slug_data.items():
        out = {
            "attribution": attribution,
            "fetchedAt": now_iso,
            "areas": {"type": "FeatureCollection", "features": payload["areas"]},
            "pistes": {"type": "FeatureCollection", "features": payload["pistes"]},
            "lifts": {"type": "FeatureCollection", "features": payload["lifts"]},
        }
        out_path = PISTES_DIR / f"{slug}.json"
        out_path.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(
            f"  Wrote {out_path.relative_to(ROOT).as_posix()}: "
            f"{len(payload['areas'])} areas, {len(payload['pistes'])} pistes, {len(payload['lifts'])} lifts",
            flush=True,
        )

    return all_new_pistes, all_new_lifts, area_polys_xz


def latlon_to_tile_px(lat: float, lon: float, z: int) -> tuple[float, float]:
    n = 2**z
    xt = (lon + 180.0) / 360.0 * n
    yt = (1.0 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2.0 * n
    return xt, yt


def fetch_gsi_tile(z: int, x: int, y: int) -> tuple[tuple[int, int], np.ndarray]:
    url = GSI_DEM_URL.format(x=x, y=y)
    last_err: Exception | None = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=20) as resp:
                raw = resp.read()
            im = np.array(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.int32)
            return (x, y), im
        except Exception as exc:
            last_err = exc
            time.sleep(0.5 * (attempt + 1))
    assert last_err is not None
    raise last_err


def sample_far_bilinear(far: np.ndarray, xs: np.ndarray, zs: np.ndarray) -> np.ndarray:
    fx = np.clip((xs + 32000.0) / 64000.0 * 512.0, 0.0, 511.999)
    fz = np.clip((zs + 32000.0) / 64000.0 * 512.0, 0.0, 511.999)
    c0 = fx.astype(np.int32)
    r0 = fz.astype(np.int32)
    dc = fx - c0
    dr = fz - r0
    return (
        (far[r0, c0] * (1.0 - dc) + far[r0, c0 + 1] * dc) * (1.0 - dr)
        + (far[r0 + 1, c0] * (1.0 - dc) + far[r0 + 1, c0 + 1] * dc) * dr
    )


def compute_hillshade(dem: np.ndarray, cell_m: float) -> np.ndarray:
    # Matches Clean 3D engine sun vector: normalize(-1, 0.54, 0.62)
    sun = np.array([-1.0, 0.54, 0.62], dtype=np.float64)
    sun /= np.linalg.norm(sun)
    dz_dx = np.gradient(dem, cell_m, axis=1)
    dz_dz = np.gradient(dem, cell_m, axis=0)
    nx = -dz_dx
    ny = np.ones_like(dem)
    nz = -dz_dz
    norm = np.sqrt(nx * nx + ny * ny + nz * nz)
    dot = (nx * sun[0] + ny * sun[1] + nz * sun[2]) / np.maximum(norm, 1e-6)
    return np.clip(dot * 1.02 + 0.09, 0.05, 1.0)


def build_peak_dem_and_texture(pistes: list[dict]) -> np.ndarray:
    print("Downloading GSI DEM10B tiles for extended peak.bin...", flush=True)
    far = np.fromfile(PACK_DIR / "far.bin", dtype="<u2").reshape(513, 513).astype(np.float64) * 0.1
    near = np.fromfile(PACK_DIR / "near.bin", dtype="<u2").reshape(513, 513).astype(np.float64) * 0.1

    lat_max, lon_min = xz_to_latlon(DETAIL_X0, DETAIL_Z0)
    lat_min, lon_max = xz_to_latlon(DETAIL_X0 + DETAIL_SIZE, DETAIL_Z0 + DETAIL_SIZE)
    z_zoom = 14
    x0_t, y0_t = latlon_to_tile_px(lat_max, lon_min, z_zoom)
    x1_t, y1_t = latlon_to_tile_px(lat_min, lon_max, z_zoom)
    tx_min, tx_max = int(math.floor(x0_t)), int(math.floor(x1_t))
    ty_min, ty_max = int(math.floor(y0_t)), int(math.floor(y1_t))

    tile_coords = [(x, y) for y in range(ty_min, ty_max + 1) for x in range(tx_min, tx_max + 1)]
    print(f"  Fetching {len(tile_coords)} tiles (x={tx_min}..{tx_max}, y={ty_min}..{ty_max})...", flush=True)

    tiles: dict[tuple[int, int], np.ndarray] = {}
    with ThreadPoolExecutor(max_workers=6) as pool:
        futs = [pool.submit(fetch_gsi_tile, z_zoom, x, y) for x, y in tile_coords]
        for fut in as_completed(futs):
            coord, img = fut.result()
            tiles[coord] = img

    # Stitch DEM mosaic in meters
    tw = (tx_max - tx_min + 1) * 256
    th = (ty_max - ty_min + 1) * 256
    mosaic = np.full((th, tw), np.nan, dtype=np.float64)
    void_count = 0
    for (tx, ty), rgb in tiles.items():
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        void = (r == 128) & (g == 0) & (b == 0)
        void_count += int(void.sum())
        val = r * 65536 + g * 256 + b
        elev = np.where(val < 8388608, val, val - 16777216) * 0.01
        elev = np.where(void, np.nan, elev)
        ox = (tx - tx_min) * 256
        oy = (ty - ty_min) * 256
        mosaic[oy : oy + 256, ox : ox + 256] = elev

    # Sample mosaic onto 513x513 grid matching peak.bin layout (row 0 = North z=DETAIL_Z0)
    xs = DETAIL_X0 + np.linspace(0.0, DETAIL_SIZE, DETAIL_WIDTH)
    zs = DETAIL_Z0 + np.linspace(0.0, DETAIL_SIZE, DETAIL_WIDTH)
    gx, gz = np.meshgrid(xs, zs)

    lats = ORIGIN_LAT - gz / METERS_PER_DEG_LAT
    lons = ORIGIN_LON + gx / METERS_PER_DEG_LON
    n_tiles = 2**z_zoom
    xt = (lons + 180.0) / 360.0 * n_tiles
    yt = (1.0 - np.arcsinh(np.tan(np.radians(lats))) / math.pi) / 2.0 * n_tiles
    px = np.clip((xt - tx_min) * 256.0, 0.0, tw - 1.001)
    py = np.clip((yt - ty_min) * 256.0, 0.0, th - 1.001)
    c0 = px.astype(np.int32)
    r0 = py.astype(np.int32)
    dc = px - c0
    dr = py - r0

    v00 = mosaic[r0, c0]
    v10 = mosaic[r0, c0 + 1]
    v01 = mosaic[r0 + 1, c0]
    v11 = mosaic[r0 + 1, c0 + 1]
    dem = (v00 * (1.0 - dc) + v10 * dc) * (1.0 - dr) + (v01 * (1.0 - dc) + v11 * dc) * dr

    far_sampled = sample_far_bilinear(far, gx, gz)
    nan_mask = ~np.isfinite(dem)
    nan_count = int(nan_mask.sum())
    if nan_count:
        dem = np.where(nan_mask, far_sampled, dem)

    # Check boundary elevation delta against far.bin (perimeter) and near.bin (at z=4096)
    north_diff = np.abs(dem[0, :] - far_sampled[0, :])
    south_diff = np.abs(dem[-1, :] - far_sampled[-1, :])
    west_diff = np.abs(dem[:, 0] - far_sampled[:, 0])
    east_diff = np.abs(dem[:, -1] - far_sampled[:, -1])
    print(
        f"  GSI mosaic voids: {void_count} px | grid NaNs filled from far.bin: {nan_count}/{DETAIL_WIDTH**2}\n"
        f"  peak.bin elevation range: {dem.min():.1f} – {dem.max():.1f} m\n"
        f"  Boundary |peak - far| mean/max (m): N={north_diff.mean():.2f}/{north_diff.max():.2f}, "
        f"S={south_diff.mean():.2f}/{south_diff.max():.2f}, "
        f"W={west_diff.mean():.2f}/{west_diff.max():.2f}, "
        f"E={east_diff.mean():.2f}/{east_diff.max():.2f}",
        flush=True,
    )

    # Save peak.bin (uint16-dm little-endian)
    peak_u16 = np.clip(np.round(dem * 10.0), 0, 65535).astype("<u2")
    peak_path = PACK_DIR / "peak.bin"
    peak_u16.tofile(peak_path)
    print(f"  Wrote {peak_path.relative_to(ROOT).as_posix()} ({peak_path.stat().st_size:,} bytes)", flush=True)

    # Verify near.bin bottom edge (z=4096) vs far.bin/peak.bin transition across z=4250
    for x_chk in (-2500, -2000, -1000, 0):
        col_n = int(round((x_chk + 4096.0) / 8192.0 * 512.0))
        col_p = int(round((x_chk - DETAIL_X0) / DETAIL_SIZE * (DETAIL_WIDTH - 1)))
        print(
            f"  Seam check x={x_chk:5d}: near(z=4096)={near[512, col_n]:.1f}m, "
            f"far(z=4250)={far_sampled[0, col_p]:.1f}m, peak(z=4250)={dem[0, col_p]:.1f}m",
            flush=True,
        )

    # Bake peak.webp (2048x2048) matching far.webp palette + GSI DEM10B hillshade + cleared OSM pistes
    print("Baking peak.webp (2048x2048)...", flush=True)
    far_img = Image.open(PACK_DIR / "far.webp").convert("RGB")
    fw, fh = far_img.size
    left = (DETAIL_X0 + 32000.0) / 64000.0 * fw
    top = (DETAIL_Z0 + 32000.0) / 64000.0 * fh
    right = (DETAIL_X0 + DETAIL_SIZE + 32000.0) / 64000.0 * fw
    bottom = (DETAIL_Z0 + DETAIL_SIZE + 32000.0) / 64000.0 * fh
    base_crop = far_img.crop((left, top, right, bottom)).resize((TEX_SIZE, TEX_SIZE), Image.Resampling.BICUBIC)
    base_arr = np.array(base_crop, dtype=np.float64) / 255.0

    # Upsample DEM & far_sampled to TEX_SIZE to compute crisp high-frequency relief ratio
    detail_cell = DETAIL_SIZE / (DETAIL_WIDTH - 1)
    fine_shade_513 = compute_hillshade(dem, detail_cell)
    coarse_shade_513 = compute_hillshade(far_sampled, detail_cell)
    ratio_513 = np.clip(fine_shade_513 / np.maximum(coarse_shade_513, 0.22), 0.72, 1.32)
    fine_shade_img = Image.fromarray((np.clip(fine_shade_513, 0, 1) * 255).astype(np.uint8)).resize(
        (TEX_SIZE, TEX_SIZE), Image.Resampling.BICUBIC
    )
    ratio_img = Image.fromarray((np.clip((ratio_513 - 0.5) * 255.0, 0, 255)).astype(np.uint8)).resize(
        (TEX_SIZE, TEX_SIZE), Image.Resampling.BICUBIC
    )
    fine_shade = np.array(fine_shade_img, dtype=np.float64) / 255.0
    ratio = np.array(ratio_img, dtype=np.float64) / 255.0 + 0.5

    # Apply subtle crisp relief modulation while preserving far.webp palette
    shaded = np.clip(base_arr * (1.0 + (ratio[:, :, None] - 1.0) * 0.45), 0.0, 1.0)

    # Rasterize cleared winter snow corridors along pistes inside detail patch
    m_per_px = DETAIL_SIZE / TEX_SIZE
    mask_img = Image.new("L", (TEX_SIZE, TEX_SIZE), 0)
    draw = ImageDraw.Draw(mask_img)
    drawn_pistes = 0
    for feat in pistes:
        g = feat["geometry"]
        if g["type"] == "Polygon":
            pts_raw = g["coordinates"][0]
        else:
            pts_raw = g["coordinates"]
        px_pts = []
        in_patch = False
        for lon, lat in pts_raw:
            x, z = to_xz(lat, lon)
            if DETAIL_X0 - 100 <= x <= DETAIL_X0 + DETAIL_SIZE + 100 and DETAIL_Z0 - 100 <= z <= DETAIL_Z0 + DETAIL_SIZE + 100:
                in_patch = True
            u = (x - DETAIL_X0) / DETAIL_SIZE * TEX_SIZE
            v = (z - DETAIL_Z0) / DETAIL_SIZE * TEX_SIZE
            px_pts.append((u, v))
        if not in_patch:
            continue
        drawn_pistes += 1
        if g["type"] == "Polygon":
            draw.polygon(px_pts, fill=235)
        else:
            ptype = feat["properties"].get("pisteType")
            width_m = 14.0 if ptype == "connection" else 26.0
            width_px = max(3, int(round(width_m / m_per_px)))
            draw.line(px_pts, fill=235, width=width_px, joint="curve")

    mask_img = mask_img.filter(ImageFilter.GaussianBlur(radius=1.6))
    piste_mask = np.array(mask_img, dtype=np.float64) / 255.0

    # Natural winter snow color matching near.webp / Clean 3D snow shader
    shadow_snow = np.array([0.52, 0.62, 0.74], dtype=np.float64)
    lit_snow = np.array([0.965, 0.962, 0.97], dtype=np.float64)
    snow_rgb = shadow_snow[None, None, :] + (lit_snow - shadow_snow)[None, None, :] * fine_shade[:, :, None]
    out_arr = shaded * (1.0 - 0.85 * piste_mask[:, :, None]) + snow_rgb * (0.85 * piste_mask[:, :, None])

    # Feather outer 250 m (51 px) back to pure far.webp crop for invisible perimeter seam
    feather_px = int(round(250.0 / m_per_px))
    yy, xx = np.mgrid[0:TEX_SIZE, 0:TEX_SIZE]
    edge_dist = np.minimum(np.minimum(xx, TEX_SIZE - 1 - xx), np.minimum(yy, TEX_SIZE - 1 - yy))
    alpha = np.clip(edge_dist / max(1.0, float(feather_px)), 0.0, 1.0)
    alpha = alpha * alpha * (3.0 - 2.0 * alpha)
    final_arr = np.clip(base_arr * (1.0 - alpha[:, :, None]) + out_arr * alpha[:, :, None], 0.0, 1.0)

    peak_webp_path = PACK_DIR / "peak.webp"
    Image.fromarray((final_arr * 255.0 + 0.5).astype(np.uint8)).save(peak_webp_path, "WEBP", quality=85, method=4)
    print(
        f"  Wrote {peak_webp_path.relative_to(ROOT).as_posix()} "
        f"({peak_webp_path.stat().st_size:,} bytes, {drawn_pistes} piste corridors baked)",
        flush=True,
    )
    return dem


def merge_buildings_and_pois() -> tuple[int, int]:
    print("Querying Overpass for southern buildings & POIs (z~4050..5650)...", flush=True)
    q = """[out:json][timeout:40];
(
  way["building"](36.710,138.485,36.7255,138.520);
  node["tourism"~"^(hotel|guest_house|hostel|apartment|chalet|motel|alpine_hut)$"](36.710,138.485,36.7255,138.520);
  way["tourism"~"^(hotel|guest_house|hostel|apartment|chalet|motel|alpine_hut)$"](36.710,138.485,36.7255,138.520);
  node["amenity"="parking"](36.710,138.485,36.7255,138.520);
  way["amenity"="parking"](36.710,138.485,36.7255,138.520);
);
out geom tags;"""
    data = overpass_query(q)
    elements = data["elements"]

    # Merge buildings
    b_path = PACK_DIR / "buildings.json"
    buildings = json.loads(b_path.read_text("utf-8"))
    existing_centroids = []
    for item in buildings:
        ring = item["rings"][0]
        cx = sum(p[0] for p in ring) / len(ring)
        cz = sum(p[1] for p in ring) / len(ring)
        existing_centroids.append((cx, cz))

    added_b = 0
    for el in elements:
        t = el.get("tags", {})
        if el["type"] != "way" or "building" not in t or not el.get("geometry"):
            continue
        ring = [[round(to_xz(p["lat"], p["lon"])[0], 1), round(to_xz(p["lat"], p["lon"])[1], 1)] for p in el["geometry"]]
        if len(ring) >= 2 and ring[0] == ring[-1]:
            ring = ring[:-1]
        if len(ring) < 3:
            continue
        cx = sum(p[0] for p in ring) / len(ring)
        cz = sum(p[1] for p in ring) / len(ring)
        if not (-2850.0 <= cx <= -850.0 and 4050.0 <= cz <= 5650.0):
            continue
        if any(math.hypot(cx - ex, cz - ez) < 4.0 for ex, ez in existing_centroids):
            continue
        levels = parse_int(t.get("building:levels"))
        height_raw = t.get("height")
        estimated = True
        if height_raw:
            try:
                height = round(float(height_raw.replace("m", "").strip()), 1)
                floors = levels or max(1, int(round(height / 3.2)))
                estimated = False
            except ValueError:
                floors = levels or 2
                height = round(floors * 3.2, 1)
        else:
            floors = levels or 2
            height = round(floors * 3.2, 1)
        buildings.append(
            {
                "source": "osm",
                "rings": [ring],
                "height": height,
                "floors": floors,
                "estimated": estimated,
                "roof": t.get("roof:shape"),
                "type": t.get("building") or "yes",
            }
        )
        existing_centroids.append((cx, cz))
        added_b += 1

    b_path.write_text(json.dumps(buildings, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  buildings.json: +{added_b} added (total {len(buildings)})", flush=True)

    # Merge POIs
    p_path = PACK_DIR / "pois.json"
    pois = json.loads(p_path.read_text("utf-8"))
    existing_ids = {p["id"] for p in pois}

    added_p = 0
    for el in elements:
        t = el.get("tags", {})
        is_parking = t.get("amenity") == "parking"
        tourism = t.get("tourism")
        is_lodging = tourism in ("hotel", "guest_house", "hostel", "apartment", "chalet", "motel", "alpine_hut")
        if not (is_parking or is_lodging):
            continue
        pid = f"{el['type']}/{el['id']}"
        if pid in existing_ids:
            continue
        if el["type"] == "node":
            lat, lon = el["lat"], el["lon"]
        elif el.get("geometry"):
            lat = sum(p["lat"] for p in el["geometry"]) / len(el["geometry"])
            lon = sum(p["lon"] for p in el["geometry"]) / len(el["geometry"])
        else:
            continue
        x, z = to_xz(lat, lon)
        if not (-2850.0 <= x <= -850.0 and 4050.0 <= z <= 5650.0):
            continue
        has_name = bool(t.get("name") or t.get("name:en") or t.get("name:ja") or t.get("name:zh"))
        name_obj = (
            {
                "ja": t.get("name:ja") or t.get("name"),
                "en": t.get("name:en"),
                "zh": t.get("name:zh-Hant") or t.get("name:zh"),
                "ko": t.get("name:ko"),
            }
            if has_name
            else None
        )
        pois.append(
            {
                "id": pid,
                "x": round(x, 1),
                "z": round(z, 1),
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "name": name_obj,
                "kind": "parking" if is_parking else "lodging",
                "type": "parking" if is_parking else tourism,
                "stars": parse_int(t.get("stars")),
                "rooms": parse_int(t.get("rooms")),
                "website": t.get("website") or t.get("contact:website"),
            }
        )
        existing_ids.add(pid)
        added_p += 1

    p_path.write_text(json.dumps(pois, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  pois.json: +{added_p} added (total {len(pois)})", flush=True)
    return len(buildings), len(pois)


def sample_combined_dem(near: np.ndarray, peak: np.ndarray, far: np.ndarray, x: float, z: float) -> float:
    if abs(x) <= 4096.0 and abs(z) <= 4096.0:
        fx = max(0.0, min(511.999, (x + 4096.0) / 8192.0 * 512.0))
        fz = max(0.0, min(511.999, (z + 4096.0) / 8192.0 * 512.0))
        c0, r0 = int(fx), int(fz)
        dc, dr = fx - c0, fz - r0
        return float(
            (near[r0, c0] * (1 - dc) + near[r0, c0 + 1] * dc) * (1 - dr)
            + (near[r0 + 1, c0] * (1 - dc) + near[r0 + 1, c0 + 1] * dc) * dr
        )
    if DETAIL_X0 <= x <= DETAIL_X0 + DETAIL_SIZE and DETAIL_Z0 <= z <= DETAIL_Z0 + DETAIL_SIZE:
        fx = max(0.0, min(DETAIL_WIDTH - 1.001, (x - DETAIL_X0) / DETAIL_SIZE * (DETAIL_WIDTH - 1)))
        fz = max(0.0, min(DETAIL_WIDTH - 1.001, (z - DETAIL_Z0) / DETAIL_SIZE * (DETAIL_WIDTH - 1)))
        c0, r0 = int(fx), int(fz)
        dc, dr = fx - c0, fz - r0
        return float(
            (peak[r0, c0] * (1 - dc) + peak[r0, c0 + 1] * dc) * (1 - dr)
            + (peak[r0 + 1, c0] * (1 - dc) + peak[r0 + 1, c0 + 1] * dc) * dr
        )
    return float(sample_far_bilinear(far, np.array(x), np.array(z)))


def update_manifest(peak_dem: np.ndarray, old_sizes: dict[str, int]) -> None:
    m_path = PACK_DIR / "manifest.json"
    manifest = json.loads(m_path.read_text("utf-8"))

    near = np.fromfile(PACK_DIR / "near.bin", dtype="<u2").reshape(513, 513).astype(np.float64) * 0.1
    far = np.fromfile(PACK_DIR / "far.bin", dtype="<u2").reshape(513, 513).astype(np.float64) * 0.1

    def h(x: float, z: float) -> float:
        return sample_combined_dem(near, peak_dem, far, x, z)

    manifest["resortSlugs"] = [
        "shiga-kogen-yakebitaiyama",
        "shiga-kogen-okushiga",
        "shiga-kogen-ichinose-diamond",
        "shiga-kogen-ichinose-family",
        "shiga-kogen-takamagahara",
        "shiga-kogen-higashidateyama",
        "shiga-kogen-hasuike",
    ]

    manifest["terrain"]["backdrop"]["detail"] = {
        "url": "peak.bin",
        "textureUrl": "peak.webp",
        "x": int(DETAIL_X0),
        "z": int(DETAIL_Z0),
        "size": int(DETAIL_SIZE),
        "width": DETAIL_WIDTH,
    }

    home_y = round(h(-720.0, 2150.0))
    manifest["home"] = {"x": -720, "y": home_y, "z": 2150, "a": 0.58, "t": 0.52}

    # Keep existing 3 presets and add 4 new presets with DEM-verified heights
    existing_presets = [
        p
        for p in manifest["cameraPresets"]
        if p["id"] in ("iwasuge-from-top", "yokote-from-top", "resort-from-east")
    ]

    def make_preset(pid: str, pos_xz: tuple[float, float], pos_dy: float, tgt_xz: tuple[float, float], tgt_dy: float, labels: list[str]) -> dict:
        px, pz = pos_xz
        tx, tz = tgt_xz
        return {
            "id": pid,
            "labelKey": f"view.{pid}",
            "position": [round(px, 1), round(h(px, pz) + pos_dy, 1), round(pz, 1)],
            "target": [round(tx, 1), round(h(tx, tz) + tgt_dy, 1), round(tz, 1)],
            "fov": 50,
            "labels": labels,
        }

    new_presets = [
        make_preset("ichinose-diamond", (-1850.0, 1750.0), 340.0, (-850.0, 2380.0), 20.0, ["焼額山"]),
        make_preset("takamagahara-summit", (-1300.0, 2900.0), 360.0, (-320.0, 3520.0), 20.0, ["東館山"]),
        make_preset("higashidateyama", (550.0, 3250.0), 320.0, (-750.0, 4050.0), 0.0, ["志賀山"]),
        make_preset("hasuike-area", (-3550.0, 4650.0), 420.0, (-2350.0, 5150.0), 20.0, ["志賀山"]),
    ]
    manifest["cameraPresets"] = existing_presets + new_presets

    new_sizes = {
        name: (PACK_DIR / name).stat().st_size if (PACK_DIR / name).exists() else 0
        for name in ("peak.bin", "peak.webp", "buildings.json", "pois.json")
    }
    delta = sum(new_sizes[k] - old_sizes[k] for k in new_sizes)
    manifest["sizes"]["phoneBytes"] = int(manifest["sizes"]["phoneBytes"]) + delta
    manifest["sizes"]["desktopBytes"] = int(manifest["sizes"]["desktopBytes"]) + delta

    m_path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  Updated manifest.json (byte delta={delta:+,d}, presets={len(manifest['cameraPresets'])})", flush=True)
    for p in new_presets:
        print(f"    preset {p['id']}: pos={p['position']} tgt={p['target']}", flush=True)


def print_diagnostics(all_pistes: list[dict], all_lifts: list[dict]) -> None:
    print("\n=== DIAGNOSTICS: CANDIDATE ROUTE WAY IDS ===", flush=True)
    by_id: dict[str, dict] = {}
    for f in all_pistes + all_lifts:
        by_id[f["id"]] = f

    # Include Yakebi too
    yk = json.loads((PISTES_DIR / "shiga-kogen-yakebitaiyama.json").read_text("utf-8"))
    for f in yk["pistes"]["features"] + yk["lifts"]["features"]:
        by_id[f["id"]] = f

    check_ids = [
        "way/92189045",   # Yakebi 第2高速リフト
        "way/456207453",  # Yamanokami かもしかコース
        "way/309503823",  # 一の瀬山の神第2
        "way/309503822",  # 一の瀬ダイヤモンドクワッド
        "way/917853913",  # 一の瀬ダイヤモンドペア
        "way/456207457",  # ダイヤモンドゲレンデ
        "way/456207454",  # ラビットコース
        "way/456207456",  # ラビットコース
        "way/92190486",   # 一の瀬クワッド
        "way/92190496",   # 一の瀬第8クワッド
        "way/92190492",   # 高天ヶ原クワッド
        "way/456207448",  # 高天ヶ原マンモス上部 (advanced)
        "way/940252351",  # 高天ヶ原マンモス上部 (intermediate)
        "way/940862280",  # 高天ヶ原マンモス下部 (easy)
        "way/91658523",   # 東館山ゴンドラリフト
        "way/164014362",  # 東館山林間コース
        "way/456207431",  # 東館山オリンピックコース
        "way/456207437",  # 東館山林間コース
        "way/92190491",   # ブナ平ゴンドラリフト
        "way/456207447",  # ブナ平ゲレンデ
        "way/456207438",  # ブナ平ゲレンデ
        "way/917853912",  # 志賀高原リゾートゴンドラ
        "way/309503826",  # ジャイアントペア
        "way/456207422",  # ジャイアント七曲りコース
        "way/309503827",  # 蓮池トリプル
        "way/456207414",  # 蓮池Aコース
        "way/456207418",  # 蓮池ジュニアコース
        "way/456116527",  # Yakebi 白樺コース
    ]
    for wid in check_ids:
        f = by_id.get(wid)
        if not f:
            print(f"  MISSING: {wid}")
            continue
        p = f["properties"]
        c = f["geometry"]["coordinates"]
        p0, p1 = (c[0][0], c[0][-1]) if f["geometry"]["type"] == "Polygon" else (c[0], c[-1])
        print(
            f"  OK {wid:15} | {p.get('liftType') or p.get('difficulty') or '-':12} | "
            f"{p.get('name') or '-':26} | ({p0[1]:.5f},{p0[0]:.5f}) -> ({p1[1]:.5f},{p1[0]:.5f})"
        )


def main() -> int:
    old_sizes = {
        name: (PACK_DIR / name).stat().st_size if (PACK_DIR / name).exists() else 0
        for name in ("peak.bin", "peak.webp", "buildings.json", "pois.json")
    }

    all_pistes, all_lifts, _ = build_pistes_and_lifts()
    peak_dem = build_peak_dem_and_texture(all_pistes)
    merge_buildings_and_pois()
    update_manifest(peak_dem, old_sizes)
    print_diagnostics(all_pistes, all_lifts)
    print("\nDONE!", flush=True)
    return 0


if __name__ == "__main__":
    sys.exit(main())
