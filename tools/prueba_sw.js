#!/usr/bin/env node
// Prueba del service worker fuera del navegador: ejecuta sw.js con una Cache Storage y una red simuladas.
// Comprueba que la primera instalación baja todo, que una actualización baja solo lo que cambió y reutiliza
// lo demás, que una respuesta con contenido viejo detiene la instalación sin tocar la versión guardada, y que
// una versión anterior sin registro de huellas (1.6.6 o antes) obliga a bajar todo.
// Uso: node tools/prueba_sw.js
'use strict';
var fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), assert = require('assert');
var H = require('./huellas.js');
var raiz = path.join(__dirname, '..');
var BASE = 'https://ejemplo.test/BTMM-Trails/';

// ── Cache Storage simulada (guarda los bytes y rehace la respuesta en cada lectura) ──
function crearCaches() {
  var tiendas = new Map();
  function clave(k) { return new URL(typeof k === 'string' ? k : k.url, BASE).href; }
  function sinConsulta(u) { var x = new URL(u); x.search = ''; return x.href; }
  function Cache() { this.m = new Map(); }
  Cache.prototype.put = function (k, r) {
    var self = this;
    return r.arrayBuffer().then(function (b) {
      self.m.set(clave(k), { b: Buffer.from(b), tipo: r.headers.get('content-type') });
    });
  };
  Cache.prototype.match = function (k, op) {
    var u = clave(k), e = this.m.get(u);
    if (!e && op && op.ignoreSearch) {
      var su = sinConsulta(u);
      this.m.forEach(function (v, kk) { if (!e && sinConsulta(kk) === su) e = v; });
    }
    return Promise.resolve(e ? new Response(e.b, { status: 200, headers: e.tipo ? { 'content-type': e.tipo } : {} }) : undefined);
  };
  Cache.prototype.keys = function () { return Promise.resolve(Array.from(this.m.keys()).map(function (u) { return { url: u }; })); };
  Cache.prototype.delete = function (k) { return Promise.resolve(this.m.delete(clave(k))); };
  return {
    tiendas: tiendas,
    // Vista de la Cache Storage desde un service worker: las claves relativas se resuelven contra la dirección de su
    // script, como en el navegador (prueba_diseno.js instala dos service workers en carpetas distintas)
    para: function (base) {
      var st = this;
      function abs(k) { return new URL(typeof k === 'string' ? k : k.url, base).href; }
      function vista(c) {
        return { put: function (k, r) { return c.put(abs(k), r); }, match: function (k, op) { return c.match(abs(k), op); },
          keys: function () { return c.keys(); }, delete: function (k) { return c.delete(abs(k)); } };
      }
      return { open: function (n) { return st.open(n).then(vista); }, keys: st.keys, delete: st.delete,
        match: function (k, op) { return st.match(abs(k), op); } };
    },
    open: function (n) { if (!tiendas.has(n)) tiendas.set(n, new Cache()); return Promise.resolve(tiendas.get(n)); },
    keys: function () { return Promise.resolve(Array.from(tiendas.keys())); },
    delete: function (n) { return Promise.resolve(tiendas.delete(n)); },
    match: function (k, op) {
      var nombres = op && op.cacheName ? [op.cacheName] : Array.from(tiendas.keys());
      return nombres.reduce(function (p, n) {
        return p.then(function (r) { return r || (tiendas.has(n) ? tiendas.get(n).match(k, op) : undefined); });
      }, Promise.resolve(undefined));
    }
  };
}

// ── Ejecuta un sw.js contra una carpeta servida y devuelve sus eventos ──
function cargarSW(carpeta, caches, red, mensajes, rutaSW) {
  var oyentes = {}, swURL = new URL(rutaSW || 'sw.js', BASE);
  var self = {
    addEventListener: function (n, f) { oyentes[n] = f; },
    skipWaiting: function () {}, clients: { claim: function () { return Promise.resolve(); },
      // Una página abierta que recibe el avance de la instalación (1.21.0)
      matchAll: mensajes ? function () { return Promise.resolve([{ postMessage: function (m) { mensajes.push(m); } }]); } : undefined },
    location: swURL
  };
  var ctx = {
    self: self, caches: caches.para(swURL), crypto: globalThis.crypto, Response: Response, URL: URL, Promise: Promise,
    Uint8Array: Uint8Array, JSON: JSON, Error: Error, console: console,
    Request: function (u, init) { return new Request(new URL(u, swURL), init); },
    fetch: function (req) {
      var u = new URL(typeof req === 'string' ? req : req.url, swURL);
      red.pedidos.push(u.pathname + u.search);
      if (red.caida) return Promise.reject(new TypeError('sin red'));
      var rel = decodeURIComponent(u.pathname.slice(new URL(BASE).pathname.length));
      if (!rel || /\/$/.test(rel)) rel += 'index.html'; // una carpeta se sirve con su index.html, como en GitHub Pages
      var b = red.alterar && red.alterar[rel] ? red.alterar[rel] : null;
      try { b = b || fs.readFileSync(path.join(carpeta, rel)); } catch (e) { return Promise.resolve(new Response('', { status: 404 })); }
      return Promise.resolve(new Response(b, { status: 200 }));
    }
  };
  vm.runInNewContext(fs.readFileSync(path.join(carpeta, rutaSW || 'sw.js'), 'utf8'), ctx, { filename: rutaSW || 'sw.js' });
  function evento(n) {
    var promesas = [];
    oyentes[n]({ waitUntil: function (p) { promesas.push(p); } });
    return Promise.all(promesas);
  }
  function pedir(url, modo) {
    return new Promise(function (res, rej) {
      oyentes.fetch({ request: { method: 'GET', url: url, mode: modo || 'no-cors' },
        respondWith: function (p) { p.then(res, rej); }, waitUntil: function () {} });
    });
  }
  return { instalar: function () { return evento('install'); }, activar: function () { return evento('activate'); }, pedir: pedir };
}

function copiar(destino) {
  fs.mkdirSync(destino, { recursive: true });
  H.archivos(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8')).concat(['sw.js']).forEach(function (a) {
    if (a === './') return;
    fs.mkdirSync(path.dirname(path.join(destino, a)), { recursive: true });
    fs.copyFileSync(path.join(raiz, a), path.join(destino, a));
  });
}
function versionNueva(carpeta, version, cambios) {
  Object.keys(cambios).forEach(function (a) { fs.appendFileSync(path.join(carpeta, a), cambios[a]); });
  var sw = fs.readFileSync(path.join(carpeta, 'sw.js'), 'utf8').replace(/var VERSION = '[^']+'/, "var VERSION = '" + version + "'");
  fs.writeFileSync(path.join(carpeta, 'sw.js'), H.escribir(sw, carpeta));
}
function nombreApp(caches) { return Array.from(caches.tiendas.keys()).filter(function (k) { return k.indexOf('pnlq-app-') === 0; }); }

module.exports = { crearCaches: crearCaches, cargarSW: cargarSW, copiar: copiar, BASE: BASE };
if (require.main !== module) return;

var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-sw-'));
var resultados = [];
function ok(t) { resultados.push(t); console.log('ok   ' + t); }

(async function () {
  var archivos = H.archivos(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'));
  var v1 = path.join(tmp, 'v1'); copiar(v1);
  var caches = crearCaches();

  // 1. Primera instalación: se baja todo, con la huella en la consulta
  var red1 = { pedidos: [] }, avances = [], sw1 = cargarSW(v1, caches, red1, avances);
  await sw1.instalar(); await new Promise(function (r) { setTimeout(r, 50); }); await sw1.activar();
  assert.strictEqual(red1.pedidos.length, archivos.length - 1); // './' e 'index.html' se bajan una vez
  red1.pedidos.forEach(function (p) { assert.ok(/\?h=[0-9a-f]{16}$/.test(p), p); });
  var v1nombre = nombreApp(caches); assert.strictEqual(v1nombre.length, 1);
  var c1 = caches.tiendas.get(v1nombre[0]);
  assert.ok(c1.m.has(BASE + 'huellas-guardadas.json'));
  ok('primera instalación: ' + red1.pedidos.length + ' descargas, ' + archivos.length + ' archivos y registro de huellas');
  // Avance: empieza en 0, nunca baja, termina en el total; y sin clients.matchAll la instalación sigue igual (paso 3)
  var hs = avances.map(function (m) { return m.avance.hechos; });
  assert.strictEqual(hs[0], 0); assert.strictEqual(hs[hs.length - 1], archivos.length);
  hs.forEach(function (h, i) { assert.ok(!i || h >= hs[i - 1], 'el avance bajó'); });
  avances.forEach(function (m) { assert.strictEqual(m.avance.total, archivos.length); assert.ok(m.avance.version); });
  ok('avance de la instalación: ' + avances.length + ' avisos, de 0 a ' + archivos.length + ' archivos');

  // 2. Versión nueva que cambia app.js e index.html: solo se bajan esos (y './', que es la misma página)
  var v2 = path.join(tmp, 'v2'); copiar(v2);
  versionNueva(v2, '9.9.9', { 'js/app.js': '\n// cambio de prueba\n', 'index.html': '\n<!-- cambio de prueba -->\n' });
  var red2 = { pedidos: [] }, sw2 = cargarSW(v2, caches, red2);
  await sw2.instalar();
  var bajados = red2.pedidos.map(function (p) { return p.replace(/\?.*$/, '').replace('/BTMM-Trails/', '') || 'index.html'; }).sort();
  assert.deepStrictEqual(bajados, ['index.html', 'js/app.js']);
  var c2 = caches.tiendas.get('pnlq-app-9.9.9');
  for (var a of archivos) {
    var r = await c2.match(a), esperado = fs.readFileSync(path.join(v2, a === './' ? 'index.html' : a));
    assert.ok(Buffer.from(await r.arrayBuffer()).equals(esperado), 'contenido distinto: ' + a);
  }
  var kb = red2.pedidos.reduce(function (t, p) {
    var rel = p.replace(/\?.*$/, '').replace('/BTMM-Trails/', '') || 'index.html';
    return t + fs.statSync(path.join(v2, rel)).size;
  }, 0) / 1024;
  ok('actualización: bajó ' + bajados.length + ' de ' + archivos.length + ' (' + kb.toFixed(0) + ' KB sin comprimir) y reutilizó el resto, idéntico byte a byte');
  await sw2.activar();
  assert.deepStrictEqual(nombreApp(caches), ['pnlq-app-9.9.9']);
  ok('al activar se borra la versión anterior');

  // 3. La red entrega un archivo viejo (p. ej. una copia de la CDN): la instalación se detiene y la versión guardada sigue
  var v3 = path.join(tmp, 'v3'); fs.cpSync(v2, v3, { recursive: true });
  versionNueva(v3, '9.9.10', { 'data/quetzales/senderos.geojson': '\n' });
  var red3 = { pedidos: [], alterar: { 'data/quetzales/senderos.geojson': fs.readFileSync(path.join(v2, 'data/quetzales/senderos.geojson')) } };
  var falla = null;
  try { await cargarSW(v3, caches, red3).instalar(); } catch (e) { falla = e; }
  assert.ok(falla && /Contenido inesperado: data\/quetzales\/senderos\.geojson/.test(falla.message), String(falla));
  var c3 = caches.tiendas.get('pnlq-app-9.9.10');
  assert.ok(!c3 || !c3.m.has(BASE + 'huellas-guardadas.json'), 'la caché incompleta quedó marcada como completa');
  assert.ok(caches.tiendas.has('pnlq-app-9.9.9'));
  ok('contenido que no coincide con su huella: la instalación falla y la versión en uso sigue completa');
  // …y una caché a medias no sirve de fuente para la siguiente instalación
  caches.tiendas.delete('pnlq-app-9.9.10');

  // 4. Versión anterior sin registro de huellas (como la 1.6.6): se baja todo una vez
  var cachesViejas = crearCaches(), vieja = await cachesViejas.open('pnlq-app-1.6.6');
  for (var b of archivos) await vieja.put(b, new Response(fs.readFileSync(path.join(v1, b === './' ? 'index.html' : b))));
  var red4 = { pedidos: [] };
  await cargarSW(v2, cachesViejas, red4).instalar();
  assert.strictEqual(red4.pedidos.length, archivos.length - 1);
  ok('desde una versión sin huellas (1.6.6 o anterior) se baja todo una vez');

  // 5. Sin red, la página (con o sin consulta) y los datos se sirven desde la versión guardada
  var sw5 = cargarSW(v2, caches, { pedidos: [], caida: true });
  var pag = await sw5.pedir(BASE + '?parque=tapanti', 'navigate');
  assert.ok(pag && pag.status === 200);
  assert.ok(Buffer.from(await pag.arrayBuffer()).equals(fs.readFileSync(path.join(v2, 'index.html'))));
  var dem = await sw5.pedir(BASE + 'data/tapanti/dem.bin');
  assert.ok(Buffer.from(await dem.arrayBuffer()).equals(fs.readFileSync(path.join(v2, 'data/tapanti/dem.bin'))));
  ok('sin red, la página y los datos se abren desde lo guardado');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('\n' + resultados.length + ' pruebas del service worker correctas');
})().catch(function (e) { console.error('FALLA', e); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(1); });
