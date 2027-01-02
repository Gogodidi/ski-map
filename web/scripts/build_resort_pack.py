"""Generalized native ski3d-pack-v1 offline 3D pack builder.

Reads resort definitions from scripts/resorts_config.json and builds full offline 3D packs
using official GSI Japan DEM tiles (dem5a_png z=15, dem_png z=14/z=12, seamlessphoto z=14)
and OpenStreetMap Overpass API:
  - public/packs/<id>/{near.bin, far.bin, [peak.bin], near.webp, overview.webp, far.webp,
                       mid00..77.webp, hd11..66.webp, trace11..66.webp,
                       grove.bin, winter-patches.bin, vegetation.json,
                       buildings.json, landmarks.json, pois.json, snow.webp, birch.webp,
                       manifest.json}
  - public/pistes/<id>.json
  - public/resorts/3d/<id>-overview.webp
  - public/resorts/3d/routes/<id>/*.webp
  - src/data/resortsCatalog.json registration

Usage:
  python scripts/build_resort_pack.py --resort joetsu-kokusai
  python scripts/build_resort_pack.py --all
"""

from __future__ import annotations

import argparse
import datetime as dt
import io
import json
import math
import shutil
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
SCRIPTS_DIR = Path(__file__).resolve().parent
CONFIG_PATH = SCRIPTS_DIR / "resorts_config.json"
CATALOG_PATH = ROOT / "src" / "data" / "resortsCatalog.json"
THUMBS_DIR = PUBLIC / "resorts" / "3d"
DONOR_PACK = PUBLIC / "packs" / "furano"
SHARED_TILE_CACHE = ROOT / "reference" / "gsi_tile_cache"
OVERPASS_CACHE_ROOT = ROOT / "reference" / "overpass_cache"

M_PER_DEG_LAT = 110_950.0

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

FRENCH_REGIONS = {"法國薩瓦", "法國上薩瓦", "法國伊澤爾", "法國上阿爾卑斯"}

VALID_LIFTS = {
    "chair_lift",
    "gondola",
    "cable_car",
    "mixed_lift",
    "drag_lift",
    "t-bar",
    "j-bar",
    "t_bar",
    "j_bar",
    "platter",
    "rope_tow",
    "magic_carpet",
}

VALID_PISTE_TYPES = {
    "downhill",
    "connection",
    "skitour",
    "sled",
    "nordic",
}


class Projection:
    def __init__(self, origin_lat: float, origin_lon: float) -> None:
        self.origin_lat = origin_lat
        self.origin_lon = origin_lon
        self.m_per_deg_lat = M_PER_DEG_LAT
        self.m_per_deg_lon = 111_320.0 * math.cos(math.radians(origin_lat))

    def latlon_to_xz(self, lat: float, lon: float) -> tuple[float, float]:
        return (
            (lon - self.origin_lon) * self.m_per_deg_lon,
            (self.origin_lat - lat) * self.m_per_deg_lat,
        )

    def xz_to_latlon(self, x: float, z: float) -> tuple[float, float]:
        return (
            self.origin_lat - z / self.m_per_deg_lat,
            self.origin_lon + x / self.m_per_deg_lon,
        )


def latlon_to_tile_xy(lat: np.ndarray | float, lon: np.ndarray | float, z: int):
    n = float(1 << z)
    xt = (lon + 180.0) / 360.0 * n
    lat_r = np.radians(lat)
    yt = (1.0 - np.arcsinh(np.tan(lat_r)) / math.pi) / 2.0 * n
    return xt, yt


def fetch_url(url: str, data: bytes | None = None, ua: str = BROWSER_UA, retries: int = 3, timeout: int = 35) -> bytes:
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


def fetch_gsi_tile(layer: str, z: int, x: int, y: int, ext: str) -> bytes | None:
    cache_path = SHARED_TILE_CACHE / layer / str(z) / f"{x}_{y}.{ext}"
    miss_path = cache_path.with_suffix(".404")
    if cache_path.exists():
        return cache_path.read_bytes()
    if miss_path.exists():
        return None
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://cyberjapandata.gsi.go.jp/xyz/{layer}/{z}/{x}/{y}.{ext}"
    try:
        raw = fetch_url(url, ua=BROWSER_UA, retries=3)
        try:
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_bytes(raw)
        except OSError:
            pass
        return raw
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            try:
                miss_path.parent.mkdir(parents=True, exist_ok=True)
                miss_path.write_bytes(b"")
            except OSError:
                pass
            return None
        raise


TERRARIUM_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
IGN_WMTS_URL = (
    "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal"
    "&TILEMATRIXSET=PM&FORMAT=image/jpeg&LAYER=ORTHOIMAGERY.ORTHOPHOTOS"
    "&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}"
)
IGN_WMS_DEM_URL = (
    "https://data.geopf.fr/wms-r?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&STYLES=normal"
    "&LAYERS=ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES&FORMAT=image/x-bil;bits=32"
    "&CRS=EPSG:3857&WIDTH=256&HEIGHT=256&BBOX={bbox}"
)
WEB_MERCATOR_HALF_M = 20_037_508.342789244


def fetch_french_tile(layer: str, z: int, x: int, y: int) -> bytes | None:
    """Serve the GSI layer names used by this pipeline from French open data, on the same tile grid.

    dem5a_png -> IGN RGE ALTI / LiDAR HD, seamlessphoto -> IGN BD ORTHO, dem_png -> AWS Terrarium
    (Terrarium also covers the Italian and Swiss side of the backdrop, where IGN has no data).
    """
    cache_path = SHARED_TILE_CACHE.parent / "fr_tile_cache" / layer / str(z) / f"{x}_{y}.bin"
    if cache_path.exists():
        return cache_path.read_bytes() or None
    if layer == "dem5a_png":
        size = 2.0 * WEB_MERCATOR_HALF_M / 2**z
        west = x * size - WEB_MERCATOR_HALF_M
        north = WEB_MERCATOR_HALF_M - y * size
        url = IGN_WMS_DEM_URL.format(bbox=f"{west},{north - size},{west + size},{north}")
    elif layer == "seamlessphoto":
        url = IGN_WMTS_URL.format(z=z, x=x, y=y)
    else:
        url = TERRARIUM_URL.format(z=z, x=x, y=y)
    try:
        raw = fetch_url(url, ua=OVERPASS_UA)
    except urllib.error.HTTPError as exc:
        if exc.code != 404:
            raise
        raw = b""
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_bytes(raw)
    return raw or None


def decode_french_dem(layer: str, raw: bytes) -> np.ndarray:
    if layer == "dem5a_png":
        elev = np.frombuffer(raw, dtype="<f4").reshape(256, 256).copy()
        elev[(elev < -50.0) | (elev > 5000.0)] = np.nan
        return elev
    rgb = np.array(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.float32)
    return rgb[:, :, 0] * 256.0 + rgb[:, :, 1] + rgb[:, :, 2] / 256.0 - 32768.0


def decode_gsi_dem_png(raw: bytes) -> np.ndarray:
    arr = np.array(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.int64)
    val = arr[:, :, 0] * 65536 + arr[:, :, 1] * 256 + arr[:, :, 2]
    invalid = val == 8_388_608
    signed = np.where(val > 8_388_608, val - 16_777_216, val)
    elev = signed.astype(np.float32) * 0.01
    elev[invalid] = np.nan
    return elev


def build_gsi_mosaic(
    layer: str,
    z: int,
    min_lat: float,
    max_lat: float,
    min_lon: float,
    max_lon: float,
    ext: str,
    is_dem: bool = True,
    country: str = "JP",
) -> tuple[np.ndarray, int, int]:
    x0_f, y0_f = latlon_to_tile_xy(max_lat, min_lon, z)
    x1_f, y1_f = latlon_to_tile_xy(min_lat, max_lon, z)
    tx0, tx1 = int(math.floor(x0_f)), int(math.floor(x1_f))
    ty0, ty1 = int(math.floor(y0_f)), int(math.floor(y1_f))
    w_tiles = tx1 - tx0 + 1
    h_tiles = ty1 - ty0 + 1

    if is_dem:
        mosaic = np.full((h_tiles * 256, w_tiles * 256), np.nan, dtype=np.float32)
    else:
        mosaic = np.zeros((h_tiles * 256, w_tiles * 256, 3), dtype=np.uint8)

    coords = [(tx, ty) for ty in range(ty0, ty1 + 1) for tx in range(tx0, tx1 + 1)]
    print(f"  Fetching {country} {layer} z={z}: {len(coords)} tiles ({w_tiles}x{h_tiles})...", flush=True)

    def _job(tx: int, ty: int):
        if country == "FR":
            return tx, ty, fetch_french_tile(layer, z, tx, ty)
        return tx, ty, fetch_gsi_tile(layer, z, tx, ty, ext)

    hits = 0
    with ThreadPoolExecutor(max_workers=8) as pool:
        futs = [pool.submit(_job, tx, ty) for tx, ty in coords]
        for fut in as_completed(futs):
            tx, ty, raw = fut.result()
            if raw is None:
                continue
            hits += 1
            ry = (ty - ty0) * 256
            rx = (tx - tx0) * 256
            if is_dem:
                mosaic[ry : ry + 256, rx : rx + 256] = (
                    decode_french_dem(layer, raw) if country == "FR" else decode_gsi_dem_png(raw)
                )
            else:
                mosaic[ry : ry + 256, rx : rx + 256] = np.array(
                    Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.uint8
                )

    print(f"    -> {hits}/{len(coords)} tiles available.", flush=True)
    return mosaic, tx0, ty0


def sample_mosaic(
    proj: Projection,
    mosaic: np.ndarray,
    tx0: int,
    ty0: int,
    z: int,
    x_grid: np.ndarray,
    z_grid: np.ndarray,
    is_rgb: bool = False,
) -> np.ndarray:
    lat_grid = proj.origin_lat - z_grid / proj.m_per_deg_lat
    lon_grid = proj.origin_lon + x_grid / proj.m_per_deg_lon
    xf, yf = latlon_to_tile_xy(lat_grid, lon_grid, z)
    px = np.clip((xf - tx0) * 256.0 - 0.5, 0.0, mosaic.shape[1] - 1.001)
    py = np.clip((yf - ty0) * 256.0 - 0.5, 0.0, mosaic.shape[0] - 1.001)

    if is_rgb:
        out = np.zeros((x_grid.shape[0], x_grid.shape[1], 3), dtype=np.float32)
        for ch in range(3):
            out[:, :, ch] = ndimage.map_coordinates(
                mosaic[:, :, ch].astype(np.float32), [py, px], order=1, mode="nearest"
            )
        return np.clip(out, 0, 255).astype(np.uint8)
    else:
        return ndimage.map_coordinates(mosaic.astype(np.float32), [py, px], order=1, mode="nearest")


def fill_nans(arr: np.ndarray, fallback: np.ndarray | None = None) -> np.ndarray:
    mask = np.isnan(arr)
    if not np.any(mask):
        return arr
    out = arr.copy()
    if fallback is not None:
        out[mask] = fallback[mask]
        mask = np.isnan(out)
    if np.any(mask):
        _, inds = ndimage.distance_transform_edt(mask, return_distances=True, return_indices=True)
        out = out[tuple(inds)]
    return out


def fetch_overpass(resort_id: str, name: str, query: str, force: bool = False) -> dict:
    cache_dir = OVERPASS_CACHE_ROOT / resort_id
    cache_dir.mkdir(parents=True, exist_ok=True)
    cache_path = cache_dir / f"overpass_{name}.json"
    if cache_path.exists() and not force:
        print(f"  Using cached Overpass: {cache_path.name}", flush=True)
        return json.loads(cache_path.read_text(encoding="utf-8"))

    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for round_idx in range(3):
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
        time.sleep(5.0 * (round_idx + 1))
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


def pt_in_or_near_polys(x: float, z: float, polys: list[list[tuple[float, float]]], margin_m: float = 120.0) -> bool:
    for poly in polys:
        if pt_in_poly(x, z, poly):
            return True
        if margin_m > 0 and dist_point_to_poly_edge(x, z, poly) <= margin_m:
            return True
    return False


VALLEY_CUT_M = 1500.0


def near_the_runs(pistes: list[dict[str, Any]], lifts: list[dict[str, Any]], proj, limit_m: float) -> list[dict[str, Any]]:
    """Without the lanes and paths that stay farther than limit_m from every run and lift."""
    from scipy.spatial import cKDTree

    def points(feature: dict[str, Any]) -> list[tuple[float, float]]:
        return [proj.latlon_to_xz(lat, lon) for lon, lat in feature["geometry"]["coordinates"]]

    ski = [f for f in pistes if f["properties"]["pisteType"] not in ("road", "skitour")] + lifts
    tree = cKDTree([p for f in ski for p in points(f)])
    return [
        f for f in pistes
        if f["properties"]["pisteType"] not in ("road", "skitour") or f.get("major")
        or tree.query(points(f))[0].min() <= limit_m
    ]


def funicular_features(cfg: dict[str, Any], elements: list[dict[str, Any]], height) -> list[dict[str, Any]]:
    """The funiculars that carry skiers, listed in the config: OpenStreetMap maps each in several pieces,
    with two tracks where the cars pass, and one line from bottom to top is needed."""
    features = []
    for item in cfg.get("funiculars", []):
        ways = [e for e in elements if e["type"] == "way" and e["id"] in item["wayIds"]]
        if len(ways) != len(item["wayIds"]):
            raise SystemExit(f"{cfg['id']}: {item['name']} is not complete in the extracts")
        links: dict[tuple[float, float], list[tuple[tuple[float, float], list[tuple[float, float]]]]] = {}
        for way in ways:
            line = [(round(p["lon"], 6), round(p["lat"], 6)) for p in way["geometry"]]
            links.setdefault(line[0], []).append((line[-1], line))
            links.setdefault(line[-1], []).append((line[0], line[::-1]))
        ends = [point for point, out in links.items() if len(out) == 1]
        if len(ends) != 2:
            raise SystemExit(f"{cfg['id']}: {item['name']} has {len(ends)} ends")
        path, at, seen = [min(ends, key=lambda p: height(p[1], p[0]))], None, set()
        at = path[0]
        seen.add(at)
        while step := next(((to, line) for to, line in links[at] if to not in seen), None):
            at = step[0]
            seen.add(at)
            path += step[1][1:]
        features.append({
            "type": "Feature",
            "id": f"way/{item['wayIds'][0]}",
            "geometry": {"type": "LineString", "coordinates": [list(p) for p in path]},
            "properties": {"name": item["name"], "names": {"ja": item["name"]}, "liftType": "funicular", "occupancy": None,
                           "durationSeconds": item.get("durationSeconds"), "bubble": None, "twoWay": True},
        })
    return features


def join_rings(lines: list[list[list[float]]]) -> list[list[list[float]]]:
    """Closed rings from the outer ways of a relation, which often each hold only part of a ring."""
    rest = [list(line) for line in lines]
    rings: list[list[list[float]]] = []
    while rest:
        ring = rest.pop(0)
        while ring[0] != ring[-1]:
            for i, line in enumerate(rest):
                if line[0] == ring[-1]:
                    ring += rest.pop(i)[1:]
                elif line[-1] == ring[-1]:
                    ring += rest.pop(i)[::-1][1:]
                else:
                    continue
                break
            else:
                ring.append(ring[0])  # a part is missing: close it straight
        if len(ring) >= 4:
            rings.append(ring)
    return rings


def extract_area_rings_lonlat(el: dict) -> list[list[list[float]]]:
    rings: list[list[list[float]]] = []
    if el["type"] == "way" and "geometry" in el:
        ring = [[p["lon"], p["lat"]] for p in el["geometry"]]
        if len(ring) >= 3:
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            rings.append(ring)
    elif el["type"] == "relation" and "members" in el:
        lines = [
            [[p["lon"], p["lat"]] for p in m["geometry"]]
            for m in el["members"]
            if m.get("role") in ("outer", "") and len(m.get("geometry", [])) >= 2
        ]
        rings.extend(join_rings(lines))
    return rings


def poly_distance_grid(polys_xz: list[np.ndarray], size: int, min_val: float, max_val: float) -> np.ndarray:
    mask = np.zeros((size, size), dtype=np.uint8)
    scale = (size - 1) / (max_val - min_val)
    for poly in polys_xz:
        pts = np.stack([(poly[:, 0] - min_val) * scale, (poly[:, 1] - min_val) * scale], axis=1)
        pts_i = np.round(pts).astype(np.int32)
        if len(pts_i) >= 3:
            cv2.fillPoly(mask, [pts_i], 1)
    return mask


def line_distance_meters(
    lines_xz: list[np.ndarray],
    size: int,
    min_val: float,
    max_val: float,
    thickness_px: int = 1,
) -> np.ndarray:
    mask = np.zeros((size, size), dtype=np.uint8)
    span = max_val - min_val
    scale = (size - 1) / span
    for line in lines_xz:
        pts = np.stack([(line[:, 0] - min_val) * scale, (line[:, 1] - min_val) * scale], axis=1)
        pts_i = np.round(pts).astype(np.int32)
        if len(pts_i) >= 2:
            cv2.polylines(mask, [pts_i], isClosed=False, color=1, thickness=thickness_px)
    inv = (1 - mask).astype(np.uint8)
    m_per_px = span / (size - 1)
    return cv2.distanceTransform(inv, cv2.DIST_L2, 5).astype(np.float32) * m_per_px


def compute_baked_winter_texture(
    elev: np.ndarray,
    cell_m: float,
    photo_rgb: np.ndarray | None,
    grove_mask: np.ndarray | None,
    piste_dist_m: np.ndarray | None,
    water_mask: np.ndarray | None,
    treeline_m: float,
    is_far: bool = False,
    road_major_dist_m: np.ndarray | None = None,
    road_minor_dist_m: np.ndarray | None = None,
) -> np.ndarray:
    # Smooth DEM before taking gradients to eliminate GSI DEM10B ~20m scanline striping
    elev_smooth = ndimage.gaussian_filter(elev, sigma=3.0 if not is_far else 1.5)
    dz_h, dx_h = np.gradient(elev_smooth, cell_m)
    nx = -dx_h
    ny = np.ones_like(elev_smooth)
    nz = -dz_h
    n_len = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= n_len
    ny /= n_len
    nz /= n_len

    slope_deg = np.degrees(np.arccos(np.clip(ny, -1.0, 1.0)))

    # Alpine winter sun direction: normalize([-1.0, 0.54, 0.62])
    sun = np.array([-1.0, 0.54, 0.62], dtype=np.float32)
    sun /= np.linalg.norm(sun)
    ndotl = nx * sun[0] + ny * sun[1] + nz * sun[2]
    direct = np.clip(ndotl * 1.15 + 0.18, 0.0, 1.0)
    sky_hemi = np.clip(0.55 + 0.45 * ny, 0.0, 1.0)

    ao_sigmas = [2.0, 6.0, 18.0] if not is_far else [1.5, 4.0, 12.0]
    ao_accum = np.zeros_like(elev_smooth)
    for sig, w in zip(ao_sigmas, [0.45, 0.35, 0.20]):
        blur = ndimage.gaussian_filter(elev_smooth, sigma=sig)
        diff = (elev_smooth - blur) / (sig * cell_m * 0.35 + 1.0)
        ao_accum += np.clip(diff, -1.0, 1.0) * w
    ao = np.clip(0.92 + 0.16 * ao_accum, 0.66, 1.06)

    snow_lit = np.array([0.985, 0.99, 1.0], dtype=np.float32)
    snow_shd = (
        np.array([0.50, 0.62, 0.77], dtype=np.float32)
        if is_far
        else np.array([0.54, 0.66, 0.80], dtype=np.float32)
    )

    light_mix = np.clip(direct * 0.85 + sky_hemi * 0.25 - 0.04, 0.0, 1.0)
    rgb = snow_shd[None, None, :] + (snow_lit - snow_shd)[None, None, :] * light_mix[:, :, None]
    rgb *= ao[:, :, None]

    # Exposed rock / steep cliffs
    rock_t = np.clip((slope_deg - 36.0) / 14.0, 0.0, 1.0)
    if photo_rgb is not None:
        luma = (
            0.299 * photo_rgb[:, :, 0]
            + 0.587 * photo_rgb[:, :, 1]
            + 0.114 * photo_rgb[:, :, 2]
        ) / 255.0
        luma_detail = np.clip((luma - 0.35) * 0.65, -0.18, 0.18)
        rock_dark = np.array([0.24, 0.28, 0.34], dtype=np.float32)
        rock_lit = np.array([0.52, 0.56, 0.62], dtype=np.float32)
        rock_col = (
            rock_dark[None, None, :]
            + (rock_lit - rock_dark)[None, None, :]
            * np.clip(light_mix * 0.85 + 0.1 + luma_detail, 0.0, 1.0)[:, :, None]
        )
        rgb = rgb * (1.0 - 0.52 * rock_t[:, :, None]) + rock_col * (0.52 * rock_t[:, :, None])
        if not is_far:
            alpine_bare = np.clip((elev - treeline_m) / 260.0, 0.0, 1.0)
            rgb *= 1.0 + luma_detail[:, :, None] * 0.20 * alpine_bare[:, :, None]
    else:
        rock_col = (
            np.array([0.29, 0.34, 0.42], dtype=np.float32)
            * (0.55 + 0.55 * light_mix)[:, :, None]
        )
        rgb = rgb * (1.0 - 0.52 * rock_t[:, :, None]) + rock_col * (0.52 * rock_t[:, :, None])

    if grove_mask is not None:
        forest_blur = ndimage.gaussian_filter(
            grove_mask.astype(np.float32), sigma=1.8 if not is_far else 1.2
        )
        forest_w = np.clip(forest_blur * 1.15, 0.0, 1.0)
        if piste_dist_m is not None:
            piste_clear = np.clip((piste_dist_m - 12.0) / 14.0, 0.0, 1.0)
            forest_w *= piste_clear
        wood_shd = np.array([0.24, 0.31, 0.40], dtype=np.float32)
        wood_lit = np.array([0.48, 0.55, 0.63], dtype=np.float32)
        wood_col = (
            wood_shd[None, None, :]
            + (wood_lit - wood_shd)[None, None, :] * (0.35 + 0.65 * light_mix)[:, :, None]
        )
        wood_col *= ao[:, :, None]
        rgb = rgb * (1.0 - 0.72 * forest_w[:, :, None]) + wood_col * (0.72 * forest_w[:, :, None])
    elif is_far and photo_rgb is not None:
        pf = photo_rgb.astype(np.float32) / 255.0
        pr, pg, pb = pf[:, :, 0], pf[:, :, 1], pf[:, :, 2]
        luma = 0.299 * pr + 0.587 * pg + 0.114 * pb
        green_dom = np.clip((pg - np.maximum(pr, pb * 0.92)) * 5.2 + 0.12, 0.0, 1.0)
        darkness = np.clip((0.52 - luma) / 0.34, 0.0, 1.0)
        elev_ok = np.clip((treeline_m + 120.0 - elev) / 280.0, 0.0, 1.0)
        slope_ok = np.clip((42.0 - slope_deg) / 14.0, 0.0, 1.0)
        is_water = np.clip((18.0 - elev) / 14.0, 0.0, 1.0) * np.clip((0.36 - luma) / 0.18, 0.0, 1.0)
        photo_forest = np.clip(green_dom * 0.65 + darkness * 0.55, 0.0, 1.0) * elev_ok * slope_ok * (1.0 - is_water)
        # White: no photo, as beyond the French border. Judge by height and steepness alone there
        no_photo = photo_rgb.min(axis=2) >= 250
        by_height = np.clip((treeline_m - elev) / 260.0, 0.0, 1.0) * np.clip((elev - 220.0) / 200.0, 0.35, 1.0)
        photo_forest = np.where(no_photo, by_height * slope_ok * 0.8, photo_forest)
        canopy_mottle = np.clip((luma - ndimage.gaussian_filter(luma, sigma=5.0)) * 2.2, -0.26, 0.26)
        wood_shd = np.array([0.16, 0.24, 0.36], dtype=np.float32)
        wood_lit = np.array([0.38, 0.46, 0.58], dtype=np.float32)
        wood_col = (
            wood_shd[None, None, :]
            + (wood_lit - wood_shd)[None, None, :] * (0.30 + 0.70 * light_mix)[:, :, None]
        )
        wood_col *= ao[:, :, None] * (1.0 + canopy_mottle[:, :, None])
        fw = np.clip(photo_forest * 0.92, 0.0, 0.95)
        rgb = rgb * (1.0 + canopy_mottle[:, :, None] * 0.18 * (1.0 - fw[:, :, None]))
        rgb = rgb * (1.0 - fw[:, :, None]) + wood_col * fw[:, :, None]
        sea_col = np.array([0.22, 0.31, 0.44], dtype=np.float32) * (0.65 + 0.35 * sky_hemi)[:, :, None]
        rgb = rgb * (1.0 - is_water[:, :, None] * 0.85) + sea_col * (is_water[:, :, None] * 0.85)
    elif is_far:
        far_forest = (
            np.clip((treeline_m - elev) / 260.0, 0.0, 1.0)
            * np.clip((35.0 - slope_deg) / 12.0, 0.0, 1.0)
        )
        valley_open = np.clip((elev - 220.0) / 200.0, 0.35, 1.0)
        fw = far_forest * valley_open * 0.86
        wood_shd = np.array([0.18, 0.27, 0.39], dtype=np.float32)
        wood_lit = np.array([0.34, 0.43, 0.56], dtype=np.float32)
        wood_col = (
            wood_shd[None, None, :]
            + (wood_lit - wood_shd)[None, None, :] * (0.35 + 0.65 * light_mix)[:, :, None]
        )
        rgb = rgb * (1.0 - fw[:, :, None]) + wood_col * fw[:, :, None]

    if water_mask is not None:
        wb = ndimage.gaussian_filter(water_mask.astype(np.float32), sigma=1.2)
        wt = np.clip(wb, 0.0, 1.0) * 0.55
        pond_col = np.array([0.46, 0.56, 0.69], dtype=np.float32)
        rgb = rgb * (1.0 - wt[:, :, None]) + pond_col[None, None, :] * wt[:, :, None]

    if piste_dist_m is not None:
        piste_bright = np.clip(1.0 - piste_dist_m / 20.0, 0.0, 1.0)
        rgb = np.clip(rgb + piste_bright[:, :, None] * 0.05, 0.0, 1.0)

    if not is_far and road_minor_dist_m is not None:
        minor_t = np.clip((3.8 - road_minor_dist_m) / 1.6, 0.0, 1.0)
        minor_col = np.array([0.34, 0.37, 0.43], dtype=np.float32) * (0.55 + 0.45 * light_mix)[:, :, None]
        rgb = rgb * (1.0 - 0.78 * minor_t[:, :, None]) + minor_col * (0.78 * minor_t[:, :, None])

    if not is_far and road_major_dist_m is not None:
        bank_t = (
            np.clip((road_major_dist_m - 4.8) / 1.2, 0.0, 1.0)
            * np.clip((9.0 - road_major_dist_m) / 2.2, 0.0, 1.0)
        )
        rgb = np.clip(rgb + bank_t[:, :, None] * 0.06, 0.0, 1.0)
        major_t = np.clip((5.5 - road_major_dist_m) / 2.0, 0.0, 1.0)
        asphalt_col = np.array([0.22, 0.25, 0.30], dtype=np.float32) * (0.55 + 0.45 * light_mix)[:, :, None]
        rgb = rgb * (1.0 - 0.90 * major_t[:, :, None]) + asphalt_col * (0.90 * major_t[:, :, None])

    return np.clip(rgb * 255.0, 0, 255).astype(np.uint8)


def _rasterize_aa_road_mask(
    lines_xz: list[np.ndarray],
    size: int,
    min_val: float,
    max_val: float,
    width_m: float,
    blur_sigma: float = 0.75,
) -> np.ndarray:
    """Rasterize road polylines at 4K with 16x sub-pixel LINE_AA to eliminate diagonal stair-stepping."""
    mask = np.zeros((size, size), dtype=np.uint8)
    if not lines_xz:
        return np.zeros((size, size), dtype=np.float32)
    span = max_val - min_val
    m_per_px = span / (size - 1)
    scale = (size - 1) / span
    thickness_px = max(2, int(round(width_m / m_per_px)))
    shift = 4
    mult = float(1 << shift)
    for line in lines_xz:
        pts = np.stack([(line[:, 0] - min_val) * scale * mult, (line[:, 1] - min_val) * scale * mult], axis=1)
        pts_i = np.round(pts).astype(np.int32)
        if len(pts_i) >= 2:
            cv2.polylines(mask, [pts_i], isClosed=False, color=255, thickness=thickness_px, lineType=cv2.LINE_AA, shift=shift)
    mask_f = mask.astype(np.float32) * (1.0 / 255.0)
    if blur_sigma > 0.0:
        mask_f = cv2.GaussianBlur(mask_f, (0, 0), blur_sigma)
    return np.clip(mask_f, 0.0, 1.0)


def bake_aa_roads_4k(
    near_rgb_4k: np.ndarray,
    road_major_lines_xz: list[np.ndarray],
    road_minor_lines_xz: list[np.ndarray],
    near_radius: float,
) -> np.ndarray:
    """Composite anti-aliased plowed roads directly onto 4096x4096 near terrain texture."""
    if not road_major_lines_xz and not road_minor_lines_xz:
        return near_rgb_4k
    size = near_rgb_4k.shape[0]
    rgb = near_rgb_4k.astype(np.float32) * (1.0 / 255.0)
    # Estimate local lighting brightness from underlying snow luminance so roads follow terrain shading
    base_luma = np.clip(0.299 * rgb[:, :, 0] + 0.587 * rgb[:, :, 1] + 0.114 * rgb[:, :, 2], 0.45, 1.05)

    if road_minor_lines_xz:
        minor_a = _rasterize_aa_road_mask(
            road_minor_lines_xz, size, -near_radius, near_radius, width_m=5.5, blur_sigma=0.8
        )
        minor_col = np.array([0.36, 0.39, 0.45], dtype=np.float32)[None, None, :] * base_luma[:, :, None]
        w = (0.76 * minor_a)[:, :, None]
        rgb = rgb * (1.0 - w) + minor_col * w

    if road_major_lines_xz:
        bank_outer = _rasterize_aa_road_mask(
            road_major_lines_xz, size, -near_radius, near_radius, width_m=15.0, blur_sigma=1.1
        )
        major_a = _rasterize_aa_road_mask(
            road_major_lines_xz, size, -near_radius, near_radius, width_m=9.0, blur_sigma=0.75
        )
        bank_t = np.clip(bank_outer - major_a, 0.0, 1.0)
        rgb = np.clip(rgb + bank_t[:, :, None] * 0.05, 0.0, 1.0)
        asphalt_col = np.array([0.23, 0.26, 0.31], dtype=np.float32)[None, None, :] * base_luma[:, :, None]
        w = (0.88 * major_a)[:, :, None]
        rgb = rgb * (1.0 - w) + asphalt_col * w

    return np.clip(rgb * 255.0, 0.0, 255.0).astype(np.uint8)


def write_uint16_dm(path: Path, elev: np.ndarray) -> None:
    dm = np.clip(np.round(elev * 10.0), 0, 65535).astype("<u2")
    _safe_write_bytes(path, dm.tobytes())


def generate_trace_tile(
    e: int,
    t: int,
    near_radius: float,
    piste_lines_xz: list[np.ndarray],
    seed_offset: int,
) -> np.ndarray:
    size = 1032
    cell_m = (2.0 * near_radius) / 8.0
    pad_m = cell_m * (4.0 / 1024.0)
    span_m = cell_m + 2.0 * pad_m
    x0 = e * cell_m - near_radius - pad_m
    z0 = t * cell_m - near_radius - pad_m
    x1 = x0 + span_m
    z1 = z0 + span_m

    rng = np.random.default_rng(seed_offset + e * 97 + t * 31)
    noise_lo = cv2.resize(
        rng.normal(0, 1, (129, 129)).astype(np.float32), (size, size), interpolation=cv2.INTER_CUBIC
    )
    noise_hi = cv2.resize(
        rng.normal(0, 1, (258, 258)).astype(np.float32), (size, size), interpolation=cv2.INTER_CUBIC
    )
    val = 128.0 + noise_lo * 5.0 + noise_hi * 3.5

    scale = (size - 1) / span_m
    track = np.zeros((size, size), dtype=np.float32)
    for line in piste_lines_xz:
        if (
            line[:, 0].max() < x0 - 30
            or line[:, 0].min() > x1 + 30
            or line[:, 1].max() < z0 - 30
            or line[:, 1].min() > z1 + 30
        ):
            continue
        pts = np.stack([(line[:, 0] - x0) * scale, (line[:, 1] - z0) * scale], axis=1)
        pts_i = np.round(pts).astype(np.int32)
        cv2.polylines(track, [pts_i], isClosed=False, color=1.0, thickness=16)

    if track.max() > 0:
        track_soft = ndimage.gaussian_filter(track, sigma=4.0)
        ys = np.arange(size, dtype=np.float32)[:, None]
        xs = np.arange(size, dtype=np.float32)[None, :]
        carve = np.sin((xs * 0.55 + ys * 0.25) + noise_lo * 2.2) * 10.0
        val += track_soft * carve

    return np.clip(np.round(val), 85, 170).astype(np.uint8)


def _safe_write_bytes(path: Path, data: bytes, retries: int = 6) -> None:
    """Write bytes with retry/backoff to survive transient Windows OneDrive file locks (Errno 22 / 13)."""
    path.parent.mkdir(parents=True, exist_ok=True)
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            with open(path, "wb") as fp:
                fp.write(data)
            return
        except OSError as exc:
            last_err = exc
            time.sleep(0.25 * (attempt + 1))
    assert last_err is not None
    raise last_err


def _safe_write_text(path: Path, text: str, retries: int = 6) -> None:
    _safe_write_bytes(path, text.encode("utf-8"), retries=retries)


def save_webp(path: Path, arr: np.ndarray, quality: int = 80, lossless: bool = False) -> None:
    buf = io.BytesIO()
    im = Image.fromarray(arr)
    im.save(buf, format="WEBP", quality=quality, lossless=lossless, method=4)
    _safe_write_bytes(path, buf.getvalue())


def parse_int_tag(val: str | None) -> int | None:
    if not val:
        return None
    try:
        return int(float(str(val).strip()))
    except ValueError:
        return None


def parse_duration_seconds(val: str | None) -> int | None:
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


def build_names_dict(tags: dict[str, Any]) -> dict[str, str]:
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


def line_length_m(pts_xz: np.ndarray) -> float:
    if len(pts_xz) < 2:
        return 0.0
    diffs = np.diff(pts_xz, axis=0)
    return float(np.hypot(diffs[:, 0], diffs[:, 1]).sum())


def _clip_segment_box(
    x0: float, z0: float, x1: float, z1: float, limit: float
) -> tuple[float, float, float, float] | None:
    """Liang-Barsky clip of segment (x0,z0)-(x1,z1) to [-limit, limit]^2."""
    dx = x1 - x0
    dz = z1 - z0
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x0 + limit), (dx, limit - x0), (-dz, z0 + limit), (dz, limit - z0)):
        if abs(p) < 1e-12:
            if q < 0.0:
                return None
        else:
            r = q / p
            if p < 0.0:
                if r > t1:
                    return None
                if r > t0:
                    t0 = r
            else:
                if r < t0:
                    return None
                if r < t1:
                    t1 = r
    return (x0 + t0 * dx, z0 + t0 * dz, x0 + t1 * dx, z0 + t1 * dz)


def clip_coords_to_near_box(
    coords: list[list[float]], proj: Projection, limit: float
) -> list[list[list[float]]]:
    """Clip a [lon, lat] polyline to [-limit, limit]^2 in local XZ space."""
    if len(coords) < 2:
        return []
    pts_xz = [proj.latlon_to_xz(lat, lon) for lon, lat in coords]
    segments: list[list[tuple[float, float]]] = []
    cur: list[tuple[float, float]] = []

    for i in range(len(pts_xz) - 1):
        x0, z0 = pts_xz[i]
        x1, z1 = pts_xz[i + 1]
        clipped = _clip_segment_box(x0, z0, x1, z1, limit)
        if clipped is None:
            if len(cur) >= 2:
                segments.append(cur)
            cur = []
            continue
        cx0, cz0, cx1, cz1 = clipped
        if math.hypot(cx1 - cx0, cz1 - cz0) < 0.05:
            continue
        if not cur:
            cur = [(cx0, cz0), (cx1, cz1)]
        elif math.hypot(cx0 - cur[-1][0], cz0 - cur[-1][1]) < 0.5:
            cur.append((cx1, cz1))
        else:
            if len(cur) >= 2:
                segments.append(cur)
            cur = [(cx0, cz0), (cx1, cz1)]

    if len(cur) >= 2:
        segments.append(cur)

    out: list[list[list[float]]] = []
    for seg in segments:
        ll_seg: list[list[float]] = []
        for x, z in seg:
            lat, lon = proj.xz_to_latlon(x, z)
            pt = [round(lon, 6), round(lat, 6)]
            if not ll_seg or ll_seg[-1] != pt:
                ll_seg.append(pt)
        if len(ll_seg) >= 2:
            out.append(ll_seg)
    return out


def _format_road_name(tags: dict[str, Any], hw: str, region_name: str, is_major: bool) -> str:
    ref = str(tags.get("ref") or "").strip()
    name = str(tags.get("name") or tags.get("name:ja") or "").strip()
    if region_name in FRENCH_REGIONS:
        return name or ref or ("道路" if is_major else "小路")
    if ref and ref.isdigit():
        if hw in ("trunk", "primary"):
            prefix = f"国道{ref}号"
        elif hw in ("secondary", "tertiary"):
            prefix = f"道道{ref}" if region_name == "北海道" else f"県道{ref}号"
        else:
            prefix = ref
        if name:
            return name if ref in name else f"{prefix} {name}"
        return prefix
    if name:
        return name
    if ref:
        return ref
    return "一般道路" if is_major else "林道・聯絡道"


def _update_manifest_sizes(pack_dir: Path) -> int:
    manifest_path = pack_dir / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    total_bytes = sum(p.stat().st_size for p in pack_dir.iterdir() if p.is_file())
    near_bytes = (pack_dir / "near.webp").stat().st_size if (pack_dir / "near.webp").exists() else 0
    overview_bytes = (pack_dir / "overview.webp").stat().st_size if (pack_dir / "overview.webp").exists() else 0
    manifest["sizes"] = {
        "phoneBytes": total_bytes - near_bytes,
        "desktopBytes": total_bytes - overview_bytes,
    }
    _safe_write_text(manifest_path, json.dumps(manifest, ensure_ascii=False, indent=2))
    return total_bytes


def _trim_buildings_to_budget(
    pack_dir: Path,
    buildings: list[dict[str, Any]],
    focus_pts_xz: np.ndarray,
    max_pack_bytes: int,
    target_pack_bytes: int,
    max_count: int,
) -> tuple[list[dict[str, Any]], int]:
    """Keep buildings closest to ski pistes/lifts until pack fits within budget and has at most max_count."""
    bpath = pack_dir / "buildings.json"
    total_bytes = _update_manifest_sizes(pack_dir)
    if (total_bytes <= max_pack_bytes and len(buildings) <= max_count) or not buildings:
        return buildings, total_bytes

    def _dist_to_resort(b: dict[str, Any]) -> float:
        ring = b["rings"][0]
        bx = sum(p[0] for p in ring) / len(ring)
        bz = sum(p[1] for p in ring) / len(ring)
        if len(focus_pts_xz) == 0:
            return math.hypot(bx, bz)
        dx = focus_pts_xz[:, 0] - bx
        dz = focus_pts_xz[:, 1] - bz
        return float(np.sqrt(dx * dx + dz * dz).min())

    # Prioritize hotel/transportation near resort, then closest footprints
    scored = sorted(
        buildings,
        key=lambda b: (
            _dist_to_resort(b) - (120.0 if b.get("type") in ("hotel", "transportation") else 0.0)
        ),
    )

    cur_b_bytes = bpath.stat().st_size if bpath.exists() else 0
    other_bytes = total_bytes - cur_b_bytes
    max_b_bytes = max(120_000, target_pack_bytes - other_bytes)
    if cur_b_bytes <= max_b_bytes and len(buildings) <= max_count:
        return buildings, total_bytes

    ratio = max(0.05, min(0.95, (max_b_bytes * 0.92) / max(1, cur_b_bytes)))
    keep_n = len(scored) if cur_b_bytes <= max_b_bytes else max(20, int(len(scored) * ratio))
    keep_n = min(keep_n, max_count)
    kept = scored[:keep_n]
    bpath.write_text(json.dumps(kept, ensure_ascii=False), encoding="utf-8")
    total_bytes = _update_manifest_sizes(pack_dir)

    # Iteratively trim further if JSON density varied
    while total_bytes > max_pack_bytes and len(kept) > 10:
        keep_n = max(0, int(len(kept) * 0.78))
        kept = kept[:keep_n]
        bpath.write_text(json.dumps(kept, ensure_ascii=False), encoding="utf-8")
        total_bytes = _update_manifest_sizes(pack_dir)

    print(
        f"  [slim] Trimmed buildings.json: {len(buildings)} -> {len(kept)} footprints "
        f"({bpath.stat().st_size/1024:.1f} KiB, pack={total_bytes/(1024*1024):.2f} MiB)",
        flush=True,
    )
    return kept, total_bytes


def _reencode_webp_to_budget(
    pack_dir: Path,
    max_pack_bytes: int,
    base_near_q: int = 74,
) -> tuple[int, int]:
    """Re-encode WebP terrain textures at progressively lower quality until <= max_pack_bytes."""
    total_bytes = _update_manifest_sizes(pack_dir)
    if total_bytes <= max_pack_bytes:
        return total_bytes, 0

    drop = 0
    while total_bytes > max_pack_bytes and base_near_q - drop >= 52:
        drop += 8
        q_near = max(44, base_near_q - drop)
        q_ov = max(42, 70 - drop)
        q_far = max(40, 66 - drop)
        q_tile = max(44, 68 - drop)
        q_trace = max(40, 64 - drop)
        print(f"  [slim] Re-encoding WebP textures (drop=-{drop}, near={q_near}, tile={q_tile})...", flush=True)
        for p in pack_dir.glob("*.webp"):
            name = p.name
            if name in ("snow.webp", "birch.webp"):
                continue
            if name == "near.webp":
                q = q_near
            elif name == "overview.webp":
                q = q_ov
            elif name == "far.webp":
                q = q_far
            elif name.startswith("trace"):
                q = q_trace
            elif name.startswith("mid") or name.startswith("hd"):
                q = q_tile
            else:
                continue
            with Image.open(p) as im:
                im.load()
                im.save(p, format="WEBP", quality=q, method=4)
        total_bytes = _update_manifest_sizes(pack_dir)
        print(f"    -> pack size now {total_bytes / (1024*1024):.2f} MiB", flush=True)
    return total_bytes, drop


DEFAULT_MAX_PACK_BYTES = 10 * 1024 * 1024
TARGET_PACK_BYTES = int(9.75 * 1024 * 1024)
# About what Paradiski has, the most that has run on a phone
MAX_BUILDINGS = 18_000


def build_resort(
    cfg: dict[str, Any],
    force_overpass: bool = False,
    skip_catalog: bool = False,
    max_pack_bytes: int = DEFAULT_MAX_PACK_BYTES,
    override_near_radius: float | None = None,
    use_real_veg: bool = False,
    skip_thumbs: bool = False,
    _shrink_pass: int = 0,
    _orig_near_radius: float | None = None,
) -> dict[str, Any]:
    pack_id: str = cfg["id"]
    name_zh: str = cfg["name"]
    ja_name: str = cfg.get("jaName", name_zh)
    en_name: str = cfg.get("enName", pack_id)
    region_name: str = cfg["regionName"]
    country: str = cfg.get("country", "JP")
    grid_n: int = int(cfg.get("gridSize", 513))
    max_pack_bytes = int(cfg["maxPackMiB"] * 1024 * 1024) if "maxPackMiB" in cfg else max_pack_bytes
    subtitle: str = cfg.get("subtitle", f"{en_name} · 日本・{region_name}")
    orig_near_radius: float = float(_orig_near_radius if _orig_near_radius is not None else cfg.get("nearRadius", 4096.0))
    near_radius: float = float(override_near_radius if override_near_radius is not None else cfg.get("nearRadius", 4096.0))
    far_radius: float = float(cfg.get("farRadius", 32000.0))
    default_treeline = 1350.0 if region_name == "北海道" else 1800.0
    treeline_m: float = float(cfg.get("treelineM", default_treeline))
    backcountry_mode: bool = bool(cfg.get("backcountryMode", False))
    pure_backcountry: bool = bool(cfg.get("pureBackcountry", False))
    include_lifts: bool = bool(cfg.get("includeLifts", not pure_backcountry))

    origin_lat = float(cfg["origin"]["lat"])
    origin_lon = float(cfg["origin"]["lon"])
    proj = Projection(origin_lat, origin_lon)

    pack_dir = PUBLIC / "packs" / pack_id
    piste_out = PUBLIC / "pistes" / f"{pack_id}.json"
    route_thumbs_dir = THUMBS_DIR / "routes" / pack_id
    pack_dir.mkdir(parents=True, exist_ok=True)
    route_thumbs_dir.mkdir(parents=True, exist_ok=True)

    print(f"\n============================================================", flush=True)
    print(f"Building pack: {pack_id} ({name_zh} / {ja_name})", flush=True)
    print(f"Origin: ({origin_lat:.5f}, {origin_lon:.5f}) | nearR={near_radius:.0f}m | farR={far_radius:.0f}m", flush=True)
    print(f"============================================================", flush=True)

    near_lat_min, _ = proj.xz_to_latlon(0, near_radius + 120)
    near_lat_max, _ = proj.xz_to_latlon(0, -near_radius - 120)
    _, near_lon_min = proj.xz_to_latlon(-near_radius - 120, 0)
    _, near_lon_max = proj.xz_to_latlon(near_radius + 120, 0)

    far_lat_min, _ = proj.xz_to_latlon(0, far_radius + 500)
    far_lat_max, _ = proj.xz_to_latlon(0, -far_radius - 500)
    _, far_lon_min = proj.xz_to_latlon(-far_radius - 500, 0)
    _, far_lon_max = proj.xz_to_latlon(far_radius + 500, 0)

    bbox_near = f"{near_lat_min:.5f},{near_lon_min:.5f},{near_lat_max:.5f},{near_lon_max:.5f}"
    bbox_far = f"{far_lat_min:.5f},{far_lon_min:.5f},{far_lat_max:.5f},{far_lon_max:.5f}"

    print("=== 1. Fetching OpenStreetMap Overpass Data ===", flush=True)
    extra_bc_queries = (
        f"""
      way["highway"="path"]({bbox_near});
      way["highway"~"trunk|primary|secondary|tertiary|unclassified|residential|service|track"]({bbox_near});
      node["amenity"="shelter"]({bbox_near});
      way["amenity"="shelter"]({bbox_near});"""
        if backcountry_mode
        else ""
    )
    q_core = f"""
    [out:json][timeout:60];
    (
      way["landuse"="winter_sports"]({bbox_near});
      relation["landuse"="winter_sports"]({bbox_near});
      way["piste:type"]({bbox_near});
      way["aerialway"~"chair_lift|gondola|cable_car|mixed_lift|drag_lift|t[-_]bar|j[-_]bar|platter|rope_tow|magic_carpet"]({bbox_near});
      way["building"]({bbox_near});
      node["tourism"~"hotel|hostel|guest_house|chalet|alpine_hut|wilderness_hut|apartment"]({bbox_near});
      way["tourism"~"hotel|hostel|guest_house|chalet|alpine_hut|wilderness_hut|apartment"]({bbox_near});
      node["amenity"="parking"]({bbox_near});
      way["amenity"="parking"]({bbox_near});
      way["natural"="water"]({bbox_near});{extra_bc_queries}
    );
    out body geom;
    """
    ov_core = fetch_overpass(pack_id, "core", q_core, force=force_overpass)

    # Always fetch roads & hiking trails for ALL resorts (reuse core if backcountry already fetched them)
    has_hw_in_core = any(el.get("tags", {}).get("highway") for el in ov_core.get("elements", []))
    if backcountry_mode and has_hw_in_core:
        all_core_elements = list(ov_core.get("elements", []))
    else:
        q_rt = f"""
        [out:json][timeout:60];
        (
          way["highway"="path"]({bbox_near});
          way["highway"~"trunk|primary|secondary|tertiary|unclassified|residential|service|track"]({bbox_near});
        );
        out body geom;
        """
        ov_rt = fetch_overpass(pack_id, "roads_trails", q_rt, force=force_overpass)
        seen_el_keys: set[tuple[str, int]] = set()
        all_core_elements = []
        for el in ov_core.get("elements", []) + ov_rt.get("elements", []):
            key = (el["type"], el["id"])
            if key in seen_el_keys:
                continue
            seen_el_keys.add(key)
            all_core_elements.append(el)

    q_peaks = f"""
    [out:json][timeout:45];
    (
      node["natural"~"peak|volcano"]({bbox_far});
    );
    out body;
    """
    ov_peaks = fetch_overpass(pack_id, "peaks", q_peaks, force=force_overpass)

    print("=== 2. Building GSI DEM & Photo Mosaics ===", flush=True)
    dem14, tx14, ty14 = build_gsi_mosaic("dem_png", 14, near_lat_min, near_lat_max, near_lon_min, near_lon_max, "png", is_dem=True, country=country)
    dem5a, tx15, ty15 = build_gsi_mosaic("dem5a_png", 15, near_lat_min, near_lat_max, near_lon_min, near_lon_max, "png", is_dem=True, country=country)
    photo14, ptx14, pty14 = build_gsi_mosaic("seamlessphoto", 14, near_lat_min, near_lat_max, near_lon_min, near_lon_max, "jpg", is_dem=False, country=country)
    dem12, tx12, ty12 = build_gsi_mosaic("dem_png", 12, far_lat_min, far_lat_max, far_lon_min, far_lon_max, "png", is_dem=True, country=country)

    print("=== 3. Resampling Heightmaps (near.bin, far.bin) ===", flush=True)
    dem12 = fill_nans(dem12)
    dem14 = fill_nans(dem14)

    xs_n = np.linspace(-near_radius, near_radius, grid_n, dtype=np.float32)
    zs_n = np.linspace(-near_radius, near_radius, grid_n, dtype=np.float32)
    X_n, Z_n = np.meshgrid(xs_n, zs_n)
    near_14 = sample_mosaic(proj, dem14, tx14, ty14, 14, X_n, Z_n)
    near_5a = sample_mosaic(proj, dem5a, tx15, ty15, 15, X_n, Z_n)
    near_h = fill_nans(near_5a, fallback=near_14)
    print(f"  near.bin elevation: {near_h.min():.1f} .. {near_h.max():.1f} m (5A coverage: {(~np.isnan(near_5a)).mean()*100:.1f}%)", flush=True)
    write_uint16_dm(pack_dir / "near.bin", near_h)

    xs_f = np.linspace(-far_radius, far_radius, 513, dtype=np.float32)
    zs_f = np.linspace(-far_radius, far_radius, 513, dtype=np.float32)
    X_f, Z_f = np.meshgrid(xs_f, zs_f)
    far_h = fill_nans(sample_mosaic(proj, dem12, tx12, ty12, 12, X_f, Z_f))
    print(f"  far.bin elevation: {far_h.min():.1f} .. {far_h.max():.1f} m", flush=True)
    write_uint16_dm(pack_dir / "far.bin", far_h)

    def sample_near_h(x: float, z: float) -> float:
        fx = np.clip((x + near_radius) / (2.0 * near_radius) * (grid_n - 1), 0.0, grid_n - 1.001)
        fz = np.clip((z + near_radius) / (2.0 * near_radius) * (grid_n - 1), 0.0, grid_n - 1.001)
        c0, r0 = int(fx), int(fz)
        tx, tz = fx - c0, fz - r0
        h00, h10 = near_h[r0, c0], near_h[r0, c0 + 1]
        h01, h11 = near_h[r0 + 1, c0], near_h[r0 + 1, c0 + 1]
        return float((h00 + (h10 - h00) * tx) * (1.0 - tz) + (h01 + (h11 - h01) * tx) * tz)

    print("=== 4. Extracting Resort Areas, Pistes & Lifts ===", flush=True)
    target_area_ids = set(cfg.get("areaIds", []))
    exclude_area_ids = set(cfg.get("excludeAreaIds", []))

    target_area_polys_xz: list[list[tuple[float, float]]] = []
    exclude_area_polys_xz: list[list[tuple[float, float]]] = []
    area_features: list[dict[str, Any]] = []

    for el in ov_core["elements"]:
        tags = el.get("tags", {})
        if tags.get("landuse") != "winter_sports":
            continue
        if pure_backcountry:
            continue
        eid = el["id"]
        rings_ll = extract_area_rings_lonlat(el)
        if not rings_ll:
            continue
        if eid in exclude_area_ids:
            for ring in rings_ll:
                exclude_area_polys_xz.append([proj.latlon_to_xz(lat, lon) for lon, lat in ring])
            continue
        if target_area_ids and eid not in target_area_ids:
            # Automatically treat unrequested neighboring winter_sports polygons as excluded
            for ring in rings_ll:
                exclude_area_polys_xz.append([proj.latlon_to_xz(lat, lon) for lon, lat in ring])
            continue
        for ring in rings_ll:
            target_area_polys_xz.append([proj.latlon_to_xz(lat, lon) for lon, lat in ring])
            area_features.append({
                "type": "Feature",
                "id": f"{el['type']}/{eid}",
                "geometry": {"type": "Polygon", "coordinates": [ring]},
                "properties": {
                    "name": tags.get("name") or ja_name,
                    "names": build_names_dict(tags) or {"ja": ja_name, "en": en_name},
                    "sharedWith": [],
                },
            })

    def belongs_to_resort(pts_xz: list[tuple[float, float]], is_lift: bool = False) -> bool:
        if not pts_xz:
            return False
        # Must stay inside near_radius
        if any(abs(x) > near_radius - 40 or abs(z) > near_radius - 40 for x, z in pts_xz):
            return False
        cx = sum(x for x, _ in pts_xz) / len(pts_xz)
        cz = sum(z for _, z in pts_xz) / len(pts_xz)
        if target_area_polys_xz:
            if pt_in_or_near_polys(cx, cz, target_area_polys_xz, margin_m=100.0):
                return True
            inside_cnt = sum(1 for x, z in pts_xz if pt_in_or_near_polys(x, z, target_area_polys_xz, margin_m=60.0))
            if inside_cnt >= max(1, len(pts_xz) // 2):
                return True
            if is_lift:
                if pt_in_or_near_polys(pts_xz[0][0], pts_xz[0][1], target_area_polys_xz, margin_m=150.0) or pt_in_or_near_polys(pts_xz[-1][0], pts_xz[-1][1], target_area_polys_xz, margin_m=150.0):
                    return True
            return False
        if exclude_area_polys_xz and pt_in_or_near_polys(cx, cz, exclude_area_polys_xz, margin_m=10.0):
            return False
        return True

    # Lifts and runs of the resort that lie outside its mapped area, such as on a glacier above it
    extra_way_ids = set(cfg.get("extraWayIds", []))
    piste_features: list[dict[str, Any]] = []
    lift_features: list[dict[str, Any]] = funicular_features(cfg, all_core_elements, lambda lat, lon: sample_near_h(*proj.latlon_to_xz(lat, lon)))
    road_lines_major_xz: list[np.ndarray] = []
    road_lines_minor_xz: list[np.ndarray] = []
    major_hw_types = {"trunk", "primary", "secondary", "tertiary", "unclassified"}
    minor_hw_types = {"residential", "service", "track"}

    road_count = 0
    trail_count = 0
    for el in all_core_elements:
        if el["type"] != "way" or "geometry" not in el:
            continue
        tags = el.get("tags", {})
        coords = [[round(p["lon"], 6), round(p["lat"], 6)] for p in el["geometry"]]
        if len(coords) < 2:
            continue
        pts_xz = [proj.latlon_to_xz(lat, lon) for lon, lat in coords]
        hw = tags.get("highway")

        # Hiking/touring trails and car roads (clipped to near box) for ALL resorts
        if hw == "path" and not tags.get("piste:type") and not tags.get("aerialway"):
            clipped_segs = clip_coords_to_near_box(coords, proj, near_radius - 40.0)
            for seg_idx, seg_ll in enumerate(clipped_segs):
                seg_xz = np.array([proj.latlon_to_xz(lat, lon) for lon, lat in seg_ll], dtype=np.float32)
                if line_length_m(seg_xz) < (300.0 if country == "FR" else 120.0):
                    continue
                fid = f"way/{el['id']}" if len(clipped_segs) == 1 else f"way/{el['id']}-{seg_idx}"
                piste_features.append({
                    "type": "Feature",
                    "id": fid,
                    "geometry": {"type": "LineString", "coordinates": seg_ll},
                    "properties": {
                        "name": tags.get("name") or "登山步道",
                        "names": build_names_dict(tags) or {
                            "ja": "登山道",
                            "en": "Trail",
                            "zh-Hant": "登山步道",
                        },
                        "difficulty": "freeride",
                        "pisteType": "skitour",
                    },
                })
                trail_count += 1
            continue

        if hw in (major_hw_types | minor_hw_types) and not tags.get("piste:type") and not tags.get("aerialway"):
            is_major = hw in major_hw_types
            clipped_segs = clip_coords_to_near_box(coords, proj, near_radius - 40.0)
            for seg_idx, seg_ll in enumerate(clipped_segs):
                seg_xz = np.array([proj.latlon_to_xz(lat, lon) for lon, lat in seg_ll], dtype=np.float32)
                if is_major:
                    road_lines_major_xz.append(seg_xz)
                else:
                    road_lines_minor_xz.append(seg_xz)
                seg_len = line_length_m(seg_xz)
                has_name = bool(tags.get("name") or tags.get("ref"))
                # French valleys are densely mapped: keep only roads long enough to read on the map
                min_len = 300.0 if country == "FR" else 80.0
                if is_major or (hw == "track" and country != "FR") or seg_len >= min_len or has_name:
                    road_name = _format_road_name(tags, hw, region_name, is_major)
                    road_names = build_names_dict(tags)
                    if not road_names:
                        road_names = {
                            "ja": road_name,
                            "en": tags.get("name:en") or "Road",
                            "zh-Hant": road_name,
                        }
                    else:
                        road_names.setdefault("zh-Hant", road_name)
                    fid = f"way/{el['id']}" if len(clipped_segs) == 1 else f"way/{el['id']}-{seg_idx}"
                    piste_features.append({
                        "type": "Feature",
                        "id": fid,
                        "geometry": {"type": "LineString", "coordinates": seg_ll},
                        "properties": {
                            "name": road_name,
                            "names": road_names,
                            "difficulty": "road",
                            "pisteType": "road",
                        },
                        **({"major": True} if is_major and country == "FR" else {}),
                    })
                    road_count += 1
            continue

        if el["id"] not in extra_way_ids and not belongs_to_resort(pts_xz, is_lift=tags.get("aerialway") in VALID_LIFTS):
            continue

        # Lifts
        aw = tags.get("aerialway")
        if aw in VALID_LIFTS:
            if pure_backcountry and not include_lifts:
                continue
            # Ensure bottom -> top orientation using DEM elevation
            h_start = sample_near_h(*pts_xz[0])
            h_end = sample_near_h(*pts_xz[-1])
            if h_start > h_end + 1.0:
                coords.reverse()
            bubble_tag = tags.get("aerialway:bubble")
            bubble = True if bubble_tag == "yes" else (False if bubble_tag == "no" else None)
            lift_features.append({
                "type": "Feature",
                "id": f"way/{el['id']}",
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {
                    "name": tags.get("name"),
                    "names": build_names_dict(tags),
                    "liftType": aw,
                    "occupancy": parse_int_tag(tags.get("aerialway:occupancy")),
                    "durationSeconds": parse_duration_seconds(tags.get("aerialway:duration")),
                    "bubble": bubble,
                    **({"twoWay": True} if country == "FR" and (
                        aw in ("cable_car", "gondola") or (aw == "chair_lift" and tags.get("oneway") == "no")
                    ) else {}),
                },
            })
            continue

        # Pistes
        ptype = tags.get("piste:type")
        if country == "FR" and (ptype == "sled" or tags.get("area") == "yes"):
            continue  # sledge runs are not ski runs; areas duplicate the centre lines
        if ptype in VALID_PISTE_TYPES:
            if pure_backcountry:
                continue
            # Ensure downhill orientation (top -> bottom) for downhill pistes
            if ptype == "downhill":
                h_start = sample_near_h(*pts_xz[0])
                h_end = sample_near_h(*pts_xz[-1])
                if h_start < h_end - 2.0:
                    coords.reverse()
            piste_features.append({
                "type": "Feature",
                "id": f"way/{el['id']}",
                "geometry": {"type": "LineString", "coordinates": coords},
                "properties": {
                    "name": tags.get("name") or tags.get("piste:name"),
                    "names": build_names_dict(tags),
                    "difficulty": (
                        "blue"
                        if country == "FR" and tags.get("piste:difficulty") == "easy"
                        else tags.get("piste:difficulty")
                    ),
                    "pisteType": ptype,
                },
            })
            continue

    if country == "FR":
        # A box this wide holds whole valley towns; their lanes and paths would be most of the file
        piste_features = near_the_runs(piste_features, lift_features, proj, VALLEY_CUT_M)
        for f in piste_features:
            f.pop("major", None)
        road_count = sum(f["properties"]["pisteType"] == "road" for f in piste_features)
        trail_count = sum(f["properties"]["pisteType"] == "skitour" for f in piste_features)

    print(
        f"  Filtered: {len(area_features)} areas, {len(piste_features)} pistes "
        f"(roads={road_count}, trails={trail_count}), {len(lift_features)} lifts",
        flush=True,
    )

    # Fallback area polygon if none in OSM
    if not area_features and backcountry_mode:
        tb = cfg.get("thumbBounds")
        if tb:
            bx0, bx1 = float(tb["xMin"]), float(tb["xMax"])
            bz0, bz1 = float(tb["zMin"]), float(tb["zMax"])
        else:
            bx0, bx1, bz0, bz1 = -3200.0, 3200.0, -3200.0, 3200.0
        corners_xz = [(bx0, bz0), (bx1, bz0), (bx1, bz1), (bx0, bz1), (bx0, bz0)]
        box = [[round(lon, 6), round(lat, 6)] for x, z in corners_xz for lat, lon in [proj.xz_to_latlon(x, z)]]
        area_features.append({
            "type": "Feature",
            "id": f"synthetic/{pack_id}",
            "geometry": {"type": "Polygon", "coordinates": [box]},
            "properties": {
                "name": ja_name,
                "names": {"ja": ja_name, "en": en_name, "zh-Hant": name_zh},
                "sharedWith": [],
            },
        })
    elif not area_features and (piste_features or lift_features):
        all_ll = [pt for f in piste_features + lift_features for pt in f["geometry"]["coordinates"]]
        lons = [p[0] for p in all_ll]
        lats = [p[1] for p in all_ll]
        pad_lon = 0.002
        pad_lat = 0.002
        box = [
            [min(lons) - pad_lon, min(lats) - pad_lat],
            [max(lons) + pad_lon, min(lats) - pad_lat],
            [max(lons) + pad_lon, max(lats) + pad_lat],
            [min(lons) - pad_lon, max(lats) + pad_lat],
            [min(lons) - pad_lon, min(lats) - pad_lat],
        ]
        area_features.append({
            "type": "Feature",
            "id": f"synthetic/{pack_id}",
            "geometry": {"type": "Polygon", "coordinates": [box]},
            "properties": {
                "name": ja_name,
                "names": {"ja": ja_name, "en": en_name, "zh-Hant": name_zh},
                "sharedWith": [],
            },
        })

    now_iso = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    piste_map = {
        "attribution": {
            "label": "© OpenStreetMap 貢獻者",
            "url": "https://www.openstreetmap.org/copyright",
            "license": "ODbL-1.0",
        },
        "fetchedAt": now_iso,
        "areas": {"type": "FeatureCollection", "features": area_features},
        "pistes": {"type": "FeatureCollection", "features": piste_features},
        "lifts": {"type": "FeatureCollection", "features": lift_features},
    }
    piste_out.parent.mkdir(parents=True, exist_ok=True)
    _safe_write_text(piste_out, json.dumps(piste_map, ensure_ascii=False))

    piste_lines_xz = [
        np.array([proj.latlon_to_xz(lat, lon) for lon, lat in f["geometry"]["coordinates"]], dtype=np.float32)
        for f in piste_features
    ]
    lift_lines_xz = [
        np.array([proj.latlon_to_xz(lat, lon) for lon, lat in f["geometry"]["coordinates"]], dtype=np.float32)
        for f in lift_features
    ]

    water_polys_xz: list[np.ndarray] = []
    for el in ov_core["elements"]:
        if el["type"] == "way" and el.get("tags", {}).get("natural") == "water" and "geometry" in el:
            pts = np.array([proj.latlon_to_xz(p["lat"], p["lon"]) for p in el["geometry"]], dtype=np.float32)
            if len(pts) >= 3 and np.abs(pts[:, 0]).min() < near_radius and np.abs(pts[:, 1]).min() < near_radius:
                water_polys_xz.append(pts)

    print("=== 5. Building Buildings, Landmarks, and POIs ===", flush=True)
    buildings: list[dict[str, Any]] = []
    for el in ov_core["elements"]:
        t = el.get("tags", {})
        if el["type"] == "way" and "building" in t and "geometry" in el:
            pts = [proj.latlon_to_xz(p["lat"], p["lon"]) for p in el["geometry"]]
            if len(pts) >= 4 and abs(pts[0][0] - pts[-1][0]) < 0.05 and abs(pts[0][1] - pts[-1][1]) < 0.05:
                pts = pts[:-1]
            if len(pts) < 3:
                continue
            if any(abs(x) > near_radius - 20 or abs(z) > near_radius - 20 for x, z in pts):
                continue
            levels = 2
            try:
                levels = int(float(t.get("building:levels", "2")))
            except ValueError:
                levels = 2
            levels = max(1, min(12, levels))
            btype = t.get("building", "yes")
            h_raw = str(t.get("height", "")).replace("m", "").strip()
            try:
                h = float(h_raw) if h_raw else levels * 3.6
            except ValueError:
                h = levels * 3.6
            if btype in ("hotel", "transportation"):
                h = max(h, 8.5)
            buildings.append({
                "source": "osm",
                "rings": [[[round(x, 1), round(z, 1)] for x, z in pts]],
                "height": round(h, 1),
                "floors": levels,
                "estimated": "height" not in t,
                "roof": t.get("roof:shape"),
                "type": btype,
            })
    _safe_write_text(pack_dir / "buildings.json", json.dumps(buildings, ensure_ascii=False))
    print(f"  buildings.json: {len(buildings)} footprints", flush=True)

    # Landmarks (peaks & volcanoes)
    major_peaks = set(cfg.get("majorPeaks", []))
    landmarks: list[dict[str, Any]] = []
    seen_lm: set[str] = set()
    for el in ov_peaks["elements"]:
        t = el.get("tags", {})
        ja = (t.get("name:fr") if country == "FR" else None) or t.get("name") or t.get("name:ja")
        if not ja or ja in seen_lm:
            continue
        x, z = proj.latlon_to_xz(el["lat"], el["lon"])
        if abs(x) > far_radius - 1000 or abs(z) > far_radius - 1000:
            continue
        ele = None
        if t.get("ele"):
            try:
                ele = float(str(t["ele"]).replace("m", "").replace(",", "").strip())
            except ValueError:
                ele = None
        if ele is None:
            continue
        is_major = ja in major_peaks
        tier = 1 if (is_major and ele >= 1700) else (2 if is_major else 3)
        if tier == 3 and (ele < 1100 or math.hypot(x, z) > 26000):
            continue
        seen_lm.add(ja)
        zh = t.get("name:zh-Hant") or t.get("name:zh") or (ja if is_major else None)
        landmarks.append({
            "source": "osm",
            "kind": "peak",
            "tier": tier,
            "x": round(x, 1),
            "z": round(z, 1),
            "elevation": round(ele, 1),
            "ja": ja,
            "en": t.get("name:en"),
            "zh": zh,
        })
    landmarks.sort(key=lambda lm: (lm["tier"], -lm["elevation"]))
    landmarks = landmarks[:24]
    _safe_write_text(pack_dir / "landmarks.json", json.dumps(landmarks, ensure_ascii=False))
    print(f"  landmarks.json: {len(landmarks)} peaks (top: {[l['ja'] for l in landmarks[:6]]})", flush=True)

    # Optional peak.bin over highest prominent landmark outside near_radius
    peak_detail: dict[str, Any] | None = None
    far_peaks = [lm for lm in landmarks if max(abs(lm["x"]), abs(lm["z"])) > near_radius + 1500]
    if far_peaks:
        top_pk = far_peaks[0]
        peak_size = 8000.0
        # Snap to 250 m far-mesh grid cells
        px0 = round((top_pk["x"] - peak_size / 2.0) / 250.0) * 250.0
        pz0 = round((top_pk["z"] - peak_size / 2.0) / 250.0) * 250.0
        px0 = max(-far_radius, min(far_radius - peak_size, px0))
        pz0 = max(-far_radius, min(far_radius - peak_size, pz0))
        xs_p = np.linspace(px0, px0 + peak_size, 257, dtype=np.float32)
        zs_p = np.linspace(pz0, pz0 + peak_size, 257, dtype=np.float32)
        X_p, Z_p = np.meshgrid(xs_p, zs_p)
        peak_h = fill_nans(sample_mosaic(proj, dem12, tx12, ty12, 12, X_p, Z_p))
        write_uint16_dm(pack_dir / "peak.bin", peak_h)
        peak_detail = {
            "url": "peak.bin",
            "x": int(px0),
            "z": int(pz0),
            "size": int(peak_size),
            "width": 257,
        }
        print(f"  peak.bin over {top_pk['ja']}: x={int(px0)}, z={int(pz0)}, elev={peak_h.min():.0f}..{peak_h.max():.0f} m", flush=True)

    # POIs
    pois: list[dict[str, Any]] = []
    seen_poi: set[str] = set()
    for el in ov_core["elements"]:
        t = el.get("tags", {})
        tourism = t.get("tourism")
        amenity = t.get("amenity")
        if amenity == "parking":
            kind, ptype = "parking", "surface"
        elif amenity == "shelter" or tourism == "wilderness_hut":
            kind, ptype = "lodging", "alpine_hut"
        elif tourism in ("hotel", "hostel", "guest_house", "chalet", "alpine_hut", "apartment"):
            kind, ptype = "lodging", tourism
        else:
            continue
        if el["type"] == "node":
            lat, lon = el["lat"], el["lon"]
        elif "geometry" in el and el["geometry"]:
            lat = sum(p["lat"] for p in el["geometry"]) / len(el["geometry"])
            lon = sum(p["lon"] for p in el["geometry"]) / len(el["geometry"])
        else:
            continue
        x, z = proj.latlon_to_xz(lat, lon)
        if abs(x) > near_radius - 30 or abs(z) > near_radius - 30:
            continue
        pid = f"{el['type']}/{el['id']}"
        if pid in seen_poi:
            continue
        seen_poi.add(pid)
        ja = t.get("name:ja") or t.get("name")
        en = t.get("name:en")
        zh = t.get("name:zh-Hant") or t.get("name:zh")
        name_obj = {"ja": ja, "en": en, "zh": zh, "ko": t.get("name:ko")} if (ja or en or zh) else None
        pois.append({
            "id": pid,
            "x": round(x, 1),
            "z": round(z, 1),
            "lat": round(lat, 6),
            "lon": round(lon, 6),
            "name": name_obj,
            "kind": kind,
            "type": ptype,
            "stars": parse_int_tag(t.get("stars")),
            "rooms": parse_int_tag(t.get("rooms")),
            "website": t.get("website"),
        })
    _safe_write_text(pack_dir / "pois.json", json.dumps(pois, ensure_ascii=False))
    print(f"  pois.json: {len(pois)} items", flush=True)

    print("=== 6. Generating Forest Grid (grove.bin + winter-patches.bin) ===", flush=True)
    gsize = 1024
    xs_g = np.linspace(-near_radius, near_radius, gsize, dtype=np.float32)
    zs_g = np.linspace(-near_radius, near_radius, gsize, dtype=np.float32)
    X_g, Z_g = np.meshgrid(xs_g, zs_g)
    g_elev = fill_nans(
        sample_mosaic(proj, dem5a, tx15, ty15, 15, X_g, Z_g),
        fallback=sample_mosaic(proj, dem14, tx14, ty14, 14, X_g, Z_g),
    )
    cell_g = (2.0 * near_radius) / (gsize - 1)
    dy_g, dx_g = np.gradient(g_elev, cell_g)
    g_slope = np.degrees(np.arctan(np.hypot(dx_g, dy_g)))

    groomed_piste_lines_xz = [
        arr
        for f, arr in zip(piste_features, piste_lines_xz)
        if f["properties"].get("pisteType") not in ("skitour", "road")
        and f["properties"].get("difficulty") not in ("freeride", "road")
    ]
    piste_dist_g = (
        line_distance_meters(groomed_piste_lines_xz, gsize, -near_radius, near_radius, thickness_px=2)
        if groomed_piste_lines_xz
        else None
    )
    lift_dist_g = (
        line_distance_meters(lift_lines_xz, gsize, -near_radius, near_radius, thickness_px=2)
        if lift_lines_xz
        else None
    )
    road_major_dist_g = (
        line_distance_meters(road_lines_major_xz, gsize, -near_radius, near_radius, thickness_px=2)
        if road_lines_major_xz
        else None
    )
    road_minor_dist_g = (
        line_distance_meters(road_lines_minor_xz, gsize, -near_radius, near_radius, thickness_px=1)
        if road_lines_minor_xz
        else None
    )
    water_g = poly_distance_grid(water_polys_xz, gsize, -near_radius, near_radius)
    bldg_polys_xz = [np.array(b["rings"][0], dtype=np.float32) for b in buildings]
    bldg_g = poly_distance_grid(bldg_polys_xz, gsize, -near_radius, near_radius)
    bldg_clear = ndimage.binary_dilation(bldg_g > 0, iterations=2)
    water_clear = ndimage.binary_dilation(water_g > 0, iterations=2)

    seed_base = abs(hash(pack_id)) % 100_000 + 1000
    veg_source_label = "gsi+osm-procedural"
    real_veg_done = False

    if use_real_veg:
        try:
            import real_vegetation as rv

            hard_clear = bldg_clear | water_clear
            if lift_dist_g is not None:
                hard_clear = hard_clear | (lift_dist_g < 14.0)
            if road_major_dist_g is not None:
                hard_clear = hard_clear | (road_major_dist_g < 9.0)
            if road_minor_dist_g is not None:
                hard_clear = hard_clear | (road_minor_dist_g < 5.0)
            photo_1k = sample_mosaic(proj, photo14, ptx14, pty14, 14, X_g, Z_g, is_rgb=True)
            grove, wp_u32, _ = rv.build_real_vegetation(
                pack_id=pack_id,
                proj=proj,
                near_radius=near_radius,
                g_elev=g_elev,
                g_slope=g_slope,
                photo_rgb_1k=photo_1k,
                hard_clear_mask=hard_clear,
                piste_dist_g=piste_dist_g,
                treeline_m=treeline_m,
                seed_base=seed_base,
            )
            (pack_dir / "grove.bin").parent.mkdir(parents=True, exist_ok=True)
            _safe_write_bytes(pack_dir / "grove.bin", grove.tobytes())
            _safe_write_bytes(pack_dir / "winter-patches.bin", wp_u32.astype("<u4").tobytes())
            veg_source_label = "meta-chm-1m+sentinel2-ndvi+gsi-photo"
            real_veg_done = True
        except Exception as exc:
            print(f"  [real-veg] WARNING: real vegetation failed ({exc}); falling back to procedural.", flush=True)

    if not real_veg_done:
        rng = np.random.default_rng(seed_base)
        noise_low = ndimage.gaussian_filter(rng.uniform(0, 1, (gsize, gsize)).astype(np.float32), sigma=10.0)
        noise_low = (noise_low - noise_low.min()) / (noise_low.max() - noise_low.min() + 1e-6)
        noise_hi = rng.uniform(0, 1, (gsize, gsize)).astype(np.float32)

        grove = np.zeros((gsize, gsize), dtype=np.uint8)
        prob_elev = np.clip((treeline_m - g_elev) / 220.0, 0.0, 1.0)
        prob_slope = np.clip((38.0 - g_slope) / 12.0, 0.0, 1.0)
        # Keep flat valley floors (towns/rice fields) slightly more open
        valley_floor = float(np.percentile(near_h, 8))
        prob_valley = np.clip((g_elev - valley_floor) / 80.0, 0.25, 1.0)
        density = prob_elev * prob_slope * prob_valley * (0.48 + 0.52 * noise_low)

        clear_mask = bldg_clear | water_clear
        if piste_dist_g is not None:
            clear_mask = clear_mask | (piste_dist_g < 22.0)
        if lift_dist_g is not None:
            clear_mask = clear_mask | (lift_dist_g < 16.0)
        if road_major_dist_g is not None:
            clear_mask = clear_mask | (road_major_dist_g < 10.0)
        if road_minor_dist_g is not None:
            clear_mask = clear_mask | (road_minor_dist_g < 6.0)
        if piste_dist_g is not None:
            edge_soft = np.clip((piste_dist_g - 18.0) / 22.0, 0.0, 1.0)
            density *= edge_soft

        place = (noise_hi < density * 0.68) & (~clear_mask) & (g_elev < treeline_m) & (g_elev > 10.0)
        t_norm = np.clip((treeline_m - g_elev) / 600.0, 0.0, 1.0)
        h_vals = np.clip(
            np.round(4.0 + t_norm * 13.0 + rng.uniform(-2.0, 3.0, (gsize, gsize))), 3, 21
        ).astype(np.uint8)
        sp_roll = rng.uniform(0, 1, (gsize, gsize))
        is_conifer = sp_roll < (0.58 * t_norm + 0.14)
        bucket = np.where(is_conifer, 0xE0, np.where(sp_roll < 0.85, 0x00, 0x80)).astype(np.uint8)
        grove[place] = bucket[place] | h_vals[place]

        _safe_write_bytes(pack_dir / "grove.bin", grove.tobytes())
        tree_count = int((grove > 0).sum())
        print(f"  grove.bin: {tree_count:,} trees ({tree_count / grove.size * 100:.1f}% cover)", flush=True)

        flat_idx = np.flatnonzero(grove)
        patch_pick = rng.uniform(0, 1, len(flat_idx))
        sel = flat_idx[patch_pick < 0.30]
        sel_kind = rng.choice(
            np.array([0, 1, 2, 3, 6, 7, 8], dtype=np.uint32),
            size=len(sel),
            p=[0.08, 0.38, 0.04, 0.10, 0.14, 0.16, 0.10],
        )
        sel_int = rng.integers(90, 240, size=len(sel), dtype=np.uint32)
        wp_u32 = (sel_int << 24) | (sel_kind << 20) | sel.astype(np.uint32)
        _safe_write_bytes(pack_dir / "winter-patches.bin", wp_u32.astype("<u4").tobytes())

    veg_meta = {
        "source": veg_source_label,
        "classes": [
            "open", "broadleaf_forest", "birch_forest", "birch_sparse_sasa",
            "larch_plantation", "conifer_plantation", "bare_volcanic", "water",
            "piste_clearing", "sasa", "creeping_pine", "alpine_scrub",
            "urban", "urban_green", "farmland", "grass_open",
            "alpine_meadow", "clearing", "tall_herb_open",
        ],
        "grid": "grove.bin",
        "atlas": "birch.webp",
        "size": 1024,
        "spacing": round((2.0 * near_radius) / (gsize - 1), 4),
        "treelineMetres": treeline_m,
        "patches": "winter-patches.bin",
    }
    _safe_write_text(pack_dir / "vegetation.json", json.dumps(veg_meta, ensure_ascii=False, indent=2))

    print("=== 7. Baking Winter Terrain Textures & Tile Pyramid ===", flush=True)
    tsize = 2048
    xs_t = np.linspace(-near_radius, near_radius, tsize, dtype=np.float32)
    zs_t = np.linspace(-near_radius, near_radius, tsize, dtype=np.float32)
    X_t, Z_t = np.meshgrid(xs_t, zs_t)
    elev_2k = fill_nans(
        sample_mosaic(proj, dem5a, tx15, ty15, 15, X_t, Z_t),
        fallback=sample_mosaic(proj, dem14, tx14, ty14, 14, X_t, Z_t),
    )
    photo_2k = sample_mosaic(proj, photo14, ptx14, pty14, 14, X_t, Z_t, is_rgb=True)
    grove_2k = cv2.resize((grove > 0).astype(np.uint8), (tsize, tsize), interpolation=cv2.INTER_NEAREST)
    piste_dist_2k = (
        line_distance_meters(groomed_piste_lines_xz, tsize, -near_radius, near_radius, thickness_px=2)
        if groomed_piste_lines_xz
        else None
    )
    road_major_dist_2k = (
        line_distance_meters(road_lines_major_xz, tsize, -near_radius, near_radius, thickness_px=2)
        if road_lines_major_xz
        else None
    )
    road_minor_dist_2k = (
        line_distance_meters(road_lines_minor_xz, tsize, -near_radius, near_radius, thickness_px=1)
        if road_lines_minor_xz
        else None
    )
    water_2k = poly_distance_grid(water_polys_xz, tsize, -near_radius, near_radius)

    cell_2k = (2.0 * near_radius) / (tsize - 1)
    near_rgb_2k = compute_baked_winter_texture(
        elev_2k, cell_m=cell_2k, photo_rgb=photo_2k,
        grove_mask=grove_2k, piste_dist_m=piste_dist_2k, water_mask=water_2k,
        treeline_m=treeline_m, is_far=False,
        road_major_dist_m=None,
        road_minor_dist_m=None,
    )
    near_rgb_4k = cv2.resize(near_rgb_2k, (4096, 4096), interpolation=cv2.INTER_CUBIC)
    near_rgb_4k = bake_aa_roads_4k(near_rgb_4k, road_lines_major_xz, road_lines_minor_xz, near_radius)
    grain_rng = np.random.default_rng(seed_base + 7711)
    micro = grain_rng.normal(0, 2.0, (1024, 1024)).astype(np.float32)
    micro_4k = cv2.resize(micro, (4096, 4096), interpolation=cv2.INTER_LINEAR)[:, :, None]
    near_rgb_4k = np.clip(near_rgb_4k.astype(np.float32) + micro_4k, 0, 255).astype(np.uint8)
    overview_rgb_2k = cv2.resize(near_rgb_4k, (2048, 2048), interpolation=cv2.INTER_AREA)

    save_webp(pack_dir / "near.webp", near_rgb_4k, quality=74)
    save_webp(pack_dir / "overview.webp", overview_rgb_2k, quality=70)

    photo12, ptx12, pty12 = build_gsi_mosaic("seamlessphoto", 12, far_lat_min, far_lat_max, far_lon_min, far_lon_max, "jpg", is_dem=False, country=country)
    xs_ft = np.linspace(-far_radius, far_radius, 2048, dtype=np.float32)
    zs_ft = np.linspace(-far_radius, far_radius, 2048, dtype=np.float32)
    X_ft, Z_ft = np.meshgrid(xs_ft, zs_ft)
    elev_far_2k = fill_nans(sample_mosaic(proj, dem12, tx12, ty12, 12, X_ft, Z_ft))
    photo_far_2k = sample_mosaic(proj, photo12, ptx12, pty12, 12, X_ft, Z_ft, is_rgb=True)
    far_rgb_2k = compute_baked_winter_texture(
        elev_far_2k, cell_m=(2.0 * far_radius) / 2047.0, photo_rgb=photo_far_2k,
        grove_mask=None, piste_dist_m=None, water_mask=None,
        treeline_m=treeline_m, is_far=True,
    )
    save_webp(pack_dir / "far.webp", far_rgb_2k, quality=72)

    for asset in ("snow.webp", "birch.webp"):
        src = DONOR_PACK / asset
        dst = pack_dir / asset
        if src.exists() and not dst.exists():
            shutil.copy2(src, dst)

    print("  Generating 64 mid + 36 hd + 36 trace tiles...", flush=True)
    near_pad = cv2.copyMakeBorder(near_rgb_4k, 2, 2, 2, 2, cv2.BORDER_REPLICATE)
    water_4k = cv2.resize(water_2k, (4096, 4096), interpolation=cv2.INTER_NEAREST)
    water_pad = cv2.copyMakeBorder(water_4k, 2, 2, 2, 2, cv2.BORDER_REPLICATE)

    for e in range(8):
        for t in range(8):
            px0 = e * 512
            py0 = t * 512
            tile_mid = near_pad[py0 : py0 + 516, px0 : px0 + 516]
            save_webp(pack_dir / f"mid{e}{t}.webp", tile_mid, quality=68)

            if 1 <= e <= 6 and 1 <= t <= 6:
                hd_rgb = cv2.resize(tile_mid, (1032, 1032), interpolation=cv2.INTER_CUBIC)
                w_sub = cv2.resize(
                    water_pad[py0 : py0 + 516, px0 : px0 + 516], (1032, 1032), interpolation=cv2.INTER_LINEAR
                )
                if w_sub.max() > 0:
                    alpha = np.where(w_sub > 0, 180, 255).astype(np.uint8)
                    save_webp(pack_dir / f"hd{e}{t}.webp", np.dstack([hd_rgb, alpha]), quality=68)
                else:
                    save_webp(pack_dir / f"hd{e}{t}.webp", hd_rgb, quality=68)

                trace = generate_trace_tile(
                    e, t, near_radius, groomed_piste_lines_xz if groomed_piste_lines_xz else [], seed_base
                )
                save_webp(pack_dir / f"trace{e}{t}.webp", trace, quality=64)

    print("=== 8. Computing Camera Framing, Manifest & Thumbnails ===", flush=True)
    framing_lines_xz = groomed_piste_lines_xz + lift_lines_xz
    if not framing_lines_xz:
        framing_lines_xz = piste_lines_xz + lift_lines_xz
    all_pts_xz = np.vstack(framing_lines_xz) if framing_lines_xz else np.array([[0.0, 0.0]])
    all_pts_h = np.array([sample_near_h(float(x), float(z)) for x, z in all_pts_xz], dtype=np.float32)

    cx = float(np.median(all_pts_xz[:, 0]))
    cz = float(np.median(all_pts_xz[:, 1]))
    cy = float(np.median(all_pts_h))

    # Dominant slope direction: from top 25% of resort toward bottom 25%
    hi_mask = all_pts_h >= np.percentile(all_pts_h, 75)
    lo_mask = all_pts_h <= np.percentile(all_pts_h, 25)
    top_center = all_pts_xz[hi_mask].mean(axis=0)
    bot_center = all_pts_xz[lo_mask].mean(axis=0)
    aspect_vec = bot_center - top_center
    aspect_len = float(np.hypot(aspect_vec[0], aspect_vec[1]))
    if aspect_len < 10.0:
        aspect_dir = np.array([0.0, 1.0])
    else:
        aspect_dir = aspect_vec / aspect_len

    # Camera azimuth `a` in Clean 3D engine: atan2(dx, dz) where camera sits at (target + r*sin(a), ..., target + r*cos(a))
    # Looking from valley (bot_center side) toward mountain (top_center)
    cam_az = float(math.atan2(aspect_dir[0], aspect_dir[1]))

    home_cfg = cfg.get("home")
    if not home_cfg and pure_backcountry:
        # Frame pure backcountry mountains from lowest valley quartile toward summit
        xs_c = np.linspace(-near_radius, near_radius, grid_n, dtype=np.float32)
        zs_c = np.linspace(-near_radius, near_radius, grid_n, dtype=np.float32)
        Xc, Zc = np.meshgrid(xs_c, zs_c)
        inner_mask = (np.abs(Xc) <= 2400.0) & (np.abs(Zc) <= 2400.0)
        inner_h = np.where(inner_mask, near_h, -1e9)
        s_row, s_col = np.unravel_index(int(np.argmax(inner_h)), inner_h.shape)
        sx, sz, sh = float(Xc[s_row, s_col]), float(Zc[s_row, s_col]), float(near_h[s_row, s_col])
        med_h = float(np.median(near_h[inner_mask]))
        low_mask = near_h <= np.percentile(near_h, 25)
        vx = float(Xc[low_mask].mean()) - sx
        vz = float(Zc[low_mask].mean()) - sz
        vlen = math.hypot(vx, vz)
        bc_az = float(math.atan2(vx / vlen, vz / vlen)) if vlen > 10.0 else cam_az
        home_cfg = {
            "x": round(sx * 0.4),
            "y": round((sh + med_h) * 0.5),
            "z": round(sz * 0.4),
            "a": round(bc_az, 3),
            "t": 0.46,
        }
    elif not home_cfg:
        home_cfg = {
            "x": round(cx),
            "y": round(cy),
            "z": round(cz),
            "a": round(cam_az, 3),
            "t": 0.48,
        }

    # Camera presets
    highest_idx = int(np.argmax(all_pts_h))
    top_x, top_z = float(all_pts_xz[highest_idx, 0]), float(all_pts_xz[highest_idx, 1])
    top_h = float(all_pts_h[highest_idx])

    camera_presets: list[dict[str, Any]] = []
    views_catalog: list[dict[str, str]] = []

    if cfg.get("cameraPresets"):
        camera_presets = cfg["cameraPresets"]
        views_catalog = cfg.get("views", [{"id": p["id"], "label": p["id"]} for p in camera_presets])
    else:
        # Preset 1: Full resort from valley side
        span_r = max(
            1800.0,
            float(np.hypot(all_pts_xz[:, 0] - cx, all_pts_xz[:, 1] - cz).max()) * 1.15,
        )
        v_pos_x = float(cx + aspect_dir[0] * span_r)
        v_pos_z = float(cz + aspect_dir[1] * span_r)
        v_pos_y = float(max(top_h + 260.0, sample_near_h(v_pos_x, v_pos_z) + 520.0))
        camera_presets.append({
            "id": "resort-from-valley",
            "labelKey": "view.resort-from-valley",
            "position": [round(v_pos_x, 1), round(v_pos_y, 1), round(v_pos_z, 1)],
            "target": [round(cx, 1), round(cy, 1), round(cz, 1)],
            "fov": 50,
            "labels": [lm["ja"] for lm in landmarks[:3]],
        })
        views_catalog.append({"id": "resort-from-valley", "label": "從山麓俯瞰全區"})

        # Preset 2: Top looking toward highest landmark peak
        if far_peaks:
            pk = far_peaks[0]
            camera_presets.append({
                "id": "peak-from-top",
                "labelKey": "view.peak-from-top",
                "position": [round(top_x, 1), round(top_h + 120.0, 1), round(top_z, 1)],
                "target": [round(float(pk["x"]), 1), round(float(pk["elevation"]), 1), round(float(pk["z"]), 1)],
                "fov": 50,
                "labels": [lm["ja"] for lm in far_peaks[:4]],
            })
            views_catalog.append({"id": "peak-from-top", "label": f"從山頂遠眺{pk['ja']}"})

        # Preset 3: Side panorama
        side_dir = np.array([-aspect_dir[1], aspect_dir[0]])
        s_pos_x = float(cx + (aspect_dir[0] * 0.55 + side_dir[0] * 0.83) * span_r)
        s_pos_z = float(cz + (aspect_dir[1] * 0.55 + side_dir[1] * 0.83) * span_r)
        s_pos_y = float(max(top_h + 320.0, sample_near_h(s_pos_x, s_pos_z) + 550.0))
        camera_presets.append({
            "id": "side-panorama",
            "labelKey": "view.side-panorama",
            "position": [round(s_pos_x, 1), round(s_pos_y, 1), round(s_pos_z, 1)],
            "target": [round(cx, 1), round(cy + 40.0, 1), round(cz, 1)],
            "fov": 48,
            "labels": [lm["ja"] for lm in landmarks[:4]],
        })
        views_catalog.append({"id": "side-panorama", "label": "側面全景視角"})

    pack_version = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%d.1")
    backdrop_cfg: dict[str, Any] = {
        "heightmapUrl": "far.bin",
        "textureUrl": "far.webp",
        "extent": {
            "west": far_lon_min,
            "east": far_lon_max,
            "south": far_lat_min,
            "north": far_lat_max,
        },
        "width": 513,
        "radius": int(far_radius),
    }
    if peak_detail:
        backdrop_cfg["detail"] = peak_detail

    # Write manifest (first pass to compute exact byte size)
    manifest: dict[str, Any] = {
        "origin": {"lat": origin_lat, "lon": origin_lon},
        "bbox": {
            "west": round(near_lon_min, 5),
            "east": round(near_lon_max, 5),
            "south": round(near_lat_min, 5),
            "north": round(near_lat_max, 5),
        },
        "resortSlugs": [pack_id],
        "packVersion": pack_version,
        "home": home_cfg,
        **({"skiElevations": cfg["skiElevations"]} if "skiElevations" in cfg else {}),
        "cameraPresets": camera_presets,
        "contract": "ski3d-pack-v1",
        "terrain": {
            "heightmap": {
                "url": "near.bin",
                "width": grid_n,
                "height": grid_n,
                "encoding": "uint16-dm",
                "min": round(float(near_h.min()), 1),
                "max": round(float(near_h.max()), 1),
                "radius": int(near_radius),
            },
            "tiers": {
                "phone": {"url": "overview.webp", "grain": "snow.webp", "tiles": ["mid", "hd", "trace"]},
                "desktop": {"url": "near.webp", "grain": "snow.webp", "tiles": ["mid", "hd", "trace"]},
            },
            "backdrop": backdrop_cfg,
        },
        "layers": {
            "landmarks": {"url": "landmarks.json"},
            "buildings": {"url": "buildings.json"},
            "vegetation": {"url": "vegetation.json"},
            "pois": {"url": "pois.json"},
        },
        "attribution": [
            {"id": "ign", "labelKey": "credit.ign", "url": "https://geoservices.ign.fr/", "license": "Etalab-2.0"}
            if country == "FR"
            else {"id": "gsi", "labelKey": "credit.gsi", "url": "https://maps.gsi.go.jp/development/ichiran.html", "license": "GSI"},
            {"id": "osm", "labelKey": "credit.osm", "url": "https://www.openstreetmap.org/copyright", "license": "ODbL-1.0"},
            {"id": "wikidata", "labelKey": "credit.wikidata", "url": "https://www.wikidata.org/", "license": "CC0"},
        ],
        "sizes": {"phoneBytes": 0, "desktopBytes": 0},
    }
    manifest_path = pack_dir / "manifest.json"
    _safe_write_text(manifest_path, json.dumps(manifest, ensure_ascii=False, indent=2))

    total_bytes = _update_manifest_sizes(pack_dir)
    webp_drop = 0
    if len(buildings) > MAX_BUILDINGS:
        buildings, total_bytes = _trim_buildings_to_budget(
            pack_dir, buildings, all_pts_xz, 1 << 40, 1 << 40, MAX_BUILDINGS
        )

    # Enforce <= 10 MB pack budget by shrinking nearRadius first, then trimming outer buildings & WebP quality
    if total_bytes > max_pack_bytes:
        resort_pts = all_pts_xz if len(all_pts_xz) > 0 else np.zeros((1, 2), dtype=np.float32)
        extent_m = float(np.maximum(np.abs(resort_pts[:, 0]), np.abs(resort_pts[:, 1])).max())
        tight_r = max(2048.0, float(math.ceil((extent_m + 450.0) / 128.0) * 128))

        if _shrink_pass < 3 and not pure_backcountry and near_radius > 2048.0 and tight_r < near_radius - 128.0:
            next_r = max(tight_r, float(int(round(near_radius * 0.80 / 128.0)) * 128))
            next_r = max(tight_r, min(next_r, near_radius - 256.0))
            next_r = max(2048.0, next_r)
            if next_r < near_radius - 64.0:
                print(
                    f"  [slim] Pack [{pack_id}] is {total_bytes/(1024*1024):.2f} MiB (> {max_pack_bytes/(1024*1024):.1f} MiB). "
                    f"Shrinking nearRadius {near_radius:.0f}m -> {next_r:.0f}m (pass {_shrink_pass + 1})...",
                    flush=True,
                )
                return build_resort(
                    cfg,
                    force_overpass=False,
                    skip_catalog=skip_catalog,
                    max_pack_bytes=max_pack_bytes,
                    override_near_radius=next_r,
                    use_real_veg=use_real_veg,
                    skip_thumbs=skip_thumbs,
                    _shrink_pass=_shrink_pass + 1,
                    _orig_near_radius=orig_near_radius,
                )

        # After shrinking radius as tightly as feasible, trim outer town buildings then WebP quality
        buildings, total_bytes = _trim_buildings_to_budget(
            pack_dir, buildings, all_pts_xz, max_pack_bytes,
            max(TARGET_PACK_BYTES, max_pack_bytes - 256 * 1024), MAX_BUILDINGS,
        )
        if total_bytes > max_pack_bytes:
            total_bytes, webp_drop = _reencode_webp_to_budget(pack_dir, max_pack_bytes, base_near_q=74)

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    if total_bytes > max_pack_bytes:
        raise RuntimeError(
            f"Pack [{pack_id}] still exceeds {max_pack_bytes / (1024*1024):.2f} MiB "
            f"({total_bytes / (1024*1024):.2f} MiB) after shrinking & slimming."
        )

    # Render overview thumbnail tightly framed around thumbBounds (if set) or pistes + lifts
    thumb_bounds = cfg.get("thumbBounds")
    if not thumb_bounds and pure_backcountry:
        thumb_bounds = {"xMin": -3000.0, "xMax": 3000.0, "zMin": -2000.0, "zMax": 2000.0}
    target_aspect = 1280.0 / 694.0
    if thumb_bounds:
        rx_min = max(-near_radius, float(thumb_bounds["xMin"]))
        rx_max = min(near_radius, float(thumb_bounds["xMax"]))
        rz_min = max(-near_radius, float(thumb_bounds["zMin"]))
        rz_max = min(near_radius, float(thumb_bounds["zMax"]))
        cx_b, cz_b = (rx_min + rx_max) / 2.0, (rz_min + rz_max) / 2.0
        half_w = max((rx_max - rx_min) / 2.0, ((rz_max - rz_min) / 2.0) * target_aspect)
        half_h = half_w / target_aspect
    else:
        rx_min, rx_max = float(all_pts_xz[:, 0].min()), float(all_pts_xz[:, 0].max())
        rz_min, rz_max = float(all_pts_xz[:, 1].min()), float(all_pts_xz[:, 1].max())
        pad_x = max(450.0, (rx_max - rx_min) * 0.14)
        pad_z = max(450.0, (rz_max - rz_min) * 0.18)
        cx_b, cz_b = (rx_min + rx_max) / 2.0, (rz_min + rz_max) / 2.0
        half_w = max((rx_max - rx_min) / 2.0 + pad_x, ((rz_max - rz_min) / 2.0 + pad_z) * target_aspect)
        half_h = half_w / target_aspect
    x_min = max(-near_radius, cx_b - half_w)
    x_max = min(near_radius, cx_b + half_w)
    z_min = max(-near_radius, cz_b - half_h)
    z_max = min(near_radius, cz_b + half_h)

    def render_crop_thumb(out_path: Path, focus_lines: list[np.ndarray], out_w: int = 1280, out_h: int = 694) -> None:
        scale_4k = 4096.0 / (2.0 * near_radius)
        px0 = max(0, min(4095, int((x_min + near_radius) * scale_4k)))
        px1 = max(px0 + 1, min(4096, int((x_max + near_radius) * scale_4k)))
        py0 = max(0, min(4095, int((z_min + near_radius) * scale_4k)))
        py1 = max(py0 + 1, min(4096, int((z_max + near_radius) * scale_4k)))
        crop = Image.fromarray(near_rgb_4k[py0:py1, px0:px1]).resize((out_w, out_h), Image.Resampling.LANCZOS)
        draw = ImageDraw.Draw(crop)

        def to_px(pt):
            return (
                (pt[0] - x_min) / max(1.0, (x_max - x_min)) * out_w,
                (pt[1] - z_min) / max(1.0, (z_max - z_min)) * out_h,
            )

        colors = {
            "novice": "#009858",
            "easy": "#009858",
            "blue": "#1f7ae0",
            "intermediate": "#e23241",
            "advanced": "#101824",
            "expert": "#101824",
            "freeride": "#e07b00",
            "road": "#2563eb",
        }
        def draw_dashed_line(
            pts: list[tuple[float, float]],
            fill: str,
            width: int,
            dash_px: float,
            gap_px: float,
        ) -> None:
            period = dash_px + gap_px
            dist = 0.0
            pad = 64.0
            for i in range(len(pts) - 1):
                x0, y0 = pts[i]
                x1, y1 = pts[i + 1]
                dx, dy = x1 - x0, y1 - y0
                seg_len = math.hypot(dx, dy)
                if seg_len < 1e-6:
                    continue
                if (
                    max(x0, x1) < -pad
                    or min(x0, x1) > out_w + pad
                    or max(y0, y1) < -pad
                    or min(y0, y1) > out_h + pad
                ):
                    dist += seg_len
                    continue
                pos = 0.0
                while pos < seg_len - 1e-6:
                    phase = (dist + pos) % period
                    if phase < dash_px - 1e-6:
                        step = min(dash_px - phase, seg_len - pos)
                        t0 = pos / seg_len
                        t1 = (pos + step) / seg_len
                        draw.line(
                            [(x0 + dx * t0, y0 + dy * t0), (x0 + dx * t1, y0 + dy * t1)],
                            fill=fill,
                            width=width,
                        )
                    else:
                        step = min(period - phase, seg_len - pos)
                    pos += max(step, 1e-3)
                dist += seg_len

        for feat in piste_features:
            if feat["properties"].get("pisteType") == "road" or (
                country == "FR" and feat["properties"].get("pisteType") != "downhill"
            ):
                continue
            col = colors.get(feat["properties"].get("difficulty") or "", "#526b80")
            pts = [to_px(proj.latlon_to_xz(lat, lon)) for lon, lat in feat["geometry"]["coordinates"]]
            if len(pts) >= 2:
                if feat["properties"].get("pisteType") == "skitour":
                    draw_dashed_line(
                        pts,
                        fill=col,
                        width=max(2, out_w // 420),
                        dash_px=max(7.0, out_w / 150.0),
                        gap_px=max(5.0, out_w / 210.0),
                    )
                else:
                    draw.line(pts, fill=col, width=max(2, out_w // 420))
        for feat in piste_features:
            if country == "FR" or feat["properties"].get("pisteType") != "road":
                continue
            pts = [to_px(proj.latlon_to_xz(lat, lon)) for lon, lat in feat["geometry"]["coordinates"]]
            if len(pts) >= 2:
                draw.line(pts, fill="#ffffff", width=max(4, out_w // 260))
                draw.line(pts, fill=colors["road"], width=max(2, out_w // 420))
        for feat in lift_features:
            pts = [to_px(proj.latlon_to_xz(lat, lon)) for lon, lat in feat["geometry"]["coordinates"]]
            if len(pts) >= 2:
                draw.line(pts, fill="#6f3cbe", width=max(2, out_w // 380))
        for fl in focus_lines:
            pts = [to_px(p) for p in fl]
            if len(pts) >= 2:
                draw.line(pts, fill="#ffffff", width=max(5, out_w // 120))
                draw.line(pts, fill="#1d5c99", width=max(3, out_w // 200))
        out_path.parent.mkdir(parents=True, exist_ok=True)
        crop.save(out_path, format="WEBP", quality=86)

    overview_thumb = THUMBS_DIR / f"{pack_id}-overview.webp"
    if not skip_thumbs:
        render_crop_thumb(overview_thumb, [], 1280, 694)

    # Auto-generate representative routes if not provided in config
    line_map: dict[str, np.ndarray] = {}
    for f, arr in zip(piste_features, piste_lines_xz):
        line_map[f["id"]] = arr
    for f, arr in zip(lift_features, lift_lines_xz):
        line_map[f["id"]] = arr

    routes_catalog: list[dict[str, Any]] = []
    if cfg.get("routes"):
        for r in cfg["routes"]:
            img_path = route_thumbs_dir / f"{r['id']}.webp"
            fl = [line_map[fid] for fid in ([r["from"]] + r.get("via", []) + [r["to"]]) if fid in line_map]
            render_crop_thumb(img_path, fl, 480, 320)
            routes_catalog.append({**r, "image": f"/resorts/3d/routes/{pack_id}/{r['id']}.webp"})
    else:
        # Pick up to 3 longest named downhill runs as sample routes
        scored_pistes: list[tuple[float, dict[str, Any], np.ndarray]] = []
        for f, arr in zip(piste_features, piste_lines_xz):
            if f["properties"].get("pisteType") != "downhill":
                continue
            pname = f["properties"].get("name")
            if not pname:
                continue
            # Off-piste itineraries such as the glaciers of La Grave are no suggestion for a first look
            if country == "FR" and f["properties"].get("difficulty") in (None, "freeride", "extreme"):
                continue
            scored_pistes.append((line_length_m(arr), f, arr))
        scored_pistes.sort(key=lambda item: -item[0])
        used_names: set[str] = set()
        for idx, (plen, pf, parr) in enumerate(scored_pistes):
            pname = pf["properties"]["name"]
            if pname in used_names or plen < 350.0:
                continue
            used_names.add(pname)
            rid = f"run-{len(routes_catalog) + 1}"
            img_path = route_thumbs_dir / f"{rid}.webp"
            render_crop_thumb(img_path, [parr], 480, 320)
            routes_catalog.append({
                "id": rid,
                "name": pname,
                "from": pf["id"],
                "to": pf["id"],
                "via": [],
                "image": f"/resorts/3d/routes/{pack_id}/{rid}.webp",
            })
            if len(routes_catalog) >= 3:
                break

    if not skip_catalog:
        print(f"=== 9. Registering {pack_id} in src/data/resortsCatalog.json ===", flush=True)
        catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
        catalog_title: str = cfg.get("catalogTitle") or f"{name_zh} 3D 雪場"
        new_entry = {
            "id": pack_id,
            "name": name_zh,
            "regionName": region_name,
            "country": country,
            "image": f"/resorts/3d/{pack_id}-overview.webp",
            "routeCount": len(routes_catalog),
            "aboutResorts": cfg.get("aboutResorts", [f"{ja_name} ({en_name})"]),
            "props": {
                "packUrl": f"/packs/{pack_id}/",
                "slugs": [pack_id],
                "views": views_catalog,
                "poster": f"/resorts/3d/{pack_id}-overview.webp",
                "posterAlt": catalog_title,
                "title": catalog_title,
                "subtitle": subtitle,
                "regions": cfg.get("regions", []),
                "routes": routes_catalog,
                "exits": cfg.get("exits", []),
                "spots": cfg.get("spots", []),
            },
        }
        existing_idx = next((i for i, r in enumerate(catalog["resorts"]) if r["id"] == pack_id), None)
        if existing_idx is not None:
            catalog["resorts"][existing_idx] = new_entry
        else:
            catalog["resorts"].append(new_entry)
        CATALOG_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")

    piste_kb = piste_out.stat().st_size / 1024.0
    print(
        f"DONE [{pack_id}]! Pack total: {total_bytes / (1024*1024):.2f} MiB "
        f"(phone: {manifest['sizes']['phoneBytes'] / (1024*1024):.2f} MiB, nearR={near_radius:.0f}m) | "
        f"Pistes JSON: {piste_kb:.1f} KiB ({len(piste_features)} features: roads={road_count}, trails={trail_count}, {len(lift_features)} lifts)",
        flush=True,
    )
    return {
        "id": pack_id,
        "total_bytes": total_bytes,
        "phone_bytes": manifest["sizes"]["phoneBytes"],
        "orig_near_radius": int(orig_near_radius),
        "near_radius": int(near_radius),
        "piste_features": len(piste_features),
        "roads": road_count,
        "trails": trail_count,
        "lifts": len(lift_features),
        "buildings": len(buildings),
        "webp_drop": webp_drop,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Build offline 3D ski resort packs from scripts/resorts_config.json")
    parser.add_argument("--resort", action="append", help="Resort ID to build (repeatable)")
    parser.add_argument("--all", action="store_true", help="Build all resorts in resorts_config.json")
    parser.add_argument("--force-overpass", action="store_true", help="Re-query Overpass API ignoring cache")
    parser.add_argument("--skip-catalog", action="store_true", help="Do not modify resortsCatalog.json")
    parser.add_argument("--real-veg", action="store_true", help="Use Meta 1m CHM + Sentinel-2 NDVI + GSI photo for grove.bin")
    parser.add_argument("--skip-thumbs", action="store_true", help="Do not overwrite public/resorts/3d/<id>-overview.webp")
    args = parser.parse_args()

    config = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    resorts_by_id = {r["id"]: r for r in config["resorts"]}

    if args.all:
        targets = config["resorts"]
    elif args.resort:
        targets = []
        for rid in args.resort:
            if rid not in resorts_by_id:
                print(f"ERROR: resort '{rid}' not found in {CONFIG_PATH}", file=sys.stderr)
                return 1
            targets.append(resorts_by_id[rid])
    else:
        parser.print_help()
        return 1

    for cfg in targets:
        build_resort(cfg, force_overpass=args.force_overpass, skip_catalog=args.skip_catalog, use_real_veg=args.real_veg, skip_thumbs=args.skip_thumbs)

    return 0


if __name__ == "__main__":
    sys.exit(main())
