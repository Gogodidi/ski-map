#!/usr/bin/env python3
"""Publish a signed APK to the download page, which is also the app's update feed.

Run on the Mac that holds the signing key, signed in with `az login`:

    python3 scripts/publish_release.py --apk signed.apk --ios-ready            # check only
    python3 scripts/publish_release.py --apk signed.apk --ios-ready --publish

To change only the page, without a new version:

    python3 scripts/publish_release.py --page-only --publish

Both platforms ship the same version and build together, so this refuses to run when ios/project.yml
has another one, and --ios-ready confirms that the iPhone build is on TestFlight. When the owner
decides that Android may go out first, pass --android-first instead.
No key or password is read: uploads use the signed-in Azure account.
"""
import argparse
import hashlib
import json
import re
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from pathlib import Path

ANDROID = Path(__file__).resolve().parents[1]
ACCOUNT = "stskimap"
SIGNER_SHA256 = "b749fb3d570f9cda9b9c9a31e1f6bde2e8d567b909c9bbc81d980529eff957c1"
LOCALES = ("zh-TW", "ja", "en", "fr")
TYPES = {".html": "text/html; charset=utf-8", ".json": "application/json; charset=utf-8",
         ".jpg": "image/jpeg", ".png": "image/png"}


def find(pattern: str, path: Path) -> str:
    match = re.search(pattern, path.read_text(encoding="utf-8"), re.M)
    if not match:
        sys.exit(f"Cannot find {pattern} in {path}")
    return match.group(1)


def signer_sha256(apk: Path, apksigner: str) -> str:
    cmd = ["java", "-jar", apksigner] if apksigner.endswith(".jar") else [apksigner]
    out = subprocess.run([*cmd, "verify", "--print-certs", str(apk)], check=True, capture_output=True, text=True).stdout
    digests = set(re.findall(r"certificate SHA-256 digest: ([0-9a-f]{64})", out))
    if len(digests) != 1:
        sys.exit(f"Expected one signer, found {digests}")
    return digests.pop()


def build_feed(base: str, apk: Path, version: str, code: int, name: str, notes: dict) -> dict:
    data = apk.read_bytes()
    return {
        "schemaVersion": 1,
        "versionCode": code,
        "versionName": version,
        "apkUrl": f"{base}/ski-map-{name}.apk",
        "sizeBytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "releaseNotes": notes["en"],
        "releaseNotesByLocale": {k: notes[k] for k in LOCALES},
    }


def upload(path: Path, name: str, content_type: str, cache: str, overwrite: bool = True) -> None:
    subprocess.run(["az", "storage", "blob", "upload", "--account-name", ACCOUNT, "--auth-mode", "login",
                    "--container-name", "$web", "--file", str(path), "--name", name,
                    "--content-type", content_type, "--content-cache-control", cache,
                    "--overwrite", str(overwrite).lower(), "--only-show-errors", "--output", "none"], check=True)


def main() -> None:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--apk", type=Path)
    p.add_argument("--page-only", action="store_true", help="upload only the files in site/")
    p.add_argument("--apksigner", default="apksigner", help="apksigner command or apksigner.jar")
    p.add_argument("--ios-ready", action="store_true", help="the same version is on TestFlight")
    p.add_argument("--android-first", action="store_true", help="the owner agreed to release Android before iOS")
    p.add_argument("--publish", action="store_true", help="upload; without it, only check")
    a = p.parse_args()
    if a.page_only:
        for f in sorted((ANDROID / "site").iterdir()):
            print(f.name)
            if a.publish:
                upload(f, f.name, TYPES[f.suffix], "no-cache")
        print("Uploaded the page." if a.publish else "Checked. Nothing was uploaded.")
        return
    if not a.apk:
        p.error("--apk is required")

    gradle = ANDROID / "app/build.gradle.kts"
    version, code = find(r'versionName = "([^"]+)"', gradle), int(find(r"versionCode = (\d+)", gradle))
    ios = find(r'MARKETING_VERSION:\s*"([^"]+)"', ANDROID.parent / "ios/project.yml")
    ios_build = int(find(r"CURRENT_PROJECT_VERSION:\s*\"?(\d+)", ANDROID.parent / "ios/project.yml"))
    if (ios, ios_build) != (version, code):
        sys.exit(f"Android is {version} ({code}) but iOS is {ios} ({ios_build}). Release both with the same numbers.")
    # Same rule as releaseName in app/build.gradle.kts
    name = f"{version}-{code}" if code > 9 else version
    if a.publish and not (a.ios_ready or a.android_first):
        sys.exit("Publish together with the iPhone build: pass --ios-ready once it is on TestFlight.")
    base = find(r"^updateBaseUrl=(https://\S+?)/?$", ANDROID / "gradle.properties")
    notes = json.loads((ANDROID / f"release-notes/{name}.json").read_text(encoding="utf-8"))
    # The owner wants a picture with every version, so a release without one stops here
    cards = [ANDROID / f"release-cards/{name}{suffix}.png" for suffix in ("", "-dark", "-art", "-art-dark")]
    if missing := [c.name for c in cards if not c.is_file()]:
        sys.exit(f"Missing in release-cards/: {', '.join(missing)}")
    if signer_sha256(a.apk, a.apksigner) != SIGNER_SHA256:
        sys.exit("Signed with another key: installed apps could not update.")

    with zipfile.ZipFile(a.apk) as z:
        manifest = z.read("AndroidManifest.xml")
        if (z.read("assets/whats_new/art.png") != cards[2].read_bytes()
                or z.read("assets/whats_new/notes.json") != (ANDROID / f"release-notes/{name}.json").read_bytes()):
            sys.exit("The APK does not show this build's notes and picture. Build it again.")
    if version.encode("utf-16-le") not in manifest and version.encode() not in manifest:
        sys.exit(f"The APK is not version {version}. Build it again.")

    feed = build_feed(base, a.apk, version, code, name, notes)
    print(json.dumps(feed, ensure_ascii=False, indent=2))
    if not a.publish:
        print("Checked. Nothing was uploaded.")
        return

    # The feed goes last, so no phone hears about a version before its file is there
    apk_name = feed["apkUrl"].rsplit("/", 1)[1]
    upload(a.apk, apk_name, "application/vnd.android.package-archive", "public, max-age=31536000, immutable", overwrite=False)
    for f in sorted((ANDROID / "site").iterdir()):
        upload(f, f.name, TYPES[f.suffix], "no-cache")
    for c in cards[:2]:
        upload(c, f"whats-new-{c.name}", TYPES[c.suffix], "no-cache")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "app_version.json"
        path.write_text(json.dumps(feed, ensure_ascii=False, indent=2), encoding="utf-8")
        upload(path, path.name, TYPES[".json"], "no-cache")

    with urllib.request.urlopen(feed["apkUrl"], timeout=300) as r:
        if hashlib.sha256(r.read()).hexdigest() != feed["sha256"]:
            sys.exit("The uploaded APK does not match. Check the download page now.")
    print(f"Published {version} ({code}) at {base}/")


if __name__ == "__main__":
    main()
