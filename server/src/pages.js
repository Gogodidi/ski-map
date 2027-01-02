import { readFileSync, readdirSync } from 'node:fs';

const TYPES = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', json: 'application/json', png: 'image/png' };

/** Everything comes from this service itself, so no one else learns that the page is open, or where the skier is. */
const PAGE_HEADERS = {
  'Content-Security-Policy':
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
};

/** The family page and its maps. Only files that are there at the start can be asked for. */
export function loadPages(folder = new URL('../family/', import.meta.url)) {
  const files = new Map();
  const add = (dir, maxAge) => {
    let names = [];
    try {
      names = readdirSync(new URL(dir, folder));
    } catch {
      // No maps built: the page then shows the position without one.
    }
    for (const name of names) {
      const [, plain, ext, gz] = /^([a-z0-9-]+)\.(html|css|js|json|png)(\.gz)?$/.exec(name) ?? [];
      if (!plain) continue;
      const path = name === 'index.html' ? 'family' : `family/${dir}${plain}.${ext}`;
      files.set(path, {
        url: new URL(dir + name, folder),
        type: TYPES[ext],
        headers: { ...PAGE_HEADERS, 'Cache-Control': `public, max-age=${maxAge}`, ...(gz ? { 'Content-Encoding': 'gzip' } : {}) },
      });
    }
  };
  add('', 300);
  add('maps/', 86400);
  return (path) => {
    const file = files.get(path);
    if (!file) return null;
    file.bytes ??= readFileSync(file.url);
    return { status: 200, bytes: file.bytes, type: file.type, headers: file.headers };
  };
}
