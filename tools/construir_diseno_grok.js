#!/usr/bin/env node
// Arma diseno-grok/, la propuesta de arte del bosque montano (escena, báculo e identidad SINAC del commit 3a41d61),
// a partir del visor principal. No modifica diseno/ ni el visor oficial.
// Aislamiento: cachés «pnlqg-app-…» y «pnlqg-teselas-v1», ajustes «pnlqg-visor-…», service worker con alcance diseno-grok/.
// Los datos, Leaflet y los íconos se leen de la carpeta principal (../).
// Uso: node tools/construir_diseno_grok.js
//      node tools/construir_diseno_grok.js --revisar
'use strict';
var fs = require('fs'), path = require('path');
var huellas = require('./huellas.js');
var raiz = path.join(__dirname, '..');
var dest = path.join(raiz, 'diseno-grok');
var fuente = path.join(__dirname, 'diseno-grok');
var SUFIJO_VERSION = '-g1';

function leer(rel) { return fs.readFileSync(path.join(raiz, rel), 'utf8'); }
function leerFuente(n) { return fs.readFileSync(path.join(fuente, n), 'utf8'); }
function sustituir(texto, viejo, nuevo, veces, donde) {
  var n = texto.split(viejo).length - 1;
  if (n !== veces) throw new Error((donde || '') + ': se esperaban ' + veces + ' apariciones de «' + viejo + '» y hay ' + n);
  return texto.split(viejo).join(nuevo);
}

var BACULO = '<svg class="baculo-mini arte-vivo" viewBox="0 0 72 88" aria-hidden="true" focusable="false"><path d="M36 84c1-22 0-36 2-50" stroke="#5a4632" stroke-width="4.2" stroke-linecap="round" fill="none"/><path d="M38 36c-16-6-24 6-22 16 8-4 16-2 22 4" fill="#2f6b2a"/><path d="M40 34c14-8 26-2 28 10-10-2-18 0-26 6" fill="#357832"/><path class="baculo-rollo" d="M38 32c-2-14 12-24 22-16 6 10-4 18-12 20" fill="none" stroke="#4a9a40" stroke-width="2.6" stroke-linecap="round"/></svg>';
var BACULO_CARGA = BACULO.replace('baculo-mini', 'baculo-carga');
var ESCENA = '<div class="bv-arte" aria-hidden="true"><object class="escena-obj arte-vivo" data="arte/escena.svg" type="image/svg+xml" tabindex="-1"></object></div>';

var ARTE_JS = [
  '  // Animaciones solo en bienvenida y descarga; se pausan con reduced-motion, pestaña oculta o al salir.',
  '  (function () {',
  '    var mq = window.matchMedia && window.matchMedia(\'(prefers-reduced-motion: reduce)\');',
  '    function reducido() { return !!(mq && mq.matches); }',
  '    function escenaDocs() {',
  '      return Array.prototype.map.call(document.querySelectorAll(\'object.escena-obj\'), function (o) {',
  '        try { return o.contentDocument; } catch (e) { return null; }',
  '      }).filter(Boolean);',
  '    }',
  '    function sincronizarArte() {',
  '      var pausa = reducido() || document.hidden ||',
  '        ($(\'#bienvenida\').hidden && $(\'#pantalla-idioma\').hidden && $(\'#cargando\').hidden);',
  '      document.documentElement.classList.toggle(\'arte-pausa\', pausa);',
  '      escenaDocs().forEach(function (d) {',
  '        if (d && d.documentElement) d.documentElement.classList.toggle(\'pausa\', pausa);',
  '      });',
  '    }',
  '    document.addEventListener(\'visibilitychange\', sincronizarArte);',
  '    if (mq && mq.addEventListener) mq.addEventListener(\'change\', sincronizarArte);',
  '    document.querySelectorAll(\'object.escena-obj\').forEach(function (o) { o.addEventListener(\'load\', sincronizarArte); });',
  '    sincronizarArte();',
  '  })();',
  ''
].join('\n');

function construir() {
  var salida = {};
  var version = /var VERSION = '([^']+)'/.exec(leer('js/app.js'))[1];
  var vNueva = version + SUFIJO_VERSION;

  var h = leer('index.html');
  h = sustituir(h, '<meta name="theme-color" content="#174733">', '<meta name="theme-color" content="#24501c">\n<meta name="robots" content="noindex, nofollow">', 1, 'index.html');
  h = sustituir(h, 'href="icons/', 'href="../icons/', 2, 'index.html');
  h = sustituir(h, 'vendor/leaflet/', '../vendor/leaflet/', 2, 'index.html');
  h = sustituir(h, '<div id="cargando" class="cargando">Cargando senderos y relieve…</div>',
    '<div id="cargando" class="cargando">' + BACULO_CARGA + 'Cargando senderos y relieve…</div>', 1, 'index.html');
  h = sustituir(h, '<div id="bienvenida" class="bienvenida" role="dialog" aria-modal="true" aria-labelledby="bv-titulo" hidden>\n  <div class="bv-caja">',
    '<div id="bienvenida" class="bienvenida" role="dialog" aria-modal="true" aria-labelledby="bv-titulo" hidden>\n  ' + ESCENA + '\n  <div class="bv-caja">', 1, 'index.html');
  h = sustituir(h, '<div id="pantalla-idioma" class="bienvenida pantalla-idioma" role="dialog" aria-modal="true" aria-labelledby="pi-titulo" hidden>\n  <div class="bv-caja">',
    '<div id="pantalla-idioma" class="bienvenida pantalla-idioma" role="dialog" aria-modal="true" aria-labelledby="pi-titulo" hidden>\n  ' + ESCENA + '\n  <div class="bv-caja">', 1, 'index.html');
  ['pi-descarga', 'bv-descarga'].forEach(function (id) {
    h = sustituir(h, '<p id="' + id + '" class="descarga" hidden></p>',
      '<div class="descarga-fila">' + BACULO + '<p id="' + id + '" class="descarga" hidden></p></div>', 1, 'index.html');
  });
  salida['index.html'] = h;

  var css = leer('css/estilos.css');
  css = sustituir(css,
    '--verde:#174733; --verde-2:#27704b; --rojo:#a12d50; --texto:#172e28; --texto-2:#415850;\n  --fondo:#fff; --fondo-2:#f1f6f3; --borde:#d7e4de; --azul:#135ed0; --radio:15px;',
    '/* Paleta derivada del SINAC. Texto y botones con contraste AA; #67a961, #70caed y #29d8e1 solo decorativos. */\n  --verde:#24501c; --verde-2:#2f5c24; --rojo:#a12d50; --texto:#1a2e16; --texto-2:#2c4530;\n  --fondo:#f7f4ea; --fondo-2:#e8f0d8; --borde:#b7c9a8; --azul:#135ed0; --radio:15px;\n  --sinac-barra:#67a961; --sinac-logo:#779f60; --sinac-oscuro:#407b30; --avance-descarga:0;',
    1, 'css/estilos.css');
  css = sustituir(css, 'background:#e3eade', 'background:#dce8cf', 1, 'css/estilos.css');
  css = sustituir(css,
    '.cargando{top:40%;left:50%;transform:translateX(-50%);width:max-content;max-width:85vw;padding:12px 18px;font-size:14px}',
    '.cargando{inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;width:auto;max-width:none;border-radius:0;padding:24px;font-size:15px;background:#1e4318}\n.cargando[hidden]{display:none!important}\n.baculo-carga{width:72px;height:88px}',
    1, 'css/estilos.css');
  css = sustituir(css, '.bv-saltar{flex:none;border:0;background:none;color:var(--verde);font:700 14px/1.2 system-ui,sans-serif;padding:12px 0 12px 8px;cursor:pointer;text-decoration:underline;text-underline-offset:3px}',
    '.bv-saltar{flex:none;border:0;background:none;color:var(--verde);font:700 14px/1.2 system-ui,sans-serif;padding-block:12px;padding-inline:8px 0;cursor:pointer;text-decoration:underline;text-underline-offset:3px}',
    1, 'css/estilos.css');
  salida['css/estilos.css'] = css + '\n' + leerFuente('arte.css');
  salida['arte/escena.svg'] = leerFuente('escena.svg');
  salida['arte/baculo.svg'] = leerFuente('baculo.svg');
  salida['arte/helecho.svg'] = leerFuente('helecho.svg');

  var a = leer('js/app.js');
  a = sustituir(a, "var VERSION = '" + version + "';", "var VERSION = '" + vNueva + "';", 1, 'app.js');
  a = sustituir(a, "var DATOS = 'data/' + parque", "var DATOS = '../data/' + parque", 1, 'app.js');
  a = sustituir(a, "'pnlq-visor-ajustes'", "'pnlqg-visor-ajustes'", 1, 'app.js');
  a = sustituir(a, "'pnlq-visor-importados'", "'pnlqg-visor-importados'", 1, 'app.js');
  a = sustituir(a, "'pnlq-recarga-version'", "'pnlqg-recarga-version'", 4, 'app.js');
  a = sustituir(a, "'pnlq-app-'", "'pnlqg-app-'", 1, 'app.js');
  a = sustituir(a, "'pnlq-teselas-'", "'pnlqg-teselas-'", 1, 'app.js');
  a = sustituir(a, "'vendor/", "'../vendor/", 7, 'app.js');
  a = sustituir(a, "'data/quetzales/", "'../data/quetzales/", 9, 'app.js');
  a = sustituir(a, "'data/tapanti/", "'../data/tapanti/", 8, 'app.js');
  a = sustituir(a, "'icons/", "'../icons/", 4, 'app.js');
  a = sustituir(a, "'css/estilos.css',", "'css/estilos.css', 'arte/escena.svg', 'arte/baculo.svg', 'arte/helecho.svg',", 1, 'app.js');
  a = sustituir(a, "navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })",
    "navigator.serviceWorker.register('sw.js', { updateViaCache: 'none', scope: './' })", 1, 'app.js');
  a = sustituir(a, "    $('#bienvenida').hidden = false;\n    pintarBienvenida();",
    "    $('#bienvenida').hidden = false;\n    document.documentElement.classList.remove('arte-fuera');\n    pintarBienvenida();", 1, 'app.js');
  a = sustituir(a, "    $('#bienvenida').hidden = true;\n    if (bv.foco && bv.foco.isConnected) bv.foco.focus();",
    "    $('#bienvenida').hidden = true;\n    if ($('#pantalla-idioma').hidden) document.documentElement.classList.add('arte-fuera');\n    if (bv.foco && bv.foco.isConnected) bv.foco.focus();", 1, 'app.js');
  a = sustituir(a, "    $('#pantalla-idioma').hidden = false;\n    var sel = $('#pi-lista button.sel');",
    "    $('#pantalla-idioma').hidden = false;\n    document.documentElement.classList.remove('arte-fuera');\n    var sel = $('#pi-lista button.sel');", 1, 'app.js');
  a = sustituir(a, "function cerrarPantallaIdioma() { $('#pantalla-idioma').hidden = true; setTimeout(revisarHorario, 0); }",
    "function cerrarPantallaIdioma() { $('#pantalla-idioma').hidden = true; if ($('#bienvenida').hidden) document.documentElement.classList.add('arte-fuera'); setTimeout(revisarHorario, 0); }", 1, 'app.js');
  a = sustituir(a,
    "      ['#pi-descarga', '#bv-descarga'].forEach(function (s) { $(s).textContent = txt; $(s).hidden = false; });\n      if ($('#pantalla-idioma').hidden && $('#bienvenida').hidden && !estado.simulacion && !listo) aviso(txt, 20000);\n      clearTimeout(finAvance);\n      if (listo) finAvance = setTimeout(function () { ['#pi-descarga', '#bv-descarga'].forEach(function (s) { $(s).hidden = true; }); }, 6000);",
    "      ['#pi-descarga', '#bv-descarga'].forEach(function (s) { $(s).textContent = txt; $(s).hidden = false; });\n      document.documentElement.style.setProperty('--avance-descarga', String(a.total ? a.hechos / a.total : 0));\n      document.documentElement.classList.toggle('descargando', !listo);\n      if ($('#pantalla-idioma').hidden && $('#bienvenida').hidden && !estado.simulacion && !listo) aviso(txt, 20000);\n      clearTimeout(finAvance);\n      if (listo) finAvance = setTimeout(function () {\n        ['#pi-descarga', '#bv-descarga'].forEach(function (s) { $(s).hidden = true; });\n        document.documentElement.classList.remove('descargando');\n        document.documentElement.classList.add('arte-pausa');\n      }, 6000);",
    1, 'app.js');
  a = sustituir(a, "  window.addEventListener('online', function () { $('#sin-red').hidden = true; });",
    ARTE_JS + "  window.addEventListener('online', function () { $('#sin-red').hidden = true; });", 1, 'app.js');
  salida['js/app.js'] = a;

  var idi = leer('js/idiomas.js');
  salida['js/idiomas.js'] = sustituir(idi, "'pnlq-visor-ajustes'", "'pnlqg-visor-ajustes'", 1, 'idiomas.js');
  ['js/nucleo.js', 'js/importar.js'].concat(fs.readdirSync(path.join(raiz, 'js/i18n')).filter(function (f) { return /\.js$/.test(f); })
    .map(function (f) { return 'js/i18n/' + f; })).forEach(function (r) {
    var t = leer(r);
    if (/pnlq-/.test(t)) throw new Error(r + ': tiene una clave «pnlq-» que habría que separar');
    salida[r] = t;
  });

  var m = JSON.parse(leer('manifest.webmanifest'));
  m.name = m.name + ' · diseño Grok'; m.short_name = 'Senderos Grok';
  m.background_color = '#24501c'; m.theme_color = '#24501c';
  m.icons.forEach(function (i) { i.src = '../' + i.src; });
  salida['manifest.webmanifest'] = JSON.stringify(m, null, 2) + '\n';

  var sw = leer('sw.js');
  sw = sustituir(sw, "var VERSION = '" + version + "';", "var VERSION = '" + vNueva + "';", 1, 'sw.js');
  sw = sustituir(sw, "/* Service worker del visor de senderos",
    "/* Propuesta de arte diseno-grok/, armada por tools/construir_diseno_grok.js: no editar a mano.\n   Cachés propias «pnlqg-…». No borra las del visor principal («pnlq-…») ni las de diseno/ («pnlqd-…»).\n   Service worker del visor de senderos", 1, 'sw.js');
  sw = sustituir(sw, "var CACHE_APP = 'pnlq-app-' + VERSION;", "var CACHE_APP = 'pnlqg-app-' + VERSION;", 1, 'sw.js');
  sw = sustituir(sw, "var CACHE_TESELAS = 'pnlq-teselas-v1';", "var CACHE_TESELAS = 'pnlqg-teselas-v1';", 1, 'sw.js');
  sw = sustituir(sw, "  'css/estilos.css',\n", "  'css/estilos.css',\n  'arte/escena.svg',\n  'arte/baculo.svg',\n  'arte/helecho.svg',\n", 1, 'sw.js');
  sw = sustituir(sw, "  'vendor/", "  '../vendor/", 14, 'sw.js');
  sw = sustituir(sw, "  'data/", "  '../data/", 34, 'sw.js');
  sw = sustituir(sw, "  'icons/", "  '../icons/", 8, 'sw.js');
  sw = sustituir(sw, "    var previas = ks.filter(function (k) { return k.indexOf('pnlq-app-') === 0 && k !== CACHE_APP; });",
    "    var previas = ks.filter(function (k) { return (k.indexOf('pnlqg-app-') === 0 || k.indexOf('pnlq-app-') === 0) && k !== CACHE_APP; });", 1, 'sw.js');
  sw = sustituir(sw, "        return c.match(CLAVE_HUELLAS).then(function (r) {",
    "        return c.match(k.indexOf('pnlq-app-') === 0 ? '../' + CLAVE_HUELLAS : CLAVE_HUELLAS).then(function (r) {", 1, 'sw.js');
  sw = sustituir(sw, "          return r ? r.json().then(function (h) { return { cache: c, huellas: h }; }) : null;",
    "          return r ? r.json().then(function (h) { return { cache: c, huellas: k.indexOf('pnlq-app-') === 0 ? deLaPrincipal(h) : h }; }) : null;", 1, 'sw.js');
  sw = sustituir(sw, "/** Busca, en las versiones guardadas completas,",
    "/** Huellas del visor principal con las claves como las escribe esta copia: 'data/x' → '../data/x' */\n" +
    "function deLaPrincipal(h) {\n  var o = {};\n  Object.keys(h).forEach(function (k) { if (/^(data|vendor|icons)\\//.test(k)) o['../' + k] = h[k]; });\n  return o;\n}\n\n" +
    "/** Busca, en las versiones guardadas completas,", 1, 'sw.js');
  sw = sustituir(sw, "      return k.indexOf('pnlq-app-') === 0 && k !== CACHE_APP;", "      return k.indexOf('pnlqg-app-') === 0 && k !== CACHE_APP;", 1, 'sw.js');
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
  fs.writeFileSync(rutaSW, huellas.escribir(fs.readFileSync(rutaSW, 'utf8'), carpeta));
}

module.exports = { construir: construir, escribirEn: escribirEn };

if (require.main === module) {
  var salida = construir();
  if (process.argv.indexOf('--revisar') !== -1) {
    var os = require('os');
    var tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'diseno-grok-'));
    var tmpDis = path.join(tmp, 'diseno-grok');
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
      console.error('diseno-grok/ desactualizada: ' + mal.concat(sobran.map(function (s) { return s + ' (sobra)'; })).join(', ') + '\nEjecutá: node tools/construir_diseno_grok.js');
      process.exit(1);
    }
    console.log('diseno-grok/ al día (' + Object.keys(salida).length + ' archivos).');
  } else {
    fs.rmSync(dest, { recursive: true, force: true });
    escribirEn(dest, salida);
    console.log('diseno-grok/: ' + Object.keys(salida).length + ' archivos escritos.');
  }
}
