#!/usr/bin/env node
// Arma una copia de prueba del visor en <destino>/rendimiento/ a partir de los archivos del visor de esta carpeta, para
// probar en el teléfono una versión que todavía no está en main (1.23.0, rama rendimiento/1.23.0) sin tocar el visor
// oficial. Misma apariencia, mismos textos y mismas funciones; solo cambia lo necesario para convivir con el visor
// oficial en el mismo sitio:
//   - su propio service worker (alcance rendimiento/), con cachés «pnlqr-app-…» y «pnlqr-teselas-v1», que nunca borra
//     las del visor oficial ni las de diseno/ (solo lee las del oficial para no volver a bajar datos con la misma huella);
//   - sus propios ajustes en el teléfono («pnlqr-visor-ajustes», «pnlqr-visor-importados», «pnlqr-recarga-version»):
//     idioma, aceptación de las normas y trazados importados van aparte;
//   - los datos de los parques, Leaflet y los íconos se leen de la carpeta principal (../), sin duplicarlos; por eso
//     data/<parque>/dem-r.bin tiene que estar también en la carpeta principal publicada;
//   - fuera de los buscadores (noindex) y con otro nombre al instalarla.
// Uso: node tools/construir_rendimiento.js <carpeta del sitio>            escribe <carpeta>/rendimiento/
//      node tools/construir_rendimiento.js <carpeta del sitio> --revisar  solo comprueba que esté al día
'use strict';
var fs = require('fs'), path = require('path');
var huellas = require('./huellas.js');
var raiz = path.join(__dirname, '..');
var SUFIJO_VERSION = '-p1';

function leer(rel) { return fs.readFileSync(path.join(raiz, rel), 'utf8'); }
/** Reemplaza `viejo` por `nuevo` y exige que aparezca exactamente `veces` veces: si el visor cambia, falla aquí. */
function sustituir(texto, viejo, nuevo, veces, donde) {
  var n = texto.split(viejo).length - 1;
  if (n !== veces) throw new Error((donde || '') + ': se esperaban ' + veces + ' apariciones de «' + viejo + '» y hay ' + n);
  return texto.split(viejo).join(nuevo);
}

function construir() {
  var salida = {};
  var version = /var VERSION = '([^']+)'/.exec(leer('js/app.js'))[1];
  var vNueva = version + SUFIJO_VERSION;

  var h = leer('index.html');
  h = sustituir(h, '<meta name="theme-color" content="#174733">', '<meta name="theme-color" content="#174733">\n<meta name="robots" content="noindex, nofollow">', 1, 'index.html');
  h = sustituir(h, 'href="icons/', 'href="../icons/', 2, 'index.html');
  h = sustituir(h, 'vendor/leaflet/', '../vendor/leaflet/', 2, 'index.html');
  salida['index.html'] = h;
  salida['css/estilos.css'] = leer('css/estilos.css');

  var a = leer('js/app.js');
  a = sustituir(a, "var VERSION = '" + version + "';", "var VERSION = '" + vNueva + "';", 1, 'app.js');
  a = sustituir(a, "'data/' + p", "'../data/' + p", 2, 'app.js'); // precarga y DATOS
  a = sustituir(a, "'pnlq-visor-ajustes'", "'pnlqr-visor-ajustes'", 2, 'app.js');
  a = sustituir(a, "'pnlq-visor-importados'", "'pnlqr-visor-importados'", 1, 'app.js');
  a = sustituir(a, "'pnlq-recarga-version'", "'pnlqr-recarga-version'", 4, 'app.js');
  a = sustituir(a, "'pnlq-app-'", "'pnlqr-app-'", 1, 'app.js');
  a = sustituir(a, "'pnlq-teselas-'", "'pnlqr-teselas-'", 1, 'app.js');
  a = sustituir(a, "'vendor/", "'../vendor/", 2, 'app.js');
  a = sustituir(a, "'data/quetzales/", "'../data/quetzales/", 9, 'app.js');
  a = sustituir(a, "'data/tapanti/", "'../data/tapanti/", 8, 'app.js');
  a = sustituir(a, "'icons/", "'../icons/", 4, 'app.js');
  if (/'pnlq-/.test(a)) throw new Error('app.js: quedó una clave «pnlq-» sin separar');
  salida['js/app.js'] = a;
  salida['js/idiomas.js'] = sustituir(leer('js/idiomas.js'), "'pnlq-visor-ajustes'", "'pnlqr-visor-ajustes'", 1, 'idiomas.js');
  ['js/nucleo.js', 'js/importar.js'].concat(fs.readdirSync(path.join(raiz, 'js/i18n')).filter(function (f) { return /\.js$/.test(f); })
    .map(function (f) { return 'js/i18n/' + f; })).forEach(function (r) {
    var t = leer(r);
    if (/pnlq-/.test(t)) throw new Error(r + ': tiene una clave «pnlq-» que habría que separar');
    salida[r] = t;
  });

  var m = JSON.parse(leer('manifest.webmanifest'));
  m.name = m.name + ' · prueba ' + version; m.short_name = 'Senderos (prueba)';
  m.icons.forEach(function (i) { i.src = '../' + i.src; });
  salida['manifest.webmanifest'] = JSON.stringify(m, null, 2) + '\n';

  var sw = leer('sw.js');
  sw = sustituir(sw, "var VERSION = '" + version + "';", "var VERSION = '" + vNueva + "';", 1, 'sw.js');
  sw = sustituir(sw, "/* Service worker del visor de senderos", "/* Copia de prueba del visor (rendimiento/), armada por tools/construir_rendimiento.js de la rama rendimiento/1.23.0:\n   no editar a mano. Usa cachés propias («pnlqr-…») y nunca borra las del visor oficial ni las de diseno/; solo lee las\n   del visor oficial para no volver a bajar los datos que ya tenga el teléfono.\n   Service worker del visor de senderos", 1, 'sw.js');
  sw = sustituir(sw, "var CACHE_APP = 'pnlq-app-' + VERSION;", "var CACHE_APP = 'pnlqr-app-' + VERSION;", 1, 'sw.js');
  sw = sustituir(sw, "var CACHE_TESELAS = 'pnlq-teselas-v1';", "var CACHE_TESELAS = 'pnlqr-teselas-v1';", 1, 'sw.js');
  sw = sustituir(sw, "  'vendor/", "  '../vendor/", 4, 'sw.js');
  sw = sustituir(sw, "  'data/", "  '../data/", 34, 'sw.js');
  sw = sustituir(sw, "  'icons/", "  '../icons/", 8, 'sw.js');
  // Copias previas: las de esta copia («pnlqr-app-») y, solo para leer, las del visor oficial («pnlq-app-»), cuyo
  // registro está en la carpeta principal y cuyas claves no llevan «../» (apuntan a la misma dirección de los datos)
  sw = sustituir(sw, "    var previas = ks.filter(function (k) { return k.indexOf('pnlq-app-') === 0 && k !== CACHE_APP; });",
    "    var previas = ks.filter(function (k) { return (k.indexOf('pnlqr-app-') === 0 || k.indexOf('pnlq-app-') === 0) && k !== CACHE_APP; });", 1, 'sw.js');
  sw = sustituir(sw, "        return c.match(CLAVE_HUELLAS).then(function (r) {\n          return r ? r.json().then(function (h) { return { cache: c, huellas: h }; }) : null;",
    "        return c.match(k.indexOf('pnlq-app-') === 0 ? '../' + CLAVE_HUELLAS : CLAVE_HUELLAS).then(function (r) {\n" +
    "          return r ? r.json().then(function (h) { return { cache: c, huellas: k.indexOf('pnlq-app-') === 0 ? deLaPrincipal(h) : h }; }) : null;", 1, 'sw.js');
  sw = sustituir(sw, "function copiasPrevias(actual) {",
    "/** Huellas del visor oficial con las claves como las escribe esta copia: 'data/x' → '../data/x' */\n" +
    "function deLaPrincipal(h) {\n  var o = {};\n  Object.keys(h).forEach(function (k) { if (/^(data|vendor|icons)\\//.test(k)) o['../' + k] = h[k]; });\n  return o;\n}\n" +
    "function copiasPrevias(actual) {", 1, 'sw.js');
  sw = sustituir(sw, "      return k.indexOf('pnlq-app-') === 0 && k !== CACHE_APP;", "      return k.indexOf('pnlqr-app-') === 0 && k !== CACHE_APP;", 1, 'sw.js');
  salida['sw.js'] = sw;
  return salida;
}

function escribirEn(carpeta, salida) {
  Object.keys(salida).forEach(function (r) {
    var p = path.join(carpeta, r);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, salida[r]);
  });
  var rutaSW = path.join(carpeta, 'sw.js');
  // Las huellas se calculan sobre esta carpeta: '../data/x' apunta a la carpeta principal
  fs.writeFileSync(rutaSW, huellas.escribir(fs.readFileSync(rutaSW, 'utf8'), carpeta));
}
module.exports = { construir: construir, escribirEn: escribirEn };

if (require.main === module) {
  var sitio = process.argv[2];
  if (!sitio || sitio.indexOf('--') === 0) { console.error('Uso: node tools/construir_rendimiento.js <carpeta del sitio> [--revisar]'); process.exit(2); }
  var dest = path.join(path.resolve(sitio), 'rendimiento');
  var salida = construir();
  ['data/quetzales/dem-r.bin', 'data/tapanti/dem-r.bin'].forEach(function (r) {
    if (!fs.existsSync(path.join(sitio, r)) || !fs.readFileSync(path.join(sitio, r)).equals(fs.readFileSync(path.join(raiz, r))))
      throw new Error(r + ' falta o es distinto en ' + sitio + ': la copia lo lee de ahí');
  });
  if (process.argv.indexOf('--revisar') !== -1) {
    var os = require('os'), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rendimiento-'));
    ['data', 'vendor', 'icons'].forEach(function (d) { fs.symlinkSync(path.join(path.resolve(sitio), d), path.join(tmp, d)); });
    escribirEn(path.join(tmp, 'rendimiento'), salida);
    var mal = Object.keys(salida).filter(function (r) {
      var p = path.join(dest, r);
      return !fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== fs.readFileSync(path.join(tmp, 'rendimiento', r), 'utf8');
    });
    fs.rmSync(tmp, { recursive: true, force: true });
    if (mal.length) { console.error('rendimiento/ desactualizada: ' + mal.join(', ')); process.exit(1); }
    console.log('rendimiento/ al día (' + Object.keys(salida).length + ' archivos).');
  } else {
    fs.rmSync(dest, { recursive: true, force: true });
    escribirEn(dest, salida);
    console.log('rendimiento/: ' + Object.keys(salida).length + ' archivos escritos en ' + dest);
  }
}
