/* Copia de prueba del visor (rendimiento/), armada por tools/construir_rendimiento.js de la rama rendimiento/1.23.0:
   no editar a mano. Usa cachés propias («pnlqr-…») y nunca borra las del visor oficial ni las de diseno/; solo lee las
   del visor oficial para no volver a bajar los datos que ya tenga el teléfono.
   Service worker del visor de senderos (PN Los Quetzales y PN Tapantí).
   - Precarga la aplicación y los datos de los dos parques (senderos, DEM, relieve, curvas, límites):
     funciona sin conexión y permite ver el otro parque antes de ir. Desde 1.23.0 el DEM va en dem-r.bin (formato
     reversible, unos 40 % más liviano) y no se precargan las imágenes de Leaflet, que el visor no usa (sus marcadores
     son propios); dem.bin y esas imágenes siguen publicados para las copias de prueba diseno/ y diseno-grok/.
   - Actualizaciones livianas: cada archivo lleva una huella (SHA-256 de su contenido, en HUELLAS). Al instalar una
     versión nueva, los archivos cuya huella no cambió se copian de la versión guardada y solo se descarga lo que
     cambió. Todo lo que se guarda se comprueba contra su huella, así nunca se mezclan archivos de dos versiones.
   - Teselas de OpenStreetMap y Esri: se guardan solo las que la persona ya vio (sin descarga masiva,
     por las políticas de uso de esos servicios), con un tope de entradas. */
'use strict';
var VERSION = '1.23.0-p1';
var CACHE_APP = 'pnlqr-app-' + VERSION;
var CACHE_TESELAS = 'pnlqr-teselas-v1';
var MAX_TESELAS = 1500;

var ARCHIVOS = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/estilos.css',
  'js/nucleo.js',
  'js/importar.js',
  'js/idiomas.js',
  'js/i18n/en.js',
  'js/i18n/fr.js',
  'js/i18n/de.js',
  'js/i18n/it.js',
  'js/i18n/pt.js',
  'js/i18n/ru.js',
  'js/i18n/he.js',
  'js/i18n/ar.js',
  'js/i18n/fa.js',
  'js/i18n/ja.js',
  'js/i18n/zh.js',
  'js/app.js',
  '../vendor/leaflet/leaflet.js',
  '../vendor/leaflet/leaflet.css',
  '../data/quetzales/senderos.geojson',
  '../data/quetzales/dem.json',
  '../data/quetzales/dem-r.bin',
  '../data/quetzales/relieve.json',
  '../data/quetzales/relieve.jpg',
  '../data/quetzales/curvas.json',
  '../data/quetzales/limites.geojson',
  '../data/quetzales/vias.geojson',
  '../data/quetzales/meta.json',
  '../data/tapanti/senderos.geojson',
  '../data/tapanti/dem.json',
  '../data/tapanti/dem-r.bin',
  '../data/tapanti/relieve.json',
  '../data/tapanti/relieve.jpg',
  '../data/tapanti/curvas.json',
  '../data/tapanti/limites.geojson',
  '../data/tapanti/meta.json',
  '../icons/icono-180.png',
  '../icons/icono-192.png',
  '../icons/icono-512.png',
  '../icons/icono-maskable-512.png'
];

// Huellas de contenido (primeros 16 caracteres hexadecimales del SHA-256). Las genera tools/huellas.js;
// la prueba del núcleo falla si alguna no coincide con su archivo.
// HUELLAS-INICIO
var HUELLAS = {
  './': 'd909f9e1dc957168',
  'index.html': 'd909f9e1dc957168',
  'manifest.webmanifest': '28dd97e93437aca2',
  'css/estilos.css': '2a98436c9b64342c',
  'js/nucleo.js': '5f39284050b3415a',
  'js/importar.js': '144976a7b5c008f4',
  'js/idiomas.js': 'e0dd4336603c8295',
  'js/i18n/en.js': '0b87af635c9b9461',
  'js/i18n/fr.js': 'd6fb987f4fdc918c',
  'js/i18n/de.js': '86449065561aeda9',
  'js/i18n/it.js': '122c8760408b2ab7',
  'js/i18n/pt.js': 'b1f8970649d990d1',
  'js/i18n/ru.js': 'ac19d25df22ae2ed',
  'js/i18n/he.js': '4ebf27f6d220259e',
  'js/i18n/ar.js': 'a61784c2fccf9b23',
  'js/i18n/fa.js': 'eb99e77f261dcbc6',
  'js/i18n/ja.js': '819572ac6b2128ca',
  'js/i18n/zh.js': '9375a87e192dfbed',
  'js/app.js': 'b956a544277aef57',
  '../vendor/leaflet/leaflet.js': 'db49d009c841f5ca',
  '../vendor/leaflet/leaflet.css': 'a783710282418482',
  '../data/quetzales/senderos.geojson': 'c2a6ab47a31ac6ea',
  '../data/quetzales/dem.json': '64da168037ca1e5e',
  '../data/quetzales/dem-r.bin': '72d1a77bebcfa190',
  '../data/quetzales/relieve.json': 'd32f070864079d31',
  '../data/quetzales/relieve.jpg': 'abe3f212f9e0ec75',
  '../data/quetzales/curvas.json': '7fc20aff7ede27fb',
  '../data/quetzales/limites.geojson': '02f3fb88753ba9a2',
  '../data/quetzales/vias.geojson': 'ed4f4eaa986591b4',
  '../data/quetzales/meta.json': 'cd537c7894373f57',
  '../data/tapanti/senderos.geojson': '82468156c3336e07',
  '../data/tapanti/dem.json': '1405da1f80d87adf',
  '../data/tapanti/dem-r.bin': '1518f7b1353fe1c2',
  '../data/tapanti/relieve.json': 'f898ffd8ea75abd5',
  '../data/tapanti/relieve.jpg': '468f2ca7da0f66ae',
  '../data/tapanti/curvas.json': 'cc8029646c3a69a1',
  '../data/tapanti/limites.geojson': 'd7551eb12ad71ec4',
  '../data/tapanti/meta.json': 'dd10d3c76ff63981',
  '../icons/icono-180.png': 'cf443d1ca023743d',
  '../icons/icono-192.png': 'e7e49785017e4d39',
  '../icons/icono-512.png': '79d3312f69f965ee',
  '../icons/icono-maskable-512.png': '52a82ca87afec626'
};
// HUELLAS-FIN
var CLAVE_HUELLAS = 'huellas-guardadas.json'; // se escribe al final: una caché con este registro está completa

var HOSTS_TESELAS = ['tile.openstreetmap.org', 'server.arcgisonline.com'];

function hex(buf) {
  return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}
function huellaDe(resp) {
  return resp.clone().arrayBuffer().then(function (b) { return crypto.subtle.digest('SHA-256', b); })
    .then(function (d) { return hex(d).slice(0, 16); });
}

/**
 * Fuentes para no volver a bajar un archivo, en este orden:
 * 1. Lo que ya quedó guardado de esta misma versión en un intento anterior que se interrumpió (sin señal, se cerró la
 *    página): la instalación se reanuda donde quedó.
 * 2. Las versiones guardadas completas (con su registro de huellas).
 * Toda copia se comprueba contra su huella antes de usarla (guardarArchivo), así que una copia dañada o de otra versión
 * nunca entra; una caché sin registro de otra versión no se usa.
 */
/** Huellas del visor oficial con las claves como las escribe esta copia: 'data/x' → '../data/x' */
function deLaPrincipal(h) {
  var o = {};
  Object.keys(h).forEach(function (k) { if (/^(data|vendor|icons)\//.test(k)) o['../' + k] = h[k]; });
  return o;
}
function copiasPrevias(actual) {
  return caches.keys().then(function (ks) {
    var previas = ks.filter(function (k) { return (k.indexOf('pnlqr-app-') === 0 || k.indexOf('pnlq-app-') === 0) && k !== CACHE_APP; });
    return Promise.all(previas.map(function (k) {
      return caches.open(k).then(function (c) {
        return c.match(k.indexOf('pnlq-app-') === 0 ? '../' + CLAVE_HUELLAS : CLAVE_HUELLAS).then(function (r) {
          return r ? r.json().then(function (h) { return { cache: c, huellas: k.indexOf('pnlq-app-') === 0 ? deLaPrincipal(h) : h }; }) : null;
        });
      }).catch(function () { return null; });
    }));
  }).then(function (l) {
    // La caché de esta versión, a medias: cada archivo vale si su contenido coincide con la huella de esta versión
    return [{ cache: actual, huellas: HUELLAS, propia: true }].concat(l.filter(Boolean));
  });
}

function guardarArchivo(c, u, previas) {
  var esperada = HUELLAS[u];
  function bajar(peticion) {
    return fetch(peticion).then(function (r) {
      if (!r.ok) throw new Error('Precarga fallida: ' + u + ' (' + r.status + ')');
      return huellaDe(r).then(function (h) { return { r: r, bien: h === esperada }; });
    });
  }
  function descargar() {
    // Primero la dirección normal, que la página acaba de pedir: en la primera visita suele estar en la caché HTTP del
    // navegador y no se vuelve a bajar (1.23.0; antes cada archivo se pedía otra vez con ?h=, unos 850 KB repetidos).
    // Si esa copia no coincide con la huella (una versión vieja en el navegador o en la CDN) o falla, se pide como
    // antes: ?h= cambia con el contenido y cache: 'reload' va a la red.
    return bajar(u).catch(function () { return { bien: false }; }).then(function (x) {
      if (x.bien) return x;
      estadistica.segundaPeticion++;
      return bajar(new Request(u + '?h=' + esperada, { cache: 'reload' }));
    }).then(function (x) {
      if (!x.bien) throw new Error('Contenido inesperado: ' + u);
      estadistica.descargados++;
      return c.put(u, x.r);
    });
  }
  var fuentes = previas.filter(function (p) { return p.huellas[u] === esperada; });
  function probar(i) {
    if (i >= fuentes.length) return descargar();
    // Solo una falla al leer o comprobar la copia pasa a la fuente siguiente; una falla de la descarga final no se
    // repite aquí (antes de 1.23.0 el .catch también abarcaba la descarga y la repetía una vez)
    return fuentes[i].cache.match(u).then(function (r) {
      if (!r) return null;
      return huellaDe(r).then(function (h) { return h === esperada ? r : null; });
    }).catch(function () { return null; }).then(function (r) {
      if (!r) return probar(i + 1);
      estadistica.reutilizados++;
      // Ya está en esta caché y es correcto: no hace falta volver a escribirlo
      return fuentes[i].propia ? undefined : c.put(u, r);
    });
  }
  return probar(0);
}

var estadistica = { descargados: 0, reutilizados: 0, segundaPeticion: 0 };

/**
 * Avance de la instalación (1.21.0): a cada página abierta, cuántos archivos de ARCHIVOS ya quedaron guardados.
 * completo: true solo sale después de escribir y releer el registro de huellas (1.23.0): antes de eso la copia no sirve
 * sin conexión y la página no debe decir «Listo sin conexión».
 */
function avisarAvance(hechos, completo) {
  // Nunca detiene la instalación: si no hay a quién avisar, no pasa nada
  try {
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (cs) {
      cs.forEach(function (cl) { cl.postMessage({ avance: { hechos: hechos, total: ARCHIVOS.length, version: VERSION, completo: !!completo } }); });
    }).catch(function () { /* sin páginas abiertas */ });
  } catch (e) { /* navegador sin clients.matchAll */ }
}

/** Comprueba que la caché tiene todos los archivos y el registro tal como se escribió; si no, la instalación falla. */
function comprobarCompleta(c, registro) {
  return Promise.all([c.keys(), c.match(CLAVE_HUELLAS)]).then(function (r) {
    var claves = new Set(r[0].map(function (q) { return q.url; }));
    var falta = ARCHIVOS.filter(function (u) { return !claves.has(new URL(u, self.location.href).href); });
    if (falta.length) throw new Error('Faltan archivos en la copia: ' + falta.join(', '));
    if (!r[1]) throw new Error('No quedó el registro de huellas');
    return r[1].text().then(function (t) { if (t !== registro) throw new Error('El registro de huellas quedó distinto'); });
  });
}

self.addEventListener('install', function (ev) {
  ev.waitUntil(caches.open(CACHE_APP).then(function (c) {
    // Mientras se rehace, esta caché no puede figurar como completa: se quita su registro antes de empezar
    return c.delete(CLAVE_HUELLAS).then(function () { return copiasPrevias(c); }).then(function (previas) {
      var hechos = 0;
      // Archivos con el mismo contenido (la página './' e 'index.html') se obtienen una sola vez
      var grupos = {};
      ARCHIVOS.forEach(function (u) { (grupos[HUELLAS[u]] = grupos[HUELLAS[u]] || []).push(u); });
      avisarAvance(0);
      // Se espera a que cada archivo termine (bien o mal) antes de dar la instalación por fallida: así queda guardado
      // todo lo que sí llegó y el intento siguiente lo reutiliza (1.23.0)
      var errores = [];
      return Promise.all(Object.keys(grupos).map(function (h) {
        var g = grupos[h];
        return guardarArchivo(c, g[0], previas).then(function () {
          return Promise.all(g.slice(1).map(function (u) {
            return c.match(g[0]).then(function (r) { return c.put(u, r); });
          }));
        }).then(function () { hechos += g.length; avisarAvance(hechos); }, function (e) { errores.push(e); });
      })).then(function () {
        if (errores.length) throw errores[0];
        var registro = JSON.stringify(HUELLAS);
        return c.put(CLAVE_HUELLAS, new Response(registro, { headers: { 'Content-Type': 'application/json' } }))
          .then(function () { return comprobarCompleta(c, registro); });
      }).then(function () { avisarAvance(ARCHIVOS.length, true); });
    });
  }));
});

self.addEventListener('activate', function (ev) {
  ev.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) {
      return k.indexOf('pnlqr-app-') === 0 && k !== CACHE_APP;
    }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('message', function (ev) {
  if (ev.data === 'activar') self.skipWaiting();
  // Para pruebas y diagnóstico: cuántos archivos bajó y cuántos reutilizó la última instalación
  if (ev.data === 'estadistica' && ev.source) ev.source.postMessage({ estadistica: estadistica, version: VERSION });
});

/**
 * Tope de piezas guardadas (1.23.0): en vez de leer toda la lista después de cada pieza nueva (1 500 entradas por
 * pieza), se lleva la cuenta de las piezas nuevas y, solo si puede pasar el tope, se recorta una vez cuando termina la
 * tanda (ESPERA_RECORTE sin piezas nuevas). Se borran las más antiguas, como antes. Si el service worker se reinicia,
 * la cuenta se rehace con la primera tanda.
 */
var ESPERA_RECORTE = 1000;
var teselasGuardadas = null, recortePendiente = null;
function recortar(cache) {
  return cache.keys().then(function (ks) {
    teselasGuardadas = Math.min(ks.length, MAX_TESELAS);
    if (ks.length <= MAX_TESELAS) return;
    var sobran = ks.slice(0, ks.length - MAX_TESELAS); // keys() devuelve en orden de inserción
    return Promise.all(sobran.map(function (k) { return cache.delete(k); }));
  });
}
function programarRecorte(cache, nueva) {
  if (nueva && teselasGuardadas !== null) teselasGuardadas++;
  if (teselasGuardadas !== null && teselasGuardadas <= MAX_TESELAS) return Promise.resolve();
  if (!recortePendiente) {
    recortePendiente = new Promise(function (res) { setTimeout(res, ESPERA_RECORTE); }).then(function () {
      recortePendiente = null;
      return recortar(cache);
    });
  }
  return recortePendiente; // cada pieza de la tanda espera el mismo recorte (el service worker sigue activo hasta entonces)
}

function tesela(req, ev) {
  return caches.open(CACHE_TESELAS).then(function (cache) {
    return cache.match(req).then(function (guardada) {
      var red = fetch(req).then(function (r) {
        // Solo respuestas CORS válidas (no opacas): no ocupan espacio inflado ni guardan errores
        if (r && r.ok && r.type !== 'opaque') {
          var copia = r.clone();
          ev.waitUntil(cache.put(req, copia).then(function () { return programarRecorte(cache, !guardada); }));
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
