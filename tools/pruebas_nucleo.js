// Pruebas del núcleo de cálculo: node tools/pruebas_nucleo.js
'use strict';
var fs = require('fs');
var path = require('path');
var assert = require('assert');
var N = require('../js/nucleo.js');

var raiz = path.join(__dirname, '..');
var fallos = 0, total = 0;
function prueba(nombre, fn) {
  total++;
  try { fn(); console.log('ok   ' + nombre); }
  catch (e) { fallos++; console.log('FALLA ' + nombre + '\n      ' + (e && e.stack || e)); }
}
function cerca(a, b, tol, msg) {
  assert.ok(Math.abs(a - b) <= tol, (msg || '') + ' esperado ' + b + ' ± ' + tol + ', obtenido ' + a);
}

// DEM sintético: plano inclinado 10 % hacia el norte (z = 3000 + 0,1·y)
function demPlano() {
  var meta = { columnas: 201, filas: 201, lon0: -83.83, lat0: 9.62, dlon: 1 / 3600, dlat: 1 / 3600, escala_m: 0.1 };
  var m = N.marcoLocal(-83.83, 9.62);
  var datos = new Uint16Array(201 * 201);
  for (var f = 0; f < 201; f++) for (var c = 0; c < 201; c++) {
    var lat = 9.62 - f / 3600;
    var y = (lat - 9.62) * m.ky; // ≤ 0
    datos[f * 201 + c] = Math.round((3000 + 0.1 * y) * 10);
  }
  return N.crearDEM(datos, meta);
}

prueba('Tobler: 5 km/h en llano y máximo 6 km/h a −5 %', function () {
  cerca(N.velocidadTobler(0) * 3.6, 6 * Math.exp(-0.175), 1e-9);
  cerca(N.velocidadTobler(-0.05) * 3.6, 6, 1e-9);
  cerca(N.velocidadTobler(0) * 3.6, 5.036, 0.001);
});

prueba('distancia: 1′ de latitud ≈ 1843,4 m (arco meridiano) a 9,6° N', function () {
  cerca(N.distancia([-83.8, 9.6], [-83.8, 9.6 + 1 / 60]), 1843.4, 0.2);
});

prueba('desnivel: sube − baja = cambio neto, y el ruido < umbral no suma', function () {
  var z = [100, 101, 100, 101, 100, 101, 100, 110, 105, 120];
  var r = N.desnivel(z, 0, z.length - 1, 2);
  cerca(r.sube - r.baja, 20, 1e-9);
  var ruido = [100, 101, 100, 101, 100, 101, 100];
  var q = N.desnivel(ruido, 0, ruido.length - 1, 2);
  assert.strictEqual(q.sube + q.baja, 0);
});

prueba('sendero recto de 1 km al norte en plano del 10 %: longitud, desnivel y tiempos', function () {
  var dem = demPlano();
  var m = N.marcoLocal(-83.80, 9.58);
  var a = [-83.80, 9.58], b = [-83.80, 9.58 + 1000 / m.ky];
  // el DEM sintético cubre lat 9.5644..9.62, lon -83.83..-83.774
  var s = N.prepararSendero([a, b], dem);
  cerca(s.longitud, 1000, 0.05);
  assert.ok(s.conPerfil);
  cerca(s.estad.zFin - s.estad.zInicio, 100, 0.6, 'desnivel neto');
  cerca(s.estad.sube, 100, 0.6);
  cerca(s.estad.baja, 0, 0.6);
  // Tobler: S = 0,1 → v = 6·e^(−0,525) km/h
  var v = 6 * Math.exp(-3.5 * 0.15) / 3.6;
  cerca(s.estad.tiempoIda, 1000 / v, 1000 / v * 0.01, 'tiempo de subida');
  var vb = 6 * Math.exp(-3.5 * 0.05) / 3.6; // bajada S=−0,1 → |−0,05|
  cerca(s.estad.tiempoVuelta, 1000 / vb, 1000 / vb * 0.01, 'tiempo de bajada');
});

prueba('haciaExtremos a mitad del tramo: distancias, desnivel y tiempos simétricos', function () {
  var dem = demPlano();
  var m = N.marcoLocal(-83.80, 9.58);
  var s = N.prepararSendero([[-83.80, 9.58], [-83.80, 9.58 + 1000 / m.ky]], dem);
  var r = N.haciaExtremos(s, 503, 1);
  cerca(r.inicio.distancia, 503, 1e-9);
  cerca(r.fin.distancia, s.longitud - 503, 1e-9);
  cerca(r.fin.sube, (s.longitud - 503) * 0.1, 0.8);
  cerca(r.fin.baja, 0, 0.5);
  cerca(r.inicio.baja, 503 * 0.1, 0.8);
  cerca(r.inicio.sube, 0, 0.5);
  var v = 6 * Math.exp(-3.5 * 0.15) / 3.6, vb = 6 * Math.exp(-3.5 * 0.05) / 3.6;
  cerca(r.fin.tiempo, (s.longitud - 503) / v, 8);
  cerca(r.inicio.tiempo, 503 / vb, 8);
  var lento = N.haciaExtremos(s, 503, 0.5);
  cerca(lento.fin.tiempo, r.fin.tiempo * 2, 1e-6);
  var ext = N.haciaExtremos(s, 0, 1);
  cerca(ext.inicio.tiempo, 0, 1e-9); cerca(ext.inicio.sube, 0, 1e-9);
  var ext2 = N.haciaExtremos(s, s.longitud, 1);
  cerca(ext2.fin.tiempo, 0, 1e-9); cerca(ext2.fin.distancia, 0, 1e-9);
});

prueba('proyectar: punto a 20 m al este de un sendero norte-sur', function () {
  var m = N.marcoLocal(-83.80, 9.58);
  var s = N.prepararSendero([[-83.80, 9.58], [-83.80, 9.58 + 1000 / m.ky]], null);
  var p = N.proyectar(s, -83.80 + 20 / m.kx, 9.58 + 300 / m.ky);
  cerca(p.dist, 20, 0.05); cerca(p.s, 300, 0.05);
  var antes = N.proyectar(s, -83.80, 9.58 - 50 / m.ky);
  cerca(antes.s, 0, 1e-9); cerca(antes.dist, 50, 0.05);
  assert.strictEqual(s.conPerfil, false);
});

prueba('unirPartes y lineasGeoJSON', function () {
  var g = { type: 'FeatureCollection', features: [
    { type: 'Feature', properties: { name: 'A' }, geometry: { type: 'MultiLineString', coordinates: [
      [[-83.8, 9.6], [-83.801, 9.601]], [[-83.801, 9.601], [-83.802, 9.602]], [[-83.9, 9.7], [-83.901, 9.701]]] } },
    { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } },
    { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } }] };
  var l = N.lineasGeoJSON(g);
  assert.strictEqual(l.length, 3);
  assert.strictEqual(l[0].nombre, 'A (1)');
  assert.strictEqual(l[0].coords.length, 3);
  assert.strictEqual(l[2].nombre, 'Trazado 2');
});

prueba('elevaciones propias del archivo (GPX con ele)', function () {
  var m = N.marcoLocal(-83.80, 9.58);
  var s = N.prepararSendero([[-83.80, 9.58, 2900], [-83.80, 9.58 + 500 / m.ky, 2950]], null, { elevacionesPropias: true });
  assert.ok(s.conPerfil);
  cerca(s.estad.sube, 50, 0.01);
});

prueba('corrección del perfil por nodos: lineal entre nodos, constante fuera, sin efecto con elevaciones propias', function () {
  var nodos = [[10, 4], [30, -2], [50, 0]];
  cerca(N.interpolarNodos(nodos, 0), 4, 1e-12);
  cerca(N.interpolarNodos(nodos, 20), 1, 1e-12);
  cerca(N.interpolarNodos(nodos, 40), -1, 1e-12);
  cerca(N.interpolarNodos(nodos, 500), 0, 1e-12);
  var m = N.marcoLocal(-83.80, 9.58);
  var c = [[-83.80, 9.58], [-83.80, 9.58 + 100 / m.ky]];
  var dem = demPlano(), sin = N.prepararSendero(c, dem), con = N.prepararSendero(c, dem, { correccionZ: nodos });
  sin.perfil.d.forEach(function (d, i) { cerca(con.perfil.z[i] - sin.perfil.z[i], N.interpolarNodos(nodos, d), 1e-9, 'z en ' + d); });
  var c3 = [[-83.80, 9.58, 2900], [-83.80, 9.58 + 500 / m.ky, 2950]];
  var p = N.prepararSendero(c3, null, { elevacionesPropias: true, correccionZ: nodos });
  cerca(p.estad.sube, 50, 0.01);
});

prueba('CRTM05: coincide con PROJ (tmerc, k0 0,9999, lon0 −84, FE 500 000) a 1 mm y ida y vuelta exacta', function () {
  // Vectores de pyproj 3.8 / PROJ 9.8 con la proyección pura sobre WGS84. La
  // transformación EPSG:4326→5367 de PROJ añade el cambio de datum CR05↔WGS84,
  // que en estos puntos es de 4 a 20 cm; el visor lo desprecia.
  var ref = [[-83.8177, 9.6139, 520008.4307980518, 1063048.6643333563], [-85.85, 10.6, 297537.54561571125, 1172704.9081953121],
    [-82.6, 8.1, 654302.1698209723, 895887.4067619976], [-84.0, 9.9, 500000.0, 1094684.6103662443],
    [-83.0, 11.0, 609281.8075765718, 1216526.354528434]];
  ref.forEach(function (r) {
    var en = N.CRTM05.adelante(r[0], r[1]);
    cerca(en[0], r[2], 0.001, 'E'); cerca(en[1], r[3], 0.001, 'N');
    var ll = N.CRTM05.inversa(en[0], en[1]);
    cerca(ll[0], r[0], 1e-9, 'lon'); cerca(ll[1], r[1], 1e-9, 'lat');
  });
});

prueba('formatos', function () {
  assert.strictEqual(N.fmtDist(999.4), '999 m');
  assert.strictEqual(N.fmtDist(1503.1), '1,50 km');
  assert.strictEqual(N.fmtTiempo(25), '< 1 min');
  assert.strictEqual(N.fmtTiempo(3725), '1 h 02 min');
});

// Datos reales del visor
prueba('filtroPosicion: quieto con ruido ±15 m, el temblor baja; descarta lectura de red ±500 m; sigue al caminar', function () {
  var F = N.filtroPosicion();
  var m = N.marcoLocal(-83.8, 9.6);
  var semilla = 7; function azar() { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 - 0.5; }
  // 60 lecturas quieto (1 por s) con error uniforme ±15 m
  var errCrudo = 0, errFilt = 0, r;
  for (var i = 0; i < 60; i++) {
    var ex = azar() * 30, ey = azar() * 30;
    var ll = m.aLonLat(ex, ey);
    r = F.actualizar(ll[0], ll[1], 15, i * 1000);
    var xy = m.aXY(r.lon, r.lat);
    if (i >= 10) { errCrudo += Math.hypot(ex, ey); errFilt += Math.hypot(xy[0], xy[1]); }
  }
  assert.ok(errFilt < errCrudo * 0.6, 'el filtro no reduce el temblor: ' + errFilt.toFixed(0) + ' vs ' + errCrudo.toFixed(0));
  // lectura por red, 400 m al este con ±500 m: se descarta
  var lejos = m.aLonLat(400, 0);
  r = F.actualizar(lejos[0], lejos[1], 500, 61000);
  assert.ok(r.descartada, 'no descartó la lectura de ±500 m');
  assert.ok(Math.hypot.apply(null, m.aXY(r.lon, r.lat)) < 15, 'la lectura descartada movió el punto');
  // caminar al norte a 1,2 m/s con lecturas de ±8 m: el retraso queda acotado
  for (var k = 1; k <= 60; k++) {
    var p = m.aLonLat(0, k * 1.2);
    r = F.actualizar(p[0], p[1], 8, 61000 + k * 1000, 1.2);
  }
  var fin = m.aXY(r.lon, r.lat);
  assert.ok(Math.abs(fin[1] - 72) < 5, 'retraso excesivo al caminar: ' + fin[1].toFixed(1) + ' m en vez de 72');
  // a 6 m/s informados por el GPS el retraso sigue acotado
  var G = N.filtroPosicion(), q;
  for (var j = 0; j <= 60; j++) { var pj = m.aLonLat(j * 6, 0); q = G.actualizar(pj[0], pj[1], 8, j * 1000, 6); assert.ok(!q.retenida, 'retuvo al ir a 6 m/s'); }
  assert.ok(Math.abs(m.aXY(q.lon, q.lat)[0] - 360) < 5, 'retraso a 6 m/s: ' + m.aXY(q.lon, q.lat)[0].toFixed(1));
  // tras un salto real de 300 m: la primera lectura se retiene y la segunda, cercana, lo confirma
  var salto = m.aLonLat(300, 300);
  r = F.actualizar(salto[0], salto[1], 6, 130000);
  assert.ok(r.retenida && !r.descartada, 'el salto no quedó retenido');
  assert.ok(Math.abs(m.aXY(r.lon, r.lat)[1] - 72) < 5, 'el salto sin confirmar movió el punto');
  var salto2 = m.aLonLat(301, 302);
  r = F.actualizar(salto2[0], salto2[1], 6, 131000);
  assert.ok(r.confirmada && !r.retenida, 'la segunda lectura no confirmó el salto');
  cerca(m.aXY(r.lon, r.lat)[0], 300.5, 1, 'posición tras confirmar el salto');
  cerca(m.aXY(r.lon, r.lat)[1], 301, 1.5, 'posición tras confirmar el salto');
});

prueba('filtroPosicion: un salto aislado se olvida, el seguimiento normal no se retiene y tres lecturas lejanas se aceptan', function () {
  var m = N.marcoLocal(-83.8, 9.6), F = N.filtroPosicion(), r, t = 0;
  function leer(x, y, prec, v) { var ll = m.aLonLat(x, y); r = F.actualizar(ll[0], ll[1], prec, t, v); t += 1000; return r; }
  // Caminata normal a 1,3 m/s con ±10 m de precisión y error alterno de ±8 m: nunca se retiene
  var semilla = 3; function azar() { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 - 0.5; }
  for (var i = 0; i < 120; i++) {
    leer(i * 1.3 + azar() * 16, azar() * 16, 10, 1.3);
    assert.ok(!r.retenida && !r.confirmada, 'lectura normal retenida en ' + i);
  }
  var antes = m.aXY(r.lon, r.lat);
  // Lectura aislada 120 m al lado (rebote de la señal): no mueve el punto…
  leer(antes[0], antes[1] + 120, 8, 1.3);
  assert.ok(r.retenida);
  cerca(m.aXY(r.lon, r.lat)[1], antes[1], 0.01, 'el salto aislado movió el punto');
  // …y la siguiente, de vuelta en el sendero, se usa como siempre
  leer(antes[0] + 1.3, antes[1], 10, 1.3);
  assert.ok(!r.retenida && !r.confirmada);
  assert.ok(Math.abs(m.aXY(r.lon, r.lat)[1] - antes[1]) < 5, 'el salto olvidado dejó huella');
  // Dos saltos que no coinciden entre sí se retienen; la tercera lectura lejana se acepta
  var base = m.aXY(r.lon, r.lat);
  leer(base[0] + 200, base[1], 8); assert.ok(r.retenida);
  leer(base[0] - 200, base[1], 8); assert.ok(r.retenida);
  leer(base[0], base[1] + 200, 8); assert.ok(r.confirmada && !r.retenida);
  cerca(m.aXY(r.lon, r.lat)[1], base[1] + 200, 0.5);
  // Un salto que se confirma pasados 20 s no cuenta como confirmado: se vuelve a retener
  var F2 = N.filtroPosicion(), q;
  var a = m.aLonLat(0, 0); F2.actualizar(a[0], a[1], 5, 0);
  for (var k = 1; k <= 30; k++) F2.actualizar(a[0], a[1], 5, k * 1000);
  var b = m.aLonLat(300, 0);
  q = F2.actualizar(b[0], b[1], 5, 31000); assert.ok(q.retenida);
  q = F2.actualizar(b[0], b[1], 5, 55000); assert.ok(q.retenida, 'confirmó con 24 s de diferencia');
  q = F2.actualizar(b[0], b[1], 5, 56000); assert.ok(q.confirmada);
});

prueba('sentidoMarcha: media vuelta se nota tras el umbral de regreso, sin esperar la ventana', function () {
  var h = [];
  for (var k = 0; k <= 30; k++) h.push({ t: k * 1000, s: 100 + k * 1.2 });          // 36 m hacia el final
  assert.strictEqual(N.sentidoMarcha(h, 30000, 30, 15), 'fin');
  for (var j = 1; j <= 12; j++) h.push({ t: (30 + j) * 1000, s: 136 - j * 1.2 });  // 14,4 m de regreso
  assert.notStrictEqual(N.sentidoMarcha(h, 42000, 30, 15), 'inicio');               // sin decidir aún (la app conserva 'fin')
  h.push({ t: 43000, s: 136 - 13 * 1.2 });                                          // 15,6 m de regreso
  assert.strictEqual(N.sentidoMarcha(h, 43000, 30, 15), 'inicio');
  // Ruido de ±4 m alrededor de un punto no da sentido
  var q = [];
  for (var r = 0; r <= 30; r++) q.push({ t: r * 1000, s: 200 + (r % 2 ? 4 : -4) });
  assert.strictEqual(N.sentidoMarcha(q, 30000, 30, 15), null);
  // Una sola lectura en la ventana no da sentido
  assert.strictEqual(N.sentidoMarcha([{ t: 0, s: 0 }, { t: 40000, s: 50 }], 40000, 30, 15), null);
});

prueba('sentidoMarcha: avance, retroceso y quieto', function () {
  var h = [];
  for (var i = 0; i <= 30; i++) h.push({ t: i * 1000, s: 100 + i * 1.1 });
  assert.strictEqual(N.sentidoMarcha(h, 30000, 30, 15), 'fin');
  var h2 = h.map(function (o) { return { t: o.t, s: 500 - (o.s - 100) }; });
  assert.strictEqual(N.sentidoMarcha(h2, 30000, 30, 15), 'inicio');
  var h3 = h.map(function (o, j) { return { t: o.t, s: 200 + (j % 2) * 4 }; });
  assert.strictEqual(N.sentidoMarcha(h3, 30000, 30, 15), null);
});

function tramoRitmo() {
  return N.prepararSendero([[-83.80, 9.58], [-83.80, 9.59]], demPlano());
}
function lectura(t, s, precision, v) { return { t: t * 1000, s: s, precision: precision || 6, velocidad: v }; }

prueba('ritmo automático: espera tiempo y distancia suficientes, también sin coords.speed', function () {
  var d = tramoRitmo(), r = N.crearRitmo();
  for (var i = 0; i < 30; i++) r.agregar(d, lectura(i, 100 + i * 0.6));
  assert.strictEqual(r.valor().kmh, null);
  assert.strictEqual(r.valor().factor, 1);
  r.agregar(d, lectura(30, 118));
  cerca(r.valor().kmh, 2.16, 1e-6);
  assert.ok(N.haciaExtremos(d, 118, r.valor().factor).fin.tiempo > N.haciaExtremos(d, 118, 1).fin.tiempo);
  r.reiniciar();
  for (i = 0; i <= 14; i++) r.agregar(d, lectura(i, i * 2));
  assert.strictEqual(r.valor().kmh, null);
});

prueba('ritmo automático: considera la pendiente y el sentido del tramo ya caminado', function () {
  var d = tramoRitmo(), ida = N.crearRitmo(), vuelta = N.crearRitmo();
  for (var i = 0; i <= 90; i++) {
    ida.agregar(d, lectura(i, 300 + i));
    vuelta.agregar(d, lectura(i, 390 - i));
  }
  cerca(ida.valor().kmh, 3.6, 1e-8);
  cerca(ida.valor().kmh, vuelta.valor().kmh, 1e-8);
  assert.ok(ida.valor().factor > vuelta.valor().factor);
  cerca(ida.valor().factor, (90 / N.velocidadTobler(0.1) + 12) / 102, 0.015);
});

prueba('ritmo automático: pausa, temblor, mala precisión, salto y hueco no añaden tramos', function () {
  var d = tramoRitmo(), r = N.crearRitmo();
  for (var i = 0; i <= 36; i++) r.agregar(d, lectura(i, 100 + i));
  var previo = r.valor();
  for (i = 37; i <= 90; i++) r.agregar(d, lectura(i, 136 + i % 6, 8, 0));
  for (i = 91; i <= 120; i++) r.agregar(d, lectura(i, 136 + i % 2));
  r.agregar(d, lectura(121, 180, 50));
  r.agregar(d, lectura(122, 320));
  r.agregar(d, lectura(123, 680));
  r.agregar(d, lectura(160, 710));
  r.agregar(d, lectura(160, 740));
  assert.deepStrictEqual(previo, r.valor());
  r.reiniciar();
  assert.strictEqual(r.valor().kmh, null);
});

prueba('ritmo automático: se adapta a una marcha posterior y acota la memoria a ocho tramos', function () {
  var d = tramoRitmo(), r = N.crearRitmo();
  for (var i = 0; i <= 144; i++) r.agregar(d, lectura(i, 100 + i));
  cerca(r.valor().kmh, 3.6, 1e-5);
  for (i = 1; i <= 288; i++) r.agregar(d, lectura(144 + i, 244 + i * 0.5));
  cerca(r.valor().kmh, 1.8, 1e-5);
  assert.strictEqual(r.valor().metros, 144);
});

prueba('sin conexión: misma versión y lista de archivos en el visor y la precarga', function () {
  var app = fs.readFileSync(path.join(raiz, 'js/app.js'), 'utf8');
  var sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
  function version(s) { return /var VERSION = '([^']+)'/.exec(s)[1]; }
  function archivos(s) { return /var (?:CLAVES_OFFLINE|ARCHIVOS) = \[([\s\S]*?)\];/.exec(s)[1].match(/'[^']+'/g); }
  assert.strictEqual(version(app), version(sw));
  assert.deepStrictEqual(archivos(app), archivos(sw));
  archivos(sw).forEach(function (a) { assert.ok(fs.existsSync(path.join(raiz, a.slice(1, -1))), a); });
  // Cada archivo precargado tiene su huella al día (si no, la actualización liviana fallaría al instalar)
  var H = require('./huellas.js'), calc = H.calcular(sw), guard = H.leerGuardadas(sw);
  assert.deepStrictEqual(Object.keys(guard), Object.keys(calc), 'faltan o sobran huellas en sw.js');
  Object.keys(calc).forEach(function (k) {
    assert.strictEqual(guard[k], calc[k], 'huella desactualizada de ' + k + ': ejecutá node tools/huellas.js');
  });
});

prueba('vigiaSendero: avisa tras 10 s a más de 25 m, solo después de haber estado en el sendero', function () {
  var v = N.vigiaSendero();
  // Sin haber estado sobre el sendero (p. ej. en el parqueo) no avisa
  for (var t = 0; t <= 30000; t += 1000) assert.strictEqual(v.actualizar(t, 60, true, false).mostrar, false);
  // Llega al sendero: se arma
  assert.strictEqual(v.actualizar(31000, 5, true, false).armado, true);
  // Se aleja a 30 m: espera 10 s antes de avisar
  assert.strictEqual(v.actualizar(32000, 30, true, false).mostrar, false);
  assert.strictEqual(v.actualizar(41000, 31, true, false).mostrar, false);
  assert.strictEqual(v.actualizar(42000, 32, true, false).mostrar, true);
  // Lecturas imprecisas no cambian la situación
  assert.strictEqual(v.actualizar(43000, 5, false, false).mostrar, true);
  // Entre 20 y 25 m sigue el aviso (histéresis)
  assert.strictEqual(v.actualizar(44000, 23, true, false).mostrar, true);
  // Vuelve a 20 m o menos: se quita solo
  assert.strictEqual(v.actualizar(45000, 18, true, false).mostrar, false);
});

prueba('vigiaSendero: en la zona de acceso (armable false) estar sobre el sendero no arma, pero no desarma lo armado', function () {
  var v = N.vigiaSendero(), t = 0;
  // Sobre el sendero solo en los primeros metros: no se arma; alejarse 40 m durante 15 s no avisa
  v.actualizar(t, 5, true, false, false);
  for (var i = 0; i < 16; i++) { t += 1000; v.actualizar(t, 40, true, false, true); }
  assert.strictEqual(v.estado().armado, false); assert.strictEqual(v.estado().mostrar, false);
  // Ya armado más adelante, volver a la zona de acceso sobre el sendero lo deja armado
  v.actualizar(t += 1000, 5, true, false, true); assert.strictEqual(v.estado().armado, true);
  v.actualizar(t += 1000, 5, true, false, false); assert.strictEqual(v.estado().armado, true);
});

prueba('vigiaSendero: cerrar oculta hasta volver; salida por un extremo y alejamientos breves no avisan', function () {
  var v = N.vigiaSendero();
  v.actualizar(0, 3, true, false);
  for (var t = 1000; t <= 12000; t += 1000) v.actualizar(t, 40, true, false);
  assert.strictEqual(v.estado().mostrar, true);
  assert.strictEqual(v.cerrar().mostrar, false);
  assert.strictEqual(v.actualizar(30000, 80, true, false).mostrar, false, 'cerrado no reaparece');
  v.actualizar(31000, 10, true, false);
  for (t = 32000; t <= 43000; t += 1000) v.actualizar(t, 40, true, false);
  assert.strictEqual(v.estado().mostrar, true, 'reaparece al salir de nuevo');
  // Pico de 9 s fuera y regreso: no avisa
  var w = N.vigiaSendero();
  w.actualizar(0, 2, true, false);
  for (t = 1000; t <= 9000; t += 1000) assert.strictEqual(w.actualizar(t, 35, true, false).mostrar, false);
  w.actualizar(10000, 22, true, false);
  assert.strictEqual(w.actualizar(11000, 35, true, false).mostrar, false, 'el conteo empieza de nuevo');
  // Más allá del final del trazado (acceso): se desarma y no avisa
  var x = N.vigiaSendero();
  x.actualizar(0, 2, true, false);
  for (t = 1000; t <= 20000; t += 1000) assert.strictEqual(x.actualizar(t, 50, true, true).mostrar, false);
  assert.strictEqual(x.estado().armado, false);
});

prueba('proyectar en tramos largos: el punto pegado queda sobre el segmento, no en un vértice', function () {
  // Segmento de 139 m (la separación máxima de los trazados): punto a 15 m del medio
  var m = N.marcoLocal(-83.8, 9.6);
  var a = m.aLonLat(0, 0), b = m.aLonLat(139, 0), p = m.aLonLat(70, 15);
  var s = { marco: m, xy: [[0, 0], [139, 0]], acum: [0, 139] };
  var r = N.proyectar(s, p[0], p[1]);
  cerca(r.dist, 15, 0.01); cerca(r.s, 70, 0.01);
  var q = m.aXY(r.punto[0], r.punto[1]);
  cerca(q[0], 70, 0.01); cerca(q[1], 0, 0.01);
  assert.ok(a && b);
});

// Sendero sintético con un desvío de ida y vuelta: norte 150 m, desvío al este 100 m y de regreso
// por los mismos vértices, y norte otros 150 m (500 m en total). Sobre el plano del 10 % hacia el norte.
function senderoConDesvio(conDesvio) {
  var m = N.marcoLocal(-83.80, 9.58);
  var ll = function (x, y) { return [-83.80 + x / m.kx, 9.58 + y / m.ky]; };
  var pts = [[0, 0], [0, 75], [0, 150]];
  if (conDesvio) pts = pts.concat([[25, 150], [50, 150], [75, 150], [100, 150], [75, 150], [50, 150], [25, 150], [0, 150]]);
  pts = pts.concat([[0, 225], [0, 300]]);
  return { m: m, ll: ll, s: N.prepararSendero(pts.map(function (q) { return ll(q[0], q[1]); }), demPlano()) };
}
// Punto real a lo largo del sendero con desvío para una s dada (metros locales)
function puntoEn(s) {
  if (s <= 150) return [0, s];
  if (s <= 250) return [s - 150, 150];
  if (s <= 350) return [350 - s, 150];
  return [0, s - 200];
}

prueba('proyectar con continuidad: sigue la ida y la vuelta del desvío sin saltar entre ellas', function () {
  var x = senderoConDesvio(true), s = x.s, ll = x.ll;
  cerca(s.longitud, 500, 0.1);
  var p = ll(50, 150.5);
  cerca(N.proyectar(s, p[0], p[1]).s, 200, 0.1, 'sin s previa, la ida');
  cerca(N.proyectar(s, p[0], p[1], 190).s, 200, 0.1, 'yendo');
  cerca(N.proyectar(s, p[0], p[1], 262).s, 300, 0.1, 'volviendo');
  // Caminata completa (con la punta) con ruido de GPS determinista de ±1 a ±4 m, una lectura cada 1, 2 o 4 m,
  // y la cuenta de pasadas por el desvío como en el visor: las distancias a ambos extremos se comparan con
  // las verdaderas. Lejos de la punta y del empalme, el error no pasa de la amplitud del ruido más 1 m;
  // cerca de la punta (±15 m), de 18 m: allí la ida y la vuelta son el mismo lugar y la media vuelta se
  // reconoce a 5 m de la punta o tras alejarse 8 m.
  var verdad = function (v) { return { inicio: v <= 250 ? v : v <= 350 ? 500 - v : v - 200, fin: 500 - v }; };
  [2, 4, 6, 8].forEach(function (amp) {
    for (var semilla0 = 1; semilla0 <= 15; semilla0++) [1, 2, 4].forEach(function (paso) {
      var previa = null, semilla = semilla0 * 7919, desv = [{ a: 150, punta: 250, b: 350, visitado: null }];
      var azar = function () { semilla = (semilla * 16807) % 2147483647; return semilla / 2147483647 - 0.5; };
      for (var v = 0; v <= 500; v += paso) {
        var q = puntoEn(v), g = ll(q[0] + amp * azar(), q[1] + amp * azar());
        var r = N.proyectar(s, g[0], g[1], previa), sv = N.seguirDesvios(desv, r.s, v);
        // Sin saltos: el cambio de s entre lecturas no pasa del paso más el ruido (en la punta, ida y vuelta son el mismo lugar)
        if (previa !== null) assert.ok(Math.min(Math.abs(sv - previa), Math.abs(500 - sv - previa)) <= paso + 1.5 * amp + 2,
          'salto de s de ' + previa.toFixed(1) + ' a ' + sv.toFixed(1) + ' (a ' + v + ' m, ruido ±' + amp / 2 + ', paso ' + paso + ', semilla ' + semilla0 + ')');
        var h = N.haciaExtremos(s, sv, 1, N.omitirDesvios(desv, sv)), t = verdad(v);
        var err = Math.max(Math.abs(h.inicio.distancia - t.inicio), Math.abs(h.fin.distancia - t.fin));
        var tope = Math.abs(v - 250) <= 15 ? 18 : amp + 1;
        assert.ok(err <= tope, 'ruido ±' + amp / 2 + ' m, semilla ' + semilla0 + ', paso ' + paso + ' m, a ' + v +
          ' m: error ' + err.toFixed(1) + ' m (s ' + sv.toFixed(1) + ')');
        previa = sv;
      }
      assert.ok(desv[0].visitado !== null, 'desvío marcado como visitado');
    });
  });
  // Quien sigue de largo por el sendero sin entrar al desvío pasa al tramo de después (s + 200)
  var previa = null;
  [140, 146, 150, 154, 158, 166].forEach(function (y) {
    var g = ll(0, y), r = N.proyectar(s, g[0], g[1], previa);
    if (y <= 150) cerca(r.s, y, 0.5, 'antes del empalme');
    if (y >= 158) cerca(r.s, y + 200, 0.5, 'después del empalme');
    previa = r.s;
  });
});

prueba('proyectar con continuidad: en un vértice no se queda pegado al tramo anterior', function () {
  var m = N.marcoLocal(-83.80, 9.58);
  var ll = function (x, y) { return [-83.80 + x / m.kx, 9.58 + y / m.ky]; };
  var s = N.prepararSendero([ll(0, 0), ll(0, 100), ll(100, 100)], null);
  var g = ll(3, 100), r = N.proyectar(s, g[0], g[1], 100);
  cerca(r.s, 103, 0.05); cerca(r.dist, 0, 0.05);
});

prueba('seguirDesvios: visita al llegar a la punta, al cruzarla o al dar media vuelta, y sigue por el regreso', function () {
  var nuevo = function () { return [{ a: 150, punta: 250, b: 350, visitado: null }]; };
  var d = nuevo();
  [140, 160, 200, 240].forEach(function (s, i) { assert.strictEqual(N.seguirDesvios(d, s, i), s); });
  assert.strictEqual(d[0].visitado, null, 'yendo hacia la punta sin llegar');
  assert.strictEqual(N.seguirDesvios(d, 246, 9), 254, 'a 4 m de la punta: ya sobre la vuelta');
  assert.strictEqual(d[0].visitado, 9);
  assert.strictEqual(N.seguirDesvios(d, 230, 10), 270, 'regreso por la vuelta');
  assert.strictEqual(N.seguirDesvios(d, 300, 11), 300, 'la continuidad ya lo deja en la vuelta');
  assert.strictEqual(N.seguirDesvios(d, 360, 12), 360);
  assert.strictEqual(d[0].pasada, null, 'fuera del desvío se olvida la pasada');
  d = nuevo();
  [160, 220, 230, 225].forEach(function (s, i) { N.seguirDesvios(d, s, i); });
  assert.strictEqual(d[0].visitado, null, 'retroceso de 5 m: ruido');
  assert.strictEqual(N.seguirDesvios(d, 221, 7), 279, 'media vuelta 9 m antes del punto más avanzado');
  assert.strictEqual(d[0].visitado, 7);
  // Desde el fin hacia el inicio: entra por la vuelta y regresa por la ida
  d = nuevo();
  [360, 340, 300, 270].forEach(function (s, i) { assert.strictEqual(N.seguirDesvios(d, s, i), s); });
  assert.strictEqual(d[0].visitado, null);
  assert.strictEqual(N.seguirDesvios(d, 279, 5), 221, 'media vuelta en sentido contrario');
  assert.strictEqual(d[0].visitado, 5);
});

prueba('omitirDesvios y haciaExtremos: con el desvío visitado no se cuenta otra vez hacia ningún extremo', function () {
  var s = senderoConDesvio(true).s, recto = senderoConDesvio(false).s;
  var v = [{ a: 150, punta: 250, b: 350, visitado: 1 }];
  var o = N.omitirDesvios(v, 300);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(o)), { inicio: [[200, 300]], fin: [] });
  var r = N.haciaExtremos(s, 300, 1, o);
  cerca(r.inicio.distancia, 200, 0.01); cerca(r.fin.distancia, 200, 0.01);
  r = N.haciaExtremos(s, 400, 1, N.omitirDesvios(v, 400));
  cerca(r.inicio.distancia, 200, 0.01); cerca(r.fin.distancia, 100, 0.01);
  var ref = N.haciaExtremos(recto, 200, 1);
  cerca(r.inicio.tiempo, ref.inicio.tiempo, ref.inicio.tiempo * 0.03, 'tiempo al inicio como sin desvío');
  cerca(r.inicio.baja, ref.inicio.baja, 1.5, 'baja al inicio como sin desvío');
  // Sin visitar, el desvío sigue contando en el camino al inicio
  cerca(N.haciaExtremos(s, 400, 1, N.omitirDesvios([{ a: 150, punta: 250, b: 350, visitado: null }], 400)).inicio.distancia, 400, 0.01);
  // Antes del empalme y ya visitado (segunda pasada): hacia el fin se omite el desvío entero
  o = N.omitirDesvios(v, 100);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(o)), { inicio: [], fin: [[150, 350]] });
  cerca(N.haciaExtremos(s, 100, 1, o).fin.distancia, 200, 0.01);
});

prueba('omitirDesvios con soloIda: el camino al inicio nunca pasa por el desvío; hacia el fin cuenta si falta', function () {
  var s = senderoConDesvio(true).s;
  var sinVisitar = [{ a: 150, punta: 250, b: 350, visitado: null, soloIda: true }];
  // Más allá del desvío sin haberlo hecho: al inicio, sin el desvío; al fin no hay desvío por delante
  var o = N.omitirDesvios(sinVisitar, 400);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(o)), { inicio: [[150, 350]], fin: [] });
  var r = N.haciaExtremos(s, 400, 1, o);
  cerca(r.inicio.distancia, 200, 0.01); cerca(r.fin.distancia, 100, 0.01);
  // Antes del desvío sin haberlo hecho: al fin lo cuenta (se hace a la ida); al inicio no hay desvío detrás
  o = N.omitirDesvios(sinVisitar, 100);
  assert.deepStrictEqual(JSON.parse(JSON.stringify(o)), { inicio: [], fin: [] });
  r = N.haciaExtremos(s, 100, 1, o);
  cerca(r.inicio.distancia, 100, 0.01); cerca(r.fin.distancia, 400, 0.01);
  // En la ida del desvío: al inicio se vuelve por donde se vino (sin omitir); en la vuelta, por el espejo
  assert.deepStrictEqual(JSON.parse(JSON.stringify(N.omitirDesvios(sinVisitar, 200))), { inicio: [], fin: [] });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(N.omitirDesvios(sinVisitar, 300))), { inicio: [[200, 300]], fin: [] });
  // Ya visitado: igual que cualquier desvío visitado
  var visto = [{ a: 150, punta: 250, b: 350, visitado: 1, soloIda: true }];
  assert.deepStrictEqual(JSON.parse(JSON.stringify(N.omitirDesvios(visto, 100))), { inicio: [], fin: [[150, 350]] });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(N.omitirDesvios(visto, 400))), { inicio: [[150, 350]], fin: [] });
});

prueba('recorridoCompleto: la ida lleva el desvío de ida y vuelta, el regreso no lo repite', function () {
  var s = senderoConDesvio(true).s, recto = senderoConDesvio(false).s;
  var r = N.recorridoCompleto(s, [{ a: 150, punta: 250, b: 350 }]);
  cerca(r.ida.distancia, 500, 0.1); cerca(r.regreso.distancia, 300, 0.1); cerca(r.idaYVuelta.distancia, 800, 0.1);
  cerca(r.ida.tiempo, s.estad.tiempoIda, 1e-9);
  cerca(r.regreso.tiempo, recto.estad.tiempoVuelta, recto.estad.tiempoVuelta * 0.03);
  cerca(r.idaYVuelta.tiempo, r.ida.tiempo + r.regreso.tiempo, 1e-9);
  // Mismo desnivel que el tramo recto (el desvío es llano): sube a la ida y baja al regreso
  cerca(r.idaYVuelta.sube, recto.estad.sube, 1); cerca(r.idaYVuelta.baja, recto.estad.sube, 1);
  cerca(r.regreso.baja, recto.estad.sube, 1); cerca(r.regreso.sube, 0, 1);
  var sin = N.recorridoCompleto(recto, []);
  cerca(sin.idaYVuelta.distancia, 600, 0.1);
  cerca(sin.idaYVuelta.tiempo, recto.estad.tiempoIda + recto.estad.tiempoVuelta, 1e-9);
});

// Datos de cada parque: cantidad de trazados y rango de elevación esperado del DEM sobre ellos
[['quetzales', 3, 2800, 3200], ['tapanti', 5, 1100, 1800]].forEach(function (caso) {
  var parque = caso[0];
  prueba('datos reales (' + parque + '): senderos.geojson contra su fuente CRTM05 y el DEM', function () {
    var dir = path.join(raiz, 'data', parque);
    var sen = JSON.parse(fs.readFileSync(path.join(dir, 'senderos.geojson'), 'utf8'));
    var fuente = JSON.parse(fs.readFileSync(path.join(raiz, 'fuentes', parque, 'senderos.json'), 'utf8'));
    var meta = JSON.parse(fs.readFileSync(path.join(dir, 'dem.json'), 'utf8'));
    var buf = fs.readFileSync(path.join(dir, 'dem.bin'));
    var datos = new Uint16Array(buf.buffer, buf.byteOffset, buf.length / 2);
    var dem = N.crearDEM(datos, meta);
    assert.strictEqual(sen.features.length, caso[1]);
    assert.strictEqual(fuente.senderos.length, caso[1]);
    var porId = {};
    sen.features.forEach(function (f, k) {
      var p = f.properties;
      var cz = p.correccion_z;
      var s = N.prepararSendero(f.geometry.coordinates, dem, { correccionZ: cz ? cz.nodos : null });
      porId[p.id] = f;
      if (cz) {
        // Nodos de la corrección del altímetro: dentro del sendero, en orden, de pocos metros
        // y sin cambiar el nivel medio del perfil (a 1 m o menos)
        assert.ok(cz.nodos.length >= 2, p.nombre + ' corrección sin nodos');
        cz.nodos.forEach(function (n, i) {
          assert.ok(n[0] >= 0 && n[0] <= p.longitud_m + cz.paso_m, p.nombre + ' nodo fuera del sendero');
          assert.ok(i === 0 || n[0] > cz.nodos[i - 1][0], p.nombre + ' nodos fuera de orden');
          assert.ok(Math.abs(n[1]) <= 15, p.nombre + ' corrección de ' + n[1] + ' m');
        });
        var media = s.perfil.z.reduce(function (a, z) { return a + z; }, 0) / s.perfil.z.length;
        var s0 = N.prepararSendero(f.geometry.coordinates, dem);
        var media0 = s0.perfil.z.reduce(function (a, z) { return a + z; }, 0) / s0.perfil.z.length;
        cerca(media, media0, 1, p.nombre + ' nivel medio con la corrección');
        assert.ok(fuente.senderos[k].altimetro, p.nombre + ' corrección sin lecturas en la fuente');
      }
      assert.strictEqual(p.id, fuente.senderos[k].id);
      assert.strictEqual(f.geometry.coordinates.length, fuente.senderos[k].pts.length);
      // longitud geodésica vs. planar CRTM05 (factor de escala ~0,9999 cerca del meridiano −84)
      cerca(s.longitud, p.longitud_m, p.longitud_m * 0.002, p.nombre + ' longitud');
      assert.ok(s.conPerfil, p.nombre + ' sin perfil');
      assert.ok(s.estad.zMin > caso[2] && s.estad.zMax < caso[3], p.nombre + ' elevaciones fuera de lo esperado: ' +
        Math.round(s.estad.zMin) + '–' + Math.round(s.estad.zMax));
      console.log('      ' + p.nombre + ': ' + N.fmtDist(s.longitud) + ', ' + Math.round(s.estad.zInicio) + '→' +
        Math.round(s.estad.zFin) + ' m, ↑' + Math.round(s.estad.sube) + ' ↓' + Math.round(s.estad.baja) +
        ' m, ida ' + N.fmtTiempo(s.estad.tiempoIda) + ', vuelta ' + N.fmtTiempo(s.estad.tiempoVuelta));
    });
    // Cada ramal arranca sobre la línea de su sendero (empalme a 1 m o menos)
    sen.features.filter(function (f) { return f.properties.tipo === 'ramal'; }).forEach(function (f) {
      var padre = porId[f.properties.padre];
      assert.ok(padre, f.properties.nombre + ' sin sendero padre');
      var c0 = f.geometry.coordinates[0], mk = N.marcoLocal(c0[0], c0[1]), min = Infinity;
      var P = padre.geometry.coordinates.map(function (c) { return mk.aXY(c[0], c[1]); });
      for (var i = 0; i < P.length - 1; i++) {
        var ax = P[i][0], ay = P[i][1], bx = P[i + 1][0] - ax, by = P[i + 1][1] - ay, L2 = bx * bx + by * by;
        var t = L2 ? Math.max(0, Math.min(1, -(ax * bx + ay * by) / L2)) : 0;
        min = Math.min(min, Math.hypot(ax + t * bx, ay + t * by));
      }
      assert.ok(min <= 1, f.properties.nombre + ' empieza a ' + min.toFixed(1) + ' m de ' + padre.properties.nombre);
    });
    // Desvíos de ida y vuelta: la vuelta pisa exactamente los vértices de la ida, en orden inverso
    sen.features.forEach(function (f) {
      (f.properties.hitos || []).filter(function (h) { return h.vuelta; }).forEach(function (h) {
        var c = f.geometry.coordinates, s = N.prepararSendero(c, dem);
        var cerc = function (lon, lat) {
          var mk = N.marcoLocal(lon, lat), bi = -1, bd = Infinity;
          c.forEach(function (q, i) { var xy = mk.aXY(q[0], q[1]), dd = Math.hypot(xy[0], xy[1]); if (dd < bd) { bd = dd; bi = i; } });
          assert.ok(bd < 0.05, f.properties.nombre + ': vértice a ' + bd + ' m');
          return bi;
        };
        var ip = cerc(h.lon, h.lat), ie = cerc(h.empalme[0], h.empalme[1]);
        assert.ok(ie < ip, 'el empalme va antes de la punta');
        for (var j = 1; j <= ip - ie; j++) assert.deepStrictEqual(c[ip + j], c[ip - j], f.properties.nombre + ' vértice ' + j);
        var a = N.proyectar(s, h.empalme[0], h.empalme[1]).s, punta = N.proyectar(s, h.lon, h.lat).s;
        cerca(punta, h.s_m, h.s_m * 0.002, 'punta');
        cerca(punta - a, h.ida_m, h.ida_m * 0.002 + 0.05, 'largo de la ida');
        var rc = N.recorridoCompleto(s, [{ a: a, punta: punta, b: 2 * punta - a }]);
        cerca(rc.regreso.distancia, f.properties.longitud_sin_desvio_m, f.properties.longitud_sin_desvio_m * 0.002, 'regreso sin desvío');
        console.log('      ' + f.properties.nombre + ': desvío «' + h.nombre + '» ' + N.fmtDist(punta - a) + ' de ida, a ' +
          N.fmtDist(a) + ' del inicio; ida y vuelta completa ' + N.fmtDist(rc.idaYVuelta.distancia) + ' ≈ ' + N.fmtTiempo(rc.idaYVuelta.tiempo));
      });
    });
    var lim = JSON.parse(fs.readFileSync(path.join(dir, 'limites.geojson'), 'utf8'));
    assert.strictEqual(lim.features.filter(function (f) { return f.properties.es_parque; }).length, 1);
  });
});

// DEM reversible (1.23.0): dem-r.bin reconstruye dem.bin byte a byte y cualquier daño se rechaza entero
['quetzales', 'tapanti'].forEach(function (parque) {
  prueba('DEM reversible (' + parque + '): dem-r.bin da exactamente los valores de dem.bin y rechaza un archivo dañado', function () {
    var dir = path.join(raiz, 'data', parque), meta = JSON.parse(fs.readFileSync(path.join(dir, 'dem.json'), 'utf8'));
    var crudo = fs.readFileSync(path.join(dir, 'dem.bin')), r = fs.readFileSync(path.join(dir, 'dem-r.bin'));
    var ab = function (b) { return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
    var x = N.decodificarDEM(ab(r));
    assert.strictEqual(x.columnas, meta.columnas); assert.strictEqual(x.filas, meta.filas);
    assert.ok(Buffer.from(x.datos.buffer).equals(crudo), 'la reconstrucción no es exacta');
    assert.ok(r.length < crudo.length * 0.6, 'dem-r.bin no es más liviano: ' + r.length + ' de ' + crudo.length);
    // Mismas elevaciones en todo el parque con un modelo y con el otro
    var d1 = N.crearDEM(new Uint16Array(ab(crudo)), meta), d2 = N.crearDEM(x.datos, meta);
    for (var k = 0; k < 500; k++) {
      var lon = meta.lon0 + meta.dlon * (meta.columnas - 1) * ((k * 7919) % 1000) / 1000, lat = meta.lat0 - meta.dlat * (meta.filas - 1) * ((k * 104729) % 1000) / 1000;
      assert.strictEqual(d1.elevacion(lon, lat), d2.elevacion(lon, lat));
    }
    // Dañado: cabecera, versión, truncado, bytes de más, un valor que se sale de rango
    var rechaza = function (b, que) { assert.throws(function () { N.decodificarDEM(ab(b)); }, Error, que); };
    var m1 = Buffer.from(r); m1[0] = 0; rechaza(m1, 'cabecera');
    var m2 = Buffer.from(r); m2[4] = 2; rechaza(m2, 'versión');
    rechaza(r.subarray(0, r.length - 1), 'truncado');
    rechaza(Buffer.concat([r, Buffer.from([0])]), 'bytes de más');
    var m3 = Buffer.from(r); m3[13] = 0x7f; rechaza(m3, 'primer valor fuera de rango');
    var m4 = Buffer.from(r); m4.writeUInt32LE(meta.columnas + 1, 5); rechaza(m4, 'columnas cambiadas');
  });
});
prueba('dem-r.bin al día con dem.bin (tools/codificar_dem.js --revisar)', function () {
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, 'codificar_dem.js'), '--revisar'], { stdio: 'pipe' });
});

console.log('\n' + (total - fallos) + ' de ' + total + ' pruebas correctas');
process.exit(fallos ? 1 : 0);
