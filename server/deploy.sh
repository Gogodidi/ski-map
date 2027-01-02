#!/usr/bin/env bash
# Creates (first run) or updates the team location service on Azure. Uses the current `az login`.
# No key or connection string is used: the app reads its storage with its own managed identity.
set -euo pipefail
cd "$(dirname "$0")"

GROUP=${GROUP:-rg-ski-map}
LOCATION=${LOCATION:-japaneast}
APP=${APP:-func-skimap-team}
STORAGE=${STORAGE:-stskimapteam}

if [[ "${1:-}" == "--create" ]]; then
  az storage account create -g "$GROUP" -n "$STORAGE" -l "$LOCATION" --sku Standard_LRS --kind StorageV2 \
    --min-tls-version TLS1_2 --https-only true --allow-blob-public-access false -o none
  az functionapp create -g "$GROUP" -n "$APP" --storage-account "$STORAGE" \
    --flexconsumption-location "$LOCATION" --runtime node --runtime-version 24 --instance-memory 512 \
    --maximum-instance-count 5 --https-only true --disable-app-insights true \
    --assign-identity '[system]' --deployment-storage-auth-type SystemAssignedIdentity -o none

  scope=$(az storage account show -g "$GROUP" -n "$STORAGE" --query id -o tsv)
  principal=$(az functionapp identity show -g "$GROUP" -n "$APP" --query principalId -o tsv)
  for role in "Storage Blob Data Owner" "Storage Table Data Contributor"; do
    az role assignment create --assignee-object-id "$principal" --assignee-principal-type ServicePrincipal \
      --role "$role" --scope "$scope" -o none
  done
  az storage table create --account-name "$STORAGE" -n teams --auth-mode login -o none 2>/dev/null ||
    az rest --method put --url "https://management.azure.com$scope/tableServices/default/tables/teams?api-version=2023-05-01" --body '{}' -o none
  az functionapp config appsettings set -g "$GROUP" -n "$APP" -o none --settings \
    "AzureWebJobsStorage__accountName=$STORAGE" "AzureWebJobsStorage__credential=managedidentity" \
    "TEAM_STORAGE_ACCOUNT=$STORAGE"
  az functionapp config appsettings delete -g "$GROUP" -n "$APP" -o none --setting-names AzureWebJobsStorage
  az storage account update -g "$GROUP" -n "$STORAGE" --allow-shared-key-access false -o none
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
node build-maps.mjs
cp -R src family join host.json package.json package-lock.json "$work"/
(cd "$work" && npm ci --omit=dev --no-audit --no-fund --silent && zip -qr app.zip .)
az functionapp deployment source config-zip -g "$GROUP" -n "$APP" --src "$work/app.zip" -o none
echo "https://$(az functionapp show -g "$GROUP" -n "$APP" --query 'properties.defaultHostName || defaultHostName' -o tsv)/api"
