/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    // T-52b: installable, works offline. Everything is precached from the app's own files; the
    // service worker makes no request to another host (CLAUDE.md §6).
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Vermieter-Toolkit',
        short_name: 'Vermieter-Toolkit',
        description:
          'Betriebskostenabrechnung für kleine Vermieter – alle Daten bleiben im Browser.',
        lang: 'de',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#f7f6f2',
        theme_color: '#1d4f91',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml' },
        ],
      },
      workbox: {
        // The lazily loaded pdfmake and font chunks must work offline too.
        globPatterns: ['**/*.{js,css,html,svg,png,txt}'],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx', 'tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/core/**/*.ts'],
      exclude: ['src/core/**/*.test.ts'],
      // SPEC §8: core coverage ≥ 95 % (statements and lines). Branches are held at their current
      // level so they cannot drop unnoticed (T-54.27).
      thresholds: { statements: 95, lines: 95, functions: 95, branches: 93 },
    },
  },
});
