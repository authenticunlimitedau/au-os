/**
 * AU-OS v3.0 Service Worker (sw.js)
 * Zero-Termux offline caching + optional COOP/COEP header injection for GitHub Pages fallback.
 */
const CACHE_NAME = 'au-os-v3-core-cache-v1';
const CORE_ASSETS = [
  './',
  './index.html',
  './au_core.html',
  './device_doctor.html',
  './manifest.json',
  './styles.css',
  './auth_passkey.js',
  './auto_parts_store.js',
  './mcp_host.js',
  './doctor.js',
  './core_app.js',
  './cartridges/c1_dream_studio.js',
  './cartridges/c2_device_doctor.js',
  './cartridges/c3_media_studio.js',
  './cartridges/c4_quant_gis.js',
  './cartridges/c5_ein_vault.js',
  './cartridges/c6_academy.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

function withIsolationHeaders(response) {
  if (!response || response.status === 0 || response.type === 'opaque') {
    return response;
  }
  const headers = new Headers(response.headers);
  if (!headers.has('Cross-Origin-Opener-Policy')) {
    headers.set('Cross-Origin-Opener-Policy', 'same-origin');
  }
  if (!headers.has('Cross-Origin-Embedder-Policy')) {
    headers.set('Cross-Origin-Embedder-Policy', 'require-corp');
  }
  if (!headers.has('Cross-Origin-Resource-Policy')) {
    headers.set('Cross-Origin-Resource-Policy', 'same-origin');
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) {
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return withIsolationHeaders(res);
        })
        .catch(() => cached ? withIsolationHeaders(cached) : new Response('Offline — AU-OS cached shell unavailable for this route.', { status: 503 }));

      return cached ? withIsolationHeaders(cached) : networkFetch;
    })
  );
});
