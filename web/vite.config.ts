import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/**
 * With VITE_TRIP_RESORT=<id>, keep only that resort's data in dist/, make the site installable,
 * and list every file the page needs offline in offline.json.
 */
function tripBuild(resortId: string): Plugin {
  let outDir = 'dist';
  return {
    name: 'trip-build',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    transformIndexHtml: () => [
      { tag: 'link', attrs: { rel: 'manifest', href: '/app.webmanifest' }, injectTo: 'head' },
      { tag: 'link', attrs: { rel: 'apple-touch-icon', href: '/brand/apple-touch-icon.png' }, injectTo: 'head' },
      { tag: 'meta', attrs: { name: 'apple-mobile-web-app-title', content: 'Les Arcs' }, injectTo: 'head' },
    ],
    closeBundle() {
      const keepOnly = (dir: string, keep: (name: string) => boolean) => {
        for (const name of readdirSync(path.join(outDir, dir))) {
          if (!keep(name)) rmSync(path.join(outDir, dir, name), { recursive: true });
        }
      };
      keepOnly('packs', (name) => name === resortId);
      keepOnly('pistes', (name) => name === `${resortId}.json`);
      keepOnly('resorts/3d', (name) => name === 'routes' || name.startsWith(`${resortId}-`));
      keepOnly('resorts/3d/routes', (name) => name === resortId);

      const skip = /\.map$|^assets\/(ExplorePlannerPage|maplibre)|^sw\.js$|^offline\.json$/;
      const files = (readdirSync(outDir, { recursive: true, withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => path.relative(outDir, path.join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
        .filter((name) => !skip.test(name))
        .sort();
      const hash = createHash('sha256');
      let bytes = 0;
      for (const name of files) {
        const data = readFileSync(path.join(outDir, name));
        hash.update(name).update(data);
        bytes += data.length;
      }
      const version = hash.digest('hex').slice(0, 16);
      writeFileSync(
        path.join(outDir, 'offline.json'),
        JSON.stringify({ version, bytes, files: files.map((name) => `/${name}`) }),
      );
      console.log(`offline.json: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MiB`);
    },
  };
}

const tripResort = process.env.VITE_TRIP_RESORT;

export default defineConfig({
  base: '/',
  plugins: tripResort ? [tripBuild(tripResort)] : [],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
  },
  optimizeDeps: {
    include: ['maplibre-gl'],
  },
  build: {
    target: 'es2022',
    sourcemap: true,
  },
});
