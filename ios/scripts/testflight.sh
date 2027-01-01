#!/usr/bin/env bash
# Archive the app and upload it to TestFlight (internal and external testing).
#   APPLE_TEAM_ID=XXXXXXXXXX scripts/testflight.sh archive   # build and sign; registers the bundle ID
#   APPLE_TEAM_ID=XXXXXXXXXX scripts/testflight.sh upload    # send the archive made above
# The App Store Connect key is read from ASC_CONFIG (key_path, key_id, issuer_id) and never printed.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
: "${APPLE_TEAM_ID:?set APPLE_TEAM_ID}"
ASC_CONFIG="${ASC_CONFIG:-$HOME/.appstoreconnect/config.json}"
field() { python3 -c 'import json,os,sys; print(os.path.expanduser(json.load(open(sys.argv[1]))[sys.argv[2]]))' "$ASC_CONFIG" "$1"; }
AUTH=(-allowProvisioningUpdates
  -authenticationKeyPath "$(field key_path)"
  -authenticationKeyID "$(field key_id)"
  -authenticationKeyIssuerID "$(field issuer_id)")
ARCHIVE=build/SkiMap.xcarchive
# xcodebuild echoes its command line, key ID included
redact() { sed -E 's/(-authenticationKey[A-Za-z]+) [^ ]+/\1 [hidden]/g'; }

case "${1:-}" in
  archive)
    [[ -f SkiResort3D/Resources/WebAssets/packs/paradiski/near.bin ]] || { echo "Run sync_web_assets.py --mode trip first" >&2; exit 1; }
    xcodegen generate --spec project.yml
    xcodebuild archive -project SkiResort3D.xcodeproj -scheme SkiResort3D -configuration Release \
      -destination "generic/platform=iOS" -archivePath "$ARCHIVE" \
      DEVELOPMENT_TEAM="$APPLE_TEAM_ID" "${AUTH[@]}" 2>&1 | redact
    ;;
  upload)
    cat > build/ExportOptions.plist <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>method</key><string>app-store-connect</string>
  <key>destination</key><string>upload</string>
  <key>signingStyle</key><string>automatic</string>
  <key>teamID</key><string>${APPLE_TEAM_ID}</string>
  <key>testFlightInternalTestingOnly</key><false/>
</dict></plist>
PLIST
    xcodebuild -exportArchive -archivePath "$ARCHIVE" -exportPath build/export \
      -exportOptionsPlist build/ExportOptions.plist "${AUTH[@]}" 2>&1 | redact
    ;;
  *) echo "usage: $0 archive|upload" >&2; exit 1 ;;
esac
