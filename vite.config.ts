import { defineConfig } from 'vite';

export default defineConfig({
  base: '/',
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
