#!/usr/bin/env node
// Prueba del service worker fuera del navegador: ejecuta sw.js con una Cache Storage y una red simuladas.
// Comprueba que la primera instalación baja todo, que una actualización baja solo lo que cambió y reutiliza
// lo demás, que una respuesta con contenido viejo detiene la instalación sin tocar la versión guardada, y que
// una versión anterior sin registro de huellas (1.6.6 o antes) obliga a bajar todo. Desde 1.23.0 también: que «completo»
// solo se anuncia después de escribir y releer el registro, que una falla al escribirlo no deja la copia como completa,
// que un intento interrumpido se reanuda sin volver a bajar lo que ya quedó bien guardado, y que una copia dañada a
// medias se vuelve a bajar; y que se pide primero la dirección normal (caché HTTP del navegador) y, si su contenido no
// coincide con la huella, la dirección con ?h= desde la red.
// Uso: node tools/prueba_sw.js
'use strict';
var fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm'), assert = require('assert');
var H = require('./huellas.js');
var raiz = path.join(__dirname, '..');
var BASE = 'https://ejemplo.test/BTMM-Trails/';

// ── Cache Storage simulada (guarda los bytes y rehace la respuesta en cada lectura) ──
function crearCaches(opc) {
  var tiendas = new Map();
  opc = opc || {};
  function clave(k) { return new URL(typeof k === 'string' ? k : k.url, BASE).href; }
  function sinConsulta(u) { var x = new URL(u); x.search = ''; return x.href; }
  function Cache() { this.m = new Map(); }
  Cache.prototype.put = function (k, r) {
    var self = this;
    // Para probar una escritura que falla (sin espacio en el teléfono)
    if (opc.fallarPut && opc.fallarPut(clave(k))) return Promise.reject(new Error('QuotaExceededError (simulado)'));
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
    // script, como en el navegador (sirve para probar service workers instalados en carpetas distintas)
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
    Uint8Array: Uint8Array, JSON: JSON, Error: Error, console: console, setTimeout: setTimeout,
    Request: function (u, init) { return new Request(new URL(u, swURL), init); },
    fetch: function (req) {
      var u = new URL(typeof req === 'string' ? req : req.url, swURL);
      // Piezas del mapa (OpenStreetMap): una imagen cualquiera, respuesta CORS válida
      if (u.hostname === 'tile.openstreetmap.org') { red.teselas = (red.teselas || 0) + 1; return Promise.resolve(new Response(Buffer.from('png ' + u.pathname), { status: 200 })); }
      red.pedidos.push(u.pathname + u.search);
      if (red.caida) return Promise.reject(new TypeError('sin red'));
      var rel = decodeURIComponent(u.pathname.slice(new URL(BASE).pathname.length));
      if (!rel || /\/$/.test(rel)) rel += 'index.html'; // una carpeta se sirve con su index.html, como en GitHub Pages
      // Sin señal para un archivo dado durante este intento (todas sus peticiones fallan)
      if (red.cortar && red.cortar.has(rel)) return Promise.reject(new TypeError('sin red (simulado)'));
      // Copia vieja en la caché HTTP del navegador o en la CDN, solo para la dirección sin ?h= (1.23.0)
      if (!u.search && red.viejoPlano && red.viejoPlano[rel]) return Promise.resolve(new Response(red.viejoPlano[rel], { status: 200 }));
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
  // Devuelve la respuesta; con esperar, también espera lo que el service worker deja haciendo (guardar, recortar)
  function pedir(url, modo, esperar) {
    var tareas = [];
    return new Promise(function (res, rej) {
      oyentes.fetch({ request: { method: 'GET', url: url, mode: modo || 'no-cors' },
        respondWith: function (p) { p.then(res, rej); }, waitUntil: function (p) { tareas.push(p); } });
    }).then(function (r) { return esperar ? Promise.all(tareas).then(function () { return r; }) : r; });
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

  // 1. Primera instalación: se baja todo, una vez cada archivo. Desde 1.23.0 se pide la dirección normal (la misma que
  // pidió la página, que el navegador suele tener en su caché HTTP) y se comprueba su huella
  var red1 = { pedidos: [] }, avances = [], sw1 = cargarSW(v1, caches, red1, avances);
  await sw1.instalar(); await new Promise(function (r) { setTimeout(r, 50); }); await sw1.activar();
  assert.strictEqual(red1.pedidos.length, archivos.length - 1); // './' e 'index.html' se bajan una vez
  red1.pedidos.forEach(function (p) { assert.ok(!/\?/.test(p), p); });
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
  // «Completo» una sola vez, al final, y después de que el registro de huellas existe (1.23.0)
  var completos = avances.filter(function (m) { return m.avance.completo === true; });
  assert.strictEqual(completos.length, 1, 'avisos de copia completa: ' + completos.length);
  assert.strictEqual(avances[avances.length - 1].avance.completo, true, 'el último aviso no es el de copia completa');
  ok('el aviso de copia completa sale una vez, al final, con el registro de huellas escrito');

  // 1a. La dirección normal da una copia vieja (caché HTTP o CDN): ese archivo se vuelve a pedir con ?h= y reload, y la
  // copia guardada es la correcta; los demás se pidieron una sola vez
  var cViejo = crearCaches(), viejo = 'js/app.js';
  var redViejo = { pedidos: [], viejoPlano: { 'js/app.js': '// app.js de otra versión\n', 'data/quetzales/dem-r.bin': Buffer.from([1, 2, 3]) } };
  await cargarSW(v1, cViejo, redViejo).instalar();
  var repetidos = redViejo.pedidos.filter(function (p) { return /\?h=[0-9a-f]{16}$/.test(p); }).map(function (p) { return p.replace(/\?.*$/, '').replace('/BTMM-Trails/', ''); }).sort();
  assert.deepStrictEqual(repetidos, ['data/quetzales/dem-r.bin', viejo]);
  assert.strictEqual(redViejo.pedidos.length, archivos.length - 1 + 2);
  var cv = cViejo.tiendas.get(nombreApp(cViejo)[0]);
  for (var y of ['data/quetzales/dem-r.bin', viejo]) assert.ok(cv.m.get(BASE + y).b.equals(fs.readFileSync(path.join(v1, y))), 'quedó la copia vieja: ' + y);
  ok('una copia vieja en la dirección normal no entra: se vuelve a pedir con ?h= y queda la correcta');

  // 1b. Falla la escritura del registro final (por ejemplo, sin espacio): la instalación falla, nunca se anuncia
  // completa y la copia no queda marcada como completa (antes de 1.23.0 se anunciaba «47 de 47» igual)
  var cFalla = crearCaches({ fallarPut: function (k) { return /huellas-guardadas\.json$/.test(k); } });
  var avFalla = [], errFalla = null;
  try { await cargarSW(v1, cFalla, { pedidos: [] }, avFalla).instalar(); } catch (e) { errFalla = e; }
  assert.ok(errFalla, 'la instalación debía fallar');
  assert.ok(!avFalla.some(function (m) { return m.avance.completo; }), 'se anunció como completa sin registro');
  var cf = cFalla.tiendas.get(nombreApp(cFalla)[0]);
  assert.ok(!cf || !cf.m.has(BASE + 'huellas-guardadas.json'));
  ok('si no se puede escribir el registro final, la instalación falla sin anunciar «Listo sin conexión»');

  // 1c. Corte de señal en el último archivo: el primer intento falla sin registro; el segundo baja solo ese archivo y
  // reutiliza lo demás de la copia a medias, comprobando cada huella
  var cCorte = crearCaches(), ultimo = archivos[archivos.length - 1];
  var redCorte = { pedidos: [], cortar: new Set([ultimo]) }, avCorte = [], errCorte = null;
  try { await cargarSW(v1, cCorte, redCorte, avCorte).instalar(); } catch (e) { errCorte = e; }
  assert.ok(errCorte && !avCorte.some(function (m) { return m.avance.completo; }));
  var cc = cCorte.tiendas.get(nombreApp(cCorte)[0]);
  assert.ok(!cc.m.has(BASE + 'huellas-guardadas.json'), 'la copia interrumpida quedó como completa');
  var redCorte2 = { pedidos: [] }, avCorte2 = [];
  await cargarSW(v1, cCorte, redCorte2, avCorte2).instalar();
  var bajados2 = redCorte2.pedidos.map(function (p) { return p.replace(/\?.*$/, '').replace('/BTMM-Trails/', ''); });
  assert.deepStrictEqual(bajados2, [ultimo]);
  assert.ok(cc.m.has(BASE + 'huellas-guardadas.json') && avCorte2[avCorte2.length - 1].avance.completo);
  for (var x of archivos) {
    var rx = await cc.match(x);
    assert.ok(Buffer.from(await rx.arrayBuffer()).equals(fs.readFileSync(path.join(v1, x === './' ? 'index.html' : x))), 'contenido distinto: ' + x);
  }
  ok('una descarga interrumpida se reanuda: el segundo intento bajó 1 archivo y la copia quedó idéntica y completa');

  // 1d. Una copia a medias con un archivo dañado (se cortó al escribir): ese archivo se vuelve a bajar
  var cDano = crearCaches(), redDano1 = { pedidos: [], cortar: new Set([ultimo]) };
  try { await cargarSW(v1, cDano, redDano1).instalar(); } catch (e) { /* esperado */ }
  var cd = cDano.tiendas.get(nombreApp(cDano)[0]), danado = 'data/quetzales/dem-r.bin';
  cd.m.get(BASE + danado).b = Buffer.from('dañado');
  var redDano2 = { pedidos: [] };
  await cargarSW(v1, cDano, redDano2).instalar();
  assert.deepStrictEqual(redDano2.pedidos.map(function (p) { return p.replace(/\?.*$/, '').replace('/BTMM-Trails/', ''); }).sort(), [danado, ultimo].sort());
  assert.ok(cd.m.get(BASE + danado).b.equals(fs.readFileSync(path.join(v1, danado))));
  ok('un archivo dañado en la copia a medias no se reutiliza: se vuelve a bajar y queda correcto');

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
  var dem = await sw5.pedir(BASE + 'data/tapanti/dem-r.bin');
  assert.ok(Buffer.from(await dem.arrayBuffer()).equals(fs.readFileSync(path.join(v2, 'data/tapanti/dem-r.bin'))));
  ok('sin red, la página y los datos se abren desde lo guardado');

  // 6. Una actualización que se corta a medias: la versión en uso sigue completa y sirviendo sin red; al reabrir sin
  // señal se abre esa versión, y el intento siguiente termina la nueva
  var v6 = path.join(tmp, 'v6'); fs.cpSync(v2, v6, { recursive: true });
  versionNueva(v6, '9.9.11', { 'js/app.js': '\n// otro cambio\n', 'data/tapanti/curvas.json': ' ' });
  var red6 = { pedidos: [], cortar: new Set(['data/tapanti/curvas.json']) }, err6 = null;
  try { await cargarSW(v6, caches, red6).instalar(); } catch (e) { err6 = e; }
  assert.ok(err6);
  assert.ok(caches.tiendas.get('pnlq-app-9.9.9').m.has(BASE + 'huellas-guardadas.json'));
  var pag6 = await cargarSW(v2, caches, { pedidos: [], caida: true }).pedir(BASE, 'navigate');
  assert.ok(Buffer.from(await pag6.arrayBuffer()).equals(fs.readFileSync(path.join(v2, 'index.html'))));
  var red6b = { pedidos: [] }, sw6 = cargarSW(v6, caches, red6b);
  await sw6.instalar(); await sw6.activar();
  assert.deepStrictEqual(red6b.pedidos.map(function (p) { return p.replace(/\?.*$/, '').replace('/BTMM-Trails/', ''); }), ['data/tapanti/curvas.json']);
  assert.deepStrictEqual(nombreApp(caches), ['pnlq-app-9.9.11']);
  ok('una actualización interrumpida no toca la versión en uso; el intento siguiente baja solo lo que faltaba');

  // 7. Piezas del mapa: el tope de 1 500 se mantiene, se borran las más antiguas y se conservan las nuevas, leyendo la
  // lista entera una vez por tanda y no después de cada pieza (1.23.0)
  var cT = crearCaches(), swT = cargarSW(v2, cT, { pedidos: [] });
  var tes = await cT.open('pnlq-teselas-v1'), lecturas = 0, keysOrig = tes.keys.bind(tes);
  tes.keys = function () { lecturas++; return keysOrig(); };
  var URLT = function (z, x) { return 'https://tile.openstreetmap.org/' + z + '/' + x + '/0.png'; };
  for (var t = 0; t < 1500; t++) tes.m.set(URLT(16, t), { b: Buffer.from('x') });
  await Promise.all(Array.from({ length: 24 }, function (x, j) { return swT.pedir(URLT(17, j), 'cors', true); }));
  assert.strictEqual(tes.m.size, 1500);
  var claves = Array.from(tes.m.keys());
  for (var j = 0; j < 24; j++) assert.ok(tes.m.has(URLT(17, j)), 'se borró una pieza nueva');
  assert.ok(!tes.m.has(URLT(16, 0)) && !tes.m.has(URLT(16, 23)) && tes.m.has(URLT(16, 24)), 'no se borraron las más antiguas');
  assert.ok(lecturas <= 1, 'la lista de piezas se leyó ' + lecturas + ' veces');
  // Con lugar libre: la primera tanda lee la lista una vez (para saber cuántas hay), la segunda no la lee, y la que
  // pasa el tope la lee una vez y recorta
  var cB = crearCaches(), swB = cargarSW(v2, cB, { pedidos: [] }), tesB = await cB.open('pnlq-teselas-v1'), lecB = 0, kB = tesB.keys.bind(tesB);
  tesB.keys = function () { lecB++; return kB(); };
  for (var t2 = 0; t2 < 1000; t2++) tesB.m.set(URLT(15, t2), { b: Buffer.from('x') });
  var tanda = function (z, n) { return Promise.all(Array.from({ length: n }, function (x, j) { return swB.pedir(URLT(z, j), 'cors', true); })); };
  await tanda(18, 24); assert.strictEqual(lecB, 1); assert.strictEqual(tesB.m.size, 1024);
  await tanda(19, 24); assert.strictEqual(lecB, 1, 'una tanda con lugar volvió a leer la lista'); assert.strictEqual(tesB.m.size, 1048);
  await tanda(14, 460); assert.strictEqual(lecB, 2); assert.strictEqual(tesB.m.size, 1500);
  assert.ok(!tesB.m.has(URLT(15, 7)) && tesB.m.has(URLT(15, 8)) && tesB.m.has(URLT(14, 459)), 'no se borraron las 8 más antiguas');
  // Sin red, una pieza guardada se sirve desde lo guardado
  var swSin = cargarSW(v2, cT, { pedidos: [], caida: true });
  var pz = await swSin.pedir(URLT(17, 4), 'cors');
  assert.ok(pz && Buffer.from(await pz.arrayBuffer()).length > 0);
  ok('piezas del mapa: tope de 1 500 con las más antiguas fuera; la lista se lee una vez por tanda (antes, una vez por pieza)');

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('\n' + resultados.length + ' pruebas del service worker correctas');
})().catch(function (e) { console.error('FALLA', e); fs.rmSync(tmp, { recursive: true, force: true }); process.exit(1); });
