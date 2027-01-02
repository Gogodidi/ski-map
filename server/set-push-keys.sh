#!/usr/bin/env bash
# Puts the two push keys into the service's settings on Azure. Uses the current `az login`.
#   ./set-push-keys.sh <folder>
# The folder holds Google's service account key (*.json) and Apple's AuthKey_<key id>.p8.
# It must be outside this repository, which is public. Nothing of the keys is printed.
set -euo pipefail
GROUP=${GROUP:-rg-ski-map}
APP=${APP:-func-skimap-team}
TEAM_ID=${TEAM_ID:-K4XBCN3483}
TOPIC=${TOPIC:-com.ericlin.skimap}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
umask 077
node - "${1:?folder with the keys}" "$TEAM_ID" "$TOPIC" "$work/settings.json" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
const { createPrivateKey } = require('node:crypto');
const [folder, teamId, topic, out] = process.argv.slice(2);
const files = fs.readdirSync(folder);
const only = (what, list) => {
  if (list.length !== 1) throw new Error(`${what}: found ${list.length}, need exactly 1`);
  return list[0];
};
const read = (name) => fs.readFileSync(path.join(folder, name), 'utf8');
const google = only('service account key', files.filter((f) => f.endsWith('.json') && JSON.parse(read(f)).type === 'service_account'));
const apple = only('AuthKey_*.p8', files.filter((f) => /^AuthKey_[A-Z0-9]{10}\.p8$/.test(f)));
createPrivateKey(JSON.parse(read(google)).private_key);
createPrivateKey(read(apple));
const base64 = (name) => Buffer.from(read(name)).toString('base64');
fs.writeFileSync(out, JSON.stringify({
  PUSH_FCM_KEY: base64(google),
  PUSH_APNS_KEY: base64(apple),
  PUSH_APNS_KEY_ID: apple.slice(8, 18),
  PUSH_APNS_TEAM_ID: teamId,
  PUSH_APNS_TOPIC: topic,
}));
JS
az functionapp config appsettings set -g "$GROUP" -n "$APP" -o none --settings "@$work/settings.json"
echo "Push keys set on $APP."
