/* Service worker del visor de senderos (PN Los Quetzales y PN Tapantí).
   - Precarga la aplicación y los datos de los dos parques (senderos, DEM, relieve, curvas, límites):
     funciona sin conexión y permite ver el otro parque antes de ir.
   - Teselas de OpenStreetMap y Esri: se guardan solo las que la persona ya vio (sin descarga masiva,
     por las políticas de uso de esos servicios), con un tope de entradas. */
'use strict';
var VERSION = '1.6.0';
var CACHE_APP = 'pnlq-app-' + VERSION;
var CACHE_TESELAS = 'pnlq-teselas-v1';
var MAX_TESELAS = 1500;

var ARCHIVOS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/estilos.css',
  'js/nucleo.js',
  'js/importar.js',
  'js/app.js',
  'vendor/leaflet/leaflet.js',
  'vendor/leaflet/leaflet.css',
  'vendor/leaflet/images/layers.png',
  'vendor/leaflet/images/layers-2x.png',
  'vendor/leaflet/images/marker-icon.png',
  'vendor/leaflet/images/marker-icon-2x.png',
  'vendor/leaflet/images/marker-shadow.png',
  'data/quetzales/senderos.geojson',
  'data/quetzales/dem.json',
  'data/quetzales/dem.bin',
  'data/quetzales/relieve.json',
  'data/quetzales/relieve.jpg',
  'data/quetzales/curvas.geojson',
  'data/quetzales/limites.geojson',
  'data/quetzales/meta.json',
  'data/tapanti/senderos.geojson',
  'data/tapanti/dem.json',
  'data/tapanti/dem.bin',
  'data/tapanti/relieve.json',
  'data/tapanti/relieve.jpg',
  'data/tapanti/curvas.geojson',
  'data/tapanti/limites.geojson',
  'data/tapanti/meta.json',
  'icons/icono-180.png',
  'icons/icono-192.png',
  'icons/icono-512.png',
  'icons/icono-maskable-512.png'
];

var HOSTS_TESELAS = ['tile.openstreetmap.org', 'server.arcgisonline.com'];

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE_APP).then(function (c) {
    // cache: 'reload' evita llenar la precarga con copias viejas de la caché HTTP del navegador
    return Promise.all(ARCHIVOS.map(function (u) {
      return fetch(new Request(u, { cache: 'reload' })).then(function (r) {
        if (!r.ok) throw new Error('Precarga fallida: ' + u + ' (' + r.status + ')');
        return c.put(u, r);
      });
    }));
  }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) {
      return k.indexOf('pnlq-app-') === 0 && k !== CACHE_APP;
    }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (ev) {
  if (ev.data === 'activar') self.skipWaiting();
});

function recortar(cache) {
  return cache.keys().then(function (ks) {
    if (ks.length <= MAX_TESELAS) return;
    var sobran = ks.slice(0, ks.length - MAX_TESELAS); // keys() devuelve en orden de inserción
    return Promise.all(sobran.map(function (k) { return cache.delete(k); }));
  });
}

function tesela(req, ev) {
  return caches.open(CACHE_TESELAS).then(function (cache) {
    return cache.match(req).then(function (guardada) {
      var red = fetch(req).then(function (r) {
        // Solo respuestas CORS válidas (no opacas): no ocupan espacio inflado ni guardan errores
        if (r && r.ok && r.type !== 'opaque') {
          var copia = r.clone();
          ev.waitUntil(cache.put(req, copia).then(function () { return recortar(cache); }));
        }
        return r;
      });
      if (guardada) {
        ev.waitUntil(red.catch(function () { /* sin red: se queda la copia */ }));
        return guardada;
      }
      return red;
    });
  });
}

self.addEventListener('fetch', function (ev) {
  var req = ev.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  if (HOSTS_TESELAS.indexOf(url.hostname) !== -1) {
    ev.respondWith(tesela(req, ev));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // La página: primero la copia guardada de esta versión. Con señal débil en el sendero, pedirla a la red
    // primero puede dejar la pantalla en blanco hasta que la conexión se rinda. Los cambios llegan igual:
    // el navegador revisa sw.js al abrir la página y la versión nueva se ofrece con el aviso «Hay una versión nueva».
    ev.respondWith(caches.match(req, { cacheName: CACHE_APP, ignoreSearch: true }).then(function (r) {
      return r || fetch(req).catch(function () {
        return caches.match('index.html', { cacheName: CACHE_APP });
      });
    }));
    return;
  }

  // Archivos propios: primero la caché de esta versión (cambian solo con una versión nueva)
  ev.respondWith(caches.match(req, { cacheName: CACHE_APP, ignoreSearch: true }).then(function (r) {
    return r || fetch(req);
  }));
});
