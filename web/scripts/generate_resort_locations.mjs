import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const catalogPath = path.join(rootDir, 'src', 'data', 'resortsCatalog.json');
const outPath = path.join(rootDir, 'src', 'data', 'resortLocations.json');

const catalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const locations = {};
const missing = [];

for (const resort of catalog.resorts) {
  const packUrl = resort.props?.packUrl;
  if (!packUrl) {
    missing.push(`${resort.id}: missing packUrl`);
    continue;
  }
  const cleanPack = packUrl.replace(/^\/+/, '');
  const manifestPath = path.join(rootDir, 'public', cleanPack, 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    missing.push(`${resort.id}: missing ${manifestPath}`);
    continue;
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const lat = manifest.origin?.lat;
  const lon = manifest.origin?.lon;
  if (typeof lat !== 'number' || typeof lon !== 'number') {
    missing.push(`${resort.id}: missing origin lat/lon`);
    continue;
  }

  const rawMin = manifest.terrain?.heightmap?.min;
  const rawMax = manifest.terrain?.heightmap?.max;
  const homeY = manifest.home?.y;

  const botEle = typeof rawMin === 'number' && Number.isFinite(rawMin) ? Math.round(rawMin) : 600;
  const topEle =
    typeof rawMax === 'number' && Number.isFinite(rawMax)
      ? Math.round(rawMax)
      : Math.max(botEle + 400, 1200);
  const midEle =
    typeof homeY === 'number' && Number.isFinite(homeY) && homeY >= botEle && homeY <= topEle
      ? Math.round(homeY)
      : Math.round((botEle + topEle) / 2);

  locations[resort.id] = {
    lat: Math.round(lat * 100000) / 100000,
    lon: Math.round(lon * 100000) / 100000,
    botEle: manifest.skiElevations?.bot ?? botEle,
    midEle: manifest.skiElevations?.mid ?? midEle,
    topEle: manifest.skiElevations?.top ?? topEle,
  };
}

if (missing.length > 0) {
  console.error('Missing manifest data:', missing);
  process.exit(1);
}

fs.writeFileSync(outPath, JSON.stringify(locations, null, 2) + '\n', 'utf8');
console.log(`Generated ${Object.keys(locations).length} resort locations -> ${outPath}`);
