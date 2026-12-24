#!/usr/bin/env node
// Arma diseno/, una copia del visor con la identidad visual de prueba (colores del sitio público del SINAC y dibujos
// del bosque montano), a partir de los archivos del visor principal. El visor principal no cambia.
// La copia guarda todo aparte para no chocar con el visor principal en el mismo sitio:
//   - su propio service worker (alcance diseno/), con cachés «pnlqd-app-…» y «pnlqd-teselas-v1»;
//   - sus propios ajustes en el teléfono («pnlqd-visor-ajustes», «pnlqd-visor-importados»);
//   - los datos de los parques, Leaflet y los íconos se leen de la carpeta principal (../), sin duplicarlos.
// Uso: node tools/construir_diseno.js            (escribe diseno/)
//      node tools/construir_diseno.js --revisar  (solo comprueba que diseno/ esté al día; sale con error si no)
'use strict';
var fs = require('fs'), path = require('path');
var huellas = require('./huellas.js');
var raiz = path.join(__dirname, '..');
var dest = path.join(raiz, 'diseno');
var fuente = path.join(__dirname, 'diseno');
var SUFIJO_VERSION = '-d3'; // cambia la versión de la copia cuando cambia el diseño sin cambiar el visor (-d2: colibrí entero a 360 px; -d3: escena reflejada bien en árabe, hebreo y persa)

function leer(rel) { return fs.readFileSync(path.join(raiz, rel), 'utf8'); }
function leerFuente(n) { return fs.readFileSync(path.join(fuente, n), 'utf8'); }

/** Reemplaza `viejo` por `nuevo` y exige que aparezca exactamente `veces` veces: si el visor cambia, falla aquí. */
function sustituir(texto, viejo, nuevo, veces, donde) {
  var n = texto.split(viejo).length - 1;
  if (n !== veces) throw new Error((donde || '') + ': se esperaban ' + veces + ' apariciones de «' + viejo + '» y hay ' + n);
  return texto.split(viejo).join(nuevo);
}

/** Un dibujo como <svg> anidado, sin título visible (la escena entera es decorativa) */
function anidado(nombre, x, y, ancho, alto, clase) {
  var s = leerFuente(nombre).trim();
  var vb = /viewBox="([^"]+)"/.exec(s)[1];
  var interior = s.replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '').replace(/\s*<title>[^<]*<\/title>/, '');
  return '<svg x="' + x + '" y="' + y + '" width="' + ancho + '" height="' + alto + '" viewBox="' + vb + '"' +
    (clase ? ' class="' + clase + '"' : '') + '>' + interior + '</svg>';
}
function suelto(nombre, clase) {
  var s = leerFuente(nombre).trim().replace(/\s*<title>[^<]*<\/title>/, '');
  return s.replace(/^<svg([^>]*?) width="\d+" height="\d+"/, '<svg$1').replace(/^<svg /, '<svg class="' + clase + '" aria-hidden="true" focusable="false" ');
}

var CERROS = '<path d="M0 120 C40 96 80 92 120 104 C160 80 210 74 250 92 C290 82 330 86 360 98 V210 H0Z" fill="#c4dcbb"/>' +
  '<g class="iv-neblina lenta"><path d="M-60 112 C0 100 60 118 120 108 C180 98 240 116 300 106 C360 96 420 114 480 106 V124 H-60Z" fill="#ffffff" opacity=".7"/></g>';

var ESCENA = '<svg viewBox="0 0 360 210" preserveAspectRatio="xMidYMax slice" focusable="false">' +
  '<defs><linearGradient id="iv-cielo" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d6eef8"/><stop offset="1" stop-color="#f6fbf4"/></linearGradient></defs>' +
  '<rect width="360" height="210" fill="url(#iv-cielo)"/>' + CERROS +
  // Copas redondeadas de robles (no de pinos)
  '<path d="M0 150 C10 132 28 126 40 134 C48 118 70 114 82 126 C92 112 116 110 126 124 C136 112 160 110 170 122 C184 108 210 106 222 120 C234 110 258 110 268 122 C280 108 304 108 314 122 C326 112 348 114 360 126 V210 H0Z" fill="#7fae6d"/>' +
  '<g class="iv-neblina"><path d="M-80 140 C-20 128 40 146 100 136 C160 126 220 144 280 134 C340 124 400 142 460 134 V152 H-80Z" fill="#ffffff" opacity=".55"/></g>' +
  '<path d="M0 176 C14 160 36 156 48 164 C58 148 84 146 96 158 C108 148 132 146 144 160 C156 150 178 150 188 162 C200 150 224 150 236 162 C250 152 272 152 282 164 C296 154 320 154 330 166 C342 158 354 160 360 164 V210 H0Z" fill="#407b30"/>' +
  // Rama cercana con barba de viejo (líquen Usnea) y una bromelia
  '<path d="M150 150 C200 140 260 142 360 128 V138 C270 152 210 152 150 160Z" fill="#4f3f31"/>' +
  '<g stroke="#cfdcc4" stroke-width="1.3" stroke-linecap="round" opacity=".95"><path d="M180 152 v16 M184 152 v10 M190 151 v20 M300 140 v14 M306 139 v20 M312 138 v11"/></g>' +
  '<g transform="translate(206 120) scale(.42)"><path d="M50 112 C30 100 14 90 6 74 C24 82 38 94 50 108Z" fill="#4c8f3a"/><path d="M50 112 C70 100 86 90 94 74 C76 82 62 94 50 108Z" fill="#3f7c30"/><path d="M50 112 C40 92 34 74 34 56 C44 70 50 90 52 110Z" fill="#5aa046"/><path d="M50 108 C48 84 50 60 54 40 C58 54 58 80 54 108Z" fill="#c8243a"/></g>' +
  anidado('quetzal.svg', 262, 82, 67.2, 126) +
  '<g class="iv-flota">' + anidado('colibri.svg', 40, 80, 80, 65) + '</g>' +
  '<path d="M0 210 C10 190 30 184 44 190 C40 200 30 206 0 210Z" fill="#2a5c22"/><path d="M360 210 C352 192 336 186 322 192 C330 202 340 206 360 210Z" fill="#2a5c22"/>' +
  '</svg>';

var ESCENA_IDIOMA = '<svg viewBox="0 0 360 210" preserveAspectRatio="xMidYMax slice" focusable="false">' +
  '<defs><linearGradient id="iv-cielo2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#d6eef8"/><stop offset="1" stop-color="#f6fbf4"/></linearGradient></defs>' +
  '<rect width="360" height="210" fill="url(#iv-cielo2)"/>' + CERROS +
  '<path d="M0 176 C14 160 36 156 48 164 C58 148 84 146 96 158 C108 148 132 146 144 160 C156 150 178 150 188 162 C200 150 224 150 236 162 C250 152 272 152 282 164 C296 154 320 154 330 166 C342 158 354 160 360 164 V210 H0Z" fill="#407b30"/>' +
  '<g class="iv-flota">' + anidado('colibri.svg', 150, 120, 80, 65) + '</g>' +
  '</svg>';

var BACULO = '<svg class="baculo-desc" viewBox="0 0 60 60" aria-hidden="true" focusable="false"><path d="M30 58 C31 44 30 34 32 24" stroke="#4a3b2e" stroke-width="4" stroke-linecap="round" fill="none"/>' +
  '<path class="p-baculo" d="M32 24 C44 26 50 16 48 10 C46 4 38 4 38 10 C38 14 42 15 44 12" stroke="#5aa046" stroke-width="3.4" fill="none" stroke-linecap="round"/></svg>';

// Paleta: verdes del visor → verdes derivados del sitio público del SINAC (contrastes en el README)
var COLORES = [
  ['--verde:#174733; --verde-2:#27704b;', '--verde:#2a5c22; --verde-2:#407b30;', 1],
  ['--texto:#172e28; --texto-2:#415850;', '--texto:#1b3317; --texto-2:#3c5a36;', 1],
  ['--fondo-2:#f1f6f3; --borde:#d7e4de;', '--fondo-2:#eef6ea; --borde:#d3e3cc;', 1],
  ['#18352b', '#1b3317', 2], ['#f0f5f2', '#eef6ea', 1], ['#e1f1e7', '#e2f0dc', 1], ['#e3f0e4', '#e2f0dc', 1],
  ['#e4efe4', '#e6f2e1', 1], ['#e9f4ec', '#e6f2e1', 1], ['#eef6f0', '#eef6ea', 3], ['#b7dcc4', '#bcd9ae', 1], ['#dce6e0', '#d3e3cc', 1]
];

function construir() {
  var salida = {};
  var version = /var VERSION = '([^']+)'/.exec(leer('js/app.js'))[1];
  var vNueva = version + SUFIJO_VERSION;

  // index.html
  var h = leer('index.html');
  h = sustituir(h, '<meta name="theme-color" content="#174733">', '<meta name="theme-color" content="#2a5c22">\n<meta name="robots" content="noindex, nofollow">', 1, 'index.html');
  h = sustituir(h, 'href="icons/', 'href="../icons/', 2, 'index.html');
  h = sustituir(h, 'vendor/leaflet/', '../vendor/leaflet/', 2, 'index.html');
  h = sustituir(h, '<link rel="stylesheet" href="css/estilos.css">', '<link rel="stylesheet" href="css/estilos.css">\n<link rel="stylesheet" href="css/identidad.css">', 1, 'index.html');
  h = sustituir(h, '<div id="bv-cuerpo" class="bv-cuerpo" tabindex="-1"></div>',
    '<div class="bv-escena" aria-hidden="true">' + ESCENA + '</div>\n    <div id="bv-cuerpo" class="bv-cuerpo" tabindex="-1"></div>', 1, 'index.html');
  h = sustituir(h, '    <div class="bv-cuerpo">\n      <h1 id="pi-titulo"',
    '    <div class="bv-escena" aria-hidden="true">' + ESCENA_IDIOMA + '</div>\n    <div class="bv-cuerpo">\n      <h1 id="pi-titulo"', 1, 'index.html');
  ['pi-descarga', 'bv-descarga'].forEach(function (id) {
    h = sustituir(h, '<p id="' + id + '" class="descarga" hidden></p>', '<div class="fila-descarga"><p id="' + id + '" class="descarga" hidden></p>' + BACULO + '</div>', 1, 'index.html');
  });
  h = sustituir(h, '  <small class="version">', '  <div class="fauna-pie" aria-hidden="true">' + suelto('danta.svg', 'f-danta') + suelto('coyote.svg', 'f-coyote') + '</div>\n  <small class="version">', 1, 'index.html');
  salida['index.html'] = h;

  // Estilos
  var css = leer('css/estilos.css');
  COLORES.forEach(function (c) { css = sustituir(css, c[0], c[1], c[2], 'css/estilos.css'); });
  salida['css/estilos.css'] = css;
  salida['css/identidad.css'] = leerFuente('identidad.css');

  // app.js
  var a = leer('js/app.js');
  a = sustituir(a, "var VERSION = '" + version + "';", "var VERSION = '" + vNueva + "';", 1, 'app.js');
  a = sustituir(a, "var DATOS = 'data/' + parque", "var DATOS = '../data/' + parque", 1, 'app.js');
  a = sustituir(a, "'pnlq-visor-ajustes'", "'pnlqd-visor-ajustes'", 1, 'app.js');
  a = sustituir(a, "'pnlq-visor-importados'", "'pnlqd-visor-importados'", 1, 'app.js');
  a = sustituir(a, "'pnlq-recarga-version'", "'pnlqd-recarga-version'", 4, 'app.js');
  a = sustituir(a, "'pnlq-app-'", "'pnlqd-app-'", 1, 'app.js');
  a = sustituir(a, "'pnlq-teselas-'", "'pnlqd-teselas-'", 1, 'app.js');
  a = sustituir(a, "'css/estilos.css',", "'css/estilos.css', 'css/identidad.css',", 1, 'app.js');
  a = sustituir(a, "'vendor/", "'../vendor/", 7, 'app.js');
  a = sustituir(a, "'data/quetzales/", "'../data/quetzales/", 9, 'app.js');
  a = sustituir(a, "'data/tapanti/", "'../data/tapanti/", 8, 'app.js');
  a = sustituir(a, "'icons/", "'../icons/", 4, 'app.js');
  a = sustituir(a, '#53aa75', '#67a961', 2, 'app.js');
  salida['js/app.js'] = a;
  var idi = leer('js/idiomas.js');
  salida['js/idiomas.js'] = sustituir(idi, "'pnlq-visor-ajustes'", "'pnlqd-visor-ajustes'", 1, 'idiomas.js');
  ['js/nucleo.js', 'js/importar.js'].concat(fs.readdirSync(path.join(raiz, 'js/i18n')).filter(function (f) { return /\.js$/.test(f); })
    .map(function (f) { return 'js/i18n/' + f; })).forEach(function (r) {
    var t = leer(r);
    if (/pnlq-/.test(t)) throw new Error(r + ': tiene una clave «pnlq-» que habría que separar');
    salida[r] = t;
  });

  // Manifiesto: otra aplicación instalable, con su propio alcance
  var m = JSON.parse(leer('manifest.webmanifest'));
  m.name = m.name + ' · diseño de prueba'; m.short_name = 'Senderos (prueba)';
  m.background_color = '#2a5c22'; m.theme_color = '#2a5c22';
  m.icons.forEach(function (i) { i.src = '../' + i.src; });
  salida['manifest.webmanifest'] = JSON.stringify(m, null, 2) + '\n';

  // Service worker
  var sw = leer('sw.js');
  sw = sustituir(sw, "var VERSION = '" + version + "';", "var VERSION = '" + vNueva + "';", 1, 'sw.js');
  sw = sustituir(sw, "/* Service worker del visor de senderos", "/* Copia de prueba con la identidad visual nueva (diseno/), armada por tools/construir_diseno.js: no editar a mano.\n   Usa cachés propias («pnlqd-…») y nunca borra las del visor principal; solo lee sus copias para no volver a bajar\n   los datos que ya tenga el teléfono.\n   Service worker del visor de senderos", 1, 'sw.js');
  sw = sustituir(sw, "var CACHE_APP = 'pnlq-app-' + VERSION;", "var CACHE_APP = 'pnlqd-app-' + VERSION;", 1, 'sw.js');
  sw = sustituir(sw, "var CACHE_TESELAS = 'pnlq-teselas-v1';", "var CACHE_TESELAS = 'pnlqd-teselas-v1';", 1, 'sw.js');
  sw = sustituir(sw, "  'css/estilos.css',\n", "  'css/estilos.css',\n  'css/identidad.css',\n", 1, 'sw.js');
  sw = sustituir(sw, "  'vendor/", "  '../vendor/", 14, 'sw.js');
  sw = sustituir(sw, "  'data/", "  '../data/", 34, 'sw.js');
  sw = sustituir(sw, "  'icons/", "  '../icons/", 8, 'sw.js');
  // Copias previas: las de esta copia («pnlqd-app-») y, solo para leer, las del visor principal («pnlq-app-»), cuyas
  // claves no llevan «../» (las dos apuntan a la misma dirección de los datos)
  sw = sustituir(sw, "    var previas = ks.filter(function (k) { return k.indexOf('pnlq-app-') === 0 && k !== CACHE_APP; });",
    "    var previas = ks.filter(function (k) { return (k.indexOf('pnlqd-app-') === 0 || k.indexOf('pnlq-app-') === 0) && k !== CACHE_APP; });", 1, 'sw.js');
  // El registro de huellas del visor principal está en su carpeta: desde diseno/ es '../huellas-guardadas.json'
  sw = sustituir(sw, "        return c.match(CLAVE_HUELLAS).then(function (r) {",
    "        return c.match(k.indexOf('pnlq-app-') === 0 ? '../' + CLAVE_HUELLAS : CLAVE_HUELLAS).then(function (r) {", 1, 'sw.js');
  sw = sustituir(sw, "          return r ? r.json().then(function (h) { return { cache: c, huellas: h }; }) : null;",
    "          return r ? r.json().then(function (h) { return { cache: c, huellas: k.indexOf('pnlq-app-') === 0 ? deLaPrincipal(h) : h }; }) : null;", 1, 'sw.js');
  sw = sustituir(sw, "/** Busca, en las versiones guardadas completas,",
    "/** Huellas del visor principal con las claves como las escribe esta copia: 'data/x' → '../data/x' */\n" +
    "function deLaPrincipal(h) {\n  var o = {};\n  Object.keys(h).forEach(function (k) { if (/^(data|vendor|icons)\\//.test(k)) o['../' + k] = h[k]; });\n  return o;\n}\n\n" +
    "/** Busca, en las versiones guardadas completas,", 1, 'sw.js');
  sw = sustituir(sw, "      return k.indexOf('pnlq-app-') === 0 && k !== CACHE_APP;", "      return k.indexOf('pnlqd-app-') === 0 && k !== CACHE_APP;", 1, 'sw.js');
  salida['sw.js'] = sw;
  return salida;
}

/** Escribe los archivos en una carpeta (diseno/ o una temporal) y completa las huellas del service worker */
function escribirEn(carpeta, salida) {
  Object.keys(salida).forEach(function (r) {
    var p = path.join(carpeta, r);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, salida[r]);
  });
  var rutaSW = path.join(carpeta, 'sw.js');
  // Las huellas se calculan sobre esta carpeta: '../data/x' apunta a la carpeta principal del repositorio
  fs.writeFileSync(rutaSW, huellas.escribir(fs.readFileSync(rutaSW, 'utf8'), carpeta));
}

module.exports = { construir: construir, escribirEn: escribirEn };

if (require.main === module) {
  var salida = construir();
  if (process.argv.indexOf('--revisar') !== -1) {
    var os = require('os');
    var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diseno-'));
    var tmpDis = path.join(tmp, 'diseno');
    // La carpeta temporal imita la estructura: los datos quedan en ../ como en el repositorio
    ['data', 'vendor', 'icons'].forEach(function (d) { fs.symlinkSync(path.join(raiz, d), path.join(tmp, d)); });
    escribirEn(tmpDis, salida);
    var mal = Object.keys(salida).filter(function (r) {
      var p = path.join(dest, r);
      return !fs.existsSync(p) || fs.readFileSync(p, 'utf8') !== fs.readFileSync(path.join(tmpDis, r), 'utf8');
    });
    var sobran = [];
    (function recorrer(d, pref) {
      if (!fs.existsSync(d)) return;
      fs.readdirSync(d).forEach(function (f) {
        var p = path.join(d, f), r = pref ? pref + '/' + f : f;
        if (fs.statSync(p).isDirectory()) recorrer(p, r); else if (!(r in salida)) sobran.push(r);
      });
    })(dest, '');
    fs.rmSync(tmp, { recursive: true, force: true });
    if (mal.length || sobran.length) {
      console.error('diseno/ desactualizada: ' + mal.concat(sobran.map(function (s) { return s + ' (sobra)'; })).join(', ') + '\nEjecutá: node tools/construir_diseno.js');
      process.exit(1);
    }
    console.log('diseno/ al día (' + Object.keys(salida).length + ' archivos).');
  } else {
    fs.rmSync(dest, { recursive: true, force: true });
    escribirEn(dest, salida);
    console.log('diseno/: ' + Object.keys(salida).length + ' archivos escritos.');
  }
}
