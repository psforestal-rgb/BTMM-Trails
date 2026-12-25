#!/usr/bin/env node
// Prueba la copia de prueba rendimiento/ (tools/construir_rendimiento.js) dentro del sitio, junto al visor oficial y a
// las copias diseno/ y diseno-grok/, con una Cache Storage y una red simuladas (tools/prueba_sw.js):
// - la copia está al día con su generador, separa cachés y ajustes y está fuera de los buscadores;
// - con el visor oficial ya guardado, la copia baja solo sus archivos propios y lo que el oficial no tiene;
// - los cuatro service workers conviven: ninguno borra las cachés de los otros, tampoco al actualizarse el oficial;
// - sin red, la copia abre su página y sus datos desde lo guardado.
// Uso: node tools/prueba_copia_rendimiento.js <carpeta del sitio>
'use strict';
var fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert'), child = require('child_process');
var H = require('./huellas.js'), S = require('./prueba_sw.js');
var sitio = path.resolve(process.argv[2] || '');
var resultados = [];
function ok(t) { resultados.push(t); console.log('ok   ' + t); }

(async function () {
  child.execFileSync(process.execPath, [path.join(__dirname, 'construir_rendimiento.js'), sitio, '--revisar'], { stdio: 'pipe' });
  ok('rendimiento/ coincide con lo que arma tools/construir_rendimiento.js');
  var rd = path.join(sitio, 'rendimiento');
  var swR = fs.readFileSync(path.join(rd, 'sw.js'), 'utf8'), appR = fs.readFileSync(path.join(rd, 'js/app.js'), 'utf8');
  var idiR = fs.readFileSync(path.join(rd, 'js/idiomas.js'), 'utf8'), html = fs.readFileSync(path.join(rd, 'index.html'), 'utf8');
  var vR = /var VERSION = '([^']+)'/.exec(swR)[1], vP = /var VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(sitio, 'sw.js'), 'utf8'))[1];
  assert.strictEqual(/var VERSION = '([^']+)'/.exec(appR)[1], vR);
  assert.ok(/var CACHE_APP = 'pnlqr-app-' \+ VERSION;/.test(swR) && /var CACHE_TESELAS = 'pnlqr-teselas-v1';/.test(swR));
  assert.ok(!/'pnlq-(visor|recarga)/.test(appR + idiR), 'la copia usa una clave de ajustes del visor oficial');
  assert.ok(html.indexOf('<meta name="robots" content="noindex, nofollow">') !== -1);
  ok('versión ' + vR + ' (el oficial publicado: ' + vP + '), cachés «pnlqr-…», ajustes propios y fuera de los buscadores');
  var arch = H.archivos(swR);
  assert.deepStrictEqual(H.leerGuardadas(swR), H.calcular(swR, rd));
  arch.forEach(function (a) { assert.ok(fs.existsSync(path.join(rd, a === './' ? 'index.html' : a)), 'falta ' + a); });
  ok(arch.length + ' archivos precargados, todos presentes en el sitio, huellas al día');

  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-copia-'));
  try {
    fs.cpSync(sitio, tmp, { recursive: true, filter: function (s) { return !/(^|\/)\.git(\/|$)/.test(path.relative(sitio, s)); } });
    var caches = S.crearCaches();
    var swP = S.cargarSW(tmp, caches, { pedidos: [] });
    await swP.instalar(); await swP.activar();
    var cacheP = 'pnlq-app-' + vP;
    // La copia con el oficial ya guardado
    var rR = { pedidos: [] }, avR = [], swCop = S.cargarSW(tmp, caches, rR, avR, 'rendimiento/sw.js');
    await swCop.instalar(); await swCop.activar();
    var bajados = rR.pedidos.map(function (p) { return p.replace(/\?.*$/, '').replace('/BTMM-Trails/', ''); });
    var propios = arch.filter(function (a) { return a.indexOf('../') !== 0; });
    var hP = H.leerGuardadas(fs.readFileSync(path.join(tmp, 'sw.js'), 'utf8')), hR = H.leerGuardadas(swR);
    var nuevos = arch.filter(function (a) { return a.indexOf('../') === 0 && hP[a.slice(3)] !== hR[a]; }).map(function (a) { return a.slice(3); });
    bajados.forEach(function (b) { assert.ok(b.indexOf('rendimiento/') === 0 || nuevos.indexOf(b) !== -1, 'bajó de nuevo ' + b); });
    assert.strictEqual(bajados.length, propios.length - 1 + nuevos.length);
    assert.ok(caches.tiendas.has(cacheP), 'la copia borró la caché del visor oficial');
    var cR = caches.tiendas.get('pnlqr-app-' + vR);
    assert.ok(cR.m.has(S.BASE + 'rendimiento/huellas-guardadas.json') && avR[avR.length - 1].avance.completo);
    for (var a of arch) {
      var r = await cR.match(new URL(a, S.BASE + 'rendimiento/sw.js').href);
      assert.ok(r && Buffer.from(await r.arrayBuffer()).equals(fs.readFileSync(path.join(tmp, 'rendimiento', a === './' ? 'index.html' : a))), 'contenido distinto: ' + a);
    }
    ok('con el visor oficial guardado, la copia bajó ' + bajados.length + ' archivos (' + (propios.length - 1) + ' propios y ' + nuevos.join(', ') + ') y reutilizó el resto; copia completa e idéntica');
    // diseno/ y diseno-grok/ junto a las otras dos
    var otras = [['diseno/sw.js', 'pnlqd-app-'], ['diseno-grok/sw.js', 'pnlqg-app-']].filter(function (x) { return fs.existsSync(path.join(tmp, x[0])); });
    for (var o of otras) { var sw = S.cargarSW(tmp, caches, { pedidos: [] }, null, o[0]); await sw.instalar(); await sw.activar(); }
    var nombres = Array.from(caches.tiendas.keys());
    assert.ok(nombres.indexOf(cacheP) !== -1 && nombres.indexOf('pnlqr-app-' + vR) !== -1);
    otras.forEach(function (x) { assert.ok(nombres.some(function (n) { return n.indexOf(x[1]) === 0; }), 'falta la caché de ' + x[0]); });
    // Una versión nueva del oficial no borra la copia
    var v2 = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-copia-v2-')); fs.cpSync(tmp, v2, { recursive: true });
    fs.appendFileSync(path.join(v2, 'js/app.js'), '\n// cambio de prueba\n');
    fs.writeFileSync(path.join(v2, 'sw.js'), H.escribir(fs.readFileSync(path.join(v2, 'sw.js'), 'utf8').replace(/var VERSION = '[^']+'/, "var VERSION = '9.9.9'"), v2));
    var swP2 = S.cargarSW(v2, caches, { pedidos: [] }); await swP2.instalar(); await swP2.activar();
    nombres = Array.from(caches.tiendas.keys());
    assert.ok(nombres.indexOf('pnlqr-app-' + vR) !== -1, 'el oficial borró la caché de la copia');
    assert.ok(nombres.indexOf('pnlq-app-9.9.9') !== -1 && nombres.indexOf(cacheP) === -1);
    ok('los service workers conviven (' + nombres.filter(function (n) { return /-app-/.test(n); }).join(', ') + '); al actualizarse el oficial, la copia sigue intacta');
    // Sin red
    var swSin = S.cargarSW(tmp, caches, { pedidos: [], caida: true }, null, 'rendimiento/sw.js');
    var pag = await swSin.pedir(S.BASE + 'rendimiento/?parque=tapanti', 'navigate');
    assert.ok(Buffer.from(await pag.arrayBuffer()).equals(fs.readFileSync(path.join(rd, 'index.html'))));
    var dem = await swSin.pedir(S.BASE + 'data/tapanti/dem-r.bin');
    assert.ok(Buffer.from(await dem.arrayBuffer()).equals(fs.readFileSync(path.join(sitio, 'data/tapanti/dem-r.bin'))));
    ok('sin red, la copia abre su página y sus datos desde lo guardado');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); if (typeof v2 === 'string') fs.rmSync(v2, { recursive: true, force: true }); }
  console.log('\n' + resultados.length + ' pruebas de la copia de prueba correctas');
})().catch(function (e) { console.error('FALLA', e); process.exit(1); });
