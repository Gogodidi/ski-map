/**
 * Capture clean 1280x694 frontal 3D overview thumbnails for all ski resorts
 * using headless Chrome via CDP (zero extra npm dependencies, Node 22+ built-in WebSocket).
 *
 * Usage:
 *   node scripts/capture_resort_thumbs.mjs --resort niseko-united --resort furano
 *   node scripts/capture_resort_thumbs.mjs --all
 *   node scripts/capture_resort_thumbs.mjs --all --resume-from hakuba-iwatake
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CATALOG_PATH = path.join(ROOT, 'src', 'data', 'resortsCatalog.json');
const OUT_DIR = path.join(ROOT, 'public', 'resorts', '3d');
const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
];

const WIDTH = 1280;
const HEIGHT = 694;
const DEBUG_PORT = 9229;

function parseArgs(argv) {
  const args = { resorts: [], all: false, resumeFrom: null, baseUrl: 'http://127.0.0.1:5173', timeoutMs: 30000 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--resort' && argv[i + 1]) args.resorts.push(argv[++i]);
    else if (a === '--all') args.all = true;
    else if (a === '--resume-from' && argv[i + 1]) args.resumeFrom = argv[++i];
    else if (a === '--base-url' && argv[i + 1]) args.baseUrl = argv[++i].replace(/\/$/, '');
    else if (a === '--timeout-ms' && argv[i + 1]) args.timeoutMs = Number(argv[++i]);
  }
  return args;
}

function findBrowser() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error('No Chrome/Edge executable found.');
}

async function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForCdp(port, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (res.ok) {
        const list = await res.json();
        const page = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl);
        if (page) return page.webSocketDebuggerUrl;
      }
    } catch {
      // Wait for browser startup
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for CDP on port ${port}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      }
    });
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // Ignore
    }
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const catalog = JSON.parse(fs.readFileSync(CATALOG_PATH, 'utf8'));
  const allIds = catalog.resorts.map((r) => r.id).sort();

  let targets = args.all ? allIds : args.resorts;
  if (targets.length === 0) {
    console.error('Usage: node scripts/capture_resort_thumbs.mjs --all | --resort <id> [...]');
    process.exit(1);
  }
  if (args.resumeFrom) {
    const idx = targets.indexOf(args.resumeFrom);
    if (idx < 0) throw new Error(`resume-from id not found: ${args.resumeFrom}`);
    targets = targets.slice(idx);
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browserPath = findBrowser();
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ski3d-thumbs-'));

  console.log(`Launching browser: ${browserPath}`);
  console.log(`Targets: ${targets.length} resort(s), viewport ${WIDTH}x${HEIGHT}, base=${args.baseUrl}`);

  const proc = spawn(
    browserPath,
    [
      '--headless=new',
      `--remote-debugging-port=${DEBUG_PORT}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      '--hide-scrollbars',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--disable-gpu-sandbox',
      '--no-first-run',
      '--no-default-browser-check',
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let client;
  const failures = [];
  const tStart = Date.now();

  try {
    const wsUrl = await waitForCdp(DEBUG_PORT);
    client = new CdpClient(wsUrl);
    await client.ready;

    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });

    for (let i = 0; i < targets.length; i++) {
      const id = targets[i];
      const t0 = Date.now();
      const url = `${args.baseUrl}/?resort=${encodeURIComponent(id)}&thumbCapture=1&ui=clean`;
      try {
        await client.send('Runtime.evaluate', { expression: 'window.__THUMB_READY = false; window.__THUMB_ERROR = false;' });
        await client.send('Page.navigate', { url });

        const deadline = Date.now() + args.timeoutMs;
        let ready = false;
        while (Date.now() < deadline) {
          await sleep(250);
          const ev = await client.send('Runtime.evaluate', {
            expression: '({ r: !!window.__THUMB_READY, e: !!window.__THUMB_ERROR })',
            returnByValue: true,
          });
          const val = ev?.result?.value;
          if (val?.e) throw new Error('Viewer reported failed state');
          if (val?.r) {
            ready = true;
            break;
          }
        }
        if (!ready) throw new Error(`Timed out after ${args.timeoutMs}ms waiting for __THUMB_READY`);

        let buf = Buffer.alloc(0);
        for (let attempt = 0; attempt < 4; attempt++) {
          const shot = await client.send('Page.captureScreenshot', {
            format: 'webp',
            quality: 88,
          });
          buf = Buffer.from(shot.data, 'base64');
          if (buf.length >= 30_000) break;
          await sleep(1200);
        }
        const outPath = path.join(OUT_DIR, `${id}-overview.webp`);
        fs.writeFileSync(outPath, buf);
        const dt = ((Date.now() - t0) / 1000).toFixed(1);
        console.log(`[${i + 1}/${targets.length}] OK ${id} -> ${(buf.length / 1024).toFixed(1)} KiB (${dt}s)`);
      } catch (err) {
        failures.push({ id, error: err.message });
        console.error(`[${i + 1}/${targets.length}] FAIL ${id}: ${err.message}`);
      }
    }
  } finally {
    client?.close();
    try {
      proc.kill();
    } catch {
      // Ignore
    }
    await sleep(400);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // Ignore temp cleanup error
    }
  }

  const totalS = ((Date.now() - tStart) / 1000).toFixed(1);
  console.log(`\nDONE: ${targets.length - failures.length}/${targets.length} ok, ${failures.length} failed (${totalS}s)`);
  if (failures.length > 0) {
    console.error('Failures:', failures);
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
