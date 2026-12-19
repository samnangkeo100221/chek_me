const CACHE_NAME = 'chak-mey-pos-v2';
const PRECACHE_URLS = [
  '/manifest.webmanifest',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
  '/favicon.ico',
];

function safeCachePut(cacheName, request, response) {
  if (!response || !response.ok || response.redirected || response.type === 'opaque') {
    return;
  }
  caches
    .open(cacheName)
    .then((cache) => cache.put(request, response))
    .catch(() => undefined);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.allSettled(
          PRECACHE_URLS.map((url) =>
            cache.add(new Request(url, { cache: 'reload' })).catch(() => undefined)
          )
        )
      )
      .catch(() => undefined)
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((oldKey) => caches.delete(oldKey).catch(() => undefined))
        )
      )
      .catch(() => undefined)
      .then(() => self.clients.claim())
  );
});

function buildOfflineResponse() {
  const html = `<!doctype html>
<html lang="km">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>អាហារដ្ឋាន ចឹកមី</title>
  <style>
    body { margin:0; min-height:100vh; display:flex; align-items:center; justify-content:center;
      background:#090b10; color:#f4f2ec; font-family:system-ui,-apple-system,sans-serif; padding:24px; text-align:center; }
    .card { max-width:340px; width:100%; background:#12161f; border:1px solid rgba(240,192,74,0.28);
      border-radius:18px; padding:24px; }
    h1 { font-size:18px; margin:0 0 8px; color:#f8de8c; }
    p { font-size:13px; color:#b5b0a2; margin:0 0 18px; line-height:1.6; }
    button { width:100%; padding:11px 16px; border:none; border-radius:12px;
      background:#eab308; color:#0b0e14; font-weight:700; font-size:14px; cursor:pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>អាហារដ្ឋាន ចឹកមី</h1>
    <p>មិនអាចភ្ជាប់អ៊ីនធឺណិតបានទេ។ សូមពិនិត្យការតភ្ជាប់អ៊ីនធឺណិត រួចចុចព្យាយាមម្ដងទៀត។</p>
    <button onclick="location.reload()">ព្យាយាមម្ដងទៀត</button>
  </div>
</body>
</html>`;
  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept API routes or cross-origin requests (keeps low-RAM devices fast & avoids CORS/SW failures)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Navigation requests: always network-first, safe fallback to cached page or Khmer offline page
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && !response.redirected) {
            safeCachePut(CACHE_NAME, request, response.clone());
          }
          return response;
        })
        .catch(async () => {
          const exact = await caches.match(request).catch(() => undefined);
          if (exact) return exact;
          const home = await caches.match('/').catch(() => undefined);
          if (home) return home;
          return buildOfflineResponse();
        })
    );
    return;
  }

  // Static app icons and Next.js hashed assets: cache-first, always return a valid Response
  if (
    url.pathname.startsWith('/pwa-') ||
    url.pathname.startsWith('/apple-touch-icon') ||
    url.pathname === '/favicon.ico' ||
    url.pathname === '/manifest.webmanifest'
  ) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            safeCachePut(CACHE_NAME, request, response.clone());
            return response;
          })
          .catch(() => Response.error());
      })
    );
    return;
  }

  // Everything else (including JS chunks): network-first so updates never break hydration
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && !response.redirected) {
          safeCachePut(CACHE_NAME, request, response.clone());
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(request).catch(() => undefined);
        return cached || Response.error();
      })
  );
});
