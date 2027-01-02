#!/usr/bin/env python3
"""Build src/data/lodging.json: places to stay that the resort packs do not have.

The packs take lodging from OpenStreetMap, which misses many small lodges. This adds the ones in
Overture Maps places (https://docs.overturemaps.org/guides/places/). They ship inside the app, so
they work offline and need no new resort pack.

    pip install pyarrow fsspec aiohttp requests
    python scripts/build_lodging.py --release 2026-12-16.0

Every row is [id, type, lat, lon, name] or [id, type, lat, lon, name, website].
"""
from __future__ import annotations

import argparse
import json
import math
import re
import unicodedata
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

WEB = Path(__file__).resolve().parents[1]
OUT = WEB / "src/data/lodging.json"
BUCKET = "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/"

# Overture category -> the lodging type names of the packs
TYPES = {
    "hotel": "hotel", "resort": "hotel", "motel": "motel", "hostel": "hostel", "mountain_hut": "alpine_hut",
    "lodge": "guest_house", "inn": "guest_house", "bed_and_breakfast": "guest_house", "guest_house": "guest_house",
    "holiday_rental_home": "chalet", "cottage": "chalet", "cabin": "chalet",
    "service_apartment": "apartment", "self_catering_accommodation": "apartment", "lodging": "",
}
# Small lodges are often filed under something else, such as their restaurant
LODGING_NAME = re.compile(
    r"^(ペンション|民宿|旅館|ロッヂ|ロッジ|pension |gîte |hôtel )|(ペンション|民宿|旅館|ロッヂ|ロッジ|\bpension|\blodge)$", re.I)
NOT_LODGING = {"rental_kiosk", "parking", "real_estate_agent", "ski_rental", "ski_and_snowboard_store"}
MIN_CONFIDENCE = 0.2
MIN_CONFIDENCE_BY_NAME = 0.5
GENERIC = re.compile(
    r"(ホテル|ペンション|ロッジ|ロッヂ|旅館|民宿|hotel|hôtel|pension|lodge|chalets?|résidence|residence|the|les?|la|by)", re.I)


def pack_boxes() -> dict[str, tuple[float, float, float, float]]:
    boxes = {}
    catalogue = json.loads((WEB / "src/data/resortsCatalog.json").read_text(encoding="utf-8"))["resorts"]
    for resort in catalogue:
        pack = WEB / "public" / resort["props"]["packUrl"].strip("/")
        manifest = json.loads((pack / "manifest.json").read_text(encoding="utf-8"))
        lat, lon = manifest["origin"]["lat"], manifest["origin"]["lon"]
        radius = manifest["terrain"]["heightmap"]["radius"] - 30
        dy, dx = radius / 110574, radius / (111320 * math.cos(math.radians(lat)))
        boxes[resort["id"]] = (lon - dx, lat - dy, lon + dx, lat + dy)
    return boxes


def download(release: str, boxes: dict[str, tuple[float, float, float, float]],
             extra_columns: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    """Reads only the parts of the worldwide files that cover a resort."""
    import fsspec
    import pyarrow.compute as pc
    import pyarrow.parquet as pq
    import requests

    listing = requests.get(f"{BUCKET}?list-type=2&prefix=release/{release}/theme=places/", timeout=60).text
    keys = re.findall(r"<Key>([^<]*\.parquet)</Key>", listing)
    if not keys:
        raise SystemExit(f"No places in Overture release {release}")
    http = fsspec.filesystem("http")
    columns = ["id", "confidence", "names", "taxonomy", "websites", "bbox", "operating_status", *extra_columns]

    def read(key: str) -> list[dict[str, Any]]:
        file = pq.ParquetFile(http.open(BUCKET + key, block_size=2**21))
        meta = file.metadata
        names = [meta.row_group(0).column(i).path_in_schema for i in range(meta.num_columns)]
        at = {n: names.index(f"bbox.{n}") for n in ("xmin", "xmax", "ymin", "ymax")}
        groups = []
        for g in range(meta.num_row_groups):
            stats = {n: meta.row_group(g).column(i).statistics for n, i in at.items()}
            if any(stats["xmin"].min <= e and stats["xmax"].max >= w and stats["ymin"].min <= n and stats["ymax"].max >= s
                   for w, s, e, n in boxes.values()):
                groups.append(g)
        rows: list[dict[str, Any]] = []
        for start in range(0, len(groups), 4):
            table = file.read_row_groups(groups[start:start + 4], columns=columns)
            box = table["bbox"].combine_chunks()
            x, y = box.field("xmin"), box.field("ymin")
            mask = None
            for w, s, e, n in boxes.values():
                inside = pc.and_(pc.and_(pc.greater_equal(x, w), pc.less_equal(x, e)),
                                 pc.and_(pc.greater_equal(y, s), pc.less_equal(y, n)))
                mask = inside if mask is None else pc.or_(mask, inside)
            rows += table.filter(mask).to_pylist()
        return rows

    with ThreadPoolExecutor(8) as pool:
        return [row for rows in pool.map(read, keys) for row in rows]


def lodging_type(row: dict[str, Any]) -> str | None:
    """The type to show, or None when this is not a place to stay."""
    if row.get("operating_status") not in (None, "open"):
        return None
    category = (row.get("taxonomy") or {}).get("primary")
    name = (row["names"]["primary"] or "").strip()
    if category in TYPES:
        return TYPES[category] if row["confidence"] >= MIN_CONFIDENCE else None
    if category not in NOT_LODGING and row["confidence"] >= MIN_CONFIDENCE_BY_NAME and LODGING_NAME.search(name):
        return "guest_house"
    return None


def town_points(points: list[tuple[float, float]], lodging: list[tuple[float, float]]) -> set[tuple[int, int]]:
    """Points that stand for a whole town. Places with only a town in their address all sit there,
    sometimes kilometres from where they really are. A hotel and its own shops also share a point,
    so other places count for less than places to stay."""
    def near(items: list[tuple[float, float]]) -> Counter:
        # Copies of one point can differ in the last digit, about a metre
        return Counter((y + dy, x + dx) for y, x in map(cell, items) for dy in (-1, 0, 1) for dx in (-1, 0, 1))
    return {c for c, n in near(lodging).items() if n >= 4} | {c for c, n in near(points).items() if n >= 8}


def cell(point: tuple[float, float]) -> tuple[int, int]:
    return round(point[0] * 1e5), round(point[1] * 1e5)


def plain(name: str) -> str:
    return re.sub(r"[\W_]+", "", unicodedata.normalize("NFKC", name).lower())


def same_name(a: str, b: str) -> bool:
    a, b = plain(a), plain(b)
    if not a or not b:
        return False
    if a == b:
        return True
    short_a, short_b = plain(GENERIC.sub("", a)), plain(GENERIC.sub("", b))
    if min(len(short_a), len(short_b)) < 2:
        return False
    return short_a == short_b or (min(len(short_a), len(short_b)) >= 4 and (short_a in short_b or short_b in short_a)) \
        or SequenceMatcher(None, short_a, short_b).ratio() > 0.84


def metres(a: dict[str, Any], b: dict[str, Any]) -> float:
    return math.hypot((a["lat"] - b["lat"]) * 110574,
                      (a["lon"] - b["lon"]) * 111320 * math.cos(math.radians(a["lat"])))


def site(url: str | None) -> str | None:
    return re.sub(r"^https?://(www\.)?|[?#].*$|/+$", "", url.lower()) if url else None


def build(rows: list[dict[str, Any]], box: tuple[float, float, float, float], pack: list[dict[str, Any]]) -> list[list[Any]]:
    w, s, e, n = box
    known = [{"lat": p["lat"], "lon": p["lon"], "names": [v for v in (p.get("name") or {}).values() if v],
              "site": site(p.get("website"))} for p in pack if p["kind"] == "lodging"]
    out = []
    # The entry Overture is surest about wins over its doubles
    for row in sorted(rows, key=lambda r: (-r["confidence"], r["id"])):
        lat, lon = row["bbox"]["ymin"], row["bbox"]["xmin"]
        if not (s <= lat <= n and w <= lon <= e):
            continue
        url = next((u for u in row["websites"] or [] if re.match(r"https?://", u)), None)
        item = {"lat": lat, "lon": lon, "names": [row["names"]["primary"].strip()], "site": site(url)}
        if any(metres(item, k) < 250 and any(same_name(item["names"][0], name) for name in k["names"])
               or metres(item, k) < 60 and item["site"] and item["site"] == k["site"] for k in known):
            continue
        known.append(item)
        entry = [f"ov/{row['id']}", row["type"], round(lat, 5), round(lon, 5), item["names"][0][:80]]
        out.append(entry + ([url] if url and len(url) <= 120 else []))
    return sorted(out, key=lambda r: r[0])


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--release", required=True, help="Overture release, for example 2026-12-16.0")
    parser.add_argument("--only", nargs="+", default=[], help="resorts to work out again; the others keep what they have")
    args = parser.parse_args()
    boxes = {k: box for k, box in pack_boxes().items() if not args.only or k in args.only}
    stored = json.loads(OUT.read_text(encoding="utf-8")) if args.only else {}
    rows = []
    places = download(args.release, boxes)
    for row in places:
        kind = lodging_type(row) if (row.get("names") or {}).get("primary") else None
        if kind is not None:
            rows.append({**row, "type": kind})
    at = lambda row: (row["bbox"]["ymin"], row["bbox"]["xmin"])
    towns = town_points([at(r) for r in places], [at(r) for r in rows])
    dropped = [r for r in rows if cell(at(r)) in towns]
    print("without a position of their own:", len(dropped))
    rows = [r for r in rows if cell(at(r)) not in towns]
    catalogue = json.loads((WEB / "src/data/resortsCatalog.json").read_text(encoding="utf-8"))["resorts"]
    lines = []
    for resort in catalogue:
        rid = resort["id"]
        if rid in boxes:
            pois = json.loads((WEB / "public" / resort["props"]["packUrl"].strip("/") / "pois.json").read_text(encoding="utf-8"))
            found = build(rows, boxes[rid], pois)
            print(rid, sum(p["kind"] == "lodging" for p in pois), "+", len(found))
        else:
            found = stored.get(rid, [])
        body = ",\n".join("   " + json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in found)
        lines.append(f'  {json.dumps(rid)}: [\n{body}\n  ]' if found else f'  {json.dumps(rid)}: []')
    OUT.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")


if __name__ == "__main__":
    main()
