#!/usr/bin/env python3
"""Copy one release's notes and art from android/ into the iOS "What's New" resources.

Usage: python3 scripts/sync_whats_new.py 1.4.0-10      (needs Pillow)
The argument is version-build. Older releases are removed: the app only shows the one it is.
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
    release = sys.argv[1]
    notes = REPO / f"android/release-notes/{release}.json"
    art = {
        f"{release}-art{suffix}.jpg": REPO / f"android/release-cards/{release}-art{suffix}.png"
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
