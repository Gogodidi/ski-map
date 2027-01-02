#!/usr/bin/env python3
"""Copy one version's notes and art from android/ into the iOS "What's New" resources.

Usage: python3 scripts/sync_whats_new.py 1.2.0      (needs Pillow)
Older versions are removed: the app only shows the version it is.
"""
import shutil
import sys
from pathlib import Path

from PIL import Image

REPO = Path(__file__).resolve().parents[2]
TARGET = REPO / "ios/SkiResort3D/Resources/WhatsNew"


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    version = sys.argv[1]
    notes = REPO / f"android/release-notes/{version}.json"
    art = {
        f"{version}-art{suffix}.jpg": REPO / f"android/release-cards/{version}-art{suffix}.png"
        for suffix in ("", "-dark")
    }
    missing = [str(p.relative_to(REPO)) for p in (notes, *art.values()) if not p.is_file()]
    if missing:
        sys.exit("Missing: " + ", ".join(missing))
    for old in TARGET.glob("*.*.*"):
        old.unlink()
    shutil.copyfile(notes, TARGET / notes.name)
    for name, source in art.items():
        Image.open(source).convert("RGB").save(TARGET / name, quality=88, optimize=True)
    print("Updated", TARGET.relative_to(REPO))


if __name__ == "__main__":
    main()
