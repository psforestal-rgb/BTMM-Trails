#!/usr/bin/env node
// Prueba de diseno-grok/: la propuesta de arte está al día, no comparte cachés ni ajustes con el visor
// principal ni con diseno/, y las animaciones se apagan con «reducir movimiento».
// Uso: node tools/prueba_diseno_grok.js
'use strict';
var fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert'), child = require('child_process');
var H = require('./huellas.js');
var S = require('./prueba_sw.js');
var raiz = path.join(__dirname, '..'), grok = path.join(raiz, 'diseno-grok');
var resultados = [];
function ok(t) { resultados.push(t); console.log('ok   ' + t); }
function leer(r) { return fs.readFileSync(path.join(raiz, r), 'utf8'); }

(async function () {
  child.execFileSync(process.execPath, [path.join(__dirname, 'construir_diseno_grok.js'), '--revisar'], { stdio: 'pipe' });
  ok('diseno-grok/ coincide con lo que arma tools/construir_diseno_grok.js');

  var swG = leer('diseno-grok/sw.js'), swP = leer('sw.js'), swD = leer('diseno/sw.js');
  var appG = leer('diseno-grok/js/app.js'), idiG = leer('diseno-grok/js/idiomas.js');
  assert.ok(/var CACHE_APP = 'pnlqg-app-' \+ VERSION;/.test(swG));
  assert.ok(/var CACHE_TESELAS = 'pnlqg-teselas-v1';/.test(swG));
  assert.ok(!/CACHE_APP = 'pnlqd-|pnlqd-visor-|pnlqd-teselas-|pnlqd-recarga/.test(swG + appG + idiG), 'diseno-grok usa un prefijo de diseno/');
  assert.ok(!/'pnlq-visor-|'pnlq-recarga|'pnlq-teselas-/.test(swG + appG + idiG), 'diseno-grok usa una clave del visor principal');
  assert.ok(!/CACHE_APP = 'pnlq-app-/.test(swG) && !/CACHE_TESELAS = 'pnlq-teselas-/.test(swG));
  var vG = /var VERSION = '([^']+)'/.exec(swG)[1], vP = /var VERSION = '([^']+)'/.exec(swP)[1], vD = /var VERSION = '([^']+)'/.exec(swD)[1];
  assert.strictEqual(vG, /var VERSION = '([^']+)'/.exec(appG)[1]);
  assert.ok(vG.indexOf(vP) === 0 && vG !== vP);
  assert.notStrictEqual(('pnlqg-app-' + vG).indexOf('pnlq-app-'), 0);
  assert.notStrictEqual(('pnlqg-app-' + vG).indexOf('pnlqd-app-'), 0);
  assert.ok(/'pnlqg-visor-ajustes'/.test(appG) && /'pnlqg-visor-ajustes'/.test(idiG) && /'pnlqg-visor-importados'/.test(appG));
  assert.ok(/scope: '\.\/'/.test(appG));
  // El SW de la raíz solo borra pnlq-app-; el de diseno/ solo borra pnlqd-app-
  assert.ok(/k\.indexOf\('pnlq-app-'\) === 0 && k !== CACHE_APP/.test(swP));
  assert.ok(/k\.indexOf\('pnlqd-app-'\) === 0 && k !== CACHE_APP/.test(swD));
  assert.ok(/k\.indexOf\('pnlqg-app-'\) === 0 && k !== CACHE_APP/.test(swG));
  ok('cachés «pnlqg-app-' + vG + '» y ajustes «pnlqg-visor-…», distintos de pnlq- y pnlqd-');

  var html = leer('diseno-grok/index.html'), css = leer('diseno-grok/css/estilos.css');
  assert.ok(html.indexOf('id="b-emergencia"') !== -1 && html.indexOf('>SOS</button>') !== -1);
  assert.ok(html.indexOf('class="bv-arte" aria-hidden="true"') !== -1);
  assert.ok(!/<svg[\s\S]*<text[\s>]/.test(html));
  assert.ok(css.indexOf('prefers-reduced-motion:reduce') !== -1);
  assert.ok(/html\[dir=rtl\] \.bv-arte/.test(css));
  var dibujos = ['arte/escena.svg', 'arte/baculo.svg', 'arte/helecho.svg'].reduce(function (n, r) {
    return n + fs.statSync(path.join(grok, r)).size;
  }, 0);
  var inline = (html.match(/<svg class="baculo-[^"]*"[\s\S]*?<\/svg>/g) || []).reduce(function (n, s) { return n + Buffer.byteLength(s); }, 0);
  assert.ok(dibujos + inline < 40 * 1024, 'los dibujos superan 40 KB: ' + (dibujos + inline));
  ok('dibujos decorativos, ' + (dibujos + inline) + ' bytes sin comprimir, bajo 40 KB');

  var arch = H.archivos(swG);
  var claves = /var CLAVES_OFFLINE = \[([\s\S]*?)\];/.exec(appG)[1].match(/'[^']+'/g).map(function (a) { return a.slice(1, -1); });
  assert.deepStrictEqual(claves, arch);
  arch.forEach(function (a) { assert.ok(fs.existsSync(path.join(grok, a === './' ? 'index.html' : a)), 'falta ' + a); });
  assert.deepStrictEqual(H.leerGuardadas(swG), H.calcular(swG, grok));
  ok(arch.length + ' archivos precargados, huellas al día');

  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-diseno-grok-'));
  try {
    S.copiar(tmp);
    fs.cpSync(path.join(raiz, 'diseno'), path.join(tmp, 'diseno'), { recursive: true });
    fs.cpSync(grok, path.join(tmp, 'diseno-grok'), { recursive: true });
    var caches = S.crearCaches();
    var swPrin = S.cargarSW(tmp, caches, { pedidos: [] });
    await swPrin.instalar(); await swPrin.activar();
    var swDis = S.cargarSW(tmp, caches, { pedidos: [] }, null, 'diseno/sw.js');
    await swDis.instalar(); await swDis.activar();
    var swGrok = S.cargarSW(tmp, caches, { pedidos: [] }, null, 'diseno-grok/sw.js');
    await swGrok.instalar(); await swGrok.activar();
    var cP = 'pnlq-app-' + vP, cD = 'pnlqd-app-' + vD, cG = 'pnlqg-app-' + vG;
    assert.ok(caches.tiendas.has(cP) && caches.tiendas.has(cD) && caches.tiendas.has(cG));
    await swPrin.activar();
    assert.ok(caches.tiendas.has(cD) && caches.tiendas.has(cG), 'el visor principal borró otra caché');
    await swDis.activar();
    assert.ok(caches.tiendas.has(cP) && caches.tiendas.has(cG), 'diseno/ borró otra caché');
    await swGrok.activar();
    assert.ok(caches.tiendas.has(cP) && caches.tiendas.has(cD), 'diseno-grok/ borró otra caché');
    ok('los tres service workers conviven: ninguno borra las cachés de los otros');

    var swSin = S.cargarSW(tmp, caches, { pedidos: [], caida: true }, null, 'diseno-grok/sw.js');
    var pag = await swSin.pedir(S.BASE + 'diseno-grok/?parque=tapanti', 'navigate');
    assert.ok(Buffer.from(await pag.arrayBuffer()).equals(fs.readFileSync(path.join(grok, 'index.html'))));
    ok('sin red, diseno-grok/ abre su propia página desde lo guardado');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  console.log('\n' + resultados.length + ' pruebas de diseno-grok correctas');
})().catch(function (e) { console.error('FALLA', e); process.exit(1); });
