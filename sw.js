// Guarda la app en el móvil para que se abra sin conexión. Los datos no pasan por aquí.
const CAJA = 'mw-app';
const APP = ['./', 'index.html', 'app.js', 'pdf.js', 'jspdf.min.js', 'fflate.min.js', 'pdf-lib.min.js', 'manifest.json', 'icono.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CAJA).then(c => c.addAll(APP.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// Primero la red (para recibir las actualizaciones); si no responde, la copia guardada.
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const clave = u.origin + u.pathname;
  e.respondWith((async () => {
    const caja = await caches.open(CAJA), guardada = await caja.match(clave);
    const red = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) caja.put(clave, r.clone()); return r; });
    if (!guardada) return red;
    const espera = new Promise(ok => setTimeout(() => ok(guardada), 4000));
    return Promise.race([red.then(r => r.ok ? r : guardada).catch(() => guardada), espera]);
  })());
});
