// Black Dragon FM — Service Worker minimalista (solo mismo origen)
// REGLA ESTRICTA: Nunca interceptar ni cachear peticiones externas (ni streams de audio ni Radio Browser API).

const SHELL_CACHE = 'black-dragon-fm-static-v5';
const PRECACHE_ASSETS = [
  '/black-dragon-icon.png',
  '/black-dragon-icon-192.png',
  '/black-dragon-icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .catch(() => {})
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== SHELL_CACHE).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Ignorar métodos distintos a GET y cualquier flujo de audio/media
  if (request.method !== 'GET' || request.destination === 'audio' || request.destination === 'video') {
    return;
  }

  const url = new URL(request.url);

  // Nunca interceptar peticiones a orígenes externos (Radio Browser, streams HTTPS, etc.)
  if (url.origin !== self.location.origin) {
    return;
  }

  // Network-First para navegación e index.html: siempre obtiene el HTML más reciente de Vercel
  const isHtmlShell =
    request.mode === 'navigate' || url.pathname === '/' || url.pathname === '/index.html';

  if (isHtmlShell) {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request).then((cached) => cached || Response.error()))
    );
  }
});
