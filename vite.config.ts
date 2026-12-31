import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { plannerTransport } from './agent/plannerTransport';

function normalizeBase(raw: string | undefined): string {
  const value = (raw ?? '').trim();
  if (!value || value === '/') return '/';
  if (/^https?:\/\//i.test(value)) return value.endsWith('/') ? value : `${value}/`;
  const trimmed = value.replace(/^\/+|\/+$/g, '');
  return trimmed ? `/${trimmed}/` : '/';
}

// GitHub Pages deploy builds with APP_BASE=/life-galaxy/ (see .github/workflows/pages.yml).
// Default '/' keeps local preview/tests and the Capacitor APK working at the origin root.
const base = normalizeBase(process.env.APP_BASE);

export default defineConfig(({ mode }) => ({
  base,
  plugins: [
    react(),
    ...(mode === 'planner' ? [plannerTransport()] : []),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      manifest: {
        name: 'Life Galaxy',
        short_name: 'Life Galaxy',
        description: 'Персональная Life OS: цели, задачи, привычки, заметки и итоги',
        lang: 'ru',
        theme_color: '#090e1e',
        background_color: '#090e1e',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: `${base}pwa-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${base}pwa-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${base}pwa-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        importScripts: ['check-in-notification.js'],
        navigateFallback: `${base}index.html`,
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
      },
      devOptions: { enabled: false },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'agent/**/*.test.ts'],
    passWithNoTests: true,
  },
}));
