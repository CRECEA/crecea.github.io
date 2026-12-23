// Guarda la app en el teléfono para abrirla sin internet. Sube VERSION en cada publicación.
const VERSION = 'crecea-3';
const ARCHIVOS = ['./', 'estilos.css', 'portada.js', 'app.js', 'logica.js', 'db.js', 'fusion.js', 'sincro.js', 'importa.js', 'nube.js', 'config.js', 'firebase/base.js', 'firebase/ia.js', 'firebase/comun.js', 'outfit.woff2', 'manifest.webmanifest', 'iconos/icono.svg', 'iconos/192.png', 'iconos/512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(VERSION).then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('crecea-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'actualizar') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(VERSION).then((c) => c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
