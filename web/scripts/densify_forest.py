"""Rebuild grove.bin of a wide pack on a finer grid, so its forests are as dense as in other packs.

The engine draws at most one tree per grove.bin cell. Most packs span 8 km, so a 1024 grid has 8 m
cells. Paradiski spans 19 km: with 1024 cells each was 18.5 m wide and the same forest showed about
six times fewer trees. This script writes a 2048 grid (9.25 m cells) from the same Meta 1 m canopy
heights, and keeps species and winter look from the 1024 grid that build_resort_pack.py wrote.

winter-patches.bin stays on the 1024 grid (its cell index has 20 bits); vegetation.json says so in
`patchSize`.

Usage (after build_resort_pack.py, from web/):
    python scripts/densify_forest.py paradiski
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
from scipy import ndimage

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_resort_pack as brp  # noqa: E402
import real_vegetation as rv  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PATCH_SIZE = 1024
FINE_SIZE = 2048
NOT_ROADS = {"Sentier", "Chemin", "Escalier"}


def fetch_ign_roads(bbox: dict[str, float]) -> list[tuple[np.ndarray, float]]:
    """(lon/lat line, road width in metres) for every road in the bbox, from IGN BD TOPO."""
    roads: list[tuple[np.ndarray, float]] = []
    start = 0
    while True:
        query = urllib.parse.urlencode({
            "SERVICE": "WFS", "VERSION": "2.0.0", "REQUEST": "GetFeature",
            "TYPENAMES": "BDTOPO_V3:troncon_de_route",
            "BBOX": f"{bbox['south']},{bbox['west']},{bbox['north']},{bbox['east']},urn:ogc:def:crs:EPSG::4326",
            "SRSNAME": "CRS:84", "OUTPUTFORMAT": "application/json",
            "PROPERTYNAME": "nature,largeur_de_chaussee,geometrie",
            "SORTBY": "cleabs", "COUNT": 5000, "STARTINDEX": start,
        })
        page = json.loads(brp.fetch_url(f"https://data.geopf.fr/wfs/ows?{query}", timeout=90))
        feats = page["features"]
        for f in feats:
            if f["properties"].get("nature") in NOT_ROADS:
                continue
            width = float(f["properties"].get("largeur_de_chaussee") or 4.0)
            roads.append((np.array(f["geometry"]["coordinates"], dtype=np.float64)[:, :2], width))
        start += len(feats)
        if not feats or start >= page["totalFeatures"]:
            return roads


def lines_of(geometry: dict) -> list[list]:
    kind, coords = geometry["type"], geometry["coordinates"]
    if kind == "LineString":
        return [coords]
    if kind in ("MultiLineString", "Polygon"):
        return list(coords)
    return []


def densify(pack_id: str) -> None:
    pack_dir = ROOT / "public" / "packs" / pack_id
    manifest = json.loads((pack_dir / "manifest.json").read_text(encoding="utf-8"))
    veg = json.loads((pack_dir / "vegetation.json").read_text(encoding="utf-8"))
    if manifest["attribution"][0]["id"] != "ign":
        raise SystemExit("Only packs inside France are supported: roads come from IGN BD TOPO.")
    if veg["size"] != PATCH_SIZE:
        raise SystemExit("Already densified. Run build_resort_pack.py first to start again.")

    proj = brp.Projection(manifest["origin"]["lat"], manifest["origin"]["lon"])
    hm = manifest["terrain"]["heightmap"]
    radius = float(hm["radius"])
    size = FINE_SIZE
    cell = 2.0 * radius / (size - 1)

    def to_xz(lonlat) -> np.ndarray:
        a = np.asarray(lonlat, dtype=np.float64)
        x, z = proj.latlon_to_xz(a[:, 1], a[:, 0])
        return np.stack([x, z], axis=1)

    def near(lines: list[np.ndarray], metres: float) -> np.ndarray:
        if not lines:
            return np.zeros((size, size), dtype=bool)
        return brp.line_distance_meters(lines, size, -radius, radius) < metres

    # Terrain on the fine grid
    heights = np.fromfile(pack_dir / hm["url"], dtype="<u2").reshape(hm["height"], hm["width"]) / 10.0
    elev = ndimage.zoom(heights.astype(np.float32), size / hm["width"], order=1, grid_mode=False)
    dz, dx = np.gradient(elev, cell)
    slope = np.degrees(np.arctan(np.hypot(dx, dz)))

    # What must stay clear, with the same margins as build_resort_pack.py
    geo = json.loads((ROOT / "public" / "pistes" / f"{pack_id}.json").read_text(encoding="utf-8"))
    pistes = [
        to_xz(line)
        for f in geo["pistes"]["features"]
        if f["properties"].get("pisteType") not in ("skitour", "road")
        and f["properties"].get("difficulty") not in ("freeride", "road")
        for line in lines_of(f["geometry"])
    ]
    lifts = [to_xz(line) for f in geo["lifts"]["features"] for line in lines_of(f["geometry"])]
    clear = near(pistes, 10.0) | near(lifts, 14.0)
    roads = fetch_ign_roads(manifest["bbox"])
    clear |= near([to_xz(line) for line, w in roads if w >= 5.0], 9.0)
    clear |= near([to_xz(line) for line, w in roads if w < 5.0], 5.0)
    buildings = json.loads((pack_dir / "buildings.json").read_text(encoding="utf-8"))
    rings = [np.array(b["rings"][0], dtype=np.float32) for b in buildings]
    clear |= ndimage.binary_dilation(brp.poly_distance_grid(rings, size, -radius, radius) > 0, iterations=2)

    # Trees where the canopy map has them: same rule as real_vegetation.build_real_vegetation
    p90, _, canopy = rv.fetch_meta_canopy_grid(pack_id, proj, radius, gsize=size)
    rng = np.random.default_rng(20270102)
    prob = np.where(canopy < 0.08, 0.0, np.clip(0.18 + 0.92 * canopy, 0.0, 0.92))
    prob *= np.clip((52.0 - slope) / 10.0, 0.2, 1.0)
    place = (rng.random((size, size)) < prob) & (p90 >= 2.2) & ~clear & (elev <= veg["treelineMetres"])
    metres = np.clip(np.round(p90 * 0.85 + rng.uniform(-1.0, 1.0, (size, size))), 3, 21).astype(np.uint8)

    # Species and winter look come from the nearest tree of the 1024 grid
    coarse = np.fromfile(pack_dir / "grove.bin", dtype=np.uint8).reshape(PATCH_SIZE, PATCH_SIZE)
    rows, cols = ndimage.distance_transform_edt(coarse == 0, return_distances=False, return_indices=True)
    ratio = size // PATCH_SIZE
    species = np.repeat(np.repeat(coarse[rows, cols] & 0xC0, ratio, axis=0), ratio, axis=1)

    grove = np.where(place, species | metres, 0).astype(np.uint8)

    patches = np.fromfile(pack_dir / "winter-patches.bin", dtype="<u4")
    look = np.zeros(PATCH_SIZE * PATCH_SIZE, dtype=np.uint32)
    look[patches & 0xFFFFF] = patches >> 20
    look = look.reshape(PATCH_SIZE, PATCH_SIZE)[rows, cols]
    has_tree = place.reshape(PATCH_SIZE, ratio, PATCH_SIZE, ratio).any(axis=(1, 3))
    idx = np.flatnonzero(has_tree & (look > 0))
    new_patches = (look.ravel()[idx] << 20) | idx.astype(np.uint32)

    (pack_dir / "grove.bin").write_bytes(grove.tobytes())
    (pack_dir / "winter-patches.bin").write_bytes(new_patches.astype("<u4").tobytes())
    veg.update(size=size, spacing=round(cell, 4), patchSize=PATCH_SIZE)
    (pack_dir / "vegetation.json").write_text(json.dumps(veg, ensure_ascii=False, indent=2), encoding="utf-8")

    brp._update_manifest_sizes(pack_dir)
    print(f"{pack_id}: {np.count_nonzero(coarse):,} -> {np.count_nonzero(grove):,} trees, "
          f"{len(patches):,} -> {len(new_patches):,} winter patches")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("pack")
    densify(parser.parse_args().pack)
