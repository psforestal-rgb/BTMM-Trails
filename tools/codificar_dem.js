#!/usr/bin/env node
// Escribe data/<parque>/dem-r.bin (formato reversible «DEMR» v1, ver decodificarDEM en js/nucleo.js) a partir de
// data/<parque>/dem.bin, y comprueba que se reconstruye byte a byte. dem.bin no se toca: lo siguen leyendo las copias
// de prueba diseno/ y diseno-grok/.
// Uso: node tools/codificar_dem.js            escribe los dos archivos
//      node tools/codificar_dem.js --revisar  falla si alguno no coincide con lo que se escribiría
'use strict';
var fs = require('fs'), path = require('path');
var N = require('../js/nucleo.js');
var raiz = path.join(__dirname, '..');

function codificar(v, nc, nf) {
  var cab = Buffer.alloc(13);
  cab.write('DEMR', 0, 'ascii'); cab[4] = 1; cab.writeUInt32LE(nc, 5); cab.writeUInt32LE(nf, 9);
  var bytes = [];
  for (var i = 0, c = 0; i < nc * nf; i++) {
    var pr = i < nc ? (c ? v[i - 1] : 0) : (c ? v[i - 1] + v[i - nc] - v[i - nc - 1] : v[i - nc]);
    var r = v[i] - pr, x = r >= 0 ? 2 * r : -2 * r - 1;
    while (x >= 128) { bytes.push((x % 128) | 128); x = Math.floor(x / 128); }
    bytes.push(x);
    if (++c === nc) c = 0;
  }
  return Buffer.concat([cab, Buffer.from(bytes)]);
}
module.exports = { codificar: codificar };
if (require.main !== module) return;

var revisar = process.argv.indexOf('--revisar') !== -1, mal = 0;
['quetzales', 'tapanti'].forEach(function (p) {
  var dir = path.join(raiz, 'data', p), meta = JSON.parse(fs.readFileSync(path.join(dir, 'dem.json'), 'utf8'));
  var crudo = fs.readFileSync(path.join(dir, 'dem.bin'));
  var v = new Uint16Array(crudo.buffer.slice(crudo.byteOffset, crudo.byteOffset + crudo.length));
  if (v.length !== meta.columnas * meta.filas) throw new Error(p + ': dem.bin no coincide con dem.json');
  var b = codificar(v, meta.columnas, meta.filas);
  var vuelta = N.decodificarDEM(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
  if (vuelta.columnas !== meta.columnas || vuelta.filas !== meta.filas || !Buffer.from(vuelta.datos.buffer).equals(crudo))
    throw new Error(p + ': la reconstrucción no es exacta');
  var destino = path.join(dir, 'dem-r.bin');
  if (revisar) {
    var actual = fs.existsSync(destino) ? fs.readFileSync(destino) : null;
    if (!actual || !actual.equals(b)) { console.log(p + ': dem-r.bin no está al día (node tools/codificar_dem.js)'); mal++; }
    else console.log(p + ': dem-r.bin al día, ' + b.length + ' bytes (dem.bin ' + crudo.length + '), reconstrucción exacta');
  } else {
    fs.writeFileSync(destino, b);
    console.log(p + ': dem-r.bin ' + b.length + ' bytes (dem.bin ' + crudo.length + '), reconstrucción exacta de ' + v.length + ' valores');
  }
});
if (mal) process.exit(1);
