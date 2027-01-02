"""Real remote-sensing vegetation builder (Option C) for ski3d-pack-v1 packs.

Fuses three free, zero-API-key public GIS / remote-sensing sources into the Clean 3D engine's
exact `grove.bin` (1024x1024 uint8: [species<<6 | height_m]) and `winter-patches.bin`
(uint32: [intensity<<24 | kind<<20 | cell_idx]):

1. Meta / WRI 1m Global Canopy Height (AWS Open Data COG, HTTP Range streaming):
   - Exact real tree canopy presence (canopy fraction per 8m cell) and true tree height (m).
   - Naturally leaves open ski bowls, pistes, avalanche chutes, and sasa ridges treeless.
2. Sentinel-2 L2A 10m Summer & Winter Multi-Spectral COGs (AWS Earth Search STAC):
   - Summer NDVI (Jul-Sep) vs Winter snow-season NDVI & NDSI (Jan-Mar).
   - Physically separates Evergreen Conifers (high winter NDVI above snow) from
     Deciduous Broadleaf / Birch (bare branches in winter -> low winter NDVI despite high CHM).
3. GSI `seamlessphoto` orthophoto (already cached locally) + DEM5A elevation/slope:
   - Refines evergreen dark conifer vs lighter broadleaf/birch classification and
     subalpine ridge winter-stress patches.
"""

from __future__ import annotations

import json
import math
import urllib.request
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
CANOPY_CACHE_ROOT = ROOT / "reference" / "canopy_cache"
S2_CACHE_ROOT = ROOT / "reference" / "sentinel2_cache"

META_CHM_BASE = "https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm"
EARTH_SEARCH_STAC = "https://earth-search.aws.element84.com/v1/search"


def _latlon_to_quadkey(lat: float, lon: float, z: int = 9) -> str:
    n = 1 << z
    tx = int((lon + 180.0) / 360.0 * n)
    lat_r = math.radians(lat)
    ty = int((1.0 - math.asinh(math.tan(lat_r)) / math.pi) / 2.0 * n)
    qk = []
    for i in range(z, 0, -1):
        d = 0
        mask = 1 << (i - 1)
        if tx & mask:
            d += 1
        if ty & mask:
            d += 2
        qk.append(str(d))
    return "".join(qk)


def _quadkeys_for_bbox(min_lat: float, max_lat: float, min_lon: float, max_lon: float, z: int = 9) -> list[str]:
    n = 1 << z
    tx0 = int((min_lon + 180.0) / 360.0 * n)
    tx1 = int((max_lon + 180.0) / 360.0 * n)
    ty0 = int((1.0 - math.asinh(math.tan(math.radians(max_lat))) / math.pi) / 2.0 * n)
    ty1 = int((1.0 - math.asinh(math.tan(math.radians(min_lat))) / math.pi) / 2.0 * n)
    qks = []
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            qk = []
            for i in range(z, 0, -1):
                d = 0
                mask = 1 << (i - 1)
                if tx & mask:
                    d += 1
                if ty & mask:
                    d += 2
                qk.append(str(d))
            qks.append("".join(qk))
    return qks


def _grid_bounds_wgs84(proj: Any, near_radius: float, size: int) -> tuple[float, float, float, float]:
    """Return (west, south, east, north) expanded by 0.5 px so pixel centers match linspace(-nearR, nearR, size)."""
    half_step = near_radius / (size - 1)
    r_ext = near_radius + half_step
    lat_s, _ = proj.xz_to_latlon(0.0, r_ext)
    lat_n, _ = proj.xz_to_latlon(0.0, -r_ext)
    _, lon_w = proj.xz_to_latlon(-r_ext, 0.0)
    _, lon_e = proj.xz_to_latlon(r_ext, 0.0)
    return lon_w, lat_s, lon_e, lat_n


def fetch_meta_canopy_grid(
    pack_id: str,
    proj: Any,
    near_radius: float,
    gsize: int = 1024,
    sub_factor: int = 4,
    force: bool = False,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Stream Meta/WRI 1m CHM COG over the resort bbox and aggregate to (gsize, gsize).

    Returns:
      chm_p90:     float32 (gsize, gsize) 90th-percentile canopy height (m) per cell
      chm_mean:    float32 (gsize, gsize) mean canopy height (m) per cell
      canopy_frac: float32 (gsize, gsize) fraction of sub-pixels with height >= 2.0 m
    """
    import rasterio
    from rasterio.transform import from_bounds
    from rasterio.warp import Resampling, reproject, transform_bounds

    CANOPY_CACHE_ROOT.mkdir(parents=True, exist_ok=True)
    cache_path = CANOPY_CACHE_ROOT / f"{pack_id}_chm_{int(near_radius)}_{gsize}.npz"
    if cache_path.exists() and not force:
        print(f"  [real-veg] Using cached Meta 1m CHM: {cache_path.name}", flush=True)
        z = np.load(cache_path)
        return z["chm_p90"], z["chm_mean"], z["canopy_frac"]

    lon_w, lat_s, lon_e, lat_n = _grid_bounds_wgs84(proj, near_radius, gsize)
    qks = _quadkeys_for_bbox(lat_s, lat_n, lon_w, lon_e, z=9)
    hi_size = gsize * sub_factor
    dst_transform = from_bounds(lon_w, lat_s, lon_e, lat_n, hi_size, hi_size)
    dst_crs = "EPSG:4326"

    hi_chm = np.full((hi_size, hi_size), np.nan, dtype=np.float32)

    gdal_env = {
        "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
        "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif",
        "GDAL_HTTP_TIMEOUT": "30",
        "GDAL_HTTP_MAX_RETRY": "3",
        "GDAL_HTTP_RETRY_DELAY": "2",
        "AWS_NO_SIGN_REQUEST": "YES",
    }

    print(
        f"  [real-veg] Streaming Meta 1m CHM COG ({len(qks)} quadkey(s): {qks}) -> {hi_size}x{hi_size}...",
        flush=True,
    )
    with rasterio.Env(**gdal_env):
        for qk in qks:
            url = f"/vsicurl/{META_CHM_BASE}/{qk}.tif"
            try:
                with rasterio.open(url) as src:
                    # Check overlap in src CRS
                    sb_w, sb_s, sb_e, sb_n = transform_bounds(dst_crs, src.crs, lon_w, lat_s, lon_e, lat_n, densify_pts=16)
                    win = src.window(sb_w, sb_s, sb_e, sb_n)
                    win = win.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
                    if win.width < 1 or win.height < 1:
                        continue
                    win = win.round_offsets().round_lengths()
                    # Read window at roughly hi_size resolution to minimize bandwidth while preserving ~2m sub-pixels
                    out_h = max(1, min(int(win.height), hi_size + 64))
                    out_w = max(1, min(int(win.width), hi_size + 64))
                    data = src.read(
                        1,
                        window=win,
                        out_shape=(out_h, out_w),
                        resampling=Resampling.nearest,
                    ).astype(np.float32)
                    win_transform = src.window_transform(win)
                    scale_x = win.width / out_w
                    scale_y = win.height / out_h
                    scaled_transform = win_transform * rasterio.Affine.scale(scale_x, scale_y)

                    tmp = np.full((hi_size, hi_size), np.nan, dtype=np.float32)
                    reproject(
                        source=data,
                        destination=tmp,
                        src_transform=scaled_transform,
                        src_crs=src.crs,
                        dst_transform=dst_transform,
                        dst_crs=dst_crs,
                        src_nodata=src.nodata,
                        dst_nodata=np.nan,
                        resampling=Resampling.bilinear,
                    )
                    valid = np.isfinite(tmp)
                    hi_chm[valid] = np.where(np.isfinite(hi_chm[valid]), np.maximum(hi_chm[valid], tmp[valid]), tmp[valid])
                    print(
                        f"    -> quadkey {qk}: read {int(win.width)}x{int(win.height)} -> {out_w}x{out_h}, "
                        f"valid={valid.mean()*100:.1f}%, maxH={np.nanmax(tmp) if valid.any() else 0:.1f}m",
                        flush=True,
                    )
            except Exception as exc:
                print(f"    -> quadkey {qk} failed: {exc}", flush=True)

    if not np.isfinite(hi_chm).any():
        raise RuntimeError(f"Failed to read any valid Meta 1m CHM pixels for {pack_id} ({qks})")

    hi_chm = np.nan_to_num(hi_chm, nan=0.0)
    hi_chm = np.clip(hi_chm, 0.0, 40.0)

    # Aggregate sub_factor x sub_factor blocks into (gsize, gsize)
    blocks = hi_chm.reshape(gsize, sub_factor, gsize, sub_factor).transpose(0, 2, 1, 3).reshape(gsize, gsize, sub_factor * sub_factor)
    chm_p90 = np.percentile(blocks, 85, axis=2).astype(np.float32)
    chm_mean = blocks.mean(axis=2).astype(np.float32)
    canopy_frac = (blocks >= 2.0).mean(axis=2).astype(np.float32)

    np.savez_compressed(cache_path, chm_p90=chm_p90, chm_mean=chm_mean, canopy_frac=canopy_frac)
    print(
        f"  [real-veg] CHM stats: cover(>2m)={(canopy_frac >= 0.25).mean()*100:.1f}%, "
        f"median treeH={np.median(chm_p90[canopy_frac >= 0.25]) if (canopy_frac >= 0.25).any() else 0:.1f}m, "
        f"p95 treeH={np.percentile(chm_p90[canopy_frac >= 0.25], 95) if (canopy_frac >= 0.25).any() else 0:.1f}m",
        flush=True,
    )
    return chm_p90, chm_mean, canopy_frac


def _stac_search_s2(lon_w: float, lat_s: float, lon_e: float, lat_n: float, date_ranges: list[str], max_cloud: float = 25.0) -> list[dict[str, Any]]:
    feats: list[dict[str, Any]] = []
    for dtr in date_ranges:
        payload = json.dumps({
            "collections": ["sentinel-2-l2a"],
            "bbox": [lon_w, lat_s, lon_e, lat_n],
            "datetime": dtr,
            "limit": 8,
            "query": {"eo:cloud_cover": {"lt": max_cloud}},
        }).encode("utf-8")
        req = urllib.request.Request(
            EARTH_SEARCH_STAC,
            data=payload,
            headers={"Content-Type": "application/json", "User-Agent": "SkiResort3DMapViewer/1.0"},
        )
        with urllib.request.urlopen(req, timeout=25) as r:
            res = json.loads(r.read().decode("utf-8"))
            feats.extend(res.get("features", []))
    # Sort by cloud cover ascending
    feats.sort(key=lambda f: float(f.get("properties", {}).get("eo:cloud_cover", 100.0)))
    return feats


def _read_s2_band(href: str, lon_w: float, lat_s: float, lon_e: float, lat_n: float, gsize: int, is_scl: bool = False) -> tuple[np.ndarray, float]:
    import rasterio
    from rasterio.transform import from_bounds
    from rasterio.warp import Resampling, reproject, transform_bounds

    dst_transform = from_bounds(lon_w, lat_s, lon_e, lat_n, gsize, gsize)
    dst_crs = "EPSG:4326"
    with rasterio.open(f"/vsicurl/{href}") as src:
        sb_w, sb_s, sb_e, sb_n = transform_bounds(dst_crs, src.crs, lon_w, lat_s, lon_e, lat_n, densify_pts=12)
        win = src.window(sb_w, sb_s, sb_e, sb_n)
        win = win.intersection(rasterio.windows.Window(0, 0, src.width, src.height))
        if win.width < 2 or win.height < 2:
            return np.full((gsize, gsize), np.nan, dtype=np.float32), 0.0
        win = win.round_offsets().round_lengths()
        raw = src.read(1, window=win).astype(np.float32)
        win_transform = src.window_transform(win)
        dst = np.full((gsize, gsize), np.nan, dtype=np.float32)
        reproject(
            source=raw,
            destination=dst,
            src_transform=win_transform,
            src_crs=src.crs,
            dst_transform=dst_transform,
            dst_crs=dst_crs,
            src_nodata=src.nodata if src.nodata is not None else 0,
            dst_nodata=np.nan,
            resampling=Resampling.nearest if is_scl else Resampling.bilinear,
        )
        valid_frac = float(np.isfinite(dst).mean())
        return dst, valid_frac


def _s2_dn_to_refl(dn: np.ndarray, asset_meta: dict[str, Any]) -> np.ndarray:
    offset = 0.0
    scale = 0.0001
    bands = asset_meta.get("raster:bands")
    if isinstance(bands, list) and bands:
        offset = float(bands[0].get("offset", 0.0))
        scale = float(bands[0].get("scale", 0.0001))
    return np.clip(dn * scale + offset, 0.0, 1.5)


def fetch_sentinel2_phenology(
    pack_id: str,
    proj: Any,
    near_radius: float,
    gsize: int = 1024,
    force: bool = False,
) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Fetch Summer NDVI and Winter NDVI/NDSI from AWS Earth Search Sentinel-2 L2A COGs.

    Returns:
      ndvi_summer: float32 (gsize, gsize)
      ndvi_winter: float32 (gsize, gsize)
      ndsi_winter: float32 (gsize, gsize)
    """
    import rasterio

    S2_CACHE_ROOT.mkdir(parents=True, exist_ok=True)
    cache_path = S2_CACHE_ROOT / f"{pack_id}_s2_{int(near_radius)}_{gsize}.npz"
    if cache_path.exists() and not force:
        print(f"  [real-veg] Using cached Sentinel-2 phenology: {cache_path.name}", flush=True)
        z = np.load(cache_path)
        return z["ndvi_summer"], z["ndvi_winter"], z["ndsi_winter"]

    lon_w, lat_s, lon_e, lat_n = _grid_bounds_wgs84(proj, near_radius, gsize)

    gdal_env = {
        "GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR",
        "CPL_VSIL_CURL_ALLOWED_EXTENSIONS": ".tif",
        "GDAL_HTTP_TIMEOUT": "30",
        "GDAL_HTTP_MAX_RETRY": "3",
        "GDAL_HTTP_RETRY_DELAY": "2",
        "AWS_NO_SIGN_REQUEST": "YES",
    }

    summer_scenes = _stac_search_s2(
        lon_w, lat_s, lon_e, lat_n,
        ["2024-07-01T00:00:00Z/2024-09-20T23:59:59Z", "2023-07-01T00:00:00Z/2023-09-20T23:59:59Z"],
        max_cloud=20.0,
    )
    winter_scenes = _stac_search_s2(
        lon_w, lat_s, lon_e, lat_n,
        ["2025-01-10T00:00:00Z/2025-03-15T23:59:59Z", "2024-01-10T00:00:00Z/2024-03-15T23:59:59Z", "2023-01-10T00:00:00Z/2023-03-15T23:59:59Z"],
        max_cloud=35.0,
    )

    ndvi_summer_stack: list[np.ndarray] = []
    ndvi_winter_stack: list[np.ndarray] = []
    ndsi_winter_stack: list[np.ndarray] = []

    with rasterio.Env(**gdal_env):
        # Summer composite (up to 2 clear scenes covering bbox)
        print(f"  [real-veg] Streaming Sentinel-2 Summer scenes ({len(summer_scenes)} candidates)...", flush=True)
        for feat in summer_scenes[:6]:
            if len(ndvi_summer_stack) >= 2:
                break
            assets = feat.get("assets", {})
            if not all(k in assets for k in ("red", "nir", "scl")):
                continue
            try:
                scl, vfrac = _read_s2_band(assets["scl"]["href"], lon_w, lat_s, lon_e, lat_n, gsize, is_scl=True)
                if vfrac < 0.85:
                    continue
                cloud = np.isin(scl, [3, 8, 9, 10]) | (~np.isfinite(scl))
                if cloud.mean() > 0.25:
                    continue
                red_dn, _ = _read_s2_band(assets["red"]["href"], lon_w, lat_s, lon_e, lat_n, gsize)
                nir_dn, _ = _read_s2_band(assets["nir"]["href"], lon_w, lat_s, lon_e, lat_n, gsize)
                red = _s2_dn_to_refl(red_dn, assets["red"])
                nir = _s2_dn_to_refl(nir_dn, assets["nir"])
                ndvi = (nir - red) / (nir + red + 1e-5)
                ndvi[cloud] = np.nan
                ndvi_summer_stack.append(ndvi.astype(np.float32))
                print(
                    f"    -> Summer {feat['id']} (local cloud={cloud.mean()*100:.1f}%, valid={vfrac*100:.0f}%)",
                    flush=True,
                )
            except Exception as exc:
                print(f"    -> Summer {feat['id']} skip: {exc}", flush=True)

        # Winter composite (up to 3 clear snow-season scenes covering bbox)
        print(f"  [real-veg] Streaming Sentinel-2 Winter scenes ({len(winter_scenes)} candidates)...", flush=True)
        for feat in winter_scenes[:10]:
            if len(ndvi_winter_stack) >= 3:
                break
            assets = feat.get("assets", {})
            if not all(k in assets for k in ("red", "nir", "green", "swir16", "scl")):
                continue
            try:
                scl, vfrac = _read_s2_band(assets["scl"]["href"], lon_w, lat_s, lon_e, lat_n, gsize, is_scl=True)
                if vfrac < 0.40:
                    continue
                cloud = np.isin(scl, [8, 9, 10]) | (~np.isfinite(scl))
                red_dn, _ = _read_s2_band(assets["red"]["href"], lon_w, lat_s, lon_e, lat_n, gsize)
                nir_dn, _ = _read_s2_band(assets["nir"]["href"], lon_w, lat_s, lon_e, lat_n, gsize)
                grn_dn, _ = _read_s2_band(assets["green"]["href"], lon_w, lat_s, lon_e, lat_n, gsize)
                swir_dn, _ = _read_s2_band(assets["swir16"]["href"], lon_w, lat_s, lon_e, lat_n, gsize)
                red = _s2_dn_to_refl(red_dn, assets["red"])
                nir = _s2_dn_to_refl(nir_dn, assets["nir"])
                grn = _s2_dn_to_refl(grn_dn, assets["green"])
                swir = _s2_dn_to_refl(swir_dn, assets["swir16"])

                # True snow has high NDSI (>0.32) whereas warm opaque cloud has low NDSI / bright SWIR
                ndsi = (grn - swir) / (grn + swir + 1e-5)
                valid_px = np.isfinite(scl) & np.isfinite(red_dn) & np.isfinite(nir_dn)
                true_cloud = (~valid_px) | (cloud & (ndsi < 0.32))
                local_cloud_frac = float((cloud & (ndsi < 0.32) & valid_px).sum() / max(1, valid_px.sum()))
                if local_cloud_frac > 0.30:
                    continue
                ndvi = (nir - red) / (nir + red + 1e-5)
                ndvi[true_cloud] = np.nan
                ndsi[true_cloud] = np.nan
                ndvi_winter_stack.append(ndvi.astype(np.float32))
                ndsi_winter_stack.append(ndsi.astype(np.float32))
                print(
                    f"    -> Winter {feat['id']} (valid={vfrac*100:.0f}%, trueCloud={local_cloud_frac*100:.1f}%, snowNDSI>0.4={(ndsi[valid_px]>0.4).mean()*100:.0f}%)",
                    flush=True,
                )
            except Exception as exc:
                print(f"    -> Winter {feat['id']} skip: {exc}", flush=True)

    ndvi_summer = (
        np.nanmedian(np.stack(ndvi_summer_stack, axis=0), axis=0).astype(np.float32)
        if ndvi_summer_stack
        else np.full((gsize, gsize), 0.7, dtype=np.float32)
    )
    ndvi_winter = (
        np.nanmedian(np.stack(ndvi_winter_stack, axis=0), axis=0).astype(np.float32)
        if ndvi_winter_stack
        else np.full((gsize, gsize), 0.2, dtype=np.float32)
    )
    ndsi_winter = (
        np.nanmedian(np.stack(ndsi_winter_stack, axis=0), axis=0).astype(np.float32)
        if ndsi_winter_stack
        else np.full((gsize, gsize), 0.5, dtype=np.float32)
    )

    ndvi_summer = np.nan_to_num(ndvi_summer, nan=0.5)
    ndvi_winter = np.nan_to_num(ndvi_winter, nan=0.15)
    ndsi_winter = np.nan_to_num(ndsi_winter, nan=0.5)

    np.savez_compressed(cache_path, ndvi_summer=ndvi_summer, ndvi_winter=ndvi_winter, ndsi_winter=ndsi_winter)
    return ndvi_summer, ndvi_winter, ndsi_winter


def build_real_vegetation(
    pack_id: str,
    proj: Any,
    near_radius: float,
    g_elev: np.ndarray,
    g_slope: np.ndarray,
    photo_rgb_1k: np.ndarray | None,
    hard_clear_mask: np.ndarray,
    piste_dist_g: np.ndarray | None,
    treeline_m: float,
    seed_base: int,
    force: bool = False,
) -> tuple[np.ndarray, np.ndarray, dict[str, Any]]:
    """Generate physically grounded grove.bin and winter-patches.bin arrays.

    Matches Clean 3D vegetation bit layout:
      - grove.bin (1024x1024 uint8):
          bits 0..4 (0..31): tree height in metres (0 = no tree)
          bits 6..7 (>> 6):  species hint
            3 (0xC0) = evergreen conifer (spruce/fir)
            2 (0x80) = birch / subalpine Erman's birch
            1 (0x40) = secondary deciduous broadleaf
            0 (0x00) = primary deciduous broadleaf
      - winter-patches.bin (uint32 array):
          (intensity_u8 << 24) | (kind_u4 << 20) | cell_idx_20bit
          kind 0..3: winter birch / bare deciduous stand overlay + snow understory glow
          kind 4..5: exposed ridge / subalpine wind-stressed bare branches
    """
    gsize = g_elev.shape[0]
    rng = np.random.default_rng(seed_base + 31337)

    chm_p90, chm_mean, canopy_frac = fetch_meta_canopy_grid(pack_id, proj, near_radius, gsize=gsize, force=force)
    ndvi_summer, ndvi_winter, ndsi_winter = fetch_sentinel2_phenology(pack_id, proj, near_radius, gsize=gsize, force=force)

    # Local GSI orthophoto spectral cues (dark blue-green = evergreen conifer; brighter warm green = broadleaf/birch)
    if photo_rgb_1k is not None and photo_rgb_1k.shape[:2] == (gsize, gsize):
        rgb_f = photo_rgb_1k.astype(np.float32) / 255.0
        r_c, g_c, b_c = rgb_f[:, :, 0], rgb_f[:, :, 1], rgb_f[:, :, 2]
        luma = 0.299 * r_c + 0.587 * g_c + 0.114 * b_c
        # Dark canopy cue: evergreen conifers are noticeably darker in summer/autumn orthophoto
        photo_dark = np.clip((0.34 - luma) / 0.18, 0.0, 1.0)
        photo_cool = np.clip((g_c - r_c + 0.03) / 0.10, 0.0, 1.0)
        photo_conifer_cue = photo_dark * (0.45 + 0.55 * photo_cool)
        # White: no photo there, as beyond the French border
        photo_conifer_cue = np.where(rgb_f.min(axis=2) >= 0.98, 0.4, photo_conifer_cue)
    else:
        photo_conifer_cue = np.full((gsize, gsize), 0.4, dtype=np.float32)

    # 1. Tree placement driven directly by real Meta 1m canopy height + cover fraction
    #    - Open ski runs / bowls / sasa meadows have canopy_frac ~ 0 & chm_p90 < 2m -> zero trees!
    #    - Sparse ridge & gully edges (0.10..0.45 cover) thin organically so isolated trees match real stands.
    noise_hi = rng.uniform(0.0, 1.0, (gsize, gsize)).astype(np.float32)
    place_prob = np.where(
        canopy_frac < 0.08,
        0.0,
        np.clip(0.18 + 0.92 * canopy_frac, 0.0, 0.92),
    )
    # Mild suppression on sheer cliffs (>48 deg)
    place_prob *= np.clip((52.0 - g_slope) / 10.0, 0.2, 1.0)

    clear_mask = hard_clear_mask.copy()
    if piste_dist_g is not None:
        # Tight safety strip on groomed ski centerlines only (actual wide open slopes come directly from Meta 1m CHM!)
        clear_mask = clear_mask | (piste_dist_g < 10.0)

    place = (
        (noise_hi < place_prob)
        & (chm_p90 >= 2.2)
        & (~clear_mask)
        & (g_elev > 5.0)
    )

    # 2. Real tree heights (3..20m) scaled gently from Meta 1m CHM (Meta tends to read ~1.15x tall on steep slopes)
    h_jitter = rng.uniform(-1.0, 1.0, (gsize, gsize)).astype(np.float32)
    h_vals = np.clip(np.round(chm_p90 * 0.85 + h_jitter), 3, 21).astype(np.uint8)

    # 3. Physically-based Conifer vs Birch / Broadleaf classification
    #    Evergreen conifers keep needles above winter snow -> higher Winter NDVI & lower Winter NDSI & darker GSI photo.
    #    Deciduous birch/broadleaf drop all leaves -> low Winter NDVI & high Winter NDSI despite tall CHM!
    s2_conifer_ndvi = np.clip((ndvi_winter - 0.14) / 0.28, 0.0, 1.0)
    s2_conifer_ndsi = np.clip((0.72 - ndsi_winter) / 0.40, 0.0, 1.0)
    conifer_score = 0.55 * s2_conifer_ndvi + 0.20 * s2_conifer_ndsi + 0.25 * photo_conifer_cue

    # Smooth conifer score slightly (sigma=1.2 cells ~ 10m) so stands form coherent ecological patches
    conifer_score = ndimage.gaussian_filter(conifer_score, sigma=1.2)

    # Compute adaptive elevation quantile for subalpine Erman's birch zone (upper ~40% of forested elevations)
    tree_elevs = g_elev[place]
    elev_p60 = float(np.percentile(tree_elevs, 60)) if tree_elevs.size > 100 else (treeline_m - 350.0)
    elev_p85 = float(np.percentile(tree_elevs, 85)) if tree_elevs.size > 100 else (treeline_m - 150.0)
    elev_subalpine = np.clip((g_elev - (elev_p60 - 80.0)) / max(150.0, elev_p85 - elev_p60 + 120.0), 0.0, 1.0)

    # Deciduousness = 1 - conifer_score
    deciduous_score = 1.0 - conifer_score
    # Adaptive conifer threshold: keep top evergreen signal (around 0.45+ on calibrated winter NDVI)
    is_conifer = conifer_score >= 0.46
    # Birch preference: deciduous stands in subalpine / sparse / ridge edges
    birch_score = deciduous_score * (0.45 + 0.55 * elev_subalpine) + np.clip((0.55 - canopy_frac) * 0.45, 0.0, 0.30)
    is_birch = (~is_conifer) & (birch_score >= 0.48)
    is_broadleaf_b = (~is_conifer) & (~is_birch) & (rng.uniform(0, 1, (gsize, gsize)) < 0.45)

    bucket = np.zeros((gsize, gsize), dtype=np.uint8)
    bucket[is_conifer] = 0xC0      # >> 6 === 3 -> conifer
    bucket[is_birch] = 0x80        # >> 6 === 2 -> birch
    bucket[is_broadleaf_b] = 0x40  # >> 6 === 1 -> broadleaf variant
    # else 0x00                     # >> 6 === 0 -> primary broadleaf

    grove = np.zeros((gsize, gsize), dtype=np.uint8)
    grove[place] = bucket[place] | h_vals[place]

    # 4. Physically-driven winter-patches.bin (replaces random 30% patches)
    #    - Deciduous/birch stands get kind=1 (dense birch) or kind=2 (sparse birch/sasa edge)
    #      so the Clean 3D engine renders bare snow-dusted birch branches & luminous winter understory!
    #    - High exposed subalpine ridges get kind=4 (wind-stressed frost/bare crown)
    wp_entries: list[np.ndarray] = []

    birch_dense = place & is_birch & (canopy_frac >= 0.40)
    birch_sparse = place & is_birch & (canopy_frac < 0.40)
    ridge_stress = place & (elev_subalpine >= 0.65) & (~is_conifer)

    for mask_k, kind_val, lo_i, hi_i in [
        (birch_dense, 1, 150, 235),
        (birch_sparse, 2, 165, 245),
        (ridge_stress & (~is_birch), 4, 130, 210),
    ]:
        idxs = np.flatnonzero(mask_k)
        if idxs.size == 0:
            continue
        # Intensity scales with deciduous_score & elevation
        dec_flat = deciduous_score.ravel()[idxs]
        intens = np.clip(np.round(lo_i + (hi_i - lo_i) * dec_flat), 80, 250).astype(np.uint32)
        packed = (intens << 24) | (np.uint32(kind_val) << 20) | idxs.astype(np.uint32)
        wp_entries.append(packed)

    wp_u32 = np.concatenate(wp_entries) if wp_entries else np.zeros(0, dtype=np.uint32)

    n_trees = int(place.sum())
    n_con = int((place & is_conifer).sum())
    n_bir = int((place & is_birch).sum())
    n_brd = n_trees - n_con - n_bir
    stats = {
        "trees": n_trees,
        "cover_pct": round(n_trees / grove.size * 100.0, 1),
        "conifer_pct": round(n_con / max(1, n_trees) * 100.0, 1),
        "birch_pct": round(n_bir / max(1, n_trees) * 100.0, 1),
        "broadleaf_pct": round(n_brd / max(1, n_trees) * 100.0, 1),
        "winter_patches": int(wp_u32.size),
        "median_h_m": round(float(np.median(h_vals[place])), 1) if n_trees > 0 else 0.0,
    }
    print(
        f"  [real-veg] grove.bin: {n_trees:,} trees ({stats['cover_pct']}% cover, medianH={stats['median_h_m']}m) | "
        f"conifer={stats['conifer_pct']}% birch={stats['birch_pct']}% broadleaf={stats['broadleaf_pct']}% | "
        f"winter_patches={stats['winter_patches']:,}",
        flush=True,
    )
    return grove, wp_u32, stats
