"""Rebuild all 67 ski resort offline 3D packs with roads, hiking trails, and <= 10 MB cap.

Handles both:
  - 41 resorts defined in scripts/resorts_config.json
  - 26 original resorts reconstructed from existing manifest.json + resortsCatalog.json
    (preserving their existing resortsCatalog.json metadata via skip_catalog=True)

Usage:
  python scripts/rebuild_all_packs.py --resort karuizawa-prince --resort santa-present-park
  python scripts/rebuild_all_packs.py --all
  python scripts/rebuild_all_packs.py --all --resume-from hakuba-iwatake
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import traceback
from pathlib import Path
from typing import Any

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT = SCRIPTS_DIR.parent
PUBLIC_PACKS = ROOT / "public" / "packs"
CONFIG_PATH = SCRIPTS_DIR / "resorts_config.json"
CATALOG_PATH = ROOT / "src" / "data" / "resortsCatalog.json"
REPORT_PATH = SCRIPTS_DIR / "tmp" / "rebuild_report.json"

sys.path.insert(0, str(SCRIPTS_DIR))
import build_resort_pack as brp  # noqa: E402

BACKCOUNTRY_IDS = {"asahidake", "kurodake", "hakkoda", "gassan", "sandanyama"}
MAX_PACK_BYTES = 10 * 1024 * 1024


def build_synthetic_config(pack_id: str, catalog_entry: dict[str, Any]) -> dict[str, Any]:
    manifest_path = PUBLIC_PACKS / pack_id / "manifest.json"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    props = catalog_entry.get("props", {})

    origin = manifest["origin"]
    near_r = manifest["terrain"]["heightmap"].get("radius", 4096)
    far_r = manifest["terrain"]["backdrop"].get("radius", 32000)

    return {
        "id": pack_id,
        "name": catalog_entry.get("name", pack_id),
        "jaName": catalog_entry.get("name", pack_id),
        "enName": pack_id,
        "regionName": catalog_entry.get("regionName", ""),
        "subtitle": props.get("subtitle", ""),
        "origin": {"lat": float(origin["lat"]), "lon": float(origin["lon"])},
        "nearRadius": int(near_r),
        "farRadius": int(far_r),
        "backcountryMode": pack_id in BACKCOUNTRY_IDS,
        "home": manifest.get("home"),
        "cameraPresets": manifest.get("cameraPresets"),
        "views": props.get("views", []),
    }


def load_all_targets() -> tuple[list[tuple[dict[str, Any], bool]], dict[str, Any]]:
    config_data = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    catalog_data = json.loads(CATALOG_PATH.read_text(encoding="utf-8"))
    catalog_by_id = {r["id"]: r for r in catalog_data.get("resorts", [])}
    config_by_id = {r["id"]: r for r in config_data.get("resorts", [])}

    all_pack_ids = sorted(p.name for p in PUBLIC_PACKS.iterdir() if p.is_dir())
    targets: list[tuple[dict[str, Any], bool]] = []
    for pid in all_pack_ids:
        if pid in config_by_id:
            # Always preserve existing rich catalog metadata during full rebuild
            targets.append((config_by_id[pid], True))
        elif pid in catalog_by_id:
            targets.append((build_synthetic_config(pid, catalog_by_id[pid]), True))
        else:
            print(f"WARNING: pack '{pid}' has no config or catalog entry; skipping.", flush=True)
    return targets, config_data


def main() -> int:
    parser = argparse.ArgumentParser(description="Rebuild ski resort packs with roads, trails & <=10MB cap")
    parser.add_argument("--resort", action="append", help="Specific resort ID to rebuild (repeatable)")
    parser.add_argument("--all", action="store_true", help="Rebuild all 67 packs")
    parser.add_argument("--resume-from", help="Resume --all from this resort ID (alphabetical)")
    parser.add_argument("--force-overpass", action="store_true", help="Re-query Overpass API ignoring cache")
    parser.add_argument("--only-over-mb", type=float, default=None, help="Only rebuild packs currently over this size (MiB)")
    parser.add_argument("--max-mb", type=float, default=10.0, help="Maximum allowed pack size in MiB (default 10.0)")
    parser.add_argument("--real-veg", action="store_true", help="Use Meta 1m CHM + Sentinel-2 NDVI + GSI photo for grove.bin")
    parser.add_argument("--skip-thumbs", action="store_true", help="Preserve existing 3D overview thumbnails")
    args = parser.parse_args()

    max_bytes = int(args.max_mb * 1024 * 1024)
    all_targets, config_data = load_all_targets()
    targets_by_id = {cfg["id"]: (cfg, skip_cat) for cfg, skip_cat in all_targets}

    if args.all:
        selected = list(all_targets)
    elif args.resort:
        selected = []
        for rid in args.resort:
            if rid not in targets_by_id:
                print(f"ERROR: resort '{rid}' not found in public/packs/", file=sys.stderr)
                return 1
            selected.append(targets_by_id[rid])
    else:
        parser.print_help()
        return 1

    if args.resume_from:
        idx = next((i for i, (c, _) in enumerate(selected) if c["id"] == args.resume_from), None)
        if idx is None:
            print(f"ERROR: resume target '{args.resume_from}' not in selection", file=sys.stderr)
            return 1
        selected = selected[idx:]

    if args.only_over_mb is not None:
        thresh = int(args.only_over_mb * 1024 * 1024)
        filtered = []
        for cfg, skip_cat in selected:
            pdir = PUBLIC_PACKS / cfg["id"]
            sz = sum(p.stat().st_size for p in pdir.iterdir() if p.is_file())
            if sz > thresh:
                filtered.append((cfg, skip_cat))
        selected = filtered

    print(f"=== Rebuilding {len(selected)} resort pack(s) (max={args.max_mb:.2f} MiB) ===", flush=True)

    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    results: list[dict[str, Any]] = []
    failures: list[dict[str, Any]] = []
    config_updated = False
    config_by_id = {r["id"]: r for r in config_data.get("resorts", [])}

    t0_all = time.time()
    for i, (cfg, skip_cat) in enumerate(selected, start=1):
        rid = cfg["id"]
        print(f"\n[{i}/{len(selected)}] >>> {rid}", flush=True)
        t0 = time.time()
        try:
            res = brp.build_resort(
                cfg,
                force_overpass=args.force_overpass,
                skip_catalog=skip_cat,
                max_pack_bytes=max_bytes,
                use_real_veg=args.real_veg,
                skip_thumbs=args.skip_thumbs,
            )
            res["elapsed_s"] = round(time.time() - t0, 1)
            results.append(res)

            # Update resorts_config.json if a configured resort's nearRadius was shrunk
            if rid in config_by_id and res["near_radius"] != int(config_by_id[rid].get("nearRadius", 4096)):
                config_by_id[rid]["nearRadius"] = int(res["near_radius"])
                config_updated = True
                CONFIG_PATH.write_text(json.dumps(config_data, ensure_ascii=False, indent=2), encoding="utf-8")
        except Exception as exc:
            err_info = {
                "id": rid,
                "error": str(exc),
                "traceback": traceback.format_exc(),
                "elapsed_s": round(time.time() - t0, 1),
            }
            failures.append(err_info)
            print(f"ERROR [{rid}]: {exc}", flush=True)

        report = {
            "updatedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "completed": len(results),
            "failed": len(failures),
            "totalElapsedS": round(time.time() - t0_all, 1),
            "results": results,
            "failures": failures,
        }
        REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")

    total_mb = sum(r["total_bytes"] for r in results) / (1024 * 1024)
    over_cap = [r["id"] for r in results if r["total_bytes"] > max_bytes]
    print("\n============================================================", flush=True)
    print(
        f"SUMMARY: {len(results)} ok, {len(failures)} failed | "
        f"total={total_mb:.2f} MiB | over {args.max_mb:.1f} MiB: {over_cap} | "
        f"config_updated={config_updated} | elapsed={time.time()-t0_all:.1f}s",
        flush=True,
    )
    print("============================================================", flush=True)
    return 1 if failures or over_cap else 0


if __name__ == "__main__":
    sys.exit(main())
