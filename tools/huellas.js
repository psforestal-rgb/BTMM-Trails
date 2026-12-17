#!/usr/bin/env node
// Calcula la huella (SHA-256, 16 caracteres) de cada archivo precargado y la escribe en sw.js.
// Uso: node tools/huellas.js            (actualiza sw.js)
//      node tools/huellas.js --revisar  (solo comprueba; sale con error si alguna huella no coincide)
'use strict';
var fs = require('fs'), path = require('path'), crypto = require('crypto');
var raiz = path.join(__dirname, '..');
var rutaSW = path.join(raiz, 'sw.js');

function archivos(sw) {
  return /var ARCHIVOS = \[([\s\S]*?)\];/.exec(sw)[1].match(/'[^']+'/g).map(function (a) { return a.slice(1, -1); });
}
function huella(rel, r) {
  var p = path.join(r || raiz, rel === './' ? 'index.html' : rel);
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 16);
}
function calcular(sw, r) {
  var h = {};
  archivos(sw).forEach(function (a) { h[a] = huella(a, r); });
  return h;
}
function bloque(h) {
  return '// HUELLAS-INICIO\nvar HUELLAS = {\n' + Object.keys(h).map(function (k) {
    return "  '" + k + "': '" + h[k] + "'";
  }).join(',\n') + '\n};\n// HUELLAS-FIN';
}
var RE = /\/\/ HUELLAS-INICIO[\s\S]*?\/\/ HUELLAS-FIN/;
function leerGuardadas(sw) {
  var m = /var HUELLAS = (\{[\s\S]*?\});/.exec(sw);
  return Function('return ' + m[1])();
}

/** Devuelve el texto de sw.js con las huellas calculadas sobre la carpeta `r` (por defecto, la del repositorio). */
function escribir(sw, r) { return sw.replace(RE, bloque(calcular(sw, r))); }

module.exports = { calcular: calcular, leerGuardadas: leerGuardadas, archivos: archivos, escribir: escribir };

if (require.main === module) {
  var sw = fs.readFileSync(rutaSW, 'utf8');
  var h = calcular(sw);
  if (process.argv.indexOf('--revisar') !== -1) {
    var g = leerGuardadas(sw), mal = Object.keys(h).filter(function (k) { return g[k] !== h[k]; });
    if (mal.length) { console.error('Huellas desactualizadas: ' + mal.join(', ') + '\nEjecutá: node tools/huellas.js'); process.exit(1); }
    console.log('Huellas al día (' + Object.keys(h).length + ' archivos).');
  } else {
    fs.writeFileSync(rutaSW, escribir(sw));
    console.log('sw.js: ' + Object.keys(h).length + ' huellas escritas.');
  }
}
