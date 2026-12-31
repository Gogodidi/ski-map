"""Build a full native ski3d-pack-v1 offline 3D pack for Daisetsuzan Asahidake (大雪山旭岳).

Uses official GSI Japan DEM tiles (dem5a_png z=15, dem_png z=14/z=12, seamlessphoto z=14)
and OpenStreetMap Overpass API to generate all heightmaps, winter-baked albedo textures,
8x8 mid/hd/trace tile pyramid, subalpine forest grid, winter patches, buildings, landmarks,
POIs, piste-map GeoJSON, preview thumbnails, and resortsCatalog.json registration.
"""

from __future__ import annotations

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

import cv2
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
PACK_ID = "asahidake"
PACK_DIR = PUBLIC / "packs" / PACK_ID
PISTE_OUT = PUBLIC / "pistes" / f"{PACK_ID}.json"
THUMBS_DIR = PUBLIC / "resorts" / "3d"
ROUTE_THUMBS_DIR = THUMBS_DIR / "routes" / PACK_ID
CACHE_DIR = ROOT / "reference" / "asahidake_gis"
TILE_CACHE = CACHE_DIR / "tiles"
CATALOG_PATH = ROOT / "src" / "data" / "resortsCatalog.json"
DONOR_PACK = PUBLIC / "packs" / "furano"

ORIGIN_LAT = 43.660
ORIGIN_LON = 142.826
M_PER_DEG_LAT = 110_950.0
M_PER_DEG_LON = 111_320.0 * math.cos(math.radians(ORIGIN_LAT))

NEAR_RADIUS = 4096.0
FAR_RADIUS = 32000.0
PEAK_X = 4200.0
PEAK_Z = -6500.0
PEAK_SIZE = 8000.0
TREELINE_M = 1520.0

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
    "AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/131.0.0.0 Safari/537.36"
)
OVERPASS_UA = "SkiResort3DMapViewer/1.0 (local-gis-builder)"
OVERPASS_ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
]


def line_length_m(pts_xz: np.ndarray) -> float:
    if len(pts_xz) < 2:
        return 0.0
    diffs = np.diff(pts_xz, axis=0)
    return float(np.hypot(diffs[:, 0], diffs[:, 1]).sum())


def _clip_segment_box(
    x0: float, z0: float, x1: float, z1: float, limit: float
) -> tuple[float, float, float, float] | None:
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


def clip_coords_to_near_box(coords: list[list[float]], limit: float) -> list[list[list[float]]]:
    if len(coords) < 2:
        return []
    pts_xz = [latlon_to_xz(lat, lon) for lon, lat in coords]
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
            lat, lon = xz_to_latlon(x, z)
            pt = [round(lon, 6), round(lat, 6)]
            if not ll_seg or ll_seg[-1] != pt:
                ll_seg.append(pt)
        if len(ll_seg) >= 2:
            out.append(ll_seg)
    return out


def build_names_dict(tags: dict) -> dict[str, str]:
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


def _format_road_name(tags: dict, hw: str, is_major: bool) -> str:
    ref = str(tags.get("ref") or "").strip()
    name = str(tags.get("name") or tags.get("name:ja") or "").strip()
    if ref and ref.isdigit():
        if hw in ("trunk", "primary"):
            prefix = f"国道{ref}号"
        elif hw in ("secondary", "tertiary"):
            prefix = f"道道{ref}"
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


def latlon_to_xz(lat: float, lon: float) -> tuple[float, float]:
    return ((lon - ORIGIN_LON) * M_PER_DEG_LON, (ORIGIN_LAT - lat) * M_PER_DEG_LAT)


def xz_to_latlon(x: float, z: float) -> tuple[float, float]:
    return (ORIGIN_LAT - z / M_PER_DEG_LAT, ORIGIN_LON + x / M_PER_DEG_LON)


def latlon_to_tile_xy(lat: np.ndarray | float, lon: np.ndarray | float, z: int):
    n = float(1 << z)
    xt = (lon + 180.0) / 360.0 * n
    lat_r = np.radians(lat)
    yt = (1.0 - np.arcsinh(np.tan(lat_r)) / math.pi) / 2.0 * n
    return xt, yt


def tile_xy_to_latlon(xt: float, yt: float, z: int) -> tuple[float, float]:
    n = float(1 << z)
    lon = xt / n * 360.0 - 180.0
    lat = math.degrees(math.atan(math.sinh(math.pi * (1.0 - 2.0 * yt / n))))
    return lat, lon


def fetch_url(url: str, data: bytes | None = None, ua: str = BROWSER_UA, retries: int = 3) -> bytes:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            headers = {"User-Agent": ua, "Accept": "*/*"}
            req = urllib.request.Request(url, data=data, headers=headers)
            with urllib.request.urlopen(req, timeout=30) as resp:
                return resp.read()
        except urllib.error.HTTPError as exc:
            if exc.code == 404:
                raise
            last_err = exc
            time.sleep(0.5 * (attempt + 1))
        except Exception as exc:
            last_err = exc
            time.sleep(0.5 * (attempt + 1))
    assert last_err is not None
    raise last_err


def fetch_gsi_tile(layer: str, z: int, x: int, y: int, ext: str) -> bytes | None:
    cache_path = TILE_CACHE / layer / str(z) / f"{x}_{y}.{ext}"
    miss_path = cache_path.with_suffix(".404")
    if cache_path.exists():
        return cache_path.read_bytes()
    if miss_path.exists():
        return None
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    url = f"https://cyberjapandata.gsi.go.jp/xyz/{layer}/{z}/{x}/{y}.{ext}"
    try:
        raw = fetch_url(url, ua=BROWSER_UA, retries=3)
        cache_path.write_bytes(raw)
        return raw
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            miss_path.write_bytes(b"")
            return None
        raise


def decode_gsi_dem_png(raw: bytes) -> np.ndarray:
    arr = np.array(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.int64)
    val = arr[:, :, 0] * 65536 + arr[:, :, 1] * 256 + arr[:, :, 2]
    invalid = val == 8_388_608
    signed = np.where(val > 8_388_608, val - 16_777_216, val)
    elev = signed.astype(np.float32) * 0.01
    elev[invalid] = np.nan
    return elev


def build_gsi_mosaic(layer: str, z: int, min_lat: float, max_lat: float, min_lon: float, max_lon: float, ext: str, is_dem: bool = True) -> tuple[np.ndarray, int, int]:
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
    print(f"  Fetching GSI {layer} z={z}: {len(coords)} tiles ({w_tiles}x{h_tiles})...")

    def _job(tx: int, ty: int):
        raw = fetch_gsi_tile(layer, z, tx, ty, ext)
        return tx, ty, raw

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
                mosaic[ry : ry + 256, rx : rx + 256] = decode_gsi_dem_png(raw)
            else:
                mosaic[ry : ry + 256, rx : rx + 256] = np.array(Image.open(io.BytesIO(raw)).convert("RGB"), dtype=np.uint8)

    print(f"    -> {hits}/{len(coords)} tiles available.")
    return mosaic, tx0, ty0


def sample_mosaic(mosaic: np.ndarray, tx0: int, ty0: int, z: int, x_grid: np.ndarray, z_grid: np.ndarray, is_rgb: bool = False) -> np.ndarray:
    lat_grid = ORIGIN_LAT - z_grid / M_PER_DEG_LAT
    lon_grid = ORIGIN_LON + x_grid / M_PER_DEG_LON
    xf, yf = latlon_to_tile_xy(lat_grid, lon_grid, z)
    px = np.clip((xf - tx0) * 256.0 - 0.5, 0.0, mosaic.shape[1] - 1.001)
    py = np.clip((yf - ty0) * 256.0 - 0.5, 0.0, mosaic.shape[0] - 1.001)

    if is_rgb:
        out = np.zeros((x_grid.shape[0], x_grid.shape[1], 3), dtype=np.float32)
        for ch in range(3):
            out[:, :, ch] = ndimage.map_coordinates(mosaic[:, :, ch].astype(np.float32), [py, px], order=1, mode="nearest")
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
        # Nearest-neighbor fill for any remaining missing border pixels
        _, inds = ndimage.distance_transform_edt(mask, return_distances=True, return_indices=True)
        out = out[tuple(inds)]
    return out


def fetch_overpass(name: str, query: str) -> dict:
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_path = CACHE_DIR / f"overpass_{name}.json"
    if cache_path.exists():
        print(f"  Using cached Overpass: {cache_path.name}")
        return json.loads(cache_path.read_text(encoding="utf-8"))

    body = urllib.parse.urlencode({"data": query}).encode("utf-8")
    last_err: Exception | None = None
    for ep in OVERPASS_ENDPOINTS:
        try:
            print(f"  Querying Overpass ({name}) via {ep}...")
            raw = fetch_url(ep, data=body, ua=OVERPASS_UA, retries=2)
            parsed = json.loads(raw.decode("utf-8"))
            cache_path.write_text(json.dumps(parsed, ensure_ascii=False), encoding="utf-8")
            print(f"    -> {len(parsed.get('elements', []))} elements")
            return parsed
        except Exception as exc:
            last_err = exc
            print(f"    -> failed: {exc}")
    assert last_err is not None
    raise last_err


def poly_distance_grid(polys_xz: list[np.ndarray], size: int, min_val: float, max_val: float) -> np.ndarray:
    mask = np.zeros((size, size), dtype=np.uint8)
    scale = (size - 1) / (max_val - min_val)
    for poly in polys_xz:
        pts = np.stack([(poly[:, 0] - min_val) * scale, (poly[:, 1] - min_val) * scale], axis=1)
        pts_i = np.round(pts).astype(np.int32)
        if len(pts_i) >= 3:
            cv2.fillPoly(mask, [pts_i], 1)
    return mask


def line_distance_meters(lines_xz: list[np.ndarray], size: int, min_val: float, max_val: float, thickness_px: int = 1) -> np.ndarray:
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
    x_grid: np.ndarray | None,
    z_grid: np.ndarray | None,
    photo_rgb: np.ndarray | None,
    grove_mask: np.ndarray | None,
    piste_dist_m: np.ndarray | None,
    water_mask: np.ndarray | None,
    is_far: bool = False,
    road_major_dist_m: np.ndarray | None = None,
    road_minor_dist_m: np.ndarray | None = None,
) -> np.ndarray:
    # Central-difference terrain gradient (+X East, +Z South)
    dz_h, dx_h = np.gradient(elev, cell_m)
    nx = -dx_h
    ny = np.ones_like(elev)
    nz = -dz_h
    n_len = np.sqrt(nx * nx + ny * ny + nz * nz)
    nx /= n_len
    ny /= n_len
    nz /= n_len

    slope_rad = np.arccos(np.clip(ny, -1.0, 1.0))
    slope_deg = np.degrees(slope_rad)

    # Alpine winter sun direction: normalize([-1.0, 0.54, 0.62])
    sun = np.array([-1.0, 0.54, 0.62], dtype=np.float32)
    sun /= np.linalg.norm(sun)
    ndotl = nx * sun[0] + ny * sun[1] + nz * sun[2]
    direct = np.clip(ndotl * 1.08 + 0.08, 0.0, 1.0)

    # Subtle secondary ridge scatter
    sky_hemi = np.clip(0.55 + 0.45 * ny, 0.0, 1.0)

    # Multi-scale ambient occlusion from local convexity/concavity
    ao_sigmas = [2.0, 6.0, 18.0] if not is_far else [1.5, 4.0, 12.0]
    ao_accum = np.zeros_like(elev)
    for sig, w in zip(ao_sigmas, [0.45, 0.35, 0.20]):
        blur = ndimage.gaussian_filter(elev, sigma=sig)
        diff = (elev - blur) / (sig * cell_m * 0.35 + 1.0)
        ao_accum += np.clip(diff, -1.0, 1.0) * w
    ao = np.clip(0.92 + 0.16 * ao_accum, 0.66, 1.06)

    # Snow lit / shadow colors matching Clean 3D engine snow constants
    snow_lit = np.array([0.96, 0.945, 0.925], dtype=np.float32)
    snow_shd = np.array([0.23, 0.33, 0.46], dtype=np.float32) if is_far else np.array([0.26, 0.36, 0.49], dtype=np.float32)

    light_mix = np.clip(direct * 0.88 + sky_hemi * 0.18 - 0.06, 0.0, 1.0)
    rgb = snow_shd[None, None, :] + (snow_lit - snow_shd)[None, None, :] * light_mix[:, :, None]
    rgb *= ao[:, :, None]

    # Exposed volcanic rock / scree on steep ridges and Jigokudani fumarole crater
    rock_t = np.clip((slope_deg - 34.0) / 14.0, 0.0, 1.0)
    if not is_far and x_grid is not None and z_grid is not None:
        # Subtle warm/slate volcanic tint inside Jigokudani crater valley
        cx, cz = 920.0, -240.0
        crater = np.exp(-(((x_grid - cx) / 560.0) ** 2 + ((z_grid - cz) / 360.0) ** 2))
        rock_t = np.clip(rock_t + crater * np.clip((slope_deg - 16.0) / 22.0, 0.0, 0.72), 0.0, 0.88)

    if photo_rgb is not None:
        luma = (0.299 * photo_rgb[:, :, 0] + 0.587 * photo_rgb[:, :, 1] + 0.114 * photo_rgb[:, :, 2]) / 255.0
        luma_detail = np.clip((luma - 0.35) * 0.65, -0.18, 0.18)
        rock_dark = np.array([0.24, 0.28, 0.34], dtype=np.float32)
        rock_lit = np.array([0.52, 0.56, 0.62], dtype=np.float32)
        rock_col = rock_dark[None, None, :] + (rock_lit - rock_dark)[None, None, :] * np.clip(light_mix * 0.85 + 0.1 + luma_detail, 0.0, 1.0)[:, :, None]
        # Subtle real-photo micro-texture on exposed slopes
        rgb = rgb * (1.0 - 0.55 * rock_t[:, :, None]) + rock_col * (0.55 * rock_t[:, :, None])
        if not is_far:
            # Tiny photographic variation over high alpine bare areas so ridges aren't sterile
            alpine_bare = np.clip((elev - 1520.0) / 260.0, 0.0, 1.0)
            rgb *= (1.0 + luma_detail[:, :, None] * 0.22 * alpine_bare[:, :, None])
    else:
        rock_col = np.array([0.29, 0.34, 0.42], dtype=np.float32) * (0.55 + 0.55 * light_mix)[:, :, None]
        rgb = rgb * (1.0 - 0.55 * rock_t[:, :, None]) + rock_col * (0.55 * rock_t[:, :, None])

    # Forest floor shading matching Furano / Sapporo Kokusai packs so Clean 3D terrain shaders work identically
    if grove_mask is not None:
        forest_blur = ndimage.gaussian_filter(grove_mask.astype(np.float32), sigma=1.8 if not is_far else 1.2)
        forest_w = np.clip(forest_blur * 1.15, 0.0, 1.0)
        # Keep pistes crisp & bright snow
        if piste_dist_m is not None:
            piste_clear = np.clip((piste_dist_m - 12.0) / 14.0, 0.0, 1.0)
            forest_w *= piste_clear
        wood_shd = np.array([0.16, 0.22, 0.30], dtype=np.float32)
        wood_lit = np.array([0.39, 0.45, 0.53], dtype=np.float32)
        wood_col = wood_shd[None, None, :] + (wood_lit - wood_shd)[None, None, :] * (0.35 + 0.65 * light_mix)[:, :, None]
        wood_col *= ao[:, :, None]
        rgb = rgb * (1.0 - 0.86 * forest_w[:, :, None]) + wood_col * (0.86 * forest_w[:, :, None])
    elif is_far:
        # Realistic Hokkaido boreal forest belt below treeline on far backdrop
        far_forest = np.clip((TREELINE_M - elev) / 260.0, 0.0, 1.0) * np.clip((35.0 - slope_deg) / 12.0, 0.0, 1.0)
        # Slightly open low valley floors (fields/towns far west)
        valley_open = np.clip((elev - 260.0) / 220.0, 0.35, 1.0)
        fw = far_forest * valley_open * 0.88
        wood_shd = np.array([0.18, 0.27, 0.39], dtype=np.float32)
        wood_lit = np.array([0.34, 0.43, 0.56], dtype=np.float32)
        wood_col = wood_shd[None, None, :] + (wood_lit - wood_shd)[None, None, :] * (0.35 + 0.65 * light_mix)[:, :, None]
        rgb = rgb * (1.0 - fw[:, :, None]) + wood_col * fw[:, :, None]

    # Subtle snow-covered pond hollow tone on Sugatami / Mangetsu ponds
    if water_mask is not None:
        wb = ndimage.gaussian_filter(water_mask.astype(np.float32), sigma=1.2)
        wt = np.clip(wb, 0.0, 1.0) * 0.55
        pond_col = np.array([0.46, 0.56, 0.69], dtype=np.float32)
        rgb = rgb * (1.0 - wt[:, :, None]) + pond_col[None, None, :] * wt[:, :, None]

    # Gentle snow-highlight rolloff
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


def write_uint16_dm(path: Path, elev: np.ndarray) -> None:
    dm = np.clip(np.round(elev * 10.0), 0, 65535).astype("<u2")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(dm.tobytes())


def generate_trace_tile(e: int, t: int, piste_lines_xz: list[np.ndarray], water_polys_xz: list[np.ndarray]) -> np.ndarray:
    """Create 1032x1032 grayscale wind-drift & piste track texture centered at 128."""
    size = 1032
    x0 = e * 1024.0 - NEAR_RADIUS - 4.0
    z0 = t * 1024.0 - NEAR_RADIUS - 4.0
    x1 = x0 + 1032.0
    z1 = z0 + 1032.0

    # Deterministic wind-drift micro-contrast
    rng = np.random.default_rng(10007 + e * 97 + t * 31)
    noise_lo = cv2.resize(rng.normal(0, 1, (129, 129)).astype(np.float32), (size, size), interpolation=cv2.INTER_CUBIC)
    noise_hi = cv2.resize(rng.normal(0, 1, (258, 258)).astype(np.float32), (size, size), interpolation=cv2.INTER_CUBIC)
    val = 128.0 + noise_lo * 5.0 + noise_hi * 3.5

    # Faint powder ski tracks along pistes inside this cell
    scale = (size - 1) / 1032.0
    track = np.zeros((size, size), dtype=np.float32)
    for line in piste_lines_xz:
        if line[:, 0].max() < x0 - 30 or line[:, 0].min() > x1 + 30 or line[:, 1].max() < z0 - 30 or line[:, 1].min() > z1 + 30:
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


def save_webp(path: Path, arr: np.ndarray, quality: int = 86, lossless: bool = False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    im = Image.fromarray(arr)
    im.save(path, format="WEBP", quality=quality, lossless=lossless, method=4)


def main() -> int:
    PACK_DIR.mkdir(parents=True, exist_ok=True)
    ROUTE_THUMBS_DIR.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    near_lat_min, _ = xz_to_latlon(0, NEAR_RADIUS + 120)
    near_lat_max, _ = xz_to_latlon(0, -NEAR_RADIUS - 120)
    _, near_lon_min = xz_to_latlon(-NEAR_RADIUS - 120, 0)
    _, near_lon_max = xz_to_latlon(NEAR_RADIUS + 120, 0)
    near_bbox = f"{near_lat_min:.5f},{near_lon_min:.5f},{near_lat_max:.5f},{near_lon_max:.5f}"

    print("=== 1. Fetching OpenStreetMap Overpass Data ===")
    q_core = f"""
    [out:json][timeout:60];
    (
      way["aerialway"="cable_car"](43.63,142.78,43.68,142.86);
      way["piste:type"](43.63,142.78,43.68,142.86);
      way(225885706);
      way(667106708);
      way["highway"="path"]({near_bbox});
      way["highway"~"trunk|primary|secondary|tertiary|unclassified|residential|service|track"]({near_bbox});
      way["building"](43.64,142.78,43.68,142.86);
      node["tourism"~"hotel|hostel|guest_house|chalet|alpine_hut|wilderness_hut"](43.64,142.78,43.68,142.86);
      way["tourism"~"hotel|hostel|guest_house|chalet|alpine_hut|wilderness_hut"](43.64,142.78,43.68,142.86);
      node["amenity"="shelter"]({near_bbox});
      way["amenity"="shelter"]({near_bbox});
      node["amenity"="parking"](43.64,142.78,43.68,142.86);
      way["amenity"="parking"](43.64,142.78,43.68,142.86);
      way["natural"="water"](43.64,142.79,43.68,142.87);
    );
    out body geom;
    """
    ov_core = fetch_overpass("core_bc", q_core)

    q_peaks = """
    [out:json][timeout:30];
    (
      node["natural"~"peak|volcano"](43.38,142.42,43.94,143.23);
    );
    out body;
    """
    ov_peaks = fetch_overpass("peaks", q_peaks)

    # Index ways by id
    ways_by_id: dict[int, dict] = {}
    for el in ov_core["elements"]:
        if el["type"] == "way" and "geometry" in el:
            ways_by_id[el["id"]] = el

    print("=== 2. Building GSI DEM Mosaics (near z=14/15, far z=12) ===")

    far_lat_min, _ = xz_to_latlon(0, FAR_RADIUS + 500)
    far_lat_max, _ = xz_to_latlon(0, -FAR_RADIUS - 500)
    _, far_lon_min = xz_to_latlon(-FAR_RADIUS - 500, 0)
    _, far_lon_max = xz_to_latlon(FAR_RADIUS + 500, 0)

    dem14, tx14, ty14 = build_gsi_mosaic("dem_png", 14, near_lat_min, near_lat_max, near_lon_min, near_lon_max, "png", is_dem=True)
    dem5a, tx15, ty15 = build_gsi_mosaic("dem5a_png", 15, near_lat_min, near_lat_max, near_lon_min, near_lon_max, "png", is_dem=True)
    photo14, ptx14, pty14 = build_gsi_mosaic("seamlessphoto", 14, near_lat_min, near_lat_max, near_lon_min, near_lon_max, "jpg", is_dem=False)
    dem12, tx12, ty12 = build_gsi_mosaic("dem_png", 12, far_lat_min, far_lat_max, far_lon_min, far_lon_max, "png", is_dem=True)

    # Sample near 2048x2048 (4m/px) -> upsample cleanly for 4096x4096 texture; exact 513x513 for near.bin
    print("=== 3. Resampling Heightmaps (near.bin, far.bin, peak.bin) ===")
    dem12 = fill_nans(dem12)
    dem14 = fill_nans(dem14)

    # near.bin (513x513)
    xs_n = np.linspace(-NEAR_RADIUS, NEAR_RADIUS, 513, dtype=np.float32)
    zs_n = np.linspace(-NEAR_RADIUS, NEAR_RADIUS, 513, dtype=np.float32)
    X_n, Z_n = np.meshgrid(xs_n, zs_n)
    near_14 = sample_mosaic(dem14, tx14, ty14, 14, X_n, Z_n)
    near_5a = sample_mosaic(dem5a, tx15, ty15, 15, X_n, Z_n)
    near_h = fill_nans(near_5a, fallback=near_14)
    print(f"  near.bin elevation: {near_h.min():.1f} .. {near_h.max():.1f} m (5A coverage: {(~np.isnan(near_5a)).mean()*100:.1f}%)")
    write_uint16_dm(PACK_DIR / "near.bin", near_h)

    # far.bin (513x513)
    xs_f = np.linspace(-FAR_RADIUS, FAR_RADIUS, 513, dtype=np.float32)
    zs_f = np.linspace(-FAR_RADIUS, FAR_RADIUS, 513, dtype=np.float32)
    X_f, Z_f = np.meshgrid(xs_f, zs_f)
    far_h = fill_nans(sample_mosaic(dem12, tx12, ty12, 12, X_f, Z_f))
    print(f"  far.bin elevation: {far_h.min():.1f} .. {far_h.max():.1f} m")
    write_uint16_dm(PACK_DIR / "far.bin", far_h)

    # peak.bin (257x257 over Hakuundake / Kurodake / Akadake east of near)
    xs_p = np.linspace(PEAK_X, PEAK_X + PEAK_SIZE, 257, dtype=np.float32)
    zs_p = np.linspace(PEAK_Z, PEAK_Z + PEAK_SIZE, 257, dtype=np.float32)
    X_p, Z_p = np.meshgrid(xs_p, zs_p)
    peak_h = fill_nans(sample_mosaic(dem12, tx12, ty12, 12, X_p, Z_p))
    print(f"  peak.bin elevation: {peak_h.min():.1f} .. {peak_h.max():.1f} m")
    write_uint16_dm(PACK_DIR / "peak.bin", peak_h)

    # Helper to sample near height fast
    def sample_near_h(x: float, z: float) -> float:
        fx = np.clip((x + NEAR_RADIUS) / (2 * NEAR_RADIUS) * 512.0, 0, 511.999)
        fz = np.clip((z + NEAR_RADIUS) / (2 * NEAR_RADIUS) * 512.0, 0, 511.999)
        c0, r0 = int(fx), int(fz)
        tx, tz = fx - c0, fz - r0
        h00, h10 = near_h[r0, c0], near_h[r0, c0 + 1]
        h01, h11 = near_h[r0 + 1, c0], near_h[r0 + 1, c0 + 1]
        return float((h00 + (h10 - h00) * tx) * (1 - tz) + (h01 + (h11 - h01) * tx) * tz)

    print("=== 4. Building Pistes & Ropeway GeoJSON (public/pistes/asahidake.json) ===")
    rw_way = ways_by_id[28242117]
    rw_coords = [[p["lon"], p["lat"]] for p in rw_way["geometry"]]
    # Ensure bottom -> top orientation (Sanroku -> Sugatami)
    if sample_near_h(*latlon_to_xz(rw_coords[0][1], rw_coords[0][0])) > sample_near_h(*latlon_to_xz(rw_coords[-1][1], rw_coords[-1][0])):
        rw_coords.reverse()
    rw_bot = rw_coords[0]
    rw_top = rw_coords[-1]

    def way_coords(wid: int) -> list[list[float]]:
        return [[p["lon"], p["lat"]] for p in ways_by_id[wid]["geometry"]]

    # Complete Course A return to base via winter path way/225885706 (idx 95 -> 0) + way/667106708 -> base
    cA_main = way_coords(667106704)
    w225 = way_coords(225885706)
    w667_ret = way_coords(667106708)
    # Closest point on w225 to Course A end
    a_end = cA_main[-1]
    best_i = min(range(len(w225)), key=lambda i: (w225[i][0] - a_end[0]) ** 2 + (w225[i][1] - a_end[1]) ** 2)
    ret_part = w225[best_i::-1]  # idx 95 down to 0
    # Append w667_ret towards Sanroku base
    ret_full = cA_main + ret_part + w667_ret[::-1]

    def make_piste_feature(fid: str, coords: list[list[float]], name_en: str, name_ja: str, name_zh: str, diff: str, ptype: str = "downhill") -> dict:
        return {
            "type": "Feature",
            "id": fid,
            "geometry": {"type": "LineString", "coordinates": coords},
            "properties": {
                "name": name_ja,
                "names": {"zh-Hant": name_zh, "zh": name_zh, "ja": name_ja, "en": name_en},
                "difficulty": diff,
                "pisteType": ptype,
            },
        }

    # Orient top connections from Ropeway top -> Course B/A starts
    # Trim first vertex of Course B if it sits >10m above Sugatami station so [Ropeway -> B -> C/D] routes cleanly
    cB = way_coords(667106709)
    rw_top_h = sample_near_h(*latlon_to_xz(rw_top[1], rw_top[0]))
    while len(cB) > 2 and sample_near_h(*latlon_to_xz(cB[0][1], cB[0][0])) - rw_top_h >= 9.5:
        cB = cB[1:]
    cC = way_coords(667106703)
    cD = way_coords(667106707)
    conn_top_b = [rw_top] + way_coords(667106705)[1:]
    if abs(conn_top_b[-1][0] - cB[0][0]) > 0.001:
        conn_top_b.append(cB[0])
    conn_top_a = [rw_top] + way_coords(667106702)[1:]
    if abs(conn_top_a[-1][0] - cA_main[0][0]) > 0.001:
        conn_top_a.append(cA_main[0])

    # Base return link from C/D/A end -> Ropeway Sanroku station
    base_pt = cC[-1]
    conn_base = [base_pt, rw_bot]

    piste_features = [
        make_piste_feature("way/667106704", ret_full, "Course A", "Aコース", "A 路線 (上級粉雪)", "advanced", "downhill"),
        make_piste_feature("way/667106709", cB, "Course B", "Bコース", "B 路線 (中級主線)", "intermediate", "downhill"),
        make_piste_feature("way/667106703", cC, "Course C", "Cコース", "C 路線 (林間中級)", "intermediate", "downhill"),
        make_piste_feature("way/667106707", cD, "Course D", "Dコース", "D 路線 (林間上級)", "advanced", "downhill"),
        make_piste_feature("way/667106705", conn_top_b, "Sugatami-B Link", "姿見連絡 (B)", "姿見站→B 連絡道", "easy", "connection"),
        make_piste_feature("way/667106702", conn_top_a, "Sugatami-A Link", "姿見連絡 (A)", "姿見站→A 連絡道", "intermediate", "connection"),
        make_piste_feature("way/667106706", conn_base, "Sanroku Return", "山麓連絡", "山麓纜車站聯絡道", "easy", "connection"),
    ]

    # Single authoritative Asahidake Ropeway cable_car lift
    lift_features = [
        {
            "type": "Feature",
            "id": "way/28242117",
            "geometry": {"type": "LineString", "coordinates": rw_coords},
            "properties": {
                "name": "大雪山旭岳ロープウェイ",
                "names": {
                    "zh-Hant": "大雪山旭岳纜車",
                    "zh": "大雪山旭岳纜車",
                    "ja": "大雪山旭岳ロープウェイ",
                    "en": "Daisetsuzan Asahidake Ropeway",
                },
                "liftType": "cable_car",
                "occupancy": 101,
                "durationSeconds": 600,
                "bubble": True,
            },
        }
    ]

    # Preserve bespoke groomed ski lines before appending BC trails & car roads
    groomed_piste_lines_xz = [
        np.array([latlon_to_xz(lat, lon) for lon, lat in f["geometry"]["coordinates"]], dtype=np.float32)
        for f in piste_features
    ]

    reserved_ids = {
        28242117, 667106702, 667106703, 667106704,
        667106705, 667106706, 667106707, 667106708, 667106709,
    }
    major_hw_types = {"trunk", "primary", "secondary", "tertiary", "unclassified"}
    minor_hw_types = {"residential", "service", "track"}
    road_lines_major_xz: list[np.ndarray] = []
    road_lines_minor_xz: list[np.ndarray] = []
    trail_cnt = 0
    road_cnt = 0

    for el in ov_core["elements"]:
        if el["type"] != "way" or "geometry" not in el or el["id"] in reserved_ids:
            continue
        tags = el.get("tags", {})
        if tags.get("piste:type") or tags.get("aerialway"):
            continue
        hw = tags.get("highway")
        if hw != "path" and hw not in (major_hw_types | minor_hw_types):
            continue
        coords = [[round(p["lon"], 6), round(p["lat"], 6)] for p in el["geometry"]]
        if len(coords) < 2:
            continue
        clipped_segs = clip_coords_to_near_box(coords, NEAR_RADIUS - 40.0)
        if hw == "path":
            for seg_idx, seg_ll in enumerate(clipped_segs):
                seg_xz = np.array([latlon_to_xz(lat, lon) for lon, lat in seg_ll], dtype=np.float32)
                if line_length_m(seg_xz) < 120.0:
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
                trail_cnt += 1
        else:
            is_major = hw in major_hw_types
            for seg_idx, seg_ll in enumerate(clipped_segs):
                seg_xz = np.array([latlon_to_xz(lat, lon) for lon, lat in seg_ll], dtype=np.float32)
                if is_major:
                    road_lines_major_xz.append(seg_xz)
                else:
                    road_lines_minor_xz.append(seg_xz)
                seg_len = line_length_m(seg_xz)
                has_name = bool(tags.get("name") or tags.get("ref"))
                if is_major or hw == "track" or seg_len >= 80.0 or has_name:
                    road_name = _format_road_name(tags, hw, is_major)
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
                    })
                    road_cnt += 1

    print(f"  Added BC layers: {trail_cnt} trails, {road_cnt} roads (total features: {len(piste_features)})")

    # Rough resort area polygon
    area_coords = [[
        [142.794, 43.649], [142.828, 43.651], [142.836, 43.662],
        [142.824, 43.666], [142.795, 43.656], [142.794, 43.649],
    ]]
    piste_map = {
        "attribution": {
            "label": "© OpenStreetMap 貢獻者",
            "url": "https://www.openstreetmap.org/copyright",
            "license": "ODbL-1.0",
        },
        "fetchedAt": "2026-12-23T00:00:00.000Z",
        "areas": {
            "type": "FeatureCollection",
            "features": [{
                "type": "Feature",
                "id": "way/28242117",
                "geometry": {"type": "Polygon", "coordinates": area_coords},
                "properties": {
                    "name": "大雪山旭岳スキーコース",
                    "names": {"zh-Hant": "大雪山旭岳", "zh": "大雪山旭岳", "ja": "大雪山旭岳", "en": "Daisetsuzan Asahidake"},
                    "sharedWith": [],
                },
            }],
        },
        "pistes": {"type": "FeatureCollection", "features": piste_features},
        "lifts": {"type": "FeatureCollection", "features": lift_features},
    }
    PISTE_OUT.parent.mkdir(parents=True, exist_ok=True)
    PISTE_OUT.write_text(json.dumps(piste_map, ensure_ascii=False), encoding="utf-8")

    # Collect world XZ polylines for clearing forest & baking trace/piste contrast
    lift_lines_xz = [np.array([latlon_to_xz(lat, lon) for lon, lat in f["geometry"]["coordinates"]], dtype=np.float32) for f in lift_features]

    # Collect OSM water polygons inside near
    water_polys_xz: list[np.ndarray] = []
    for el in ov_core["elements"]:
        if el["type"] == "way" and el.get("tags", {}).get("natural") == "water" and "geometry" in el:
            pts = np.array([latlon_to_xz(p["lat"], p["lon"]) for p in el["geometry"]], dtype=np.float32)
            if len(pts) >= 3 and np.abs(pts[:, 0]).min() < NEAR_RADIUS and np.abs(pts[:, 1]).min() < NEAR_RADIUS:
                water_polys_xz.append(pts)

    print("=== 5. Building Buildings, Landmarks, and POIs ===")
    buildings: list[dict] = []
    for el in ov_core["elements"]:
        t = el.get("tags", {})
        if el["type"] == "way" and "building" in t and "geometry" in el:
            pts = [latlon_to_xz(p["lat"], p["lon"]) for p in el["geometry"]]
            if len(pts) >= 4 and abs(pts[0][0] - pts[-1][0]) < 0.05 and abs(pts[0][1] - pts[-1][1]) < 0.05:
                pts = pts[:-1]
            if len(pts) < 3:
                continue
            if any(abs(x) > NEAR_RADIUS - 20 or abs(z) > NEAR_RADIUS - 20 for x, z in pts):
                continue
            levels = 2
            try:
                levels = int(float(t.get("building:levels", "2")))
            except ValueError:
                levels = 2
            levels = max(1, min(8, levels))
            btype = t.get("building", "yes")
            h = float(t.get("height", levels * 3.6)) if t.get("height", "").replace(".", "", 1).isdigit() else levels * 3.6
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
    (PACK_DIR / "buildings.json").write_text(json.dumps(buildings, ensure_ascii=False), encoding="utf-8")
    print(f"  buildings.json: {len(buildings)} footprints")

    # Landmarks (peaks & volcanoes sorted by priority/tier)
    MAJOR_PEAKS = {"旭岳", "黒岳", "白雲岳", "熊ヶ岳", "後旭岳", "間宮岳", "北海岳", "愛別岳", "比布岳", "トムラウシ山", "赤岳", "小泉岳"}
    landmarks: list[dict] = []
    seen_lm: set[str] = set()
    for el in ov_peaks["elements"]:
        t = el.get("tags", {})
        ja = t.get("name") or t.get("name:ja")
        if not ja or ja in seen_lm:
            continue
        x, z = latlon_to_xz(el["lat"], el["lon"])
        if abs(x) > FAR_RADIUS - 1000 or abs(z) > FAR_RADIUS - 1000:
            continue
        ele = None
        if t.get("ele"):
            try:
                ele = float(str(t["ele"]).replace("m", "").strip())
            except ValueError:
                ele = None
        if ele is None:
            continue
        is_major = ja in MAJOR_PEAKS
        tier = 1 if ja == "旭岳" else (2 if is_major else 3)
        if tier == 3 and (ele < 1850 or math.hypot(x, z) > 22000):
            continue
        seen_lm.add(ja)
        zh = t.get("name:zh") or t.get("name:zh-Hant") or (ja if ja in ("旭岳", "黒岳", "白雲岳", "赤岳", "小泉岳", "北海岳", "間宮岳", "後旭岳", "熊ヶ岳") else None)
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
    landmarks.sort(key=lambda l: (l["tier"], -l["elevation"]))
    landmarks = landmarks[:18]
    (PACK_DIR / "landmarks.json").write_text(json.dumps(landmarks, ensure_ascii=False), encoding="utf-8")
    print(f"  landmarks.json: {len(landmarks)} peaks (top: {[l['ja'] for l in landmarks[:6]]})")

    # POIs (hotels / hostels / parking)
    pois: list[dict] = []
    seen_poi: set[str] = set()
    for el in ov_core["elements"]:
        t = el.get("tags", {})
        tourism = t.get("tourism")
        amenity = t.get("amenity")
        if amenity == "parking":
            kind, ptype = "parking", "surface"
        elif amenity == "shelter" or tourism == "wilderness_hut":
            kind, ptype = "lodging", "alpine_hut"
        elif tourism in ("hotel", "hostel", "guest_house", "chalet", "alpine_hut"):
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
        x, z = latlon_to_xz(lat, lon)
        if abs(x) > NEAR_RADIUS - 30 or abs(z) > NEAR_RADIUS - 30:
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
            "stars": None,
            "rooms": None,
            "website": t.get("website"),
        })
    (PACK_DIR / "pois.json").write_text(json.dumps(pois, ensure_ascii=False), encoding="utf-8")
    print(f"  pois.json: {len(pois)} items")

    print("=== 6. Generating Subalpine Forest Grid (grove.bin + winter-patches.bin) ===")
    gsize = 1024
    xs_g = np.linspace(-NEAR_RADIUS, NEAR_RADIUS, gsize, dtype=np.float32)
    zs_g = np.linspace(-NEAR_RADIUS, NEAR_RADIUS, gsize, dtype=np.float32)
    X_g, Z_g = np.meshgrid(xs_g, zs_g)
    g_elev = fill_nans(sample_mosaic(dem5a, tx15, ty15, 15, X_g, Z_g), fallback=sample_mosaic(dem14, tx14, ty14, 14, X_g, Z_g))
    dy_g, dx_g = np.gradient(g_elev, 8.0)
    g_slope = np.degrees(np.arctan(np.hypot(dx_g, dy_g)))

    piste_dist_g = line_distance_meters(groomed_piste_lines_xz, gsize, -NEAR_RADIUS, NEAR_RADIUS, thickness_px=2)
    lift_dist_g = line_distance_meters(lift_lines_xz, gsize, -NEAR_RADIUS, NEAR_RADIUS, thickness_px=2)
    road_major_dist_g = (
        line_distance_meters(road_lines_major_xz, gsize, -NEAR_RADIUS, NEAR_RADIUS, thickness_px=2)
        if road_lines_major_xz
        else None
    )
    road_minor_dist_g = (
        line_distance_meters(road_lines_minor_xz, gsize, -NEAR_RADIUS, NEAR_RADIUS, thickness_px=1)
        if road_lines_minor_xz
        else None
    )
    water_g = poly_distance_grid(water_polys_xz, gsize, -NEAR_RADIUS, NEAR_RADIUS)
    bldg_polys_xz = [np.array(b["rings"][0], dtype=np.float32) for b in buildings]
    bldg_g = poly_distance_grid(bldg_polys_xz, gsize, -NEAR_RADIUS, NEAR_RADIUS)
    bldg_clear = ndimage.binary_dilation(bldg_g > 0, iterations=2)
    water_clear = ndimage.binary_dilation(water_g > 0, iterations=2)

    rng = np.random.default_rng(43660)
    noise_low = ndimage.gaussian_filter(rng.uniform(0, 1, (gsize, gsize)).astype(np.float32), sigma=10.0)
    noise_low = (noise_low - noise_low.min()) / (noise_low.max() - noise_low.min() + 1e-6)
    noise_hi = rng.uniform(0, 1, (gsize, gsize)).astype(np.float32)

    grove = np.zeros((gsize, gsize), dtype=np.uint8)
    # Dense subalpine conifer + birch forest below 1,390 m, tapering to krummholz at treeline 1,520 m
    prob_elev = np.clip((TREELINE_M - g_elev) / 190.0, 0.0, 1.0)
    prob_slope = np.clip((38.0 - g_slope) / 12.0, 0.0, 1.0)
    density = prob_elev * prob_slope * (0.48 + 0.52 * noise_low)

    # Carve clear corridors along ski runs, ropeway, roads, ponds, and buildings
    clear_mask = (piste_dist_g < 24.0) | (lift_dist_g < 18.0) | bldg_clear | water_clear
    if road_major_dist_g is not None:
        clear_mask = clear_mask | (road_major_dist_g < 10.0)
    if road_minor_dist_g is not None:
        clear_mask = clear_mask | (road_minor_dist_g < 6.0)
    # Slight natural edge feathering along piste edges
    edge_soft = np.clip((piste_dist_g - 20.0) / 22.0, 0.0, 1.0)
    density *= edge_soft

    place = (noise_hi < density * 0.72) & (~clear_mask) & (g_elev < TREELINE_M) & (g_elev > 900.0)
    # Assign tree height (3..20 m) and species bucket compatible with Clean 3D vegetation encoder (byte >> 6)
    t_norm = np.clip((TREELINE_M - g_elev) / 480.0, 0.0, 1.0)
    h_vals = np.clip(np.round(3.5 + t_norm * 13.5 + rng.uniform(-2.0, 3.0, (gsize, gsize))), 3, 21).astype(np.uint8)
    sp_roll = rng.uniform(0, 1, (gsize, gsize))
    # Upper timberline leans birch/krummholz; lower slopes are rich Hokkaido todomatsu spruce & birch mix
    is_conifer = (sp_roll < (0.62 * t_norm + 0.12))
    bucket = np.where(is_conifer, 0xE0, np.where(sp_roll < 0.85, 0x00, 0x80)).astype(np.uint8)
    grove[place] = bucket[place] | h_vals[place]

    (PACK_DIR / "grove.bin").write_bytes(grove.tobytes())
    tree_count = int((grove > 0).sum())
    print(f"  grove.bin: {tree_count:,} trees ({tree_count / grove.size * 100:.1f}% cover)")

    # Build winter-patches.bin (Uint32Array: (intensity << 24) | (kind << 20) | cellIdx)
    flat_idx = np.flatnonzero(grove)
    patch_pick = rng.uniform(0, 1, len(flat_idx))
    sel = flat_idx[patch_pick < 0.34]
    sel_kind = rng.choice(np.array([0, 1, 2, 3, 6, 7, 8], dtype=np.uint32), size=len(sel), p=[0.08, 0.38, 0.04, 0.10, 0.14, 0.16, 0.10])
    sel_int = rng.integers(90, 240, size=len(sel), dtype=np.uint32)
    wp_u32 = (sel_int << 24) | (sel_kind << 20) | sel.astype(np.uint32)
    (PACK_DIR / "winter-patches.bin").write_bytes(wp_u32.astype("<u4").tobytes())

    veg_meta = {
        "source": "gsi+osm-procedural",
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
        "spacing": 8,
        "treelineMetres": TREELINE_M,
        "patches": "winter-patches.bin",
    }
    (PACK_DIR / "vegetation.json").write_text(json.dumps(veg_meta, ensure_ascii=False, indent=2), encoding="utf-8")

    print("=== 7. Baking High-Res Winter Terrain Textures (near / overview / far / mid / hd / trace) ===")
    # Compute 2048x2048 near texture base (4 m/px), then sharpen/upscale to 4096x4096 (2 m/px) for crispness
    tsize = 2048
    xs_t = np.linspace(-NEAR_RADIUS, NEAR_RADIUS, tsize, dtype=np.float32)
    zs_t = np.linspace(-NEAR_RADIUS, NEAR_RADIUS, tsize, dtype=np.float32)
    X_t, Z_t = np.meshgrid(xs_t, zs_t)
    elev_2k = fill_nans(sample_mosaic(dem5a, tx15, ty15, 15, X_t, Z_t), fallback=sample_mosaic(dem14, tx14, ty14, 14, X_t, Z_t))
    photo_2k = sample_mosaic(photo14, ptx14, pty14, 14, X_t, Z_t, is_rgb=True)
    grove_2k = cv2.resize((grove > 0).astype(np.uint8), (tsize, tsize), interpolation=cv2.INTER_NEAREST)
    piste_dist_2k = line_distance_meters(groomed_piste_lines_xz, tsize, -NEAR_RADIUS, NEAR_RADIUS, thickness_px=2)
    road_major_dist_2k = (
        line_distance_meters(road_lines_major_xz, tsize, -NEAR_RADIUS, NEAR_RADIUS, thickness_px=2)
        if road_lines_major_xz
        else None
    )
    road_minor_dist_2k = (
        line_distance_meters(road_lines_minor_xz, tsize, -NEAR_RADIUS, NEAR_RADIUS, thickness_px=1)
        if road_lines_minor_xz
        else None
    )
    water_2k = poly_distance_grid(water_polys_xz, tsize, -NEAR_RADIUS, NEAR_RADIUS)

    near_rgb_2k = compute_baked_winter_texture(
        elev_2k, cell_m=4.0, x_grid=X_t, z_grid=Z_t, photo_rgb=photo_2k,
        grove_mask=grove_2k, piste_dist_m=piste_dist_2k, water_mask=water_2k, is_far=False,
        road_major_dist_m=road_major_dist_2k,
        road_minor_dist_m=road_minor_dist_2k,
    )
    near_rgb_4k = cv2.resize(near_rgb_2k, (4096, 4096), interpolation=cv2.INTER_CUBIC)
    # Add fine 1px winter snow micro-grain to 4K near texture
    grain_rng = np.random.default_rng(7711)
    micro = grain_rng.normal(0, 2.2, (1024, 1024)).astype(np.float32)
    micro_4k = cv2.resize(micro, (4096, 4096), interpolation=cv2.INTER_LINEAR)[:, :, None]
    near_rgb_4k = np.clip(near_rgb_4k.astype(np.float32) + micro_4k, 0, 255).astype(np.uint8)

    save_webp(PACK_DIR / "near.webp", near_rgb_4k, quality=85)
    save_webp(PACK_DIR / "overview.webp", near_rgb_2k, quality=82)
    print(f"  near.webp mean RGB: {near_rgb_4k.mean(axis=(0,1)).round(1).tolist()}")

    # far.webp (2048x2048)
    xs_ft = np.linspace(-FAR_RADIUS, FAR_RADIUS, 2048, dtype=np.float32)
    zs_ft = np.linspace(-FAR_RADIUS, FAR_RADIUS, 2048, dtype=np.float32)
    X_ft, Z_ft = np.meshgrid(xs_ft, zs_ft)
    elev_far_2k = fill_nans(sample_mosaic(dem12, tx12, ty12, 12, X_ft, Z_ft))
    far_rgb_2k = compute_baked_winter_texture(
        elev_far_2k, cell_m=31.25, x_grid=None, z_grid=None, photo_rgb=None,
        grove_mask=None, piste_dist_m=None, water_mask=None, is_far=True,
    )
    save_webp(PACK_DIR / "far.webp", far_rgb_2k, quality=84)
    print(f"  far.webp mean RGB: {far_rgb_2k.mean(axis=(0,1)).round(1).tolist()}")

    # Copy snow.webp & birch.webp from Furano donor pack (generic winter grain & tree sprite atlas)
    for asset in ("snow.webp", "birch.webp"):
        src = DONOR_PACK / asset
        dst = PACK_DIR / asset
        if src.exists() and not dst.exists():
            shutil.copy2(src, dst)

    # 8x8 mid (516x516, 2px pad) and 6x6 hd/trace (1032x1032, 4px pad)
    print("  Generating 64 mid + 36 hd + 36 trace tiles...")
    near_pad = cv2.copyMakeBorder(near_rgb_4k, 2, 2, 2, 2, cv2.BORDER_REPLICATE)
    water_4k = cv2.resize(water_2k, (4096, 4096), interpolation=cv2.INTER_NEAREST)
    water_pad = cv2.copyMakeBorder(water_4k, 2, 2, 2, 2, cv2.BORDER_REPLICATE)

    for e in range(8):
        for t in range(8):
            # 1024 m cell at 2 m/px = 512 px (+2 px pad each side = 516 px)
            px0 = e * 512
            py0 = t * 512
            tile_mid = near_pad[py0 : py0 + 516, px0 : px0 + 516]
            save_webp(PACK_DIR / f"mid{e}{t}.webp", tile_mid, quality=84)

            if 1 <= e <= 6 and 1 <= t <= 6:
                hd_rgb = cv2.resize(tile_mid, (1032, 1032), interpolation=cv2.INTER_CUBIC)
                # Subtle micro-detail sharpen on hd tile
                blur = cv2.GaussianBlur(hd_rgb, (0, 0), 1.0)
                hd_rgb = np.clip(hd_rgb.astype(np.float32) * 1.18 - blur.astype(np.float32) * 0.18, 0, 255).astype(np.uint8)
                # Water alpha: 255 normal snow, 180 snowed-over pond hollow
                w_sub = cv2.resize(water_pad[py0 : py0 + 516, px0 : px0 + 516], (1032, 1032), interpolation=cv2.INTER_LINEAR)
                if w_sub.max() > 0:
                    alpha = np.where(w_sub > 0, 180, 255).astype(np.uint8)
                    hd_rgba = np.dstack([hd_rgb, alpha])
                    save_webp(PACK_DIR / f"hd{e}{t}.webp", hd_rgba, quality=84)
                else:
                    save_webp(PACK_DIR / f"hd{e}{t}.webp", hd_rgb, quality=84)

                trace = generate_trace_tile(e, t, groomed_piste_lines_xz, water_polys_xz)
                save_webp(PACK_DIR / f"trace{e}{t}.webp", trace, quality=80)

    print("=== 8. Writing manifest.json & Preview Thumbnails ===")
    # Compute key world coordinates for camera framing
    rx_b, rz_b = latlon_to_xz(rw_bot[1], rw_bot[0])
    rx_t, rz_t = latlon_to_xz(rw_top[1], rw_top[0])
    summit_x, summit_z = latlon_to_xz(43.663586, 142.8541052)
    sugatami_h = sample_near_h(rx_t, rz_t)
    summit_h = sample_near_h(summit_x, summit_z)
    print(f"  Sanroku: ({rx_b:.0f}, {sample_near_h(rx_b, rz_b):.0f}, {rz_b:.0f})")
    print(f"  Sugatami: ({rx_t:.0f}, {sugatami_h:.0f}, {rz_t:.0f})")
    print(f"  Summit: ({summit_x:.0f}, {summit_h:.0f}, {summit_z:.0f})")

    total_bytes = sum(p.stat().st_size for p in PACK_DIR.iterdir() if p.is_file())
    manifest = {
        "origin": {"lat": ORIGIN_LAT, "lon": ORIGIN_LON},
        "bbox": {
            "west": round(near_lon_min, 5),
            "east": round(near_lon_max, 5),
            "south": round(near_lat_min, 5),
            "north": round(near_lat_max, 5),
        },
        "resortSlugs": [PACK_ID],
        "packVersion": "2026-12-23.1",
        "home": {"x": -480, "y": 1450, "z": 160, "a": -1.12, "t": 0.46},
        "cameraPresets": [
            {
                "id": "summit-from-sugatami",
                "labelKey": "view.summit-from-sugatami",
                "position": [round(rx_t - 420, 1), round(sugatami_h + 155, 1), round(rz_t + 160, 1)],
                "target": [round(summit_x, 1), round(summit_h - 80, 1), round(summit_z, 1)],
                "fov": 45,
                "labels": ["旭岳", "熊ヶ岳", "後旭岳"],
            },
            {
                "id": "daisetsuzan-panorama",
                "labelKey": "view.daisetsuzan-panorama",
                "position": [round(summit_x - 350, 1), round(summit_h + 260, 1), round(summit_z + 250, 1)],
                "target": [7400.0, 2000.0, -2400.0],
                "fov": 50,
                "labels": ["白雲岳", "間宮岳", "北海岳", "黒岳", "赤岳", "小泉岳"],
            },
            {
                "id": "courses-from-west",
                "labelKey": "view.courses-from-west",
                "position": [round(rx_b - 1300, 1), round(sample_near_h(rx_b, rz_b) + 620, 1), round(rz_b + 850, 1)],
                "target": [round((rx_b + summit_x) * 0.45, 1), 1480.0, round((rz_b + summit_z) * 0.45, 1)],
                "fov": 45,
                "labels": ["旭岳", "熊ヶ岳", "後旭岳"],
            },
        ],
        "contract": "ski3d-pack-v1",
        "terrain": {
            "heightmap": {
                "url": "near.bin",
                "width": 513,
                "height": 513,
                "encoding": "uint16-dm",
                "min": round(float(near_h.min()), 1),
                "max": round(float(near_h.max()), 1),
                "radius": int(NEAR_RADIUS),
            },
            "tiers": {
                "phone": {"url": "overview.webp", "grain": "snow.webp", "tiles": ["mid", "hd", "trace"]},
                "desktop": {"url": "near.webp", "grain": "snow.webp", "tiles": ["mid", "hd", "trace"]},
            },
            "backdrop": {
                "heightmapUrl": "far.bin",
                "textureUrl": "far.webp",
                "extent": {
                    "west": far_lon_min,
                    "east": far_lon_max,
                    "south": far_lat_min,
                    "north": far_lat_max,
                },
                "width": 513,
                "radius": int(FAR_RADIUS),
                "detail": {
                    "url": "peak.bin",
                    "x": int(PEAK_X),
                    "z": int(PEAK_Z),
                    "size": int(PEAK_SIZE),
                    "width": 257,
                },
            },
        },
        "layers": {
            "landmarks": {"url": "landmarks.json"},
            "buildings": {"url": "buildings.json"},
            "vegetation": {"url": "vegetation.json"},
            "pois": {"url": "pois.json"},
        },
        "attribution": [
            {"id": "gsi", "labelKey": "credit.gsi", "url": "https://maps.gsi.go.jp/development/ichiran.html", "license": "GSI"},
            {"id": "osm", "labelKey": "credit.osm", "url": "https://www.openstreetmap.org/copyright", "license": "ODbL-1.0"},
            {"id": "wikidata", "labelKey": "credit.wikidata", "url": "https://www.wikidata.org/", "license": "CC0"},
        ],
        "sizes": {"phoneBytes": total_bytes, "desktopBytes": total_bytes},
    }
    (PACK_DIR / "manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # Overview thumbnail + route thumbnails rendered from baked terrain + course lines
    def render_crop_thumb(out_path: Path, focus_lines: list[np.ndarray], out_w: int = 1280, out_h: int = 694) -> None:
        # Crop centered on Asahidake ski area (x: -2900..2600, z: -1300..1700)
        x_min, x_max, z_min, z_max = -2900.0, 2600.0, -1350.0, 1750.0
        scale_4k = 4096.0 / (2.0 * NEAR_RADIUS)
        px0 = int((x_min + NEAR_RADIUS) * scale_4k)
        px1 = int((x_max + NEAR_RADIUS) * scale_4k)
        py0 = int((z_min + NEAR_RADIUS) * scale_4k)
        py1 = int((z_max + NEAR_RADIUS) * scale_4k)
        crop = Image.fromarray(near_rgb_4k[py0:py1, px0:px1]).resize((out_w, out_h), Image.Resampling.LANCZOS)
        draw = ImageDraw.Draw(crop)

        def to_px(pt):
            return ((pt[0] - x_min) / (x_max - x_min) * out_w, (pt[1] - z_min) / (z_max - z_min) * out_h)

        # Draw trails (dashed orange), ski pistes, roads (white casing + blue), and ropeway
        colors = {
            "easy": "#009858",
            "intermediate": "#e23241",
            "advanced": "#101824",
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
            ptype = feat["properties"].get("pisteType")
            if ptype == "road":
                continue
            col = colors.get(feat["properties"].get("difficulty") or "", "#526b80")
            pts = [to_px(latlon_to_xz(lat, lon)) for lon, lat in feat["geometry"]["coordinates"]]
            if len(pts) >= 2:
                if ptype == "skitour":
                    draw_dashed_line(
                        pts,
                        fill=col,
                        width=max(2, out_w // 420),
                        dash_px=max(7.0, out_w / 150.0),
                        gap_px=max(5.0, out_w / 210.0),
                    )
                else:
                    draw.line(pts, fill=col, width=max(2, out_w // 380))
        for feat in piste_features:
            if feat["properties"].get("pisteType") != "road":
                continue
            pts = [to_px(latlon_to_xz(lat, lon)) for lon, lat in feat["geometry"]["coordinates"]]
            if len(pts) >= 2:
                draw.line(pts, fill="#ffffff", width=max(4, out_w // 260))
                draw.line(pts, fill=colors["road"], width=max(2, out_w // 420))
        # Draw ropeway purple
        rw_pts = [to_px(latlon_to_xz(lat, lon)) for lon, lat in rw_coords]
        draw.line(rw_pts, fill="#6f3cbe", width=max(3, out_w // 300))
        # Highlight focus route lines in crisp blue/white
        for fl in focus_lines:
            pts = [to_px(p) for p in fl]
            if len(pts) >= 2:
                draw.line(pts, fill="#ffffff", width=max(6, out_w // 120))
                draw.line(pts, fill="#1d5c99", width=max(3, out_w // 200))
        out_path.parent.mkdir(parents=True, exist_ok=True)
        crop.save(out_path, format="WEBP", quality=88)

    render_crop_thumb(THUMBS_DIR / "asahidake-overview.webp", [], 1280, 694)
    line_map = {f["id"]: np.array([latlon_to_xz(lat, lon) for lon, lat in f["geometry"]["coordinates"]]) for f in piste_features}
    line_map["way/28242117"] = np.array([latlon_to_xz(lat, lon) for lon, lat in rw_coords])

    render_crop_thumb(ROUTE_THUMBS_DIR / "bc-powder.webp", [line_map["way/28242117"], line_map["way/667106709"], line_map["way/667106703"]], 480, 320)
    render_crop_thumb(ROUTE_THUMBS_DIR / "course-a.webp", [line_map["way/28242117"], line_map["way/667106704"]], 480, 320)
    render_crop_thumb(ROUTE_THUMBS_DIR / "bd-advanced.webp", [line_map["way/28242117"], line_map["way/667106709"], line_map["way/667106707"]], 480, 320)
    render_crop_thumb(ROUTE_THUMBS_DIR / "b-upper.webp", [line_map["way/667106709"], line_map["way/667106703"]], 480, 320)

    print("=== 9. Registering Asahidake in src/data/resortsCatalog.json ===")
    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    new_entry = {
        "id": PACK_ID,
        "name": "大雪山旭岳",
        "regionName": "北海道",
        "country": "JP",
        "image": "/resorts/3d/asahidake-overview.webp",
        "routeCount": 4,
        "aboutResorts": ["大雪山旭岳スキーコース (Daisetsuzan Asahidake)"],
        "props": {
            "packUrl": "/packs/asahidake/",
            "slugs": [PACK_ID],
            "views": [
                {"id": "summit-from-sugatami", "label": "從姿見眺望旭岳主峰"},
                {"id": "daisetsuzan-panorama", "label": "山頂遠眺大雪山連峰"},
                {"id": "courses-from-west", "label": "從山麓仰望纜車與全雪道"},
            ],
            "poster": "/resorts/3d/asahidake-overview.webp",
            "posterAlt": "大雪山旭岳 3D 雪場",
            "title": "大雪山旭岳 3D 雪場",
            "subtitle": "Daisetsuzan Asahidake · 日本・北海道",
            "regions": [
                {
                    "name": "姿見・高山區",
                    "label": [43.6615, 142.825],
                    "anchors": [[43.6619, 142.8246], [43.6607, 142.8261], [43.6624, 142.8255]],
                },
                {
                    "name": "山麓・林間區",
                    "label": [43.655, 142.808],
                    "anchors": [[43.6531, 142.7989], [43.6585, 142.8157], [43.6524, 142.8007]],
                },
            ],
            "routes": [
                {
                    "id": "bc-powder",
                    "name": "姿見 B・C 經典粉雪長滑道",
                    "from": "way/28242117",
                    "to": "way/667106703",
                    "via": ["way/667106709"],
                    "image": "/resorts/3d/routes/asahidake/bc-powder.webp",
                },
                {
                    "id": "course-a",
                    "name": "A 路線深粉雪直下",
                    "from": "way/667106704",
                    "to": "way/667106704",
                    "via": [],
                    "image": "/resorts/3d/routes/asahidake/course-a.webp",
                },
                {
                    "id": "bd-advanced",
                    "name": "姿見 B・D 進階林間道",
                    "from": "way/28242117",
                    "to": "way/667106707",
                    "via": ["way/667106709"],
                    "image": "/resorts/3d/routes/asahidake/bd-advanced.webp",
                },
                {
                    "id": "b-upper",
                    "name": "姿見直滑 B・C 路線",
                    "from": "way/667106709",
                    "to": "way/667106703",
                    "via": [],
                    "image": "/resorts/3d/routes/asahidake/b-upper.webp",
                },
            ],
            "exits": [],
            "spots": [
                {
                    "id": "asahidake-summit",
                    "kind": "scenery",
                    "title": "北海道最高峰・旭岳 (2,291m)",
                    "body": "大雪山連峰的主峰，標高 2,291 公尺，為北海道最高峰。冬季以極乾燥粉雪與壯闊火山地形聞名。",
                    "lat": 43.663586,
                    "lon": 142.854105,
                },
                {
                    "id": "asahidake-sugatami",
                    "kind": "scenery",
                    "title": "姿見の池與地獄谷噴氣孔",
                    "body": "姿見纜車站（1,600m）旁的高山火山地形，可近距離眺望終年冒煙的地獄谷噴氣孔與雪覆火山湖。",
                    "lat": 43.6626,
                    "lon": 142.8312,
                },
                {
                    "id": "asahidake-onsen",
                    "kind": "onsen",
                    "title": "旭岳溫泉鄉",
                    "body": "位於山麓站（1,100m）旁的秘境溫泉聚落，聚集多間山岳溫泉飯店與登山口。",
                    "lat": 43.6505,
                    "lon": 142.7965,
                },
            ],
        },
    }

    existing_idx = next((i for i, r in enumerate(catalog["resorts"]) if r["id"] == PACK_ID), None)
    if existing_idx is not None:
        catalog["resorts"][existing_idx] = new_entry
    else:
        # Place right after Furano or at the end of Hokkaido block
        insert_at = next((i + 1 for i, r in enumerate(catalog["resorts"]) if r["id"] == "furano"), len(catalog["resorts"]))
        catalog["resorts"].insert(insert_at, new_entry)

    CATALOG_PATH.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"DONE! Total pack size: {total_bytes / (1024*1024):.2f} MiB | Catalog resorts: {len(catalog['resorts'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
