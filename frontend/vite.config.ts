import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { mapsVitePlugin } from './src/maps/vite-plugin.ts';

const backend = process.env.WEBAPP_BACKEND_URL ?? 'http://127.0.0.1:8080';

export default defineConfig({
  plugins: [react(), mapsVitePlugin()],
  server: {
    host: '127.0.0.1',
    proxy: Object.fromEntries(['/api', '/map', '/swagger'].map((path) => [path, backend])),
  },
  build: { outDir: '../dist', emptyOutDir: true },
});
