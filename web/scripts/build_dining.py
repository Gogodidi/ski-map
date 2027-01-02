#!/usr/bin/env python3
"""Build src/data/dining.json: restaurants, cafés and bars around each resort, and what they serve.

OpenStreetMap comes first: .osm.pbf extracts from https://download.openstreetmap.fr/extracts/
(ODbL), the same as for build_map_places.py. Overture Maps places add the ones it misses, and fill
in what they serve, the phone or the website where OpenStreetMap has none.

    pip install osmium pyarrow fsspec aiohttp requests
    python scripts/build_dining.py --release 2026-12-16.0 --extracts *.osm.pbf

A place gets "ski", the metres to the nearest downhill piste, when someone on skis can reach it:
it stands beside a piste, or beside a lift that a piste leads to. After a change to the piste files
alone, `python scripts/build_dining.py --ski-only` works that out again.

Run it after build_lodging.py: places listed there as lodging are left out. What a place serves
comes from its tags, its category or its own name ("Crêperie ...", "... ラーメン"), never from a guess.
The result ships inside the app, so it works offline and needs no new resort pack.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import unicodedata
from collections import Counter
from concurrent.futures import ProcessPoolExecutor
from difflib import SequenceMatcher
from pathlib import Path
from typing import Any

from build_lodging import cell, download, metres, pack_boxes, plain, site, town_points

WEB = Path(__file__).resolve().parents[1]
OUT = WEB / "src/data/dining.json"
MIN_CONFIDENCE = 0.5
# A village street like those of Arc 1800 or Belle Plagne lies within this of its piste, and the
# towns down in the valley do not
PISTE_WALK_M = 150
LIFT_WALK_M = 120
# School kitchens and a transfer company that Overture files under restaurants
NOT_FOR_GUESTS = re.compile(r"scolaire|給食|\btransfers?\b", re.IGNORECASE)
MAX_TYPES = 4

AMENITIES = {"restaurant", "cafe", "fast_food", "bar", "pub", "biergarten", "food_court", "ice_cream"}
SHOPS = {"bakery", "pastry"}
# What the place is, when nothing says what it serves
VENUE_TYPES = {"cafe": "cafe", "fast_food": "fast_food", "bar": "bar", "pub": "bar", "biergarten": "bar",
               "food_court": "food_court", "ice_cream": "dessert", "bakery": "bakery", "pastry": "bakery"}

# OpenStreetMap cuisine values, and words inside Overture categories -> the meal types of the app
CUISINES: dict[str, str] = {
    **dict.fromkeys(("regional", "local", "savoyard", "traditional", "fondue", "raclette", "cheese", "alpine"), "local"),
    **dict.fromkeys(("french", "brasserie", "bistro"), "french"),
    **dict.fromkeys(("pizza", "pizzeria", "italian_pizza"), "pizza"),
    **dict.fromkeys(("italian", "pasta"), "italian"),
    **dict.fromkeys(("burger", "hamburger"), "burger"),
    **dict.fromkeys(("crepe", "crepes", "creperie", "pancake", "savory_pancakes"), "crepe"),
    **dict.fromkeys(("steak_house", "steakhouse", "steak", "grill", "meat", "barbecue"), "grill"),
    **dict.fromkeys(("seafood", "fish"), "seafood"),
    **dict.fromkeys(("japanese", "okonomiyaki", "tempura", "tonkatsu", "とんかつ", "shabu-shabu", "sukiyaki", "donburi",
                     "udon", "unagi"), "japanese"),
    **dict.fromkeys(("sushi",), "sushi"),
    **dict.fromkeys(("ramen", "ラーメン"), "ramen"),
    **dict.fromkeys(("soba", "そば"), "soba"),
    **dict.fromkeys(("yakiniku", "jingisukan"), "yakiniku"),
    **dict.fromkeys(("yakitori", "izakaya"), "izakaya"),
    **dict.fromkeys(("curry", "indian", "nepal", "nepalese", "indian_curries"), "curry"),
    **dict.fromkeys(("chinese", "gyoza", "餃子", "taiwanese", "dumpling"), "chinese"),
    **dict.fromkeys(("korean",), "korean"),
    **dict.fromkeys(("asian", "thai", "vietnamese"), "asian"),
    **dict.fromkeys(("sandwich", "kebab", "hot_dog", "fries", "tacos", "chicken"), "fast_food"),
    **dict.fromkeys(("coffee_shop", "coffee", "cafetaria", "tea"), "cafe"),
    **dict.fromkeys(("ice_cream", "cake", "dessert", "waffle"), "dessert"),
    **dict.fromkeys(("bakery", "pastry", "croissants"), "bakery"),
    "mexican": "mexican", "spanish": "spanish", "tapas": "spanish", "western": "western", "international": "western",
}
OVERTURE: dict[str, str] = {
    "restaurant": "", "theme_restaurant": "", "comfort_food_restaurant": "", "diner": "", "gastropub": "bar",
    "bar_and_grill_restaurant": "grill", "barbecue_restaurant": "grill", "steakhouse": "grill",
    "french_restaurant": "french", "bistro": "french", "brasserie": "french", "fondue_restaurant": "local",
    "italian_restaurant": "italian", "pizza_restaurant": "pizza", "burger_restaurant": "burger",
    "pancake_house": "crepe", "seafood_restaurant": "seafood", "fish_and_chips_restaurant": "seafood",
    "japanese_restaurant": "japanese", "sushi_restaurant": "sushi", "ramen_restaurant": "ramen", "sake_bar": "izakaya",
    "indian_restaurant": "curry", "sri_lankan_restaurant": "curry", "chinese_restaurant": "chinese",
    "taiwanese_restaurant": "chinese", "dumpling_restaurant": "chinese", "korean_restaurant": "korean",
    "asian_restaurant": "asian", "thai_restaurant": "asian", "vietnamese_restaurant": "asian",
    "singaporean_restaurant": "asian", "mexican_restaurant": "mexican", "taco_restaurant": "mexican",
    "spanish_restaurant": "spanish", "tapas_bar": "spanish",
    **dict.fromkeys(("european_restaurant", "american_restaurant", "german_restaurant", "swiss_restaurant",
                     "austrian_restaurant", "brazilian_restaurant", "hawaiian_restaurant"), "western"),
    **dict.fromkeys(("fast_food_restaurant", "food_truck_stand", "sandwich_shop", "doner_kebab_restaurant",
                     "hot_dog_restaurant", "chicken_restaurant"), "fast_food"),
    **dict.fromkeys(("cafe", "coffee_shop", "tea_room", "coffee_roastery", "smoothie_juice_bar"), "cafe"),
    **dict.fromkeys(("bakery", "donut_shop"), "bakery"),
    **dict.fromkeys(("dessert_shop", "ice_cream_shop", "gelato_shop", "shaved_ice_shop", "cupcake_shop",
                     "waffle_restaurant"), "dessert"),
    **dict.fromkeys(("bar", "pub", "irish_pub", "cocktail_bar", "wine_bar", "beer_bar", "whiskey_bar", "sports_bar",
                     "lounge", "hotel_bar", "speakeasy"), "bar"),
    **dict.fromkeys(("cafeteria", "buffet_restaurant", "food_court"), "food_court"),
    "vegetarian_restaurant": "vegetarian", "vegan_restaurant": "vegetarian", "soup_restaurant": "",
    "breakfast_and_brunch_restaurant": "", "salad_bar": "", "health_food_restaurant": "",
}
# In Japan this category holds yakiniku and jingisukan houses
JAPAN = {"barbecue": "yakiniku", "barbecue_restaurant": "yakiniku"}
BY_NAME = [(re.compile(pattern, re.I), kind) for pattern, kind in (
    (r"\bcr[eê]perie\b|クレープ", "crepe"), (r"\bpizz(a|as|[eé]ria)\b|ピザ|ピッツァ", "pizza"), (r"\bburgers?\b|バーガー", "burger"),
    (r"ラーメン|らーめん|拉麺|\bramen\b", "ramen"), (r"そば(?!屋根)|蕎麦|\bsoba\b", "soba"), (r"寿司|鮨|すし|\bsushi\b", "sushi"),
    (r"焼肉|焼き肉|ジンギスカン|\byakiniku\b", "yakiniku"), (r"居酒屋|焼鳥|焼き鳥|やきとり|\bizakaya\b|\byakitori\b", "izakaya"),
    (r"カレー|\bcurry\b", "curry"), (r"中華|餃子", "chinese"), (r"とんかつ|うどん|定食|お好み焼", "japanese"),
    (r"カフェ|喫茶|珈琲|コーヒー|\bcaf[eé]\b|\bcoffee\b", "cafe"), (r"ベーカリー|パン工房|\bboulangerie\b|\bbakery\b", "bakery"),
    (r"\bfondues?\b|\braclette\b|\bsavoyarde?\b", "local"), (r"\bsteak|ステーキ|\bgrill\b", "grill"),
)]
NOISE = re.compile(
    r"(restaurant|ristorante|le|la|les|l|the|bar|caf[eé]|brasserie|pizz[eé]ria|cr[eê]perie|snack|auberge|レストラン|カフェ|食堂|居酒屋)", re.I)


def name_core(name: str) -> str:
    words = re.split(r"[\s'’・\-,&()（）|/]+", unicodedata.normalize("NFKC", name))
    return plain("".join(w for w in words if not NOISE.fullmatch(w))) or plain(name)


def same_place(a: str, b: str) -> bool:
    a, b = name_core(a), name_core(b)
    if not a or not b:
        return False
    short, long = sorted((a, b), key=len)
    return a == b or (len(short) >= 4 and short in long) or SequenceMatcher(None, a, b).ratio() > 0.82


def meal_types(found: list[str], names: list[str], venue: str) -> list[str]:
    """Most telling first, each once. "Japanese" adds nothing beside "ramen", nor "café" beside "crêpes"."""
    types = list(dict.fromkeys(t for t in found if t))
    for pattern, kind in BY_NAME:
        if kind not in types and any(pattern.search(n) for n in names):
            types.append(kind)
    if VENUE_TYPES.get(venue) and VENUE_TYPES[venue] not in types:
        types.append(VENUE_TYPES[venue])
    if "japanese" in types and any(t in types for t in ("sushi", "ramen", "soba", "yakiniku", "izakaya")):
        types.remove("japanese")
    return types[:MAX_TYPES]


def osm_places(job: tuple[str, dict[str, tuple[float, float, float, float]]]) -> list[dict[str, Any]]:
    import osmium

    path, boxes = job
    wanted = osmium.filter.TagFilter(*[("amenity", a) for a in AMENITIES], *[("shop", s) for s in SHOPS])
    found: list[dict[str, Any]] = []

    def add(ref: str, lat: float, lon: float, tags: dict[str, str]) -> None:
        if tags.get("name") and any(w <= lon <= e and s <= lat <= n for w, s, e, n in boxes.values()):
            found.append({"id": ref, "lat": lat, "lon": lon, "tags": tags})

    for obj in osmium.FileProcessor(path, osmium.osm.NODE).with_filter(wanted):
        add(f"node/{obj.id}", obj.location.lat, obj.location.lon, dict(obj.tags))
    ways = osmium.FileProcessor(path, osmium.osm.NODE | osmium.osm.WAY).with_locations()
    for obj in ways.with_filter(osmium.filter.EntityFilter(osmium.osm.WAY)).with_filter(wanted):
        points = [(n.lat, n.lon) for n in obj.nodes if n.location.valid()]
        if points:
            add(f"way/{obj.id}", sum(p[0] for p in points) / len(points), sum(p[1] for p in points) / len(points),
                dict(obj.tags))
    return found


def first_url(*values: str | None) -> str | None:
    return next((v for v in values if v and re.match(r"https?://", v) and len(v) <= 140), None)


def phone(value: str | None) -> str | None:
    value = re.split(r"[;,/]", value or "")[0].strip()
    return value if re.fullmatch(r"\+?[\d\s().-]{6,24}", value) else None


def digits(value: str) -> str:
    """The number without its country or area prefix, which is written in many ways."""
    return re.sub(r"\D", "", value)[-8:]


def from_osm(row: dict[str, Any], in_japan: bool) -> dict[str, Any]:
    tags = row["tags"]
    names = {"ja": tags.get("name:ja"), "en": tags.get("name:en") or tags.get("name:ja-Latn"),
             "zh": tags.get("name:zh-Hant") or tags.get("name:zh"), "ko": tags.get("name:ko")}
    name = tags["name"].strip()
    table = {**CUISINES, **(JAPAN if in_japan else {})}
    cuisines = [c.strip().lower().replace(" ", "_") for c in re.split(r"[;,]", tags.get("cuisine", ""))]
    found = [table.get(c, "") for c in cuisines]
    if tags.get("diet:vegetarian") == "only" or tags.get("diet:vegan") == "only":
        found.append("vegetarian")
    venue = tags.get("amenity") if tags.get("amenity") in AMENITIES else tags.get("shop", "")
    return {
        "id": row["id"], "lat": row["lat"], "lon": row["lon"], "name": name,
        "names": {k: v.strip() for k, v in names.items() if v and v.strip() != name},
        "types": meal_types(found, [name, *filter(None, names.values())], venue),
        "web": first_url(tags.get("website"), tags.get("contact:website"), tags.get("contact:facebook")),
        "tel": phone(tags.get("phone") or tags.get("contact:phone")),
        "hours": tags.get("opening_hours") if len(tags.get("opening_hours", "")) <= 160 else None,
        "extras": "".join(letter for letter, on in (
            ("v", tags.get("diet:vegetarian") in ("yes", "only") or tags.get("diet:vegan") in ("yes", "only")),
            ("t", tags.get("outdoor_seating") in ("yes", "terrace", "garden")),
            ("r", tags.get("reservation") in ("required", "recommended")),
            ("a", tags.get("takeaway") in ("yes", "only")),
        ) if on),
    }


def from_overture(row: dict[str, Any], in_japan: bool) -> dict[str, Any] | None:
    category = (row.get("taxonomy") or {}).get("primary")
    name = ((row.get("names") or {}).get("primary") or "").strip()
    if (not name or category not in OVERTURE or row["confidence"] < MIN_CONFIDENCE
            or row.get("operating_status") not in (None, "open")):
        return None
    kind = (JAPAN if in_japan else {}).get(category, OVERTURE[category])
    return {
        "id": f"ov-food/{row['id']}", "lat": row["bbox"]["ymin"], "lon": row["bbox"]["xmin"], "name": name[:80], "names": {},
        "types": meal_types([kind], [name], ""), "web": first_url(*(row.get("websites") or [])),
        "tel": phone(next(iter(row.get("phones") or []), None)), "hours": None, "extras": "",
        "confidence": row["confidence"],
    }


def merge(osm: list[dict[str, Any]], overture: list[dict[str, Any]]) -> list[dict[str, Any]]:
    kept: list[dict[str, Any]] = []

    def double_of(item: dict[str, Any]) -> dict[str, Any] | None:
        for k in kept:
            far = metres(item, k)
            # Overture sometimes places a mountain restaurant at its postal address down in the village
            same_phone = item["tel"] and k["tel"] and digits(item["tel"]) == digits(k["tel"])
            if far < (8000 if same_phone else 250) and any(
                    same_place(item["name"], n) for n in (k["name"], *k["names"].values())):
                return k
            if far < 60 and item["web"] and item["web"].count("/") > 2 and site(item["web"]) == site(k["web"]):
                return k
        return None

    for item in sorted(osm, key=lambda r: r["id"]) + sorted(overture, key=lambda r: (-r["confidence"], r["id"])):
        known = double_of(item)
        if not known:
            kept.append(item)
            continue
        filled = False
        generic = {"cafe", "bar", "fast_food", "food_court"}
        if not [t for t in known["types"] if t not in generic]:
            extra = [t for t in item["types"] if t not in known["types"]]
            known["types"], filled = (extra + known["types"])[:MAX_TYPES], bool(extra)
        for key in ("web", "tel"):
            if not known[key] and item[key]:
                known[key], filled = item[key], True
        known["mixed"] = known.get("mixed") or (filled and item["id"].startswith("ov-") and not known["id"].startswith("ov-"))
    return kept


def to_row(item: dict[str, Any]) -> dict[str, Any]:
    row = {"id": item["id"], "t": item["types"], "lat": round(item["lat"], 5), "lon": round(item["lon"], 5),
           "name": item["name"], **item["names"], "hours": item["hours"], "tel": item["tel"], "web": item["web"],
           "x": item["extras"], "mixed": 1 if item.get("mixed") else None}
    return {k: v for k, v in row.items() if v}


def lines_of(geometry: dict[str, Any]) -> list[list[list[float]]]:
    return geometry["coordinates"] if geometry["type"] != "LineString" else [geometry["coordinates"]]


def mark_ski(resort: str, rows: list[dict[str, Any]]) -> None:
    """Set "ski" on the rows that can be reached on skis, and take it off the others."""
    data = json.loads((WEB / f"public/pistes/{resort}.json").read_text(encoding="utf-8"))
    pieces = [(a[1], a[0], b[1], b[0]) for f in data["pistes"]["features"] if f["properties"]["pisteType"] == "downhill"
              for line in lines_of(f["geometry"]) for a, b in zip(line, line[1:])]

    def to_piste(lat: float, lon: float) -> float:
        kx, best = 111320 * math.cos(math.radians(lat)), math.inf
        for lat1, lon1, lat2, lon2 in pieces:
            x, y = (lon1 - lon) * kx, (lat1 - lat) * 110574
            dx, dy = (lon2 - lon1) * kx, (lat2 - lat1) * 110574
            along = max(0.0, min(1.0, -(x * dx + y * dy) / (dx * dx + dy * dy or 1)))
            best = min(best, math.hypot(x + along * dx, y + along * dy))
        return best

    ends = [{"lat": p[1], "lon": p[0]} for f in data["lifts"]["features"] for line in lines_of(f["geometry"])
            for p in (line[0], line[-1])]
    stations = [end for end in ends if to_piste(end["lat"], end["lon"]) <= LIFT_WALK_M]
    for row in rows:
        row.pop("ski", None)
        far = to_piste(row["lat"], row["lon"])
        if far <= PISTE_WALK_M or any(metres(row, s) <= LIFT_WALK_M for s in stations):
            row["ski"] = max(1, round(far))


def write(resorts: dict[str, list[dict[str, Any]]]) -> None:
    resorts = {k: [r for r in rows if not NOT_FOR_GUESTS.search(r["name"])] for k, rows in resorts.items()}
    with ProcessPoolExecutor(4) as pool:
        resorts = dict(pool.map(ski_marked, resorts.items()))
    lines = []
    for resort, rows in resorts.items():
        print(resort, len(rows), "places,", sum("t" in r for r in rows), "with a meal type,",
              sum("ski" in r for r in rows), "reached on skis")
        body = ",\n".join("   " + json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in rows)
        lines.append(f"  {json.dumps(resort)}: [\n{body}\n  ]" if rows else f"  {json.dumps(resort)}: []")
    OUT.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")


def ski_marked(item: tuple[str, list[dict[str, Any]]]) -> tuple[str, list[dict[str, Any]]]:
    mark_ski(*item)
    return item


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--release", help="Overture release, for example 2026-12-16.0")
    parser.add_argument("--ski-only", action="store_true", help="only work out again what can be reached on skis")
    parser.add_argument("--only", nargs="+", default=[], help="resorts to work out again; the others keep what they have")
    parser.add_argument("--extracts", nargs="+", default=[])
    args = parser.parse_args()
    if args.ski_only:
        write(json.loads(OUT.read_text(encoding="utf-8")))
        return
    if not args.release or not args.extracts:
        parser.error("--release and the .osm.pbf extracts are needed")
    every = pack_boxes()
    boxes = {k: box for k, box in every.items() if not args.only or k in args.only}
    with ProcessPoolExecutor(4) as pool:
        osm = [row for rows in pool.map(osm_places, [(p, boxes) for p in args.extracts]) for row in rows]
    overture = download(args.release, boxes, ("phones",))
    at = lambda r: (r["bbox"]["ymin"], r["bbox"]["xmin"])  # noqa: E731
    towns = town_points([at(r) for r in overture], [at(r) for r in overture if (r.get("taxonomy") or {}).get("primary") in OVERTURE])
    overture = [r for r in overture if cell(at(r)) not in towns]
    lodging = json.loads((WEB / "src/data/lodging.json").read_text(encoding="utf-8"))
    stays = {row[0].removeprefix("ov/") for rows in lodging.values() for row in rows}
    found, totals = {}, Counter()
    for resort, (w, s, e, n) in boxes.items():
        in_japan = w > 100
        here = lambda lat, lon: s <= lat <= n and w <= lon <= e  # noqa: E731
        places = merge(
            list({r["id"]: from_osm(r, in_japan) for r in osm if here(r["lat"], r["lon"])}.values()),
            [item for r in overture if r["id"] not in stays and here(r["bbox"]["ymin"], r["bbox"]["xmin"])
             and (item := from_overture(r, in_japan))])
        rows = sorted((to_row(p) for p in places), key=lambda r: r["id"])
        totals.update(t for r in rows for t in r.get("t", []))
        found[resort] = rows
    print(totals.most_common())
    stored = json.loads(OUT.read_text(encoding="utf-8")) if args.only else {}
    write({k: found[k] if k in found else stored.get(k, []) for k in every})


if __name__ == "__main__":
    main()
