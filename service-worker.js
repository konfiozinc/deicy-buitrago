/* Service worker — Tarjeta digital Deicy Buitrago
 * ============================================================================
 * Estrategia: precache del ARMADOR (shell) + red con respaldo de caché.
 *
 * CAMBIOS DE KZ-DEICY-FASE1-001 (v1 → v2)
 * ---------------------------------------
 *  1. CACHE_NAME sube a v2: sin esto los visitantes seguirían viendo las
 *     imágenes PNG de 3,4 MB ya cacheadas.
 *  2. La GALERÍA deja de precargarse. Antes se descargaban 3,4 MB en la
 *     primera visita aunque nadie abriera el carrusel. Ahora cada imagen se
 *     cachea cuando se usa (estrategia cache-first de /assets/).
 *  3. Se dejan de precargar los logos pesados que el navegador no pide al
 *     pintar la tarjeta (logo-deicy.png solo se usa como og:image y como
 *     respaldo de <picture>; icon-512 solo lo lee el instalador de la PWA).
 *  4. El `catch` vacío del install desaparece: ahora cada URL se cachea por
 *     separado y un fallo se registra en consola sin tumbar el resto.
 *  5. Se añade un respaldo de navegación para que la tarjeta abra sin red.
 * ============================================================================ */

const CACHE_NAME = 'deicy-tarjeta-v2';

/* Solo el armador. La galería se cachea bajo demanda. */
const PRECACHE_URLS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './data/contenido.json',
  './favicon.svg',
  './assets/logo/logo-hero.webp'
];

/* ─────────────────────────── install ─────────────────────────── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch((err) => {
            // Un recurso que falta NO debe tumbar el precache entero,
            // pero tampoco debe desaparecer en silencio.
            console.warn('[SW] No se pudo precargar', url, '-', err && err.message);
          })
        )
      ))
      .then(() => self.skipWaiting())
  );
});

/* ─────────────────────────── activate ─────────────────────────── */
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => {
          console.info('[SW] Borrando caché anterior:', k);
          return caches.delete(k);
        })
      ))
      .then(() => self.clients.claim())
  );
});

/* ─────────────────────────── fetch ─────────────────────────── */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const esLocal = url.origin === self.location.origin;
  if (!esLocal) return;   // fuentes y terceros los gestiona el navegador

  // Imágenes y estáticos: caché primero, red después.
  if (url.pathname.includes('/assets/')) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((resp) => {
          if (resp && resp.ok) {
            const copia = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copia));
          }
          return resp;
        }).catch(() => new Response('', { status: 504, statusText: 'Sin conexión' }));
      })
    );
    return;
  }

  // Documentos y datos: red primero, caché como respaldo.
  event.respondWith(
    fetch(request).then((resp) => {
      if (resp && resp.ok) {
        const copia = resp.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(request, copia));
      }
      return resp;
    }).catch(() =>
      caches.match(request).then((cached) => {
        if (cached) return cached;
        // Si es una navegación, se entrega la tarjeta cacheada.
        if (request.mode === 'navigate') return caches.match('./index.html');
        return new Response('', { status: 504, statusText: 'Sin conexión' });
      })
    )
  );
});
