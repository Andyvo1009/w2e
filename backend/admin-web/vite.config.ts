import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

// `npm run dev` passes API requests, and Google's sign-in result, to a local API.
// The Host header stays the same, so the API sees requests from its own address.
const api = { target: process.env.API_URL ?? 'http://localhost:8080', changeOrigin: false };

export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  build: {
    // The Go API embeds this folder. public/.gitkeep keeps it in Git after a build.
    outDir: '../internal/admin/dist',
    emptyOutDir: true,
    // The content security policy allows no data: scripts or styles.
    assetsInlineLimit: 0,
  },
  server: { proxy: { '/api': api, '/admin/login/google': api } },
  test: { environment: 'jsdom', setupFiles: './src/test-setup.ts', restoreMocks: true, unstubGlobals: true },
});
