"""Re-bake route preview card thumbnails using self-hosted near.webp & OSM piste GeoJSON.

Default mode rebuilds route thumbnails missing on disk or older than 2026-12-24.
Pass --all to rebuild every route thumbnail referenced in src/data/resortsCatalog.json.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
from pathlib import Path
from typing import Any

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
PUBLIC = ROOT / "public"
CATALOG_PATH = ROOT / "src" / "data" / "resortsCatalog.json"
ROUTES_DIR = PUBLIC / "resorts" / "3d" / "routes"

METERS_PER_DEG_LAT = 110_950.0
METERS_PER_DEG_LON_EQ = 111_320.0

OUT_W = 480
OUT_H = 320
SCALE = 2  # 2x supersampling for crisp anti-aliased lines

CUTOFF_DATE = dt.date(2026, 12, 24)

DIFF_COLORS = {
    "novice": "#009858",
    "easy": "#009858",
    "intermediate": "#e23241",
    "advanced": "#101824",
    "expert": "#101824",
    "freeride": "#e07b00",
    "road": "#2563eb",
}


class Projection:
    def __init__(self, origin_lat: float, origin_lon: float) -> None:
        self.origin_lat = origin_lat
        self.origin_lon = origin_lon
        self.m_per_lon = METERS_PER_DEG_LON_EQ * math.cos(math.radians(origin_lat))

    def latlon_to_xz(self, lat: float, lon: float) -> tuple[float, float]:
        x = (lon - self.origin_lon) * self.m_per_lon
        z = (self.origin_lat - lat) * METERS_PER_DEG_LAT
        return (x, z)


def extract_lines_xz(feat: dict[str, Any], proj: Projection) -> list[list[tuple[float, float]]]:
    geom = feat.get("geometry") or {}
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    lines: list[list[tuple[float, float]]] = []
    if gtype == "LineString" and len(coords) >= 2:
        lines.append([proj.latlon_to_xz(c[1], c[0]) for c in coords])
    elif gtype == "MultiLineString":
        for seg in coords:
            if len(seg) >= 2:
                lines.append([proj.latlon_to_xz(c[1], c[0]) for c in seg])
    return lines


def draw_dashed_line(
    draw: ImageDraw.ImageDraw,
    pts: list[tuple[float, float]],
    fill: str,
    width: int,
    dash_px: float,
    gap_px: float,
    canvas_w: int,
    canvas_h: int,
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
            or min(x0, x1) > canvas_w + pad
            or max(y0, y1) < -pad
            or min(y0, y1) > canvas_h + pad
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


def compute_crop_bounds(
    focus_lines: list[list[tuple[float, float]]],
    fallback_lines: list[list[tuple[float, float]]],
    near_radius: float,
) -> tuple[float, float, float, float]:
    target = focus_lines if focus_lines else fallback_lines
    xs = [p[0] for line in target for p in line]
    zs = [p[1] for line in target for p in line]
    if not xs:
        return (-near_radius, near_radius, -near_radius, near_radius)

    x0, x1 = min(xs), max(xs)
    z0, z1 = min(zs), max(zs)
    cx = (x0 + x1) * 0.5
    cz = (z0 + z1) * 0.5
    span_w = max(x1 - x0, 1.0)
    span_h = max(z1 - z0, 1.0)

    # Pad ~45% around the route and enforce minimum 600 m width
    pad_w = span_w * 1.45
    pad_h = span_h * 1.45
    aspect = OUT_W / OUT_H  # 1.5
    if pad_w / pad_h < aspect:
        pad_w = pad_h * aspect
    else:
        pad_h = pad_w / aspect

    if pad_w < 600.0:
        pad_w = 600.0
        pad_h = pad_w / aspect

    max_span = near_radius * 2.0
    if pad_w > max_span:
        pad_w = max_span
        pad_h = pad_w / aspect
    if pad_h > max_span:
        pad_h = max_span
        pad_w = pad_h * aspect

    half_w = pad_w * 0.5
    half_h = pad_h * 0.5

    x_min = cx - half_w
    x_max = cx + half_w
    z_min = cz - half_h
    z_max = cz + half_h

    # Shift inside [-near_radius, near_radius]
    if x_min < -near_radius:
        x_max += -near_radius - x_min
        x_min = -near_radius
    if x_max > near_radius:
        x_min -= x_max - near_radius
        x_max = near_radius
    if z_min < -near_radius:
        z_max += -near_radius - z_min
        z_min = -near_radius
    if z_max > near_radius:
        z_min -= z_max - near_radius
        z_max = near_radius

    x_min = max(-near_radius, x_min)
    x_max = min(near_radius, x_max)
    z_min = max(-near_radius, z_min)
    z_max = min(near_radius, z_max)
    return (x_min, x_max, z_min, z_max)


def render_route_thumb(
    near_img: Image.Image,
    near_radius: float,
    bounds: tuple[float, float, float, float],
    pistes: list[tuple[dict[str, Any], list[list[tuple[float, float]]]]],
    lifts: list[tuple[dict[str, Any], list[list[tuple[float, float]]]]],
    focus_lines: list[list[tuple[float, float]]],
    out_path: Path,
) -> None:
    x_min, x_max, z_min, z_max = bounds
    img_w, img_h = near_img.size
    inv_span = 1.0 / (2.0 * near_radius)
    px0 = max(0, min(img_w - 1, int(round((x_min + near_radius) * inv_span * img_w))))
    px1 = max(px0 + 1, min(img_w, int(round((x_max + near_radius) * inv_span * img_w))))
    py0 = max(0, min(img_h - 1, int(round((z_min + near_radius) * inv_span * img_h))))
    py1 = max(py0 + 1, min(img_h, int(round((z_max + near_radius) * inv_span * img_h))))

    cw, ch = OUT_W * SCALE, OUT_H * SCALE
    crop = near_img.crop((px0, py0, px1, py1)).resize((cw, ch), Image.Resampling.LANCZOS)
    draw = ImageDraw.Draw(crop)

    span_x = max(1.0, x_max - x_min)
    span_z = max(1.0, z_max - z_min)

    def to_px(pt: tuple[float, float]) -> tuple[float, float]:
        return ((pt[0] - x_min) / span_x * cw, (pt[1] - z_min) / span_z * ch)

    # Background pistes (skip roads so terrain stays clean)
    for feat, lines in pistes:
        props = feat.get("properties") or {}
        ptype = props.get("pisteType")
        if ptype == "road":
            continue
        col = DIFF_COLORS.get(props.get("difficulty") or "", "#526b80")
        for line in lines:
            pts = [to_px(p) for p in line]
            if ptype == "skitour":
                draw_dashed_line(draw, pts, col, 2 * SCALE, 8.0 * SCALE, 6.0 * SCALE, cw, ch)
            else:
                draw.line(pts, fill=col, width=2 * SCALE, joint="curve")

    # Background lifts
    for _, lines in lifts:
        for line in lines:
            pts = [to_px(p) for p in line]
            draw.line(pts, fill="#6f3cbe", width=2 * SCALE, joint="curve")

    # Highlighted focus route (white casing + deep blue core)
    for line in focus_lines:
        pts = [to_px(p) for p in line]
        draw.line(pts, fill="#ffffff", width=6 * SCALE, joint="curve")
    for line in focus_lines:
        pts = [to_px(p) for p in line]
        draw.line(pts, fill="#1d5c99", width=3 * SCALE, joint="curve")

    final_img = crop.resize((OUT_W, OUT_H), Image.Resampling.LANCZOS)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    final_img.save(out_path, format="WEBP", quality=86, method=4)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--all", action="store_true", help="Rebuild all route thumbnails")
    args = parser.parse_args()

    catalog = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    referenced: set[Path] = set()
    to_build_by_resort: dict[str, tuple[dict[str, Any], list[tuple[dict[str, Any], Path]]]] = {}

    for resort in catalog.get("resorts", []):
        rid = resort["id"]
        routes = (resort.get("props") or {}).get("routes") or []
        pending: list[tuple[dict[str, Any], Path]] = []
        for route in routes:
            img_rel = route.get("image")
            if not img_rel:
                continue
            out_path = (PUBLIC / img_rel.lstrip("/")).resolve()
            referenced.add(out_path)
            needs_rebuild = args.all or (not out_path.exists())
            if not needs_rebuild:
                mtime_date = dt.date.fromtimestamp(out_path.stat().st_mtime)
                if mtime_date < CUTOFF_DATE:
                    needs_rebuild = True
            if needs_rebuild:
                pending.append((route, out_path))
        if pending:
            to_build_by_resort[rid] = (resort, pending)

    print(f"Resorts needing route thumb rebuild: {len(to_build_by_resort)}")
    total_rebuilt = 0
    missing_refs: list[tuple[str, str, list[str]]] = []

    for rid, (resort, pending) in sorted(to_build_by_resort.items()):
        props = resort.get("props") or {}
        pack_url = (props.get("packUrl") or f"/packs/{rid}/").strip("/")
        pack_dir = PUBLIC / pack_url
        manifest_path = pack_dir / "manifest.json"
        near_path = pack_dir / "near.webp"
        if not manifest_path.exists() or not near_path.exists():
            print(f"[SKIP] {rid}: missing pack manifest/near.webp")
            continue

        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
        origin = manifest["origin"]
        near_radius = float(manifest["terrain"]["heightmap"]["radius"])
        proj = Projection(float(origin["lat"]), float(origin["lon"]))

        pistes: list[tuple[dict[str, Any], list[list[tuple[float, float]]]]] = []
        lifts: list[tuple[dict[str, Any], list[list[tuple[float, float]]]]] = []
        feat_map: dict[str, list[list[tuple[float, float]]]] = {}
        all_piste_lines: list[list[tuple[float, float]]] = []

        slugs = props.get("slugs") or [rid]
        for slug in slugs:
            pj = PUBLIC / "pistes" / f"{slug}.json"
            if not pj.exists():
                continue
            data = json.loads(pj.read_text(encoding="utf-8"))
            for feat in (data.get("pistes") or {}).get("features", []):
                lines = extract_lines_xz(feat, proj)
                if not lines:
                    continue
                pistes.append((feat, lines))
                if (feat.get("properties") or {}).get("pisteType") != "road":
                    all_piste_lines.extend(lines)
                for key in (feat.get("id"), (feat.get("properties") or {}).get("id")):
                    if key:
                        feat_map.setdefault(str(key), []).extend(lines)
            for feat in (data.get("lifts") or {}).get("features", []):
                lines = extract_lines_xz(feat, proj)
                if not lines:
                    continue
                lifts.append((feat, lines))
                for key in (feat.get("id"), (feat.get("properties") or {}).get("id")):
                    if key:
                        feat_map.setdefault(str(key), []).extend(lines)

        near_img = Image.open(near_path).convert("RGB")
        try:
            for route, out_path in pending:
                req_ids: list[str] = []
                if route.get("from"):
                    req_ids.append(str(route["from"]))
                for v in route.get("via") or []:
                    if v:
                        req_ids.append(str(v))
                if route.get("to") and str(route["to"]) not in req_ids:
                    req_ids.append(str(route["to"]))

                focus_lines: list[list[tuple[float, float]]] = []
                missing_ids: list[str] = []
                for fid in req_ids:
                    if fid in feat_map:
                        focus_lines.extend(feat_map[fid])
                    else:
                        missing_ids.append(fid)

                if missing_ids:
                    missing_refs.append((rid, route.get("id", "?"), missing_ids))

                bounds = compute_crop_bounds(focus_lines, all_piste_lines, near_radius)
                render_route_thumb(near_img, near_radius, bounds, pistes, lifts, focus_lines, out_path)
                total_rebuilt += 1
            print(f"[OK] {rid}: rebuilt {len(pending)} route thumb(s)")
        finally:
            near_img.close()

    # Check orphaned old files under public/resorts/3d/routes/
    orphaned_old: list[Path] = []
    if ROUTES_DIR.exists():
        for p in sorted(ROUTES_DIR.rglob("*.webp")):
            mtime_date = dt.date.fromtimestamp(p.stat().st_mtime)
            if mtime_date < CUTOFF_DATE and p.resolve() not in referenced:
                orphaned_old.append(p)

    print(f"\nDONE: rebuilt {total_rebuilt} route thumbnail(s)")
    print(f"Routes with missing feature IDs: {len(missing_refs)}")
    for rid, rtid, mids in missing_refs:
        print(f"  MISSING {rid}/{rtid}: {mids}")
    print(f"Orphaned pre-2026-12-24 route thumbs: {len(orphaned_old)}")
    for p in orphaned_old:
        print(f"  ORPHAN {p.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
