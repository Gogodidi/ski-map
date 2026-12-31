"""Fast re-baker for public/packs/<id>/far.webp using real GSI seamlessphoto z=12.

Usage:
  python scripts/rebake_far_textures.py --resort hakkoda
  python scripts/rebake_far_textures.py --all
"""

from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

import numpy as np

SCRIPTS_DIR = Path(__file__).resolve().parent
ROOT = SCRIPTS_DIR.parent
PUBLIC_PACKS = ROOT / "public" / "packs"

sys.path.insert(0, str(SCRIPTS_DIR))
import build_resort_pack as brp  # noqa: E402


def rebake_one(pack_id: str, quality: int = 72) -> bool:
    pack_dir = PUBLIC_PACKS / pack_id
    manifest_path = pack_dir / "manifest.json"
    if not manifest_path.exists():
        print(f"SKIP [{pack_id}]: missing manifest.json", flush=True)
        return False

    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    origin = manifest["origin"]
    far_r = float(manifest.get("terrain", {}).get("backdrop", {}).get("radius", 32000.0))

    treeline_m = 1500.0
    veg_path = pack_dir / "vegetation.json"
    if veg_path.exists():
        try:
            veg = json.loads(veg_path.read_text(encoding="utf-8"))
            if isinstance(veg.get("treelineMetres"), (int, float)):
                treeline_m = float(veg["treelineMetres"])
        except Exception:
            pass

    proj = brp.Projection(origin_lat=float(origin["lat"]), origin_lon=float(origin["lon"]))
    far_lat_min, _ = proj.xz_to_latlon(0.0, far_r + 600.0)
    far_lat_max, _ = proj.xz_to_latlon(0.0, -far_r - 600.0)
    _, far_lon_min = proj.xz_to_latlon(-far_r - 600.0, 0.0)
    _, far_lon_max = proj.xz_to_latlon(far_r + 600.0, 0.0)

    t0 = time.time()
    print(f"=== Re-baking far.webp for [{pack_id}] (farR={far_r:.0f}m, treeline={treeline_m:.0f}m) ===", flush=True)

    dem12, tx12, ty12 = brp.build_gsi_mosaic("dem_png", 12, far_lat_min, far_lat_max, far_lon_min, far_lon_max, "png", is_dem=True)
    photo12, ptx12, pty12 = brp.build_gsi_mosaic("seamlessphoto", 12, far_lat_min, far_lat_max, far_lon_min, far_lon_max, "jpg", is_dem=False)

    xs_ft = np.linspace(-far_r, far_r, 2048, dtype=np.float32)
    zs_ft = np.linspace(-far_r, far_r, 2048, dtype=np.float32)
    X_ft, Z_ft = np.meshgrid(xs_ft, zs_ft)

    elev_far_2k = brp.fill_nans(brp.sample_mosaic(proj, dem12, tx12, ty12, 12, X_ft, Z_ft))
    photo_far_2k = brp.sample_mosaic(proj, photo12, ptx12, pty12, 12, X_ft, Z_ft, is_rgb=True)

    far_rgb_2k = brp.compute_baked_winter_texture(
        elev_far_2k,
        cell_m=(2.0 * far_r) / 2047.0,
        photo_rgb=photo_far_2k,
        grove_mask=None,
        piste_dist_m=None,
        water_mask=None,
        treeline_m=treeline_m,
        is_far=True,
    )
    out_path = pack_dir / "far.webp"
    brp.save_webp(out_path, far_rgb_2k, quality=quality)
    brp._update_manifest_sizes(pack_dir)
    print(f"  DONE [{pack_id}]: far.webp = {out_path.stat().st_size:,} bytes ({time.time() - t0:.1f}s)", flush=True)
    return True


def main() -> int:
    parser = argparse.ArgumentParser(description="Re-bake far.webp with real GSI seamlessphoto z=12")
    parser.add_argument("--resort", action="append", help="Resort pack ID (repeatable)")
    parser.add_argument("--all", action="store_true", help="Re-bake all packs in public/packs/")
    parser.add_argument("--quality", type=int, default=72, help="WebP quality (default 72)")
    args = parser.parse_args()

    if args.all:
        targets = sorted(p.name for p in PUBLIC_PACKS.iterdir() if p.is_dir())
    elif args.resort:
        targets = args.resort
    else:
        parser.print_help()
        return 1

    ok = 0
    for pid in targets:
        try:
            if rebake_one(pid, quality=args.quality):
                ok += 1
        except Exception as exc:
            print(f"ERROR [{pid}]: {exc}", file=sys.stderr, flush=True)
            if not args.all:
                return 1
    print(f"Finished: {ok}/{len(targets)} packs updated.", flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
