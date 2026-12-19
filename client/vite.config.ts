import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const target = process.env.SERVER_URL || 'http://localhost:4000';

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': path.resolve(__dirname, '../shared'),
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/api': { target, changeOrigin: true },
      '/socket.io': { target, ws: true, changeOrigin: true },
      // `/games/<id>/<file>` are game bundle assets (server), while
      // `/games` and `/games/:slug` are client routes (Vite SPA fallback).
      '/games': {
        target,
        changeOrigin: true,
        bypass(req) {
          const parts = (req.url || '').split('?')[0].split('/').filter(Boolean);
          if (parts.length <= 2) return req.url;
        },
      },
      '/sdk': { target, changeOrigin: true },
      '/uploads': { target, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
