#!/usr/bin/env python3
"""Build src/data/mapPlaces.json: the place and landmark names drawn on each resort's 3D map.

The names ship inside the app, so they work offline and need no new resort pack.
Source: .osm.pbf extracts from https://download.openstreetmap.fr/extracts/ (ODbL), for example
europe/france/rhone_alpes/savoie and asia/japan/{hokkaido,tohoku,kanto,chubu,kansai,chugoku}:

    pip install osmium
    python scripts/build_map_places.py --extracts *.osm.pbf

Peaks that a pack already lists in landmarks.json are left out here; the viewer draws both.
"""
from __future__ import annotations

import argparse
import json
import math
import re
from collections import defaultdict
from pathlib import Path
from typing import Any, Iterable

WEB = Path(__file__).resolve().parents[1]
OUT = WEB / "src/data/mapPlaces.json"

SETTLEMENTS = {"city", "town", "village"}
SMALL_PLACES = {"hamlet", "neighbourhood", "quarter", "suburb"}
NEARBY_RESORT_M = 32_000
TOWN_M = 20_000
STATION_M = 14_000

# Resort villages and neighbouring resorts worth naming, as spelled in OpenStreetMap.
# A dict value gives the name to show when the OpenStreetMap one is less familiar.
CURATED: dict[str, dict[str, Any]] = {
    "paradiski": {
        "village": [
            "Arc 1600", "Arc 1800", "Arc 1950", "Arc 2000", "Plan Peisey", "Vallandry", "Montchavin",
            "Les Coches", "Plagne Centre", "Plagne Bellecôte", "Belle Plagne", "Plagne Villages",
            "Plagne Soleil", "Plagne 1800", "Aime 2000", "Plagne Montalbert", "Champagny-en-Vanoise",
            "Villaroger", "Peisey-Nancroix", "Bourg-Saint-Maurice",
        ],
        "resort": [
            "Tignes", {"Val-d'Isère": "Val d'Isère"}, "Courchevel", {"Meribel-les-Allues": "Méribel"}, "La Rosière",
            "Sainte-Foy-Tarentaise", {"Les Avanchers-Valmorel": "Valmorel"}, "Pralognan-la-Vanoise", "Les Saisies", "Arêches",
            "Val Thorens",
        ],
    },
    "trois-vallees": {
        "village": [
            {"Courchevel": "Courchevel 1850"}, "Courchevel Moriond", "Courchevel Village", "Courchevel Le Praz",
            "La Tania", {"Meribel-les-Allues": "Méribel"}, "Méribel-Mottaret", "Méribel Village", "Brides-les-Bains",
            {"Les Ménuires": "Les Menuires"}, "Val Thorens", "Saint-Martin-de-Belleville", "Orelle", "Bozel",
            "Saint-Bon-Tarentaise",
        ],
        "resort": [
            "Champagny-en-Vanoise", "Pralognan-la-Vanoise", {"Les Avanchers-Valmorel": "Valmorel"}, "Valloire",
            "Aussois", {"Plagne Centre": "La Plagne"}, "Valfréjus",
        ],
    },
    "tignes-val-disere": {
        "village": [
            {"Val-Claret": "Val Claret"}, {"Tignes": "Tignes le Lac"}, {"le Lavachet": "Le Lavachet"},
            {"les Boisses": "Les Boisses"}, {"Tignes les Brevières": "Les Brévières"},
            {"Val-d'Isère": "Val d'Isère"}, "La Daille", "Le Fornet",
        ],
        "resort": [
            {"Arc 2000": "Les Arcs"}, "Sainte-Foy-Tarentaise", "La Rosière", {"Plagne Centre": "La Plagne"},
            "Champagny-en-Vanoise", "Pralognan-la-Vanoise", "Bonneval-sur-Arc",
        ],
    },
    "portes-du-soleil": {
        "village": [
            "Avoriaz", "Morzine", "Les Gets", "Montriond", "Les Lindarets", "Saint-Jean-d'Aulps", "Abondance",
            "La Chapelle-d'Abondance", "Châtel", "Torgon", "Morgins", "Champoussin", "Les Crosets", "Champéry",
        ],
        "resort": [
            "Flaine", "Samoëns", "Les Carroz", "Morillon", "Bernex", "Thollon-les-Mémises",
            {"Le Praz de Lys": "Praz de Lys"}, "Habère-Poche",
        ],
    },
    "chamonix": {
        "village": [
            "Les Houches", "Les Bossons", {"Chamonix-Mont-Blanc": "Chamonix"}, "Les Praz de Chamonix", "Argentière",
            "Le Tour", "Vallorcine", "Servoz", "Trient", "Finhaut",
        ],
        "resort": [
            "Flaine", "Courmayeur", "Saint-Gervais-les-Bains", "Megève", "Les Contamines-Montjoie", "Passy",
            "Combloux", "Le Châtelard",
        ],
    },
    "grand-massif": {
        "village": [
            "Flaine", "Les Carroz", "Morillon", "Samoëns", {"Samoens 1600": "Samoëns 1600"}, "Sixt-Fer-à-Cheval",
            "Magland", "Arâches-la-Frasse",
        ],
        "resort": [
            "Les Gets", "Morzine", "Avoriaz", {"Chamonix-Mont-Blanc": "Chamonix"}, "Megève", "Le Grand-Bornand",
            "La Clusaz", "Combloux", "Passy",
        ],
    },
    "alpe-dhuez": {
        "village": [
            "L'Alpe d'Huez", "Huez", "Vaujany", {"Station d'Oz en Oisans": "Oz-en-Oisans"}, "Auris en Oisans",
            "Villard-Reculas", "La Garde", "Le Bourg-d'Oisans", "Oz", "Allemond",
        ],
        "resort": [
            "Les Deux Alpes", "La Grave", "Saint-Sorlin-d'Arves", "Chamrousse", "Saint-François-Longchamp",
            "La Toussuire", "Le Corbier",
        ],
    },
    "les-2-alpes": {
        "village": [
            "Les Deux Alpes", "Venosc", "Mont-de-Lans", "Bons", "La Grave", "Mizoën", "Villar-d'Arêne",
            "Les Terrasses", "Le Freney-d'Oisans",
        ],
        "resort": [
            "L'Alpe d'Huez", "Valloire", "Saint-Sorlin-d'Arves", "Le Monêtier-les-Bains", "La Bérarde", "Vaujany",
        ],
    },
    "serre-chevalier": {
        "village": [
            "Briançon", "Chantemerle", "Villeneuve", "Le Bez", "Le Monêtier-les-Bains", "Puy-Saint-Pierre",
            "Puy-Saint-André", "Saint-Chaffrey", "La Salle-les-Alpes",
        ],
        "resort": [
            "Montgenèvre", "Puy-Saint-Vincent", "La Grave", "Valloire", "Névache", "Vallouise",
        ],
    },
}


def read_extracts(paths: Iterable[str]) -> list[dict[str, Any]]:
    """Named settlements, peaks, passes, huts, stations and ski areas in the extracts."""
    import osmium

    keys = osmium.filter.KeyFilter("place", "natural", "tourism", "railway", "mountain_pass")
    area_tags = osmium.filter.TagFilter(("landuse", "winter_sports"), ("tourism", "alpine_hut"), ("place", "hamlet"), ("place", "village"))
    found: list[dict[str, Any]] = []

    def add(kind: str, lat: float, lon: float, tags: dict[str, str]) -> None:
        found.append({"kind": kind, "lat": lat, "lon": lon, "tags": tags})

    for path in paths:
        print("reading", path, flush=True)
        nodes = osmium.FileProcessor(path, osmium.osm.NODE)
        for obj in nodes.with_filter(osmium.filter.KeyFilter("name")).with_filter(keys):
            tags = dict(obj.tags)
            lat, lon = obj.location.lat, obj.location.lon
            if tags.get("place") in SETTLEMENTS | SMALL_PLACES:
                add("village", lat, lon, tags)
            elif tags.get("natural") in ("peak", "volcano"):
                add("peak", lat, lon, tags)
            elif tags.get("natural") == "saddle" or tags.get("mountain_pass") == "yes":
                add("pass", lat, lon, tags)
            elif tags.get("tourism") == "alpine_hut":
                add("hut", lat, lon, tags)
            elif tags.get("railway") == "station":
                add("station", lat, lon, tags)
        areas = osmium.FileProcessor(path).with_areas(area_tags)
        areas = areas.with_filter(osmium.filter.EntityFilter(osmium.osm.AREA)).with_filter(area_tags)
        for obj in areas:
            tags = dict(obj.tags)
            points = [(n.lat, n.lon) for ring in obj.outer_rings() for n in ring]
            if "name" not in tags or not points:
                continue
            lat = sum(p[0] for p in points) / len(points)
            lon = sum(p[1] for p in points) / len(points)
            kind = "hut" if tags.get("tourism") == "alpine_hut" else "village" if "place" in tags else "resort"
            add(kind, lat, lon, tags)
    return found


def elevation(tags: dict[str, str]) -> float | None:
    match = re.match(r"\s*(\d+(?:[.,]\d+)?)", tags.get("ele", ""))
    return float(match.group(1).replace(",", ".")) if match else None


def positions(geometry: dict[str, Any]) -> list[list[float]]:
    def walk(value: Any) -> Iterable[list[float]]:
        if value and isinstance(value[0], (int, float)):
            yield value
        else:
            for item in value:
                yield from walk(item)
    return list(walk(geometry["coordinates"]))


def localized_resort_names() -> dict[str, dict[str, str]]:
    source = (WEB / "src/data/resortMetadata.ts").read_text(encoding="utf-8")
    block = re.search(r"RESORT_LOCALIZED_NAMES[^=]*=\s*\{(.*?)\n\};", source, re.S).group(1)
    text = r"""(?:'([^']*)'|"([^"]*)")"""
    rows = re.finditer(rf"(?:'([^']+)'|([\w-]+))\s*:\s*\{{\s*ja\s*:\s*{text}\s*,\s*en\s*:\s*{text}", block)
    return {m[1] or m[2]: {"ja": m[3] or m[4], "en": m[5] or m[6]} for m in rows}


class Picker:
    """Collects places for one resort, skipping repeated names and crowded spots."""

    def __init__(self, lat: float, lon: float) -> None:
        self.lat, self.lon = lat, lon
        self.places: list[dict[str, Any]] = []
        self.taken: list[tuple[float, float, str]] = []

    def xy(self, item: dict[str, Any]) -> tuple[float, float]:
        return ((item["lon"] - self.lon) * 111320 * math.cos(math.radians(self.lat)),
                (item["lat"] - self.lat) * 110574)

    def add(self, kind: str, item: dict[str, Any], rank: int, gap: float, name: str | None = None) -> bool:
        tags = item["tags"]
        x, y = self.xy(item)
        name = name or tags["name"]
        if any(n == name or math.hypot(x - a, y - b) < gap for a, b, n in self.taken):
            return False
        self.taken.append((x, y, name))
        place = {"kind": kind, "rank": rank, "lat": round(item["lat"], 5), "lon": round(item["lon"], 5), "name": name}
        zh = tags.get("name:zh-Hant") or tags.get("name:zh-TW")
        for key, value in (("zh", zh), ("en", tags.get("name:en"))):
            if value and value != name:
                place[key] = value
        ele = elevation(tags)
        if ele and kind in ("peak", "pass"):
            place["ele"] = round(ele)
        self.places.append(place)
        return True


def catalogue_item(resort: dict[str, Any], loc: dict[str, float], names: dict[str, dict[str, str]]) -> dict[str, Any]:
    name = names[resort["id"]]
    return {"lat": loc["lat"], "lon": loc["lon"],
            "tags": {"name": name["ja"], "name:en": name["en"], "name:zh-Hant": resort["name"]}}


def build(resort: dict[str, Any], resorts: list[dict[str, Any]], found: list[dict[str, Any]],
          locations: dict[str, Any], names: dict[str, dict[str, str]]) -> list[dict[str, Any]]:
    rid = resort["id"]
    props = resort["props"]
    pack = WEB / "public" / props["packUrl"].strip("/")
    origin = json.loads((pack / "manifest.json").read_text(encoding="utf-8"))["origin"]
    picker = Picker(origin["lat"], origin["lon"])

    runs: list[tuple[float, float]] = []
    lift_ends: list[tuple[float, float]] = []
    big_lifts: list[dict[str, Any]] = []
    for slug in props["slugs"]:
        data = json.loads((WEB / f"public/pistes/{slug}.json").read_text(encoding="utf-8"))
        for group in ("pistes", "lifts"):
            for feature in data[group]["features"]:
                coords = positions(feature["geometry"])
                xy = [picker.xy({"lon": c[0], "lat": c[1]}) for c in coords]
                runs += xy[:: max(1, len(xy) // 6)]
                if group == "lifts" and len(coords) > 1:
                    lift_ends += [xy[0], xy[-1]]
                    info = feature["properties"]
                    if info.get("liftType") in ("gondola", "cable_car", "mixed_lift") and info.get("name"):
                        middle = coords[len(coords) // 2] if len(coords) > 2 else [
                            (coords[0][0] + coords[1][0]) / 2, (coords[0][1] + coords[1][1]) / 2]
                        big_lifts.append({"lat": middle[1], "lon": middle[0], "size": math.dist(xy[0], xy[-1]),
                                          "tags": {"name": info["name"],
                                                   **{f"name:{k}": v for k, v in (info.get("names") or {}).items() if v}}})

    def near(item: dict[str, Any], points: list[tuple[float, float]]) -> float:
        x, y = picker.xy(item)
        return min((math.hypot(x - a, y - b) for a, b in points), default=math.hypot(x, y))

    around = [f for f in found if max(map(abs, picker.xy(f))) < 34_000]
    by_kind: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in around:
        by_kind[item["kind"]].append(item)

    curated = CURATED.get(rid)
    if curated:
        for kind, rank in (("village", 1), ("resort", 1)):
            for wanted in curated[kind]:
                osm_name, shown = next(iter(wanted.items())) if isinstance(wanted, dict) else (wanted, wanted)
                options = [f for f in by_kind["village"] if f["tags"]["name"] == osm_name]
                if not options:
                    raise SystemExit(f"{rid}: {osm_name} is not in the extracts")
                # Towns first: a small quarter elsewhere can share a resort's name
                best = min(options, key=lambda f: (f["tags"]["place"] not in SETTLEMENTS | {"hamlet"}, near(f, [(0, 0)])))
                picker.add(kind, best, rank, 0, shown)
    else:
        # Without named areas of its own, the resort carries its own name
        if len(props.get("regions") or []) < 2 and "(BC)" not in names[rid]["en"]:
            picker.add("resort", catalogue_item(resort, locations[rid], names), 1, 0)
        for other in resorts:
            loc = locations.get(other["id"])
            # Backcountry mountains in the catalogue are peaks, which are named separately
            if other["id"] == rid or not loc or "(BC)" in names[other["id"]]["en"]:
                continue
            item = catalogue_item(other, loc, names)
            # Runs of a neighbour can be part of this pack, and its name belongs there too
            if 1500 < math.hypot(*picker.xy(item)) < NEARBY_RESORT_M:
                picker.add("resort", item, 1, 1500)
        others = sorted(by_kind["resort"], key=lambda f: near(f, runs))
        for item in others:
            if 1500 < near(item, runs) and math.hypot(*picker.xy(item)) < NEARBY_RESORT_M:
                picker.add("resort", item, 2, 2500)
        order = {"city": 0, "town": 1, "village": 2}
        towns = [f for f in by_kind["village"] if f["tags"]["place"] in SETTLEMENTS and near(f, runs) < TOWN_M]
        count = 0
        for item in sorted(towns, key=lambda f: (order[f["tags"]["place"]], near(f, runs))):
            count += picker.add("village", item, 1 if order[item["tags"]["place"]] < 2 else 2, 1200)
            if count >= 10:
                break
        small = [f for f in by_kind["village"] if f["tags"]["place"] in SMALL_PLACES and near(f, lift_ends) < 1500]
        count = 0
        for item in sorted(small, key=lambda f: near(f, lift_ends)):
            count += picker.add("village", item, 3, 900)
            if count >= 10:
                break

    listed = {lm["ja"] for lm in json.loads((pack / "landmarks.json").read_text(encoding="utf-8"))}
    picker.taken += [(1e9, 1e9, n) for n in listed]
    peaks = [f for f in by_kind["peak"] if elevation(f["tags"]) and near(f, runs) < 2500]
    groups = (
        # Summits beside the lifts help skiers most, then the highest ones around
        ("peak", 2, sorted(peaks, key=lambda f: near(f, lift_ends)), 12, 500),
        ("peak", 2, sorted(peaks, key=lambda f: -elevation(f["tags"])), 10, 500),
        ("pass", 3, [f for f in by_kind["pass"] if near(f, runs) < 1500], 8, 500),
        ("hut", 3, [f for f in by_kind["hut"] if near(f, runs) < 3000], 10, 400),
        ("station", 2, [f for f in by_kind["station"] if near(f, runs) < STATION_M], 8, 1500),
    )
    for kind, rank, rows, most, gap in groups:
        count = 0
        for item in rows if kind == "peak" else sorted(rows, key=lambda f: near(f, runs)):
            count += picker.add(kind, item, rank, gap)
            if count >= most:
                break
    for item in sorted(big_lifts, key=lambda f: -f["size"])[:14]:
        picker.add("lift", item, 3, 250)
    return picker.places


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--only", nargs="+", default=[], help="resorts to work out again; the others keep what they have")
    parser.add_argument("--extracts", nargs="+", required=True)
    args = parser.parse_args()
    found = read_extracts(args.extracts)
    resorts = json.loads((WEB / "src/data/resortsCatalog.json").read_text(encoding="utf-8"))["resorts"]
    locations = json.loads((WEB / "src/data/resortLocations.json").read_text(encoding="utf-8"))
    names = localized_resort_names()
    stored = json.loads(OUT.read_text(encoding="utf-8")) if args.only else {}
    lines = []
    for resort in resorts:
        kept = args.only and resort["id"] not in args.only
        places = stored.get(resort["id"], []) if kept else build(resort, resorts, found, locations, names)
        print(resort["id"], len(places))
        body = ",\n".join("   " + json.dumps(p, ensure_ascii=False, separators=(",", ":")) for p in places)
        lines.append(f'  {json.dumps(resort["id"])}: [\n{body}\n  ]')
    OUT.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8")


if __name__ == "__main__":
    main()
