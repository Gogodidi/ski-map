#!/usr/bin/env python3
"""Fill the Overpass cache of build_resort_pack.py from downloaded .osm.pbf extracts.

Use this when the public Overpass servers are unreachable. Example for the French resorts
(extracts from https://download.openstreetmap.fr/extracts/europe/france/rhone_alpes/):

    pip install osmium
    python scripts/osm_extract_to_overpass.py --resort les-arcs savoie-latest.osm.pbf haute_savoie-latest.osm.pbf
"""
from __future__ import annotations

import argparse
import json
from typing import Any

import osmium

import build_resort_pack as brp

LODGING = {"hotel", "hostel", "guest_house", "chalet", "alpine_hut", "wilderness_hut", "apartment"}
HIGHWAYS = {
    "path", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "track",
}


def classify(kind: str, tags: dict[str, str]) -> str | None:
    """Same selection as the Overpass queries in build_resort_pack.build_resort."""
    if kind == "node":
        if tags.get("natural") in ("peak", "volcano"):
            return "peaks"
        return "core" if tags.get("tourism") in LODGING or tags.get("amenity") == "parking" else None
    if (
        tags.get("landuse") == "winter_sports"
        or "piste:type" in tags
        or tags.get("aerialway") in brp.VALID_LIFTS
        or tags.get("railway") == "funicular"
        or "building" in tags
        or tags.get("tourism") in LODGING
        or tags.get("amenity") == "parking"
        or tags.get("natural") == "water"
    ):
        return "core"
    return "roads_trails" if tags.get("highway") in HIGHWAYS else None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--resort", required=True, action="append")
    parser.add_argument("extracts", nargs="+")
    args = parser.parse_args()
    configs = {r["id"]: r for r in json.loads(brp.CONFIG_PATH.read_text(encoding="utf-8"))["resorts"]}

    boxes: dict[str, dict[str, tuple[float, float, float, float]]] = {}
    for rid in args.resort:
        cfg = configs[rid]
        proj = brp.Projection(cfg["origin"]["lat"], cfg["origin"]["lon"])

        def box(radius: float) -> tuple[float, float, float, float]:
            north, west = proj.xz_to_latlon(-radius, -radius)
            south, east = proj.xz_to_latlon(radius, radius)
            return south, west, north, east

        near, far = box(cfg.get("nearRadius", 4096.0) + 120), box(cfg.get("farRadius", 32000.0) + 500)
        boxes[rid] = {"core": near, "roads_trails": near, "peaks": far}

    out: dict[str, dict[str, dict[tuple[str, int], Any]]] = {
        rid: {"core": {}, "roads_trails": {}, "peaks": {}} for rid in args.resort
    }

    # Relations come after ways in the file, so find the ways of winter_sports relations first.
    area_relations: dict[int, tuple[dict[str, str], list[tuple[int, str]]]] = {}
    for path in args.extracts:
        for rel in osmium.FileProcessor(path, osmium.osm.RELATION):
            tags = {t.k: t.v for t in rel.tags}
            if tags.get("landuse") == "winter_sports":
                area_relations[rel.id] = (tags, [(m.ref, m.role) for m in rel.members if m.type == "w"])
    member_ways = {ref for _, members in area_relations.values() for ref, _ in members}
    member_geometry: dict[int, list[dict[str, float]]] = {}

    def add(kind: str, points: list[dict[str, float]], name: str, element: dict[str, Any]) -> None:
        for rid in args.resort:
            south, west, north, east = boxes[rid][name]
            if any(south <= p["lat"] <= north and west <= p["lon"] <= east for p in points):
                out[rid][name][(kind, element["id"])] = element

    for path in args.extracts:
        for obj in osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations():
            kind = "node" if obj.is_node() else "way"
            if not obj.tags and obj.id not in member_ways:
                continue
            tags = {t.k: t.v for t in obj.tags}
            name = classify(kind, tags)
            if name is None and not (kind == "way" and obj.id in member_ways):
                continue
            if kind == "node":
                point = {"lat": obj.location.lat, "lon": obj.location.lon}
                add(kind, [point], name, {"type": kind, "id": obj.id, **point, "tags": tags})
                continue
            geometry = [{"lat": n.lat, "lon": n.lon} for n in obj.nodes if n.location.valid()]
            if obj.id in member_ways:
                member_geometry[obj.id] = geometry
            if name is not None:
                add(kind, geometry, name, {"type": kind, "id": obj.id, "geometry": geometry, "tags": tags})

    for rel_id, (tags, members) in area_relations.items():
        full = [
            {"type": "way", "ref": ref, "role": role, "geometry": member_geometry[ref]}
            for ref, role in members
            if member_geometry.get(ref)
        ]
        add("relation", [p for m in full for p in m["geometry"]], "core",
            {"type": "relation", "id": rel_id, "members": full, "tags": tags})

    for rid, groups in out.items():
        cache_dir = brp.OVERPASS_CACHE_ROOT / rid
        cache_dir.mkdir(parents=True, exist_ok=True)
        for name, elements in groups.items():
            path = cache_dir / f"overpass_{name}.json"
            path.write_text(json.dumps({"elements": list(elements.values())}, ensure_ascii=False), encoding="utf-8")
            print(f"{rid}: {len(elements)} {name} elements -> {path}")


if __name__ == "__main__":
    main()
