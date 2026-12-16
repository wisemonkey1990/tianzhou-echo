import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  // relative base so the build works from any sub-path (artifact host, Pages, a server folder)
  base: './',
  resolve: {
    alias: { three: fileURLToPath(new URL('./vendor/three.module.min.js', import.meta.url)) },
  },
  server: { port: 8123 },
  build: {
    target: 'es2022', // the game uses top-level await
    assetsDir: 'js', // public/assets holds the 3D models
    chunkSizeWarningLimit: 3000,
  },
});
