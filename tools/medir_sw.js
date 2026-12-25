#!/usr/bin/env node
// Mide el service worker del visor (sw.js) fuera del navegador, con una Cache Storage, una caché HTTP y una red
// simuladas. Sirve para comparar dos versiones del visor con los mismos escenarios (1.23.0, auditoría de rendimiento).
// No es una medición de un teléfono: cuenta peticiones y bytes, y comprueba qué se anuncia a la página.
// Bytes: los archivos de texto se cuentan comprimidos con gzip -9 (GitHub Pages los sirve con gzip) y las imágenes
// tal cual; es una estimación del tráfico, no una lectura de la red.
// Uso: node tools/medir_sw.js <raíz del visor> [salida.json]
'use strict';
var fs = require('fs'), path = require('path'), vm = require('vm'), zlib = require('zlib'), os = require('os');
var raiz = path.resolve(process.argv[2] || path.join(__dirname, '..'));
var BASE = 'https://ejemplo.test/BTMM-Trails/';

var tamanos = {};
function bytesHTTP(rel) {
  if (rel in tamanos) return tamanos[rel];
  var b = fs.readFileSync(path.join(raiz, rel));
  return (tamanos[rel] = /\.(png|jpe?g)$/i.test(rel) ? b.length : zlib.gzipSync(b, { level: 9 }).length);
}

// ── Cache Storage simulada; puede fallar al escribir una clave dada ──
function crearCaches(opc) {
  opc = opc || {};
  var tiendas = new Map(), cuenta = { keys: 0, entradas: 0 };
  function Cache() { this.m = new Map(); }
  Cache.prototype.put = function (k, r) {
    var self = this;
    if (opc.fallarPut && opc.fallarPut(k)) return Promise.reject(new Error('QuotaExceededError (simulado)'));
    return r.arrayBuffer().then(function (b) { self.m.set(k, Buffer.from(b)); });
  };
  Cache.prototype.match = function (k, op) {
    var e = this.m.get(k);
    if (!e && op && op.ignoreSearch) { var su = k.split('?')[0]; this.m.forEach(function (v, kk) { if (!e && kk.split('?')[0] === su) e = v; }); }
    return Promise.resolve(e ? new Response(e) : undefined);
  };
  Cache.prototype.keys = function () { cuenta.keys++; cuenta.entradas += this.m.size; return Promise.resolve(Array.from(this.m.keys()).map(function (u) { return { url: u }; })); };
  Cache.prototype.delete = function (k) { return Promise.resolve(this.m.delete(k)); };
  var st = {
    tiendas: tiendas, cuenta: cuenta,
    open: function (n) { if (!tiendas.has(n)) tiendas.set(n, new Cache()); return Promise.resolve(tiendas.get(n)); },
    keys: function () { return Promise.resolve(Array.from(tiendas.keys())); },
    delete: function (n) { return Promise.resolve(tiendas.delete(n)); },
    match: function (k, op) {
      var nombres = op && op.cacheName ? [op.cacheName] : Array.from(tiendas.keys());
      return nombres.reduce(function (p, n) { return p.then(function (r) { return r || (tiendas.has(n) ? tiendas.get(n).match(k, op) : undefined); }); }, Promise.resolve(undefined));
    },
    // Vista desde un service worker: las claves relativas se resuelven contra su dirección
    para: function (base) {
      function abs(k) { return new URL(typeof k === 'string' ? k : k.url, base).href; }
      function vista(c) { return { put: function (k, r) { return c.put(abs(k), r); }, match: function (k, op) { return c.match(abs(k), op); }, keys: function () { return c.keys(); }, delete: function (k) { return c.delete(abs(k)); } }; }
      return { open: function (n) { return st.open(n).then(vista); }, keys: st.keys, delete: st.delete, match: function (k, op) { return st.match(abs(k), op); } };
    }
  };
  return st;
}

// ── Red simulada con caché HTTP del navegador (la que llenó la página) ──
// red.http: conjunto de rutas que la página ya pidió con su dirección normal (sin consulta)
// red.viejo: rutas cuya copia HTTP es de una versión anterior (contenido distinto)
// red.fallar: rutas que fallan por la red una vez (corte de señal)
function cargarSW(caches, red, mensajes) {
  var oyentes = {}, swURL = new URL('sw.js', BASE);
  var self = {
    addEventListener: function (n, f) { oyentes[n] = f; }, skipWaiting: function () {},
    clients: { claim: function () { return Promise.resolve(); }, matchAll: function () { return Promise.resolve([{ postMessage: function (m) { mensajes.push(JSON.parse(JSON.stringify(m))); } }]); } },
    location: swURL
  };
  function Peticion(u, init) { this.url = new URL(u, swURL).href; this.cache = (init && init.cache) || 'default'; this.mode = init && init.mode; }
  var ctx = {
    self: self, caches: caches.para(swURL), crypto: globalThis.crypto, Response: Response, URL: URL, Promise: Promise, Uint8Array: Uint8Array,
    JSON: JSON, Error: Error, TypeError: TypeError, console: console, setTimeout: setTimeout, Request: Peticion,
    fetch: function (req) {
      var p = typeof req === 'string' ? new Peticion(req) : req;
      var u = new URL(p.url), rel = decodeURIComponent(u.pathname.slice(new URL(BASE).pathname.length));
      if (!rel || /\/$/.test(rel)) rel += 'index.html';
      var plano = !u.search;
      if (plano && p.cache !== 'reload' && p.cache !== 'no-store' && red.http && red.http.has(rel)) {
        red.desdeHTTP.push(rel);
        if (red.viejo && red.viejo.has(rel)) return Promise.resolve(new Response(Buffer.concat([fs.readFileSync(path.join(raiz, rel)), Buffer.from('\n')]), { status: 200 }));
        return Promise.resolve(new Response(fs.readFileSync(path.join(raiz, rel)), { status: 200 }));
      }
      if (p.cache === 'only-if-cached') return Promise.resolve(new Response('', { status: 504 }));
      red.pedidos.push(rel + u.search);
      if (red.fallar && red.fallar.has(rel)) { red.fallar.delete(rel); return Promise.reject(new TypeError('sin red (simulado)')); }
      if (red.caida) return Promise.reject(new TypeError('sin red'));
      var b; try { b = fs.readFileSync(path.join(raiz, rel)); } catch (e) { return Promise.resolve(new Response('', { status: 404 })); }
      red.bytes += bytesHTTP(rel);
      return Promise.resolve(new Response(b, { status: 200 }));
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'), ctx, { filename: 'sw.js' });
  function evento(n, extra) {
    var promesas = [], ev = Object.assign({ waitUntil: function (p) { promesas.push(p); } }, extra || {});
    oyentes[n](ev);
    return Promise.all(promesas);
  }
  return {
    instalar: function () { return evento('install'); }, activar: function () { return evento('activate'); },
    pedir: function (url, modo) {
      var promesas = [];
      return new Promise(function (res, rej) {
        oyentes.fetch({ request: { method: 'GET', url: url, mode: modo || 'no-cors' }, respondWith: function (p) { p.then(res, rej); },
          waitUntil: function (p) { promesas.push(p); } });
      }).then(function (r) { return Promise.all(promesas).then(function () { return r; }); });
    }
  };
}
function red0() { return { pedidos: [], desdeHTTP: [], bytes: 0 }; }
function archivosSW() { return /var ARCHIVOS = \[([\s\S]*?)\];/.exec(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'))[1].match(/'[^']+'/g).map(function (a) { return a.slice(1, -1); }); }
// Lo que pide la página en una apertura en español, Los Quetzales, fondo de relieve y capas visibles
function deLaPagina() {
  var l = ['index.html', 'vendor/leaflet/leaflet.css', 'css/estilos.css', 'vendor/leaflet/leaflet.js', 'js/nucleo.js', 'js/importar.js', 'js/idiomas.js', 'js/app.js', 'manifest.webmanifest', 'icons/icono-192.png'];
  var datos = ['senderos.geojson', 'dem.json', 'dem.bin', 'dem-p.bin', 'relieve.json', 'relieve.jpg', 'meta.json', 'limites.geojson', 'vias.geojson', 'curvas.json'];
  var arch = archivosSW();
  datos.forEach(function (d) { if (arch.indexOf('data/quetzales/' + d) !== -1) l.push('data/quetzales/' + d); });
  return new Set(l);
}
function completo(caches) {
  var n = Array.from(caches.tiendas.keys()).filter(function (k) { return /^pnlq-app-/.test(k); });
  return n.filter(function (k) { return caches.tiendas.get(k).m.has(BASE + 'huellas-guardadas.json'); });
}
function anunciaListo(msgs) {
  return msgs.some(function (m) { return m.avance && (m.avance.completo === true || (m.avance.completo === undefined && m.avance.hechos >= m.avance.total)); });
}

(async function () {
  var r = { raiz: raiz, version: /var VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'))[1], archivos: archivosSW().length };
  // S1. Primera instalación en un navegador sin nada guardado
  var c1 = crearCaches(), n1 = red0(), m1 = [];
  await cargarSW(c1, n1, m1).instalar();
  r.instalacionSinCopias = { peticiones: n1.pedidos.length, bytes: n1.bytes, desdeHTTP: n1.desdeHTTP.length };
  // S2. Primera instalación después de que la página bajó lo suyo (copias HTTP de sus direcciones normales)
  var c2 = crearCaches(), n2 = red0(), m2 = []; n2.http = deLaPagina();
  await cargarSW(c2, n2, m2).instalar();
  r.instalacionTrasLaPagina = { peticiones: n2.pedidos.length, bytes: n2.bytes, desdeHTTP: n2.desdeHTTP.length, completa: completo(c2).length === 1 };
  // S3. La copia HTTP de dem.bin (o dem-p.bin) es de otra versión: la instalación no la acepta
  var c3 = crearCaches(), n3 = red0(), m3 = []; n3.http = deLaPagina(); n3.viejo = new Set(['data/quetzales/dem.bin', 'data/quetzales/dem-p.bin', 'js/app.js']);
  var e3 = null; try { await cargarSW(c3, n3, m3).instalar(); } catch (e) { e3 = e.message; }
  var ok3 = true;
  if (!e3) for (var u of archivosSW()) {
    var g = await c3.tiendas.get(Array.from(c3.tiendas.keys())[0]).match(new URL(u, BASE).href);
    if (!g || !Buffer.from(await g.arrayBuffer()).equals(fs.readFileSync(path.join(raiz, u === './' ? 'index.html' : u)))) ok3 = false;
  }
  r.copiaHTTPVieja = { error: e3, peticiones: n3.pedidos.length, contenidoIdentico: !e3 && ok3 };
  // S4. Corte de señal: el último archivo falla; segundo intento con lo ya guardado
  var arch = archivosSW(), ultimo = arch[arch.length - 1];
  var c4 = crearCaches(), n4 = red0(), m4 = []; n4.fallar = new Set([ultimo]);
  var e4 = null; try { await cargarSW(c4, n4, m4).instalar(); } catch (e) { e4 = e.message; }
  var n4b = red0(), m4b = [];
  await cargarSW(c4, n4b, m4b).instalar();
  r.reintento = { primerIntentoFalla: !!e4, anuncioListoEnElFallo: anunciaListo(m4), segundo: { peticiones: n4b.pedidos.length, bytes: n4b.bytes }, completa: completo(c4).length === 1 };
  // S5. Falla la escritura final del registro (por ejemplo, sin espacio)
  var c5 = crearCaches({ fallarPut: function (k) { return /huellas-guardadas\.json$/.test(k); } }), n5 = red0(), m5 = [];
  var e5 = null; try { await cargarSW(c5, n5, m5).instalar(); } catch (e) { e5 = e.message; }
  r.fallaRegistroFinal = { instalacionRechazada: !!e5, anuncioListo: anunciaListo(m5), ultimoAviso: m5.filter(function (m) { return m.avance; }).slice(-1)[0] || null };
  // S6. Limpieza de teselas: 24 piezas nuevas con la caché ya en su tope de 1 500
  r.teselas = await (async function () {
    var c = crearCaches(), t = await c.open('pnlq-teselas-v1');
    for (var i = 0; i < 1500; i++) t.m.set('https://tile.openstreetmap.org/16/' + i + '/0.png', Buffer.from('x'));
    var oy = {}, swURL = new URL('sw.js', BASE);
    var ctx = { self: { addEventListener: function (n, f) { oy[n] = f; }, skipWaiting: function () {}, clients: { claim: function () { return Promise.resolve(); } }, location: swURL },
      caches: c.para(swURL), crypto: globalThis.crypto, Response: Response, URL: URL, Promise: Promise, Uint8Array: Uint8Array, JSON: JSON, Error: Error, console: console, setTimeout: setTimeout,
      Request: function (u, init) { this.url = new URL(u, swURL).href; this.cache = init && init.cache; },
      fetch: function () { var resp = new Response(Buffer.from('png')); Object.defineProperty(resp, 'type', { value: 'cors' }); return Promise.resolve(resp); } };
    vm.runInNewContext(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'), ctx, { filename: 'sw.js' });
    var k0 = c.cuenta.keys, e0 = c.cuenta.entradas, esperas = [];
    for (var j = 0; j < 24; j++) {
      await new Promise(function (res, rej) {
        oy.fetch({ request: { method: 'GET', url: 'https://tile.openstreetmap.org/17/' + j + '/1.png', mode: 'cors' },
          respondWith: function (p) { p.then(res, rej); }, waitUntil: function (p) { esperas.push(p); } });
      });
    }
    await Promise.all(esperas);
    await new Promise(function (res) { setTimeout(res, 50); });
    await Promise.all(esperas);
    return { enumeraciones: c.cuenta.keys - k0, entradasLeidas: c.cuenta.entradas - e0, finales: t.m.size,
      quedanLasNuevas: Array.from(t.m.keys()).filter(function (k) { return /\/17\//.test(k); }).length };
  })();
  var salida = JSON.stringify(r, null, 2);
  if (process.argv[3]) fs.writeFileSync(process.argv[3], salida + '\n');
  console.log(salida);
})().catch(function (e) { console.error('FALLA', e); process.exit(1); });
