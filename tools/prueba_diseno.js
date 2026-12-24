#!/usr/bin/env node
// Prueba de la copia de prueba con la identidad visual nueva (diseno/): que esté al día con el visor principal, que no
// choque con él en el mismo sitio (cachés, service worker y ajustes guardados en el teléfono) y que cuide la
// accesibilidad (sin animaciones con «reducir movimiento», fuera de los buscadores).
// Uso: node tools/prueba_diseno.js
'use strict';
var fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert'), child = require('child_process');
var H = require('./huellas.js');
var S = require('./prueba_sw.js');
var raiz = path.join(__dirname, '..'), dis = path.join(raiz, 'diseno');
var resultados = [];
function ok(t) { resultados.push(t); console.log('ok   ' + t); }
function leer(r) { return fs.readFileSync(path.join(raiz, r), 'utf8'); }

(async function () {
  // 1. diseno/ está al día con el visor principal
  child.execFileSync(process.execPath, [path.join(__dirname, 'construir_diseno.js'), '--revisar'], { stdio: 'pipe' });
  ok('diseno/ coincide con lo que arma tools/construir_diseno.js desde el visor principal');

  // 2. Nombres separados: cachés, ajustes y recarga
  var swD = leer('diseno/sw.js'), swP = leer('sw.js'), appD = leer('diseno/js/app.js'), idiD = leer('diseno/js/idiomas.js');
  assert.ok(/var CACHE_APP = 'pnlqd-app-' \+ VERSION;/.test(swD));
  assert.ok(/var CACHE_TESELAS = 'pnlqd-teselas-v1';/.test(swD));
  var vD = /var VERSION = '([^']+)'/.exec(swD)[1], vP = /var VERSION = '([^']+)'/.exec(swP)[1];
  assert.strictEqual(vD, /var VERSION = '([^']+)'/.exec(appD)[1]);
  assert.ok(vD.indexOf(vP) === 0 && vD !== vP, 'la versión de la copia debe partir de la del visor y ser distinta');
  // El visor principal borra al activar las cachés que empiezan con «pnlq-app-»: la copia no puede usar ese prefijo
  assert.notStrictEqual(('pnlqd-app-' + vD).indexOf('pnlq-app-'), 0);
  assert.ok(!/'pnlq-visor-|'pnlq-recarga/.test(appD + idiD), 'la copia usa una clave de ajustes del visor principal');
  assert.ok(/'pnlqd-visor-ajustes'/.test(appD) && /'pnlqd-visor-ajustes'/.test(idiD) && /'pnlqd-visor-importados'/.test(appD));
  ok('cachés «pnlqd-app-' + vD + '» y «pnlqd-teselas-v1», ajustes «pnlqd-visor-…»: nada se comparte con el visor principal');

  // 3. Lista de precarga: coincide con la de la página, cada archivo existe y las huellas están al día
  var arch = H.archivos(swD);
  var claves = /var CLAVES_OFFLINE = \[([\s\S]*?)\];/.exec(appD)[1].match(/'[^']+'/g).map(function (a) { return a.slice(1, -1); });
  assert.deepStrictEqual(claves, arch);
  arch.forEach(function (a) { assert.ok(fs.existsSync(path.join(dis, a === './' ? 'index.html' : a)), 'falta ' + a); });
  var hCalc = H.calcular(swD, dis), hGuard = H.leerGuardadas(swD);
  assert.deepStrictEqual(hGuard, hCalc);
  var propios = arch.filter(function (a) { return a.indexOf('../') !== 0; });
  var compartidos = arch.filter(function (a) { return a.indexOf('../') === 0; });
  // Los datos compartidos tienen la misma huella que en el visor principal
  var hP = H.leerGuardadas(swP);
  compartidos.forEach(function (a) { assert.strictEqual(hGuard[a], hP[a.slice(3)], a); });
  ok(arch.length + ' archivos precargados (' + propios.length + ' propios, ' + compartidos.length + ' leídos de la carpeta principal), huellas al día');

  // 4. La página: fuera de los buscadores, estilo nuevo, escena decorativa y sin animaciones con «reducir movimiento»
  var html = leer('diseno/index.html'), css = leer('diseno/css/identidad.css');
  assert.ok(html.indexOf('<meta name="robots" content="noindex, nofollow">') !== -1);
  assert.ok(html.indexOf('<link rel="stylesheet" href="css/identidad.css">') !== -1);
  assert.strictEqual((html.match(/class="bv-escena" aria-hidden="true"/g) || []).length, 2);
  assert.ok(/class="fauna-pie" aria-hidden="true"/.test(html));
  assert.ok(!/\bid="(?!iv-cielo2?")[^"]*"[^>]*>[^<]*<\/?(path|g|svg)/.test(html.slice(html.indexOf('bv-escena'))), 'los dibujos no deben repetir ids');
  var animados = [], m, re = /([^{}]+)\{[^{}]*animation:[^;}]*\b\d*\.?\d+s\b/g;
  var fuera = css.split('@media (prefers-reduced-motion:reduce)')[0], reducir = css.split('@media (prefers-reduced-motion:reduce)')[1] || '';
  while ((m = re.exec(fuera))) animados.push(m[1].trim());
  assert.ok(animados.length >= 5, 'se esperaban las animaciones de la escena');
  animados.forEach(function (sel) { sel.split(',').forEach(function (s) { assert.ok(reducir.indexOf(s.trim()) !== -1, '«reducir movimiento» no apaga ' + s); }); });
  // Ninguna animación en el mapa, el encabezado, la hoja ni el SOS
  ['.chip', '.hoja', '#mapa', '.sos', '#b-ubicacion', '.botonera'].forEach(function (s) {
    animados.forEach(function (a) { assert.ok(a.indexOf(s) === -1, 'animación en ' + s); });
  });
  // Las reglas de tamaño y de reflejo tocan solo el dibujo exterior: aplicadas a los dibujos anidados los moverían o los
  // sacarían de la escena (pasó con el árabe en 1.22.0-d2)
  assert.ok(!/\.(bv-escena|fauna-pie) svg\b/.test(css), 'una regla toca también los dibujos anidados');
  assert.ok(!/border-left/.test(css), 'usar border-inline-start para que funcione en idiomas de derecha a izquierda');
  ok('fuera de los buscadores, ' + animados.length + ' animaciones solo en la escena y la descarga, todas apagadas con «reducir movimiento»');

  // 5. El service worker de la copia junto al del visor principal, en el mismo sitio y con la misma Cache Storage
  var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'prueba-diseno-'));
  try {
    S.copiar(tmp);
    fs.cpSync(dis, path.join(tmp, 'diseno'), { recursive: true });
    var caches = S.crearCaches();
    var rP = { pedidos: [] }, swPrin = S.cargarSW(tmp, caches, rP);
    await swPrin.instalar(); await swPrin.activar();
    var cachePrin = 'pnlq-app-' + vP;
    assert.ok(caches.tiendas.has(cachePrin));
    // Teléfono con el visor principal guardado: la copia solo baja sus archivos propios
    var rD = { pedidos: [] }, swDis = S.cargarSW(tmp, caches, rD, null, 'diseno/sw.js');
    await swDis.instalar(); await swDis.activar();
    var bajados = rD.pedidos.map(function (p) { return p.replace(/\?.*$/, ''); });
    bajados.forEach(function (p) { assert.ok(p.indexOf('/BTMM-Trails/diseno/') === 0, 'bajó de nuevo ' + p); });
    assert.strictEqual(bajados.length, propios.length - 1); // './' e 'index.html' se bajan una vez
    assert.ok(caches.tiendas.has(cachePrin), 'la copia borró la caché del visor principal');
    assert.ok(caches.tiendas.has('pnlqd-app-' + vD));
    var cD = caches.tiendas.get('pnlqd-app-' + vD);
    for (var a of arch) {
      var abs = new URL(a, S.BASE + 'diseno/sw.js').href, r = await cD.match(abs);
      assert.ok(r, 'no quedó guardado ' + a);
      var esperado = fs.readFileSync(path.join(tmp, 'diseno', a === './' ? 'index.html' : a));
      assert.ok(Buffer.from(await r.arrayBuffer()).equals(esperado), 'contenido distinto: ' + a);
    }
    ok('con el visor principal ya guardado, la copia baja solo sus ' + bajados.length + ' archivos propios, reutiliza los datos y no borra nada del visor');
    // Una versión nueva del visor principal no borra la copia
    var v2 = path.join(tmp, 'v2'); S.copiar(v2);
    var sw2 = fs.readFileSync(path.join(v2, 'sw.js'), 'utf8').replace(/var VERSION = '[^']+'/, "var VERSION = '9.9.9'");
    fs.appendFileSync(path.join(v2, 'js/app.js'), '\n// cambio de prueba\n');
    fs.writeFileSync(path.join(v2, 'sw.js'), H.escribir(sw2, v2));
    var swP2 = S.cargarSW(v2, caches, { pedidos: [] });
    await swP2.instalar(); await swP2.activar();
    assert.ok(caches.tiendas.has('pnlqd-app-' + vD), 'el visor principal borró la caché de la copia');
    assert.ok(!caches.tiendas.has(cachePrin) && caches.tiendas.has('pnlq-app-9.9.9'));
    ok('al actualizarse el visor principal, la caché de la copia sigue intacta');
    // Sin red, la copia abre su propia página y los datos
    var swSin = S.cargarSW(tmp, caches, { pedidos: [], caida: true }, null, 'diseno/sw.js');
    var pag = await swSin.pedir(S.BASE + 'diseno/?parque=tapanti', 'navigate');
    assert.ok(Buffer.from(await pag.arrayBuffer()).equals(fs.readFileSync(path.join(dis, 'index.html'))));
    var dem = await swSin.pedir(S.BASE + 'data/tapanti/dem.bin');
    assert.ok(Buffer.from(await dem.arrayBuffer()).equals(fs.readFileSync(path.join(raiz, 'data/tapanti/dem.bin'))));
    ok('sin red, la copia abre su propia página y los datos desde lo guardado');
    // Teléfono sin el visor principal: la copia baja todo una vez
    var rN = { pedidos: [] };
    await S.cargarSW(tmp, S.crearCaches(), rN, null, 'diseno/sw.js').instalar();
    assert.strictEqual(rN.pedidos.length, arch.length - 1);
    ok('en un teléfono sin el visor principal, la copia baja sus ' + rN.pedidos.length + ' archivos una vez');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }

  console.log('\n' + resultados.length + ' pruebas de la copia de diseño correctas');
})().catch(function (e) { console.error('FALLA', e); process.exit(1); });
