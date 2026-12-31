"""Expand the existing Naeba 3D pack into Mt. Naeba (苗場・神樂・田代 / Naeba · Kagura · Tashiro).

Adds three modular piste-map JSONs matching public/pistes/naeba.json:
  - public/pistes/kagura-tashiro.json    (田代エリア + 田代ロープウェー)
  - public/pistes/kagura-main.json       (かぐらエリア)
  - public/pistes/kagura-mitsumata.json  (みつまたエリア + みつまたロープウェイ)

Builds high-resolution detail terrain public/packs/naeba/peak.bin (513x513 uint16-dm,
x=-7000, z=-14000, size=10000) from GSI DEM10B z=14 tiles, bakes peak.webp (2048x2048)
with cleared snow corridors & 250m feathered seams, merges Kagura/Tashiro/Mitsumata
buildings & POIs, and updates manifest.json + resortsCatalog.json.
"""

from __future__ import annotations

import datetime as dt
import io
import json
import math
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PACK_DIR = ROOT / "public" / "packs" / "naeba"
PISTES_DIR = ROOT / "public" / "pistes"
CATALOG_PATH = ROOT / "src" / "data" / "resortsCatalog.json"
TILE_CACHE = ROOT / "reference" / "gsi_tile_cache"
OVERPASS_CACHE = ROOT / "reference" / "overpass_cache" / "naeba_kagura"

# Exact Naeba pack origin
ORIGIN_LAT = 36.789
ORIGIN_LON = 138.772
M_PER_DEG_LAT = 110_950.0
M_PER_DEG_LON = 111_320.0 * math.cos(math.radians(ORIGIN_LAT))

# Exact multiples of far-mesh cell size (64000 / 256 = 250 m)
# Covers X=[-7000, +3000], Z=[-14000, -4000] (all of Tashiro, Kagura, Mitsumata & ropeways)
DETAIL_X0 = -7000.0
DETAIL_Z0 = -14000.0
DETAIL_SIZE = 10000.0
DETAIL_WIDTH = 513
TEX_SIZE = 2048

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
OVERPASS_UA = "SkiResort3DMapViewer/1.0 (local-gis-builder)"
OVERPASS_ENDPOINTS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]

AREA_GROUPS: dict[str, int] = {
    "kagura-tashiro": 682257433,    # 田代エリア
    "kagura-main": 682257432,       # かぐらエリア
    "kagura-mitsumata": 682257431,  # みつまたエリア
}

AREA_META: dict[str, tuple[str, str, str]] = {
    "kagura-tashiro": ("田代エリア", "Tashiro Area", "田代區域"),
    "kagura-main": ("かぐらエリア", "Kagura Area", "神樂主區"),
    "kagura-mitsumata": ("みつまたエリア", "Mitsumata Area", "三俣區域"),
}

# Ropeways whose lower stations sit just east of the ski area polygons
EXTRA_LIFT_ASSIGN: dict[int, str] = {
    390007386: "kagura-tashiro",    # 田代ロープウェー
    92592847: "kagura-mitsumata",   # みつまたロープウェイ
}

EXCLUDED_AREA_IDS = {
    948360186,  # 神立高原スキー場
    952129313,  # 苗場スキー場 (already in naeba.json)
}

EXCLUDED_WAY_IDS = {
    390181227,  # ドラゴンドラ (already in naeba.json)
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

VALID_PISTE_TYPES = {"downhill", "connection", "skitour", "sled", "nordic"}


def to_xz(lat: float, lon: float) -> tuple[float, float]:
    return (
        (lon - ORIGIN_LON) * M_PER_DEG_LON,
        (ORIGIN_LAT - lat) * M_PER_DEG_LAT,
    )


def xz_to_latlon(x: float, z: float) -> tuple[float, float]:
    return (
        ORIGIN_LAT - z / M_PER_DEG_LAT,
        ORIGIN_LON + x / M_PER_DEG_LON,
    )


def latlon_to_tile_xy(lat: np.ndarray | float, lon: np.ndarray | float, z: int):
    n = float(1 << z)
    xt = (lon + 180.0) / 360.0 * n
    lat_r = np.radians(lat)
    yt = (1.0 - np.arcsinh(np.tan(lat_r)) / math.pi) / 2.0 * n
    return xt, yt


def fetch_url(url: str, data: bytes | None = None, ua: str = BROWSER_UA, retries: int = 3, timeout: int = 45) -> bytes:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            headers = {"User-Agent": ua, "Accept": "*/*"}
            if data is not None:
                headers["Content-Type"] = "application/x-www-form-urlencoded; charset=UTF-8"
            req = urllib.request.Request(url, data=data, headers=headers)
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise
            last_err = exc
            time.sleep(1.0 * (attempt + 1))
        except Exception as exc:
            last_err = exc
            time.sleep(1.0 * (attempt + 1))
    assert last_err is not None
    raise last_err


def fetch_overpass(name: str, query: str) -> dict[str, Any]:
    OVERPASS_CACHE.mkdir(parents=True, exist_ok=True)
    cache_path = OVERPASS_CACHE / f"overpass_{name}.json"
    if cache_path.exists():
        print(f"  Using cached Overpass: {cache_path.name}", flush=True)
        return json.loads(cache_path.read_text(encoding="utf-8"))

    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for rd in range(3):
        for ep in OVERPASS_ENDPOINTS:
            try:
                print(f"  Querying Overpass ({name}) via {ep}...", flush=True)
                raw = fetch_url(ep, data=body, ua=OVERPASS_UA, retries=2, timeout=60)
                parsed = json.loads(raw.decode("utf-8"))
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                cache_path.write_text(json.dumps(parsed, ensure_ascii=False), encoding="utf-8")
                print(f"    -> {len(parsed.get('elements', []))} elements", flush=True)
                return parsed
            except Exception as exc:
                last_err = exc
                print(f"    -> failed: {exc}", flush=True)
                time.sleep(2.0)
        time.sleep(4.0 * (rd + 1))
    assert last_err is not None
    raise last_err


def fetch_gsi_dem14_tile(tx: int, ty: int) -> np.ndarray | None:
    cache_path = TILE_CACHE / "dem_png" / "14" / f"{tx}_{ty}.png"
    miss_path = cache_path.with_suffix(".404")
    raw: bytes | None = None
    if cache_path.exists():
        raw = cache_path.read_bytes()
    elif miss_path.exists():
        return None
    else:
        cache_path.parent.mkdir(parents=True, exist_ok=True)
        url = f"https://cyberjapandata.gsi.go.jp/xyz/dem_png/14/{tx}/{ty}.png"
        try:
            raw = fetch_url(url, ua=BROWSER_UA, retries=3)
            cache_path.write_bytes(raw)
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                miss_path.write_bytes(b"")
                return None
            raise
    arr = np.array(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.int64)
    val = arr[:, :, 0] * 65536 + arr[:, :, 1] * 256 + arr[:, :, 2]
    invalid = val == 8_388_608
    signed = np.where(val > 8_388_608, val - 16_777_216, val)
    elev = signed.astype(np.float64) * 0.01
    elev[invalid] = np.nan
    return elev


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


def dist_point_to_poly_edge(x: float, y: float, poly: list[tuple[float, float]]) -> float:
    best = float("inf")
    n = len(poly)
    for i in range(n):
        x1, y1 = poly[i]
        x2, y2 = poly[(i + 1) % n]
        dx, dy = x2 - x1, y2 - y1
        l2 = dx * dx + dy * dy
        if l2 < 1e-12:
            d = math.hypot(x - x1, y - y1)
        else:
            t = max(0.0, min(1.0, ((x - x1) * dx + (y - y1) * dy) / l2))
            d = math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
        if d < best:
            best = d
    return best


def sample_far_bilinear(far: np.ndarray, x: np.ndarray, z: np.ndarray) -> np.ndarray:
    fx = np.clip((x + 32000.0) / 64000.0 * 512.0, 0.0, 511.999)
    fz = np.clip((z + 32000.0) / 64000.0 * 512.0, 0.0, 511.999)
    c0 = np.floor(fx).astype(np.int32)
    r0 = np.floor(fz).astype(np.int32)
    dc = fx - c0
    dr = fz - r0
    return (
        (far[r0, c0] * (1.0 - dc) + far[r0, c0 + 1] * dc) * (1.0 - dr)
        + (far[r0 + 1, c0] * (1.0 - dc) + far[r0 + 1, c0 + 1] * dc) * dr
    )


def compute_hillshade(dem: np.ndarray, cell_m: float) -> np.ndarray:
    dz_h, dx_h = np.gradient(dem, cell_m)
    nx = -dx_h
    ny = np.ones_like(dem)
    nz = -dz_h
    nlen = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= nlen
    ny /= nlen
    nz /= nlen
    sun = np.array([-1.0, 0.54, 0.62], dtype=np.float64)
    sun /= np.linalg.norm(sun)
    ndotl = nx * sun[0] + ny * sun[1] + nz * sun[2]
    return np.clip(ndotl * 1.05 + 0.12, 0.0, 1.0)


def parse_int(val: str | None) -> int | None:
    if not val:
        return None
    try:
        return int(float(str(val).strip()))
    except ValueError:
        return None


def parse_duration(val: str | None) -> int | None:
    if not val:
        return None
    s = str(val).strip()
    if ":" in s:
        parts = s.split(":")
        try:
            if len(parts) == 2:
                return int(parts[0]) * 60 + int(parts[1])
            if len(parts) == 3:
                return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
        except ValueError:
            return None
    try:
        return int(float(s) * 60)
    except ValueError:
        return None


def build_names(tags: dict[str, Any]) -> dict[str, str]:
    out: dict[str, str] = {}
    if tags.get("name:en"):
        out["en"] = tags["name:en"]
    if tags.get("name:ja") or tags.get("name"):
        out["ja"] = tags.get("name:ja") or tags["name"]
    if tags.get("name:zh-Hant"):
        out["zh-Hant"] = tags["name:zh-Hant"]
    if tags.get("name:zh"):
        out["zh"] = tags["name:zh"]
    return out


def build_peak_dem() -> tuple[np.ndarray, np.ndarray]:
    print("=== 1. Building high-res peak.bin (513x513) for Kagura / Tashiro / Mitsumata ===", flush=True)
    lat_min, _ = xz_to_latlon(0.0, DETAIL_Z0 + DETAIL_SIZE + 150.0)
    lat_max, _ = xz_to_latlon(0.0, DETAIL_Z0 - 150.0)
    _, lon_min = xz_to_latlon(DETAIL_X0 - 150.0, 0.0)
    _, lon_max = xz_to_latlon(DETAIL_X0 + DETAIL_SIZE + 150.0, 0.0)

    x0_f, y0_f = latlon_to_tile_xy(lat_max, lon_min, 14)
    x1_f, y1_f = latlon_to_tile_xy(lat_min, lon_max, 14)
    tx0, tx1 = int(math.floor(x0_f)), int(math.floor(x1_f))
    ty0, ty1 = int(math.floor(y0_f)), int(math.floor(y1_f))
    w_tiles, h_tiles = tx1 - tx0 + 1, ty1 - ty0 + 1

    coords = [(tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    print(f"  Fetching GSI dem_png z=14: {len(coords)} tiles ({w_tiles}x{h_tiles})...", flush=True)
    mosaic = np.full((h_tiles * 256, w_tiles * 256), np.nan, dtype=np.float64)
    hits = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = {pool.submit(fetch_gsi_dem14_tile, tx, ty): (tx, ty) for tx, ty in coords}
        for fut in as_completed(futs):
            tx, ty = futs[fut]
            tile = fut.result()
            if tile is None:
                continue
            hits += 1
            ry, rx = (ty - ty0) * 256, (tx - tx0) * 256
            mosaic[ry : ry + 256, rx : rx + 256] = tile
    print(f"    -> {hits}/{len(coords)} tiles available.", flush=True)

    xs = np.linspace(DETAIL_X0, DETAIL_X0 + DETAIL_SIZE, DETAIL_WIDTH, dtype=np.float64)
    zs = np.linspace(DETAIL_Z0, DETAIL_Z0 + DETAIL_SIZE, DETAIL_WIDTH, dtype=np.float64)
    X, Z = np.meshgrid(xs, zs)
    lat_grid = ORIGIN_LAT - Z / M_PER_DEG_LAT
    lon_grid = ORIGIN_LON + X / M_PER_DEG_LON
    xf, yf = latlon_to_tile_xy(lat_grid, lon_grid, 14)
    px = np.clip((xf - tx0) * 256.0 - 0.5, 0.0, mosaic.shape[1] - 1.001)
    py = np.clip((yf - ty0) * 256.0 - 0.5, 0.0, mosaic.shape[0] - 1.001)
    c0 = np.floor(px).astype(np.int32)
    r0 = np.floor(py).astype(np.int32)
    dc = px - c0
    dr = py - r0
    dem = (
        (mosaic[r0, c0] * (1.0 - dc) + mosaic[r0, c0 + 1] * dc) * (1.0 - dr)
        + (mosaic[r0 + 1, c0] * (1.0 - dc) + mosaic[r0 + 1, c0 + 1] * dc) * dr
    )

    far = np.fromfile(PACK_DIR / "far.bin", dtype="<u2").reshape(513, 513).astype(np.float64) * 0.1
    far_sampled = sample_far_bilinear(far, X, Z)
    nan_mask = np.isnan(dem)
    if np.any(nan_mask):
        dem[nan_mask] = far_sampled[nan_mask]

    # Blend outer 250 m smoothly into far.bin so perimeter seam is invisible
    dist_edge = np.minimum(
        np.minimum(X - DETAIL_X0, DETAIL_X0 + DETAIL_SIZE - X),
        np.minimum(Z - DETAIL_Z0, DETAIL_Z0 + DETAIL_SIZE - Z),
    )
    w = np.clip(dist_edge / 250.0, 0.0, 1.0)
    w = w * w * (3.0 - 2.0 * w)
    dem = far_sampled * (1.0 - w) + dem * w

    dm = np.clip(np.round(dem * 10.0), 0, 65535).astype("<u2")
    peak_bin_path = PACK_DIR / "peak.bin"
    peak_bin_path.write_bytes(dm.tobytes())
    print(f"  Wrote peak.bin ({peak_bin_path.stat().st_size:,} bytes, elev {dem.min():.1f}..{dem.max():.1f} m)", flush=True)
    return dem, far_sampled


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


def main() -> int:
    near_dem = np.fromfile(PACK_DIR / "near.bin", dtype="<u2").reshape(513, 513).astype(np.float64) * 0.1
    far_dem = np.fromfile(PACK_DIR / "far.bin", dtype="<u2").reshape(513, 513).astype(np.float64) * 0.1
    peak_dem, far_sampled = build_peak_dem()

    def h_at(x: float, z: float) -> float:
        return sample_combined_dem(near_dem, peak_dem, far_dem, x, z)

    print("=== 2. Fetching Overpass Data for Kagura / Tashiro / Mitsumata ===", flush=True)
    bbox = "36.835,138.705,36.905,138.785"
    q_ski = f"""
    [out:json][timeout:60];
    (
      way["landuse"="winter_sports"]({bbox});
      way["piste:type"]({bbox});
      way["aerialway"~"chair_lift|gondola|cable_car|mixed_lift|drag_lift|t_bar|j_bar|platter|rope_tow|magic_carpet"]({bbox});
      way["building"]({bbox});
      node["tourism"~"^(hotel|guest_house|hostel|apartment|chalet|motel|alpine_hut)$"]({bbox});
      way["tourism"~"^(hotel|guest_house|hostel|apartment|chalet|motel|alpine_hut)$"]({bbox});
      node["amenity"="parking"]({bbox});
      way["amenity"="parking"]({bbox});
    );
    out body geom;
    """
    ov = fetch_overpass("kagura_tashiro", q_ski)
    elements = ov["elements"]

    # Collect target area polygons
    area_polys_xz: dict[str, list[tuple[float, float]]] = {}
    area_features_by_slug: dict[str, list[dict[str, Any]]] = {s: [] for s in AREA_GROUPS}
    id_to_slug = {wid: slug for slug, wid in AREA_GROUPS.items()}

    for el in elements:
        if el["type"] != "way" or "geometry" not in el:
            continue
        eid = el["id"]
        if eid not in id_to_slug:
            continue
        slug = id_to_slug[eid]
        ring_ll = [[round(p["lon"], 6), round(p["lat"], 6)] for p in el["geometry"]]
        if len(ring_ll) >= 3:
            if ring_ll[0] != ring_ll[-1]:
                ring_ll.append(ring_ll[0])
            area_polys_xz[slug] = [to_xz(lat, lon) for lon, lat in ring_ll]
            ja, en, zh = AREA_META[slug]
            area_features_by_slug[slug].append({
                "type": "Feature",
                "id": f"way/{eid}",
                "geometry": {"type": "Polygon", "coordinates": [ring_ll]},
                "properties": {
                    "name": ja,
                    "names": {"ja": ja, "en": en, "zh-Hant": zh},
                    "sharedWith": [],
                },
            })

    def assign_slug(eid: int, pts_xz: list[tuple[float, float]]) -> str | None:
        if eid in EXTRA_LIFT_ASSIGN:
            return EXTRA_LIFT_ASSIGN[eid]
        if not pts_xz:
            return None
        cx = sum(x for x, _ in pts_xz) / len(pts_xz)
        cz = sum(z for _, z in pts_xz) / len(pts_xz)
        # First pass: strict point-in-polygon
        for slug, poly in area_polys_xz.items():
            if pt_in_poly(cx, cz, poly):
                return slug
        # Second pass: within 180 m of nearest polygon edge
        best_slug = None
        best_d = 180.0
        for slug, poly in area_polys_xz.items():
            d = dist_point_to_poly_edge(cx, cz, poly)
            if d < best_d:
                best_d = d
                best_slug = slug
        return best_slug

    pistes_by_slug: dict[str, list[dict[str, Any]]] = {s: [] for s in AREA_GROUPS}
    lifts_by_slug: dict[str, list[dict[str, Any]]] = {s: [] for s in AREA_GROUPS}
    all_new_pistes: list[dict[str, Any]] = []

    for el in elements:
        if el["type"] != "way" or "geometry" not in el:
            continue
        eid = el["id"]
        if eid in EXCLUDED_WAY_IDS or eid in EXCLUDED_AREA_IDS:
            continue
        tags = el.get("tags", {})
        coords = [[round(p["lon"], 6), round(p["lat"], 6)] for p in el["geometry"]]
        if len(coords) < 2:
            continue
        pts_xz = [to_xz(lat, lon) for lon, lat in coords]

        aw = tags.get("aerialway")
        if aw in VALID_LIFTS:
            slug = assign_slug(eid, pts_xz)
            if not slug:
                continue
            if h_at(*pts_xz[0]) > h_at(*pts_xz[-1]) + 1.0:
                coords.reverse()
            btag = tags.get("aerialway:bubble")
            lifts_by_slug[slug].append({
                "type": "Feature",
                "id": f"way/{eid}",
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {
                    "name": tags.get("name"),
                    "names": build_names(tags),
                    "liftType": aw,
                    "occupancy": parse_int(tags.get("aerialway:occupancy")),
                    "durationSeconds": parse_duration(tags.get("aerialway:duration")),
                    "bubble": True if btag == "yes" else (False if btag == "no" else None),
                },
            })
            continue

        ptype = tags.get("piste:type")
        if ptype in VALID_PISTE_TYPES:
            slug = assign_slug(eid, pts_xz)
            if not slug:
                continue
            if ptype == "downhill" and h_at(*pts_xz[0]) < h_at(*pts_xz[-1]) - 2.0:
                coords.reverse()
            feat = {
                "type": "Feature",
                "id": f"way/{eid}",
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {
                    "name": tags.get("name") or tags.get("piste:name"),
                    "names": build_names(tags),
                    "difficulty": tags.get("piste:difficulty"),
                    "pisteType": ptype,
                },
            }
            pistes_by_slug[slug].append(feat)
            all_new_pistes.append(feat)

    print("=== 3. Writing Modular Piste JSONs ===", flush=True)
    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    for slug in AREA_GROUPS:
        out_path = PISTES_DIR / f"{slug}.json"
        doc = {
            "attribution": {
                "label": "© OpenStreetMap 貢獻者",
                "url": "https://www.openstreetmap.org/copyright",
                "license": "ODbL-1.0",
            },
            "fetchedAt": now_iso,
            "areas": {"type": "FeatureCollection", "features": area_features_by_slug[slug]},
            "pistes": {"type": "FeatureCollection", "features": pistes_by_slug[slug]},
            "lifts": {"type": "FeatureCollection", "features": lifts_by_slug[slug]},
        }
        out_path.write_text(json.dumps(doc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(
            f"  {out_path.name}: {len(pistes_by_slug[slug])} pistes, {len(lifts_by_slug[slug])} lifts "
            f"({out_path.stat().st_size / 1024:.1f} KiB)",
            flush=True,
        )

    print("=== 4. Baking peak.webp (2048x2048) with Cleared Piste Corridors ===", flush=True)
    far_img = Image.open(PACK_DIR / "far.webp").convert("RGB")
    fw, fh = far_img.size
    left = (DETAIL_X0 + 32000.0) / 64000.0 * fw
    top = (DETAIL_Z0 + 32000.0) / 64000.0 * fh
    right = (DETAIL_X0 + DETAIL_SIZE + 32000.0) / 64000.0 * fw
    bottom = (DETAIL_Z0 + DETAIL_SIZE + 32000.0) / 64000.0 * fh
    base_crop = far_img.crop((left, top, right, bottom)).resize((TEX_SIZE, TEX_SIZE), Image.Resampling.BICUBIC)
    base_arr = np.array(base_crop, dtype=np.float64) / 255.0

    detail_cell = DETAIL_SIZE / (DETAIL_WIDTH - 1)
    fine_shade_513 = compute_hillshade(peak_dem, detail_cell)
    coarse_shade_513 = compute_hillshade(far_sampled, detail_cell)
    ratio_513 = np.clip(fine_shade_513 / np.maximum(coarse_shade_513, 0.22), 0.72, 1.32)
    fine_shade = (
        np.array(
            Image.fromarray((np.clip(fine_shade_513, 0, 1) * 255).astype(np.uint8)).resize(
                (TEX_SIZE, TEX_SIZE), Image.Resampling.BICUBIC
            ),
            dtype=np.float64,
        )
        / 255.0
    )
    ratio = (
        np.array(
            Image.fromarray((np.clip((ratio_513 - 0.5) * 255.0, 0, 255)).astype(np.uint8)).resize(
                (TEX_SIZE, TEX_SIZE), Image.Resampling.BICUBIC
            ),
            dtype=np.float64,
        )
        / 255.0
        + 0.5
    )
    shaded = np.clip(base_arr * (1.0 + (ratio[:, :, None] - 1.0) * 0.45), 0.0, 1.0)

    m_per_px = DETAIL_SIZE / TEX_SIZE
    mask_img = Image.new("L", (TEX_SIZE, TEX_SIZE), 0)
    draw = ImageDraw.Draw(mask_img)
    for feat in all_new_pistes:
        px_pts = []
        for lon, lat in feat["geometry"]["coordinates"]:
            x, z = to_xz(lat, lon)
            u = (x - DETAIL_X0) / DETAIL_SIZE * TEX_SIZE
            v = (z - DETAIL_Z0) / DETAIL_SIZE * TEX_SIZE
            px_pts.append((u, v))
        if len(px_pts) >= 2:
            width_m = 14.0 if feat["properties"].get("pisteType") == "connection" else 26.0
            width_px = max(3, int(round(width_m / m_per_px)))
            draw.line(px_pts, fill=235, width=width_px, joint="curve")

    mask_img = mask_img.filter(ImageFilter.GaussianBlur(radius=1.6))
    piste_mask = np.array(mask_img, dtype=np.float64) / 255.0
    shadow_snow = np.array([0.52, 0.62, 0.74], dtype=np.float64)
    lit_snow = np.array([0.965, 0.962, 0.97], dtype=np.float64)
    snow_rgb = shadow_snow[None, None, :] + (lit_snow - shadow_snow)[None, None, :] * fine_shade[:, :, None]
    out_arr = shaded * (1.0 - 0.85 * piste_mask[:, :, None]) + snow_rgb * (0.85 * piste_mask[:, :, None])

    feather_px = int(round(250.0 / m_per_px))
    yy, xx = np.mgrid[0:TEX_SIZE, 0:TEX_SIZE]
    edge_dist = np.minimum(np.minimum(xx, TEX_SIZE - 1 - xx), np.minimum(yy, TEX_SIZE - 1 - yy))
    alpha = np.clip(edge_dist / max(1.0, float(feather_px)), 0.0, 1.0)
    alpha = alpha * alpha * (3.0 - 2.0 * alpha)
    final_arr = np.clip(base_arr * (1.0 - alpha[:, :, None]) + out_arr * alpha[:, :, None], 0.0, 1.0)

    peak_webp_path = PACK_DIR / "peak.webp"
    Image.fromarray((final_arr * 255.0 + 0.5).astype(np.uint8)).save(peak_webp_path, "WEBP", quality=84, method=4)
    print(f"  Wrote peak.webp ({peak_webp_path.stat().st_size:,} bytes)", flush=True)

    print("=== 5. Merging Kagura/Tashiro/Mitsumata Buildings & POIs ===", flush=True)
    b_path = PACK_DIR / "buildings.json"
    buildings = json.loads(b_path.read_text(encoding="utf-8"))
    existing_c = [
        (
            sum(p[0] for p in item["rings"][0]) / len(item["rings"][0]),
            sum(p[1] for p in item["rings"][0]) / len(item["rings"][0]),
        )
        for item in buildings
        if item.get("rings") and item["rings"][0]
    ]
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
        if not (-5800.0 <= cx <= 800.0 and -12600.0 <= cz <= -5200.0):
            continue
        if any(math.hypot(cx - ex, cz - ez) < 4.0 for ex, ez in existing_c):
            continue
        levels = parse_int(t.get("building:levels")) or 2
        levels = max(1, min(10, levels))
        buildings.append({
            "source": "osm",
            "rings": [ring],
            "height": round(levels * 3.4, 1),
            "floors": levels,
            "estimated": True,
            "roof": t.get("roof:shape"),
            "type": t.get("building") or "yes",
        })
        existing_c.append((cx, cz))
        added_b += 1
    b_path.write_text(json.dumps(buildings, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  buildings.json: +{added_b} added (total {len(buildings)})", flush=True)

    p_path = PACK_DIR / "pois.json"
    pois = json.loads(p_path.read_text(encoding="utf-8"))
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
        if not (-5800.0 <= x <= 800.0 and -12600.0 <= z <= -5200.0):
            continue
        has_name = bool(t.get("name") or t.get("name:en") or t.get("name:ja") or t.get("name:zh"))
        pois.append({
            "id": pid,
            "x": round(x, 1),
            "z": round(z, 1),
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "name": {
                "ja": t.get("name:ja") or t.get("name"),
                "en": t.get("name:en"),
                "zh": t.get("name:zh-Hant") or t.get("name:zh"),
                "ko": t.get("name:ko"),
            } if has_name else None,
            "kind": "parking" if is_parking else "lodging",
            "type": "parking" if is_parking else tourism,
            "stars": parse_int(t.get("stars")),
            "rooms": parse_int(t.get("rooms")),
            "website": t.get("website") or t.get("contact:website"),
        })
        existing_ids.add(pid)
        added_p += 1
    p_path.write_text(json.dumps(pois, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"  pois.json: +{added_p} added (total {len(pois)})", flush=True)

    print("=== 6. Updating public/packs/naeba/manifest.json ===", flush=True)
    m_path = PACK_DIR / "manifest.json"
    manifest = json.loads(m_path.read_text(encoding="utf-8"))
    manifest["resortSlugs"] = ["naeba", "kagura-tashiro", "kagura-main", "kagura-mitsumata"]
    manifest["terrain"]["backdrop"]["detail"] = {
        "url": "peak.bin",
        "textureUrl": "peak.webp",
        "x": int(DETAIL_X0),
        "z": int(DETAIL_Z0),
        "size": int(DETAIL_SIZE),
        "width": DETAIL_WIDTH,
    }

    existing_presets = [
        p for p in manifest["cameraPresets"]
        if p["id"] in ("mt-naeba-from-top", "tanigawa-from-top", "resort-from-north")
    ]
    new_presets = [
        {
            "id": "tashiro-area",
            "labelKey": "view.tashiro-area",
            "position": [-600.0, round(h_at(-600.0, -6300.0) + 650.0, 1), -6300.0],
            "target": [-3200.0, round(h_at(-3200.0, -6600.0) + 40.0, 1), -6600.0],
            "fov": 50,
            "labels": ["苗場山"],
        },
        {
            "id": "kagura-summit",
            "labelKey": "view.kagura-summit",
            "position": [-1200.0, round(h_at(-1200.0, -9600.0) + 750.0, 1), -9600.0],
            "target": [-4100.0, round(h_at(-4100.0, -8600.0) + 60.0, 1), -8600.0],
            "fov": 50,
            "labels": ["苗場山", "谷川岳"],
        },
        {
            "id": "mitsumata-area",
            "labelKey": "view.mitsumata-area",
            "position": [1600.0, round(h_at(1600.0, -11800.0) + 700.0, 1), -11800.0],
            "target": [-1200.0, round(h_at(-1200.0, -11200.0) + 40.0, 1), -11200.0],
            "fov": 50,
            "labels": ["苗場山"],
        },
    ]
    manifest["cameraPresets"] = existing_presets + new_presets

    total_bytes = sum(p.stat().st_size for p in PACK_DIR.iterdir() if p.is_file())
    near_bytes = (PACK_DIR / "near.webp").stat().st_size
    overview_bytes = (PACK_DIR / "overview.webp").stat().st_size
    manifest["sizes"] = {
        "phoneBytes": total_bytes - near_bytes,
        "desktopBytes": total_bytes - overview_bytes,
    }
    m_path.write_text(json.dumps(manifest, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print("=== 7. Updating naeba entry in src/data/resortsCatalog.json ===", flush=True)
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    for r in catalog["resorts"]:
        if r["id"] == "naeba":
            r["name"] = "苗場・神樂・田代"
            r["aboutResorts"] = [
                "苗場スキー場 (Naeba)",
                "かぐらスキー場 — 田代エリア (Tashiro)",
                "かぐらスキー場 — かぐらエリア (Kagura)",
                "かぐらスキー場 — みつまたエリア (Mitsumata)",
            ]
            r["props"]["slugs"] = ["naeba", "kagura-tashiro", "kagura-main", "kagura-mitsumata"]
            r["props"]["title"] = "苗場・神樂・田代 3D 雪場"
            r["props"]["posterAlt"] = "苗場・神樂・田代 3D 雪場"
            r["props"]["subtitle"] = "Mt. Naeba (Naeba · Kagura · Tashiro) · 日本・新潟縣"
            r["props"]["exits"] = []
            r["props"]["views"] = [
                {"id": "mt-naeba-from-top", "label": "從苗場山頂看苗場山"},
                {"id": "tanigawa-from-top", "label": "從山頂往東看谷川連峰"},
                {"id": "resort-from-north", "label": "苗場全區視角"},
                {"id": "tashiro-area", "label": "田代高原與田代湖區域"},
                {"id": "kagura-summit", "label": "神樂主坡與高海拔粉雪區"},
                {"id": "mitsumata-area", "label": "三俣エリア全景"},
            ]
            r["props"]["regions"] = [
                {"name": "苗場 (Naeba)", "label": [36.791, 138.774], "anchors": [[36.791, 138.774], [36.796, 138.768]]},
                {"name": "田代 (Tashiro)", "label": [36.849, 138.738], "anchors": [[36.849, 138.738], [36.844, 138.748]]},
                {"name": "神樂 (Kagura)", "label": [36.868, 138.728], "anchors": [[36.868, 138.728], [36.860, 138.720]]},
                {"name": "三俣 (Mitsumata)", "label": [36.890, 138.763], "anchors": [[36.890, 138.763], [36.894, 138.772]]},
            ]
            existing_spot_ids = {s.get("id") for s in r["props"].get("spots", [])}
            extra_spots = [
                {
                    "id": "naeba-dragondola",
                    "kind": "scenery",
                    "title": "龍纜車 (Dragondola · 5,481m)",
                    "body": "日本最長廂型纜車，全長 5.5 公里，串聯苗場與田代高原，沿途俯瞰二居湖與清津川峽谷。",
                    "lat": 36.8240,
                    "lon": 138.7630,
                },
                {
                    "id": "kagura-main-summit",
                    "kind": "scenery",
                    "title": "神樂高海拔粉雪區 (1,845m)",
                    "body": "越後湯澤地區海拔最高、雪季最長（11 月下旬至 5 月下旬）的粉雪與春雪聖地。",
                    "lat": 36.8605,
                    "lon": 138.7190,
                },
            ]
            for sp in extra_spots:
                if sp["id"] not in existing_spot_ids:
                    r["props"].setdefault("spots", []).append(sp)
            break

    CATALOG_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(
        f"DONE [naeba -> 苗場・神樂・田代]! Total pack: {total_bytes / (1024*1024):.2f} MiB "
        f"(phone: {manifest['sizes']['phoneBytes'] / (1024*1024):.2f} MiB) | "
        f"Added {len(all_new_pistes)} pistes, {sum(len(v) for v in lifts_by_slug.values())} lifts",
        flush=True,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
