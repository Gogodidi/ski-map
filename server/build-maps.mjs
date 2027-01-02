// Makes the maps of the family page from the app's own map data, so that following someone needs no
// outside map service, which would learn where they are. Writes family/maps/ (not in git):
//   index.json    each map's id, bounding box and rescue number
//   <id>.json.gz  runs, lifts and place names
//   <id>.png      relief, drawn from the height data
// Also join/resorts.json, the resort names on the invite page.
// Usage: node build-maps.mjs [id ...]
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { deflateSync, gzipSync, constants } from 'node:zlib';

const root = new URL('..', import.meta.url);
const read = (path) => readFileSync(new URL(path, root));
const json = (path) => JSON.parse(read(path));
const out = new URL('family/maps/', import.meta.url);

const PISTE_TYPES = new Set(['downhill', 'connection']);
const LEVEL = { novice: 'green', easy: 'green', blue: 'blue', intermediate: 'red', advanced: 'black', expert: 'black', extreme: 'black', freeride: 'black' };

/** Ramer-Douglas-Peucker, in metres. */
function simplify(points, tolerance) {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  const kx = 111320 * Math.cos((points[0][1] * Math.PI) / 180);
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = points[a];
    const dx = (points[b][0] - ax) * kx;
    const dy = (points[b][1] - ay) * 110574;
    const length = dx * dx + dy * dy;
    let worst = tolerance;
    let at = -1;
    for (let i = a + 1; i < b; i += 1) {
      const px = (points[i][0] - ax) * kx;
      const py = (points[i][1] - ay) * 110574;
      const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
      const d = Math.hypot(px - t * dx, py - t * dy);
      if (d > worst) [worst, at] = [d, i];
    }
    if (at > 0) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Lon and lat in units of 1e-5 degrees (about a metre), each after the first as a difference. */
function pack(points) {
  const flat = [];
  let [x, y] = [0, 0];
  for (const [lon, lat] of simplify(points, 4)) {
    const [nx, ny] = [Math.round(lon * 1e5), Math.round(lat * 1e5)];
    flat.push(nx - x, ny - y);
    [x, y] = [nx, ny];
  }
  return flat;
}

function crc32(bytes) {
  let c = ~0;
  for (const b of bytes) {
    c ^= b;
    for (let k = 0; k < 8; k += 1) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function grayPng(size, pixels) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const head = Buffer.alloc(4);
    const tail = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    tail.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, tail]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 0, 0, 0, 0], 8);
  const rows = Buffer.alloc(size * (size + 1));
  for (let y = 0; y < size; y += 1) {
    rows[y * (size + 1)] = 1; // Each pixel as the difference from its left neighbour.
    for (let x = 0; x < size; x += 1) {
      rows[y * (size + 1) + 1 + x] = pixels[y * size + x] - (x ? pixels[y * size + x - 1] : 0);
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Relief lit from the north-west: light snow slopes, soft blue-grey shade once the page tints it. */
function relief({ url, width, encoding, radius }, pack) {
  if (encoding !== 'uint16-dm') throw new Error(`${pack}: height data is ${encoding}`);
  const raw = read(`web/public/packs/${pack}/${url}`);
  const heights = new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + width * width * 2));
  const size = width - 1;
  const metres = (2 * radius) / size;
  const pixels = new Uint8Array(size * size);
  const h = (x, y) => heights[Math.min(size, Math.max(0, y)) * width + Math.min(size, Math.max(0, x))] / 10;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (h(x + 1, y) - h(x - 1, y)) / (2 * metres);
      const dy = (h(x, y + 1) - h(x, y - 1)) / (2 * metres);
      // Light from up left, 45 degrees high. Flat ground comes out at 0.707.
      const light = Math.max(0, (dx * 0.5 + dy * 0.5 + 0.7071) / Math.hypot(dx, dy, 1));
      pixels[y * size + x] = Math.min(255, Math.round((Math.min(1, 0.35 + light * 0.85) * 255) / 6) * 6);
    }
  }
  return grayPng(size, pixels);
}

/** Patrol numbers from the app's own list. Only numbers with a country code: family may be abroad. */
function patrols() {
  const source = read('android/app/src/main/java/app/skiresort3d/data/safety/ResortEmergencyDirectory.kt').toString();
  const found = {};
  for (const [, id, label, phone] of source.matchAll(/"([a-z0-9-]+)" to \("([^"]+)" to "(\+[\d-]+)"\)/g)) {
    found[id] = [{ label, phone: phone.replaceAll('-', '') }];
  }
  for (const [, id, list] of source.matchAll(/"([a-z0-9-]+)" to listOf\(([^)]*)\)/g)) {
    found[id] = [...list.matchAll(/"([^"]+)" to "(\+\d+)"/g)].map(([, label, phone]) => ({ label, phone }));
  }
  if (found.paradiski?.length !== 2 || Object.keys(found).length < 20) throw new Error('rescue numbers not found');
  return found;
}

/** Each resort's name in the three languages of the apps. */
function resortNames() {
  const source = read('web/src/data/resortMetadata.ts').toString();
  const names = {};
  for (const { id, name } of json('web/src/data/resortsCatalog.json').resorts) {
    const line = new RegExp(`^\\s*'?${id}'?: \\{ ja: '([^']+)', en: (?:'([^']+)'|"([^"]+)")`, 'm').exec(source);
    names[id] = { zh: name, ja: line?.[1] ?? name, en: line?.[2] ?? line?.[3] ?? name };
  }
  return names;
}
writeFileSync(new URL('join/resorts.json', import.meta.url), JSON.stringify(resortNames()));

const wanted = process.argv.slice(2);
const phones = patrols();
const places = json('web/src/data/mapPlaces.json');
const index = [];
let bytes = 0;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
for (const file of readdirSync(new URL('web/public/pistes/', root)).sort()) {
  const id = file.replace(/\.json$/, '');
  if (!/^[a-z0-9-]+$/.test(id) || (wanted.length && !wanted.includes(id))) continue;
  if (!existsSync(new URL(`web/public/packs/${id}/manifest.json`, root))) continue;
  const manifest = json(`web/public/packs/${id}/manifest.json`);
  const data = json(`web/public/pistes/${file}`);
  const { west, south, east, north } = manifest.bbox;
  const lines = (features, extra) =>
    features
      .filter((f) => f.geometry.type === 'LineString' && f.geometry.coordinates.length > 1)
      .map((f) => ({ ...extra(f.properties), ...(f.properties.name ? { n: f.properties.name } : {}), p: pack(f.geometry.coordinates) }));
  const map = {
    bbox: [west, south, east, north],
    runs: lines(data.pistes.features.filter((f) => PISTE_TYPES.has(f.properties.pisteType)), (p) => ({ c: LEVEL[p.difficulty] ?? 'grey' })),
    lifts: lines(data.lifts.features, () => ({})),
    places: (places[id] ?? [])
      .filter((p) => p.kind !== 'lift' && p.lon > west && p.lon < east && p.lat > south && p.lat < north)
      .map(({ kind, rank, lat, lon, name, zh, en }) => ({ kind, rank, lat, lon, name, zh, en })),
  };
  const text = gzipSync(JSON.stringify(map), { level: constants.Z_BEST_COMPRESSION });
  const png = relief(manifest.terrain.heightmap, id);
  writeFileSync(new URL(`${id}.json.gz`, out), text);
  writeFileSync(new URL(`${id}.png`, out), png);
  index.push({ id, bbox: map.bbox, patrol: phones[id] ?? [] });
  bytes += text.length + png.length;
}
writeFileSync(new URL('index.json', out), JSON.stringify(index));
console.log(`${index.length} maps, ${(bytes / 1e6).toFixed(1)} MB`);
