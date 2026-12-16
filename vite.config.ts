import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'url';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const NO_WS_VITE_CLIENT = `
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style && style.parentNode) {
    style.parentNode.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) {
  return url;
}
export class ErrorOverlay extends HTMLElement {}
`;

const VIRTUAL_NO_WS_CLIENT_ID = '\0mrs-no-ws-vite-client';
const VIRTUAL_NO_WS_ENV_ID = '\0mrs-no-ws-vite-env';

function disableHmrClientWebSocketPlugin(): Plugin {
  return {
    name: 'mrs-no-hmr-websocket',
    enforce: 'pre',
    resolveId(id) {
      const cleanId = id.split('?')[0];
      if (
        cleanId === '/@vite/client' ||
        cleanId === '/@vite/client.mjs' ||
        cleanId === '@vite/client' ||
        cleanId.endsWith('/vite/dist/client/client.mjs')
      ) {
        return VIRTUAL_NO_WS_CLIENT_ID;
      }
      if (cleanId === '/@vite/env' || cleanId === '@vite/env') {
        return VIRTUAL_NO_WS_ENV_ID;
      }
      return null;
    },
    load(id) {
      if (id === VIRTUAL_NO_WS_CLIENT_ID) {
        return NO_WS_VITE_CLIENT;
      }
      if (id === VIRTUAL_NO_WS_ENV_ID) {
        return 'export {};\n';
      }
      return null;
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const cleanUrl = (req.url || '').split('?')[0];
        if (
          cleanUrl === '/@vite/client' ||
          cleanUrl === '/@vite/client.mjs' ||
          cleanUrl.endsWith('/vite/dist/client/client.mjs')
        ) {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end(NO_WS_VITE_CLIENT);
          return;
        }
        if (cleanUrl === '/@vite/env') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.end('export {};\n');
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [
      disableHmrClientWebSocketPlugin(),
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: [
          'apple-touch-icon.png',
          'icon.svg',
          'pwa-192x192.png',
          'pwa-512x512.png',
          'pwa-maskable-512x512.png',
          'mrs-logo/mrs-favicon-512.png',
          'mrs-logo/mrs-pwa-icon-192.png',
          'mrs-logo/mrs-pwa-icon-512.png',
          'mrs-logo/mrs-logo-symbol.svg',
        ],
        manifest: {
          id: '/',
          name: 'M R S — Private Communication Network',
          short_name: 'M R S',
          description:
            'Production-ready private communication network with E2EE, encrypted attachments, and WebRTC calling.',
          theme_color: '#101C35',
          background_color: '#0B1220',
          display: 'standalone',
          start_url: '/',
          scope: '/',
          icons: [
            {
              src: '/mrs-logo/mrs-pwa-icon-192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/mrs-logo/mrs-pwa-icon-512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          importScripts: ['/push-sw.js'],
          maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
          skipWaiting: true,
          clientsClaim: true,
          cleanupOutdatedCaches: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
          runtimeCaching: [
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'classic',
        },
      }),
    ],
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('.', import.meta.url)),
      },
    },
    optimizeDeps: {
      exclude: [
        'firebase',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        '@firebase/app',
        '@firebase/auth',
        '@firebase/firestore',
        '@firebase/component',
        '@firebase/util',
      ],
    },
    server: {
      hmr: false as const,
      ws: false as const,
      watch: null,
    },
  };
});
