/*
 * Núcleo de cálculo del visor de senderos PNLQ (sin dependencias del navegador).
 * Se usa en la página (window.Nucleo) y en las pruebas de Node (module.exports).
 *
 * Métodos:
 *  - Distancias: proyección local plana sobre el elipsoide WGS84 (radios de
 *    curvatura en la latitud de referencia). Error < 0,01 % en el área del parque.
 *  - Perfil: remuestreo cada PASO_PERFIL m a lo largo del trazado, elevación por
 *    interpolación bilineal en el DEM y suavizado por media móvil de VENTANA_SUAVIZADO m.
 *  - Desnivel acumulado: sobre el perfil suavizado, con umbral (histéresis) de
 *    UMBRAL_DESNIVEL m para no sumar ruido del modelo.
 *  - Tiempo: función de Tobler (1993), v = 6·exp(−3,5·|S + 0,05|) km/h, con S = dz/dx
 *    en el sentido de la marcha, integrada tramo a tramo; dividida por el factor de ritmo.
 */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Nucleo = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var A = 6378137.0;               // semieje mayor WGS84 (m)
  var F = 1 / 298.257223563;
  var E2 = F * (2 - F);
  var PASO_PERFIL = 10;            // m
  var VENTANA_SUAVIZADO = 50;      // m (media móvil centrada)
  var UMBRAL_DESNIVEL = 2;         // m
  var RAD = Math.PI / 180;

  /** Marco local plano (x al este, y al norte, en metros) centrado en lat0/lon0. */
  function marcoLocal(lon0, lat0) {
    var s = Math.sin(lat0 * RAD);
    var w = Math.sqrt(1 - E2 * s * s);
    var M = A * (1 - E2) / (w * w * w);       // radio meridiano
    var N = A / w;                            // radio en el primer vertical
    var kx = N * Math.cos(lat0 * RAD) * RAD;  // m por grado de longitud
    var ky = M * RAD;                         // m por grado de latitud
    return {
      lon0: lon0, lat0: lat0, kx: kx, ky: ky,
      aXY: function (lon, lat) { return [(lon - lon0) * kx, (lat - lat0) * ky]; },
      aLonLat: function (x, y) { return [lon0 + x / kx, lat0 + y / ky]; }
    };
  }

  /** Distancia en metros entre dos [lon, lat] (marco local en su punto medio). */
  function distancia(a, b) {
    var m = marcoLocal((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
    var p = m.aXY(a[0], a[1]), q = m.aXY(b[0], b[1]);
    return Math.hypot(q[0] - p[0], q[1] - p[1]);
  }

  /**
   * DEM en formato reversible «DEMR» versión 1 (dem-r.bin, 1.23.0): los mismos valores Uint16 de dem.bin (decímetros),
   * guardados como diferencias con una predicción y escritos en bytes variables, para bajar unos 40 % menos.
   * - Cabecera de 13 bytes: «DEMR», versión (1), columnas y filas (uint32 little-endian).
   * - Luego un número por celda, por filas de norte a sur y de oeste a este: r = valor − predicción, en zigzag
   *   (0, −1, 1, −2… → 0, 1, 2, 3…) y en grupos de 7 bits (LEB128). Predicción: 0 en la primera celda; el vecino de
   *   la izquierda en la primera fila; el de arriba en la primera columna; y si no, izquierda + arriba − diagonal.
   * La reconstrucción es exacta (enteros). Cualquier inconsistencia (cabecera, tamaño, un valor fuera de 0–65535,
   * bytes de más o de menos) lanza un error: nunca se devuelve un modelo a medias.
   * Devuelve { datos: Uint16Array, columnas, filas }. tools/codificar_dem.js escribe el archivo.
   */
  // Errores internos (van a la consola y la página pide dem.bin): no se muestran ni se traducen
  function errorDEM(m) { return new Error('DEM: ' + m); }
  function decodificarDEM(buf) {
    var b = new Uint8Array(buf);
    if (b.length < 13 || b[0] !== 68 || b[1] !== 69 || b[2] !== 77 || b[3] !== 82) throw errorDEM('formato desconocido');
    if (b[4] !== 1) throw errorDEM('versión ' + b[4] + ' no reconocida');
    var nc = (b[5] | b[6] << 8 | b[7] << 16 | b[8] << 24) >>> 0, nf = (b[9] | b[10] << 8 | b[11] << 16 | b[12] << 24) >>> 0;
    if (!nc || !nf || nc * nf > 50000000) throw errorDEM('tamaño inválido');
    var n = nc * nf, v = new Uint16Array(n), p = 13, c = 0;
    for (var i = 0; i < n; i++) {
      var x = 0, mult = 1, byte;
      do {
        if (p >= b.length) throw errorDEM('datos incompletos');
        byte = b[p++]; x += (byte & 127) * mult; mult *= 128;
      } while ((byte & 128) && mult < 34359738368);
      if (byte & 128) throw errorDEM('número demasiado largo');
      var r = x % 2 ? -(x + 1) / 2 : x / 2;
      var pr = i < nc ? (c ? v[i - 1] : 0) : (c ? v[i - 1] + v[i - nc] - v[i - nc - 1] : v[i - nc]);
      var z = pr + r;
      if (z < 0 || z > 65535) throw errorDEM('valor fuera de rango');
      v[i] = z;
      if (++c === nc) c = 0;
    }
    if (p !== b.length) throw errorDEM('datos de más');
    return { datos: v, columnas: nc, filas: nf };
  }

  /** Modelo de elevación en memoria. datos: Uint16Array (decímetros), meta: dem.json */
  function crearDEM(datos, meta) {
    var nc = meta.columnas, nf = meta.filas;
    function valor(f, c) { return datos[f * nc + c] * meta.escala_m; }
    return {
      meta: meta,
      /** Elevación (m) bilineal en lon/lat, o null fuera del modelo. */
      elevacion: function (lon, lat) {
        var fx = (lon - meta.lon0) / meta.dlon;
        var fy = (meta.lat0 - lat) / meta.dlat;
        if (!(fx >= 0 && fy >= 0 && fx <= nc - 1 && fy <= nf - 1)) return null;
        var c = Math.min(Math.floor(fx), nc - 2), f = Math.min(Math.floor(fy), nf - 2);
        var tx = fx - c, ty = fy - f;
        var z00 = valor(f, c), z01 = valor(f, c + 1), z10 = valor(f + 1, c), z11 = valor(f + 1, c + 1);
        if (!z00 || !z01 || !z10 || !z11) return null; // 0 = sin dato
        return z00 * (1 - tx) * (1 - ty) + z01 * tx * (1 - ty) + z10 * (1 - tx) * ty + z11 * tx * ty;
      },
      contiene: function (lon, lat) {
        var fx = (lon - meta.lon0) / meta.dlon, fy = (meta.lat0 - lat) / meta.dlat;
        return fx >= 0 && fy >= 0 && fx <= nc - 1 && fy <= nf - 1;
      }
    };
  }

  /** Velocidad horizontal de Tobler en m/s para pendiente S (dz/dx, adimensional). */
  function velocidadTobler(S) {
    return (6000 / 3600) * Math.exp(-3.5 * Math.abs(S + 0.05));
  }

  /**
   * Media móvil centrada de ancho «ventana» (m). Cerca de los extremos la ventana se
   * reduce de forma simétrica (semiancho = distancia al extremo), para no sesgar la
   * elevación de inicio y fin en pendientes.
   */
  function mediaMovil(z, d, ventana) {
    var n = z.length, r = new Array(n), med = ventana / 2;
    var pre = [0];
    for (var k = 0; k < n; k++) pre.push(pre[k] + z[k]);
    function primeroMayorIgual(v) { var lo = 0, hi = n; while (lo < hi) { var m = (lo + hi) >> 1; if (d[m] < v) lo = m + 1; else hi = m; } return lo; }
    function primeroMayor(v) { var lo = 0, hi = n; while (lo < hi) { var m = (lo + hi) >> 1; if (d[m] <= v) lo = m + 1; else hi = m; } return lo; }
    var eps = 1e-9;
    for (var i = 0; i < n; i++) {
      var h = Math.min(med, d[i] - d[0], d[n - 1] - d[i]);
      var a = primeroMayorIgual(d[i] - h - eps), b = primeroMayor(d[i] + h + eps);
      r[i] = (pre[b] - pre[a]) / (b - a);
    }
    return r;
  }

  /** Ascenso y descenso acumulados con histéresis (m) entre los índices i0..i1 de z. */
  function desnivel(z, i0, i1, umbral) {
    if (umbral === undefined) umbral = UMBRAL_DESNIVEL;
    var sube = 0, baja = 0;
    if (i1 <= i0) return { sube: 0, baja: 0 };
    var ref = z[i0];
    for (var i = i0 + 1; i <= i1; i++) {
      var dz = z[i] - ref;
      if (dz >= umbral) { sube += dz; ref = z[i]; }
      else if (dz <= -umbral) { baja -= dz; ref = z[i]; }
    }
    // remanente por debajo del umbral al final del tramo
    var resto = z[i1] - ref;
    if (resto > 0) sube += resto; else baja -= resto;
    return { sube: sube, baja: baja };
  }

  /** Valor en s de una lista de nodos [[s, v], ...] con s creciente: lineal entre nodos, constante fuera. */
  function interpolarNodos(nodos, s) {
    var n = nodos.length;
    if (s <= nodos[0][0]) return nodos[0][1];
    if (s >= nodos[n - 1][0]) return nodos[n - 1][1];
    for (var i = 1; i < n; i++) {
      if (s <= nodos[i][0]) {
        var a = nodos[i - 1], b = nodos[i];
        return a[1] + (s - a[0]) / (b[0] - a[0]) * (b[1] - a[1]);
      }
    }
    return nodos[n - 1][1];
  }

  /**
   * Prepara un sendero: coordenadas [[lon,lat(,z)]...], dem (o null),
   * opciones.elevacionesPropias = true para usar la tercera coordenada.
   * opciones.correccionZ = [[s_m, dz_m], ...] con s creciente: se suma al DEM la corrección
   * interpolada linealmente entre nodos (constante antes del primero y después del último),
   * antes de suavizar. Sirve para dar al perfil la forma medida con un altímetro
   * (correccion_z.nodos en senderos.geojson); no se aplica con elevacionesPropias.
   */
  function prepararSendero(coords, dem, opciones) {
    opciones = opciones || {};
    var limpio = [];
    for (var k = 0; k < coords.length; k++) {
      var c = coords[k];
      if (!c || !isFinite(c[0]) || !isFinite(c[1])) continue;
      var u = limpio[limpio.length - 1];
      if (u && u[0] === c[0] && u[1] === c[1]) continue; // vértices repetidos
      limpio.push(c);
    }
    if (limpio.length < 2) throw new Error('El trazado necesita al menos dos puntos distintos.');
    var lon0 = 0, lat0 = 0;
    limpio.forEach(function (p) { lon0 += p[0]; lat0 += p[1]; });
    var marco = marcoLocal(lon0 / limpio.length, lat0 / limpio.length);
    var xy = limpio.map(function (p) { return marco.aXY(p[0], p[1]); });
    var acum = [0];
    for (var i = 1; i < xy.length; i++) {
      acum.push(acum[i - 1] + Math.hypot(xy[i][0] - xy[i - 1][0], xy[i][1] - xy[i - 1][1]));
    }
    var L = acum[acum.length - 1];

    // Remuestreo
    var n = Math.max(2, Math.ceil(L / PASO_PERFIL) + 1);
    var d = [], lon = [], lat = [], z = [];
    var seg = 0, faltan = 0;
    var propias = !!opciones.elevacionesPropias;
    var nodos = !propias && Array.isArray(opciones.correccionZ) && opciones.correccionZ.length ? opciones.correccionZ : null;
    for (var j = 0; j < n; j++) {
      var dj = j === n - 1 ? L : j * PASO_PERFIL;
      while (seg < acum.length - 2 && acum[seg + 1] < dj) seg++;
      var lseg = acum[seg + 1] - acum[seg];
      var t = lseg > 0 ? (dj - acum[seg]) / lseg : 0;
      var x = xy[seg][0] + t * (xy[seg + 1][0] - xy[seg][0]);
      var y = xy[seg][1] + t * (xy[seg + 1][1] - xy[seg][1]);
      var ll = marco.aLonLat(x, y);
      var zj;
      if (propias) zj = limpio[seg][2] + t * (limpio[seg + 1][2] - limpio[seg][2]);
      else zj = dem ? dem.elevacion(ll[0], ll[1]) : null;
      if (nodos && zj !== null && isFinite(zj)) zj += interpolarNodos(nodos, dj);
      if (zj === null || !isFinite(zj)) faltan++;
      d.push(dj); lon.push(ll[0]); lat.push(ll[1]); z.push(zj);
    }
    var conPerfil = faltan === 0;
    var zs = null, tAdelante = null, tAtras = null, estad = null;
    if (conPerfil) {
      zs = mediaMovil(z, d, VENTANA_SUAVIZADO);
      // Tiempos acumulados en s, con factor de ritmo 1 (se aplica al consultar)
      tAdelante = [0]; tAtras = [0];
      for (var q = 1; q < n; q++) {
        var dx = d[q] - d[q - 1];
        var dz = zs[q] - zs[q - 1];
        var S = dx > 0 ? dz / dx : 0;
        tAdelante.push(tAdelante[q - 1] + (dx > 0 ? dx / velocidadTobler(S) : 0));
        tAtras.push(tAtras[q - 1] + (dx > 0 ? dx / velocidadTobler(-S) : 0));
      }
      var zmin = Infinity, zmax = -Infinity;
      for (var r = 0; r < n; r++) { if (zs[r] < zmin) zmin = zs[r]; if (zs[r] > zmax) zmax = zs[r]; }
      var dn = desnivel(zs, 0, n - 1);
      estad = {
        zInicio: zs[0], zFin: zs[n - 1], zMin: zmin, zMax: zmax,
        sube: dn.sube, baja: dn.baja,
        tiempoIda: tAdelante[n - 1], tiempoVuelta: tAtras[n - 1]
      };
    }
    return {
      coords: limpio, marco: marco, xy: xy, acum: acum, longitud: L,
      perfil: { d: d, lon: lon, lat: lat, z: z, zs: zs, faltan: faltan },
      conPerfil: conPerfil, tAdelante: tAdelante, tAtras: tAtras, estad: estad
    };
  }

  /**
   * Proyecta [lon,lat] sobre el sendero: distancia a lo largo (s) y perpendicular (dist).
   *
   * Sin sPrevio devuelve el punto más cercano de todo el trazado. Con sPrevio (la s de la
   * lectura anterior en este mismo sendero) resuelve los tramos que el sendero pisa dos veces
   * —un desvío de ida y vuelta, o dos brazos de una curva cerrada— por continuidad: entre los
   * tramos a no más de SEGUIR_TOL m del más cercano, elige el de menor costo, que suma el cambio
   * de s (un retroceso cuenta el triple que un avance) y SEGUIR_PESO veces la distancia a la
   * línea. Así, en un desvío de ida y vuelta la posición sigue la ida hasta la punta y la vuelta
   * después, sin saltar de una a otra, y en un vértice no se queda pegada al tramo anterior.
   */
  var SEGUIR_TOL = 4, SEGUIR_PESO = 2, SEGUIR_RETROCESO = 3;
  function proyectar(sendero, lon, lat, sPrevio) {
    var p = sendero.marco.aXY(lon, lat);
    var xy = sendero.xy, acum = sendero.acum, n = xy.length - 1;
    var cand = new Array(n), mejor = null;
    for (var i = 0; i < n; i++) {
      var ax = xy[i][0], ay = xy[i][1];
      var dx = xy[i + 1][0] - ax, dy = xy[i + 1][1] - ay;
      var L2 = dx * dx + dy * dy;
      var t = L2 > 0 ? ((p[0] - ax) * dx + (p[1] - ay) * dy) / L2 : 0;
      if (t < 0) t = 0; else if (t > 1) t = 1;
      var qx = ax + t * dx, qy = ay + t * dy;
      cand[i] = { dist: Math.hypot(p[0] - qx, p[1] - qy), s: acum[i] + t * Math.sqrt(L2), seg: i, qx: qx, qy: qy };
      if (!mejor || cand[i].dist < mejor.dist) mejor = cand[i];
    }
    var elegido = mejor;
    if (typeof sPrevio === 'number' && isFinite(sPrevio)) {
      var finalistas = cand.filter(function (c) { return c.dist <= mejor.dist + SEGUIR_TOL; });
      var costo = function (c) {
        var ds = c.s - sPrevio;
        return (ds >= 0 ? ds : -SEGUIR_RETROCESO * ds) + SEGUIR_PESO * c.dist;
      };
      elegido = finalistas[0];
      for (var f = 1; f < finalistas.length; f++) {
        var cf = costo(finalistas[f]), ce = costo(elegido);
        if (cf < ce - 1e-9 || (Math.abs(cf - ce) <= 1e-9 && finalistas[f].dist < elegido.dist)) elegido = finalistas[f];
      }
    }
    return { dist: elegido.dist, s: elegido.s, seg: elegido.seg, punto: sendero.marco.aLonLat(elegido.qx, elegido.qy) };
  }

  /** Índice fraccionario del perfil para la distancia s. */
  function indicePerfil(sendero, s) {
    var d = sendero.perfil.d, n = d.length;
    if (s <= 0) return 0;
    if (s >= d[n - 1]) return n - 1;
    var i = Math.min(Math.floor(s / PASO_PERFIL), n - 2);
    while (i < n - 2 && d[i + 1] < s) i++;
    while (i > 0 && d[i] > s) i--;
    var span = d[i + 1] - d[i];
    return i + (span > 0 ? (s - d[i]) / span : 0);
  }

  function interp(arr, f) {
    var i = Math.floor(f), t = f - i;
    if (i >= arr.length - 1) return arr[arr.length - 1];
    return arr[i] * (1 - t) + arr[i + 1] * t;
  }

  /** Elevación suavizada en s (m), o null sin perfil. */
  function elevacionEn(sendero, s) {
    if (!sendero.conPerfil) return null;
    return interp(sendero.perfil.zs, indicePerfil(sendero, s));
  }

  /**
   * Resumen hacia el inicio y hacia el fin desde la distancia s.
   * ritmo: factor sobre la velocidad de Tobler (1,2 rápida, 1 normal = Tobler, 0,6 lenta); el tiempo se divide por él.
   * omitir (opcional): { inicio: [[a, b], …], fin: [[a, b], …] }, tramos [a, b] de s que no hace falta recorrer
   * hacia ese extremo porque empiezan y terminan en el mismo lugar: la ida y la vuelta de un desvío ya
   * visitado. Se descuentan su distancia, su tiempo y su desnivel.
   */
  function haciaExtremos(sendero, s, ritmo, omitir) {
    ritmo = ritmo > 0 ? ritmo : 1;
    var L = sendero.longitud;
    s = Math.max(0, Math.min(L, s));
    var oi = tramosValidos(omitir && omitir.inicio, 0, s), of = tramosValidos(omitir && omitir.fin, s, L);
    var largo = function (ts) { return ts.reduce(function (x, t) { return x + t[1] - t[0]; }, 0); };
    var r = {
      s: s,
      inicio: { distancia: s - largo(oi), tiempo: null, sube: null, baja: null, omite: oi },
      fin: { distancia: L - s - largo(of), tiempo: null, sube: null, baja: null, omite: of }
    };
    if (!sendero.conPerfil) return r;
    var f = indicePerfil(sendero, s);
    var zs = sendero.perfil.zs, d = sendero.perfil.d, n = zs.length;
    var tA = interp(sendero.tAdelante, f), tB = interp(sendero.tAtras, f);
    var tiempoTramo = function (arr, ts) {
      return ts.reduce(function (x, t) { return x + interp(arr, indicePerfil(sendero, t[1])) - interp(arr, indicePerfil(sendero, t[0])); }, 0);
    };
    r.fin.tiempo = (sendero.tAdelante[n - 1] - tA - tiempoTramo(sendero.tAdelante, of)) / ritmo;
    r.inicio.tiempo = (tB - tiempoTramo(sendero.tAtras, oi)) / ritmo;
    // Desnivel en el sentido de la marcha. Se arma el tramo con el punto actual
    // interpolado para no perder el pedazo hasta el siguiente punto del perfil.
    var zAqui = interp(zs, f);
    var i = Math.floor(f), frac = f - i;
    var fuera = function (ts) { return function (k) { return ts.every(function (t) { return d[k] <= t[0] || d[k] >= t[1]; }); }; };
    var idxFin = [], idxIni = [], k;
    for (k = i + 1; k < n; k++) idxFin.push(k);
    for (k = frac > 0 ? i : i - 1; k >= 0; k--) idxIni.push(k);
    var haciaFin = [zAqui].concat(idxFin.filter(fuera(of)).map(function (q) { return zs[q]; }));
    var haciaIni = [zAqui].concat(idxIni.filter(fuera(oi)).map(function (q) { return zs[q]; }));
    var a = desnivel(haciaFin, 0, haciaFin.length - 1);
    var b = desnivel(haciaIni, 0, haciaIni.length - 1);
    r.fin.sube = a.sube; r.fin.baja = a.baja;
    r.inicio.sube = b.sube; r.inicio.baja = b.baja;
    return r;
  }
  /** Tramos recortados a [desde, hasta], sin vacíos, ordenados y sin solaparse (los solapes se unen). */
  function tramosValidos(ts, desde, hasta) {
    var v = (ts || []).map(function (t) { return [Math.max(t[0], desde), Math.min(t[1], hasta)]; })
      .filter(function (t) { return t[1] > t[0]; }).sort(function (x, y) { return x[0] - y[0]; });
    var u = [];
    v.forEach(function (t) { var w = u[u.length - 1]; if (w && t[0] <= w[1]) w[1] = Math.max(w[1], t[1]); else u.push(t); });
    return u;
  }

  /**
   * Desvíos de ida y vuelta dentro de un sendero (hitos con vuelta): s del empalme (a), de la punta y
   * del regreso al empalme (b). En una posición s, la parte del desvío que no hace falta repetir
   * hacia cada extremo, si ya se visitó la punta:
   *  - hacia el inicio, desde la vuelta o más allá: de la ida espejo (2·punta − s) a s, o todo [a, b];
   *  - hacia el fin, desde la ida o antes: de s a la vuelta espejo, o todo [a, b].
   * Un desvío soloIda (Pava-Catarata) se hace solo en la ida: el camino al inicio nunca pasa por él,
   * se haya visitado o no; hacia el fin cuenta igual que los demás (si no se visitó, todavía se hace).
   */
  function omitirDesvios(desvios, s) {
    var o = { inicio: [], fin: [] };
    (desvios || []).forEach(function (v) {
      if (s > v.punta && (v.visitado || v.soloIda)) o.inicio.push(s >= v.b ? [v.a, v.b] : [2 * v.punta - s, s]);
      if (s < v.punta && v.visitado) o.fin.push(s <= v.a ? [v.a, v.b] : [s, 2 * v.punta - s]);
    });
    return o;
  }

  /**
   * Lleva la cuenta de cada pasada por un desvío de ida y vuelta [a, b] con punta en «punta» y lo marca
   * como visitado (v.visitado = hora) cuando la persona llega a la punta (a PUNTA_CERCA m o menos), la
   * cruza, o da media vuelta antes: se aleja GIRO_DESVIO m o más del punto más avanzado de esa pasada.
   * Desde ese momento la posición se da sobre el tramo de regreso de esa pasada (la vuelta si entró por
   * la ida, la ida si entró desde el fin por la vuelta): el mismo lugar, s espejo 2·punta − s. Así s
   * avanza con el recorrido y no salta de la ida a la vuelta al salir del desvío. La pasada se olvida al
   * salir de [a, b]. Devuelve la s que corresponde a la lectura.
   */
  var GIRO_DESVIO = 8, PUNTA_CERCA = 5;
  function seguirDesvios(desvios, s, hora) {
    (desvios || []).forEach(function (v) {
      if (s <= v.a || s >= v.b) { v.pasada = null; return; }
      var lado = s < v.punta ? 'ida' : 'vuelta';
      var p = v.pasada;
      if (!p) p = v.pasada = { lado: lado, ext: s, listo: false };
      if (!p.listo) {
        if (p.lado === 'ida') p.ext = Math.max(p.ext, s); else p.ext = Math.min(p.ext, s);
        var giro = p.lado === 'ida' ? p.ext - s >= GIRO_DESVIO : s - p.ext >= GIRO_DESVIO;
        if (giro || lado !== p.lado || Math.abs(s - v.punta) <= PUNTA_CERCA) p.listo = true;
      }
      if (p.listo) {
        v.visitado = hora;
        if (lado === p.lado) s = 2 * v.punta - s;
      }
    });
    return s;
  }

  /**
   * Recorrido completo sin posición: la ida de I a F (el trazado entero, con cada desvío de ida y
   * vuelta), el regreso de F a I sin repetir los desvíos [a, b] y la suma de ambos (cada desvío una sola
   * vez). Tiempos sin dividir por el ritmo; sube y baja con el mismo método que el resto (histéresis
   * sobre el perfil suavizado; el regreso, con las muestras que quedan fuera de los desvíos).
   */
  function recorridoCompleto(sendero, desvios) {
    var L = sendero.longitud;
    var ts = tramosValidos((desvios || []).map(function (v) { return [v.a, v.b]; }), 0, L);
    var sinDesvios = ts.reduce(function (x, t) { return x + t[1] - t[0]; }, 0);
    var r = {
      ida: { distancia: L, tiempo: null, sube: null, baja: null },
      regreso: { distancia: L - sinDesvios, tiempo: null, sube: null, baja: null },
      idaYVuelta: { distancia: 2 * L - sinDesvios, tiempo: null, sube: null, baja: null },
      omite: ts
    };
    if (!sendero.conPerfil) return r;
    var e = sendero.estad, zs = sendero.perfil.zs, d = sendero.perfil.d, n = zs.length;
    var tAt = sendero.tAtras;
    var ahorro = ts.reduce(function (x, t) {
      return x + interp(tAt, indicePerfil(sendero, t[1])) - interp(tAt, indicePerfil(sendero, t[0]));
    }, 0);
    var zRegreso = [];
    for (var k = n - 1; k >= 0; k--) {
      if (ts.every(function (t) { return d[k] <= t[0] || d[k] >= t[1]; })) zRegreso.push(zs[k]);
    }
    var reg = desnivel(zRegreso, 0, zRegreso.length - 1);
    r.ida.tiempo = e.tiempoIda; r.ida.sube = e.sube; r.ida.baja = e.baja;
    r.regreso.tiempo = e.tiempoVuelta - ahorro; r.regreso.sube = reg.sube; r.regreso.baja = reg.baja;
    // Cada tramo con su propio desnivel, como en la tarjeta de ida (la suma no pierde el remanente bajo el umbral)
    r.idaYVuelta.tiempo = e.tiempoIda + r.regreso.tiempo;
    r.idaYVuelta.sube = e.sube + reg.sube; r.idaYVuelta.baja = e.baja + reg.baja;
    return r;
  }

  /** Une partes de una línea cuyos extremos coinciden (≤ tolerancia m), en orden. */
  function unirPartes(partes, tolerancia) {
    tolerancia = tolerancia || 20;
    var salida = [];
    partes.forEach(function (p) {
      if (!p || p.length < 2) return;
      var u = salida[salida.length - 1];
      if (u && distancia(u[u.length - 1], p[0]) <= tolerancia) {
        salida[salida.length - 1] = u.concat(p.slice(1));
      } else salida.push(p.slice());
    });
    return salida;
  }

  /** Extrae líneas de un GeoJSON. Devuelve [{nombre, coords}]. */
  function lineasGeoJSON(obj) {
    var res = [];
    function geom(g, nombre) {
      if (!g) return;
      if (g.type === 'LineString') res.push({ nombre: nombre, coords: g.coordinates });
      else if (g.type === 'MultiLineString') {
        unirPartes(g.coordinates).forEach(function (c, k, todo) {
          res.push({ nombre: todo.length > 1 ? nombre + ' (' + (k + 1) + ')' : nombre, coords: c });
        });
      } else if (g.type === 'GeometryCollection') g.geometries.forEach(function (h) { geom(h, nombre); });
    }
    function feat(f, k) {
      var pr = f.properties || {};
      geom(f.geometry, pr.name || pr.nombre || pr.NOMBRE || pr.Name || ('Trazado ' + (k + 1)));
    }
    if (obj.type === 'FeatureCollection') obj.features.forEach(feat);
    else if (obj.type === 'Feature') feat(obj, 0);
    else geom(obj, 'Trazado 1');
    return res;
  }

  /*
   * CRTM05 (EPSG:5367): Transversa de Mercator, meridiano central −84°, k0 = 0,9999,
   * falso este 500 000 m, falso norte 0, elipsoide WGS84 (el datum CR05 se trata como
   * coincidente con WGS84; según PROJ la diferencia es de unos 4 a 20 cm en el país). Series de Krüger hasta n⁴
   * (Karney 2011), con error de milímetros en la franja de Costa Rica.
   */
  var CRTM = (function () {
    var k0 = 0.9999, lon0 = -84, FE = 500000, FN = 0;
    var n = F / (2 - F), n2 = n * n, n3 = n2 * n, n4 = n3 * n;
    var Am = A / (1 + n) * (1 + n2 / 4 + n4 / 64);
    var al = [0, n / 2 - 2 * n2 / 3 + 5 * n3 / 16 + 41 * n4 / 180,
      13 * n2 / 48 - 3 * n3 / 5 + 557 * n4 / 1440, 61 * n3 / 240 - 103 * n4 / 140, 49561 * n4 / 161280];
    var be = [0, n / 2 - 2 * n2 / 3 + 37 * n3 / 96 - n4 / 360,
      n2 / 48 + n3 / 15 - 437 * n4 / 1440, 17 * n3 / 480 - 37 * n4 / 840, 4397 * n4 / 161280];
    var de = [0, 2 * n - 2 * n2 / 3 - 2 * n3 + 116 * n4 / 45,
      7 * n2 / 3 - 8 * n3 / 5 - 227 * n4 / 45, 56 * n3 / 15 - 136 * n4 / 35, 4279 * n4 / 630];
    var e = Math.sqrt(E2);
    function atanh(x) { return 0.5 * Math.log((1 + x) / (1 - x)); }
    function adelante(lon, lat) {
      var phi = lat * RAD, lam = (lon - lon0) * RAD;
      var t = Math.sinh(atanh(Math.sin(phi)) - e * atanh(e * Math.sin(phi)));
      var xi = Math.atan2(t, Math.cos(lam)), eta = atanh(Math.sin(lam) / Math.sqrt(1 + t * t));
      var x = eta, y = xi;
      for (var j = 1; j <= 4; j++) {
        x += al[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
        y += al[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
      }
      return [FE + k0 * Am * x, FN + k0 * Am * y];
    }
    function inversa(E, N) {
      var xi = (N - FN) / (k0 * Am), eta = (E - FE) / (k0 * Am);
      var xp = xi, ep = eta;
      for (var j = 1; j <= 4; j++) {
        xp -= be[j] * Math.sin(2 * j * xi) * Math.cosh(2 * j * eta);
        ep -= be[j] * Math.cos(2 * j * xi) * Math.sinh(2 * j * eta);
      }
      var chi = Math.asin(Math.sin(xp) / Math.cosh(ep));
      var phi = chi;
      for (var k = 1; k <= 4; k++) phi += de[k] * Math.sin(2 * k * chi);
      var lam = Math.atan2(Math.sinh(ep), Math.cos(xp));
      return [lon0 + lam / RAD, phi / RAD];
    }
    /** ¿Parecen coordenadas CRTM05 de Costa Rica? (E y N en metros) */
    function pareceCRTM05(x, y) { return x > 100000 && x < 900000 && y > 200000 && y < 1300000; }
    return { adelante: adelante, inversa: inversa, pareceCRTM05: pareceCRTM05 };
  })();

  /**
   * Filtro de posición GPS (Kalman de posición constante, independiente en x e y, en metros locales).
   * - La incertidumbre crece con el tiempo según una velocidad típica de caminata (ruido de proceso).
   * - Cada lectura pesa según la precisión que informa el teléfono: una lectura de ±5 m pesa mucho
   *   más que una de ±40 m. Reduce el temblor del punto cuando se está quieto, con poco retraso al caminar.
   * - Descarta lecturas muy imprecisas si hay una estimación buena y reciente.
   * - Un salto grande (más de 50 m e incompatible con ambas incertidumbres) no se acepta con una sola lectura:
   *   el punto se queda donde estaba hasta que una segunda lectura cercana al salto lo confirma, y entonces el
   *   filtro se reinicia allí. Si la lectura siguiente vuelve cerca de la estimación, el salto se olvida (era una
   *   lectura aislada, típica bajo dosel o al reflejarse la señal). Si llegan tres lecturas seguidas lejos de la
   *   estimación sin confirmarse entre sí, se acepta la última: la estimación ya no vale. El seguimiento normal
   *   (lecturas sin salto) no espera nada.
   * opciones: velocidad (m/s, por defecto 2.5), descartarSobre (m, por defecto 60), reinicioTras (s, 60),
   *   confirmarEn (s, por defecto 20: tiempo máximo entre el salto y la lectura que lo confirma)
   * actualizar(lon, lat, precision, tiempoMs, rapidez) → {lon, lat, sigma, descartada, retenida, confirmada}
   *   retenida: la lectura es un salto sin confirmar; lon/lat son la estimación anterior y no se movió.
   *   confirmada: esta lectura confirmó un salto y el filtro se reinició en el nuevo lugar.
   * `rapidez` (m/s, opcional) es la que informa el GPS; si es alta, el filtro suaviza menos para no quedarse atrás.
   */
  function filtroPosicion(opciones) {
    opciones = opciones || {};
    var Q0 = opciones.velocidad || 2.5;
    var DESCARTAR = opciones.descartarSobre || 60;
    var REINICIO = (opciones.reinicioTras || 60) * 1000;
    var CONFIRMAR = (opciones.confirmarEn || 20) * 1000;
    var SALTO_MIN = 50, MAX_RETENIDAS = 2;
    var marco = null, x = 0, y = 0, varianza = -1, t = 0;
    var pendiente = null, retenidas = 0;
    function reiniciar(lon, lat, prec, tms) {
      marco = marcoLocal(lon, lat); x = 0; y = 0; varianza = prec * prec; t = tms;
      pendiente = null; retenidas = 0;
    }
    function corregir(mx, my, prec, tms, Q) {
      var varPrevista = varianza + (tms - t) / 1000 * Q * Q;
      var K = varPrevista / (varPrevista + prec * prec);
      x += K * (mx - x); y += K * (my - y);
      varianza = (1 - K) * varPrevista; t = tms;
    }
    function salida(extra) {
      var ll = marco.aLonLat(x, y);
      var r = { lon: ll[0], lat: ll[1], sigma: Math.sqrt(varianza), descartada: false, retenida: false, confirmada: false };
      for (var k in extra) r[k] = extra[k];
      return r;
    }
    return {
      actualizar: function (lon, lat, precision, tms, rapidez) {
        var Q = Math.max(Q0, isFinite(rapidez) && rapidez > 0 ? 2 * rapidez : 0);
        var prec = Math.max(isFinite(precision) && precision > 0 ? precision : 30, 1);
        if (varianza < 0 || tms - t > REINICIO || tms < t) {
          reiniciar(lon, lat, prec, tms);
          return salida({ sigma: prec });
        }
        var dt = (tms - t) / 1000;
        var varPrevista = varianza + dt * Q * Q;
        var sigmaPrev = Math.sqrt(varPrevista);
        // Lectura mucho peor que la estimación actual: se ignora (típico de la ubicación por red o bajo dosel)
        if (prec > DESCARTAR && prec > 3 * sigmaPrev) {
          return salida({ sigma: sigmaPrev, descartada: true });
        }
        var m = marco.aXY(lon, lat);
        var salto = Math.sqrt((m[0] - x) * (m[0] - x) + (m[1] - y) * (m[1] - y));
        if (salto > 4 * Math.sqrt(varPrevista + prec * prec) && salto > SALTO_MIN) {
          // ¿Confirma el salto anterior? Cerca de él, dentro de lo que permiten ambas precisiones y la marcha
          if (pendiente && tms - pendiente.t <= CONFIRMAR) {
            var dp = Math.sqrt((m[0] - pendiente.x) * (m[0] - pendiente.x) + (m[1] - pendiente.y) * (m[1] - pendiente.y));
            var tol = Math.max(20, 3 * Math.sqrt(pendiente.prec * pendiente.prec + prec * prec)) + Q * (tms - pendiente.t) / 1000;
            if (dp <= tol) {
              var p = pendiente, llp = marco.aLonLat(p.x, p.y);
              reiniciar(llp[0], llp[1], p.prec, p.t);
              var mp = marco.aXY(lon, lat);
              corregir(mp[0], mp[1], prec, tms, Q);
              return salida({ confirmada: true });
            }
          }
          retenidas++;
          if (retenidas > MAX_RETENIDAS) {
            // Varias lecturas seguidas lejos de la estimación: la estimación ya no representa la posición
            reiniciar(lon, lat, prec, tms);
            return salida({ sigma: prec, confirmada: true });
          }
          pendiente = { x: m[0], y: m[1], prec: prec, t: tms };
          return salida({ sigma: sigmaPrev, retenida: true });
        }
        // Lectura compatible: sigue el seguimiento normal y se olvida un salto sin confirmar
        pendiente = null; retenidas = 0;
        corregir(m[0], m[1], prec, tms, Q);
        return salida({});
      },
      reiniciar: function () { varianza = -1; pendiente = null; retenidas = 0; }
    };
  }

  /**
   * Sentido de la marcha a lo largo del sendero a partir de las últimas posiciones proyectadas.
   * Devuelve 'fin', 'inicio' o null. Mira los últimos `ventana` segundos: se va hacia el final si desde el
   * punto más bajo de s se avanzó más de `umbral` metros, y hacia el inicio si desde el más alto se
   * retrocedió más de `umbral`. Si pasan las dos cosas (se dio media vuelta), manda el extremo más reciente:
   * así el cambio se nota tras `umbral` metros de regreso, sin esperar a que el tramo de ida salga de la ventana.
   */
  function sentidoMarcha(historial, ahoraMs, ventana, umbral) {
    var desde = ahoraMs - ventana * 1000, alto = null, bajo = null, ultimo = null, n = 0;
    for (var i = 0; i < historial.length; i++) {
      var h = historial[i];
      if (h.t < desde) continue;
      n++; ultimo = h;
      if (!alto || h.s >= alto.s) alto = h;
      if (!bajo || h.s <= bajo.s) bajo = h;
    }
    if (n < 2) return null;
    var avanza = ultimo.s - bajo.s > umbral, retrocede = alto.s - ultimo.s > umbral;
    if (avanza && retrocede) return alto.t > bajo.t ? 'inicio' : 'fin';
    if (avanza) return 'fin';
    if (retrocede) return 'inicio';
    return null;
  }

  /**
   * Estima el ritmo sobre el eje del sendero, en ambos sentidos. Compara el
   * tiempo del modelo para el tramo ya recorrido con el tiempo en movimiento.
   * Así no se cuenta dos veces la pendiente al estimar lo que falta.
   * No necesita coords.speed ni suma las oscilaciones de cada lectura GPS.
   */
  function crearRitmo() {
    var origen, anterior, avance, tramos = [];
    function cortar(p) {
      origen = anterior = avance = p || null;
    }
    function reiniciar() { cortar(); tramos = []; }
    function valor() {
      var metros = 0, segundos = 0, modelo = 0;
      tramos.forEach(function (x) {
        metros += x.metros; segundos += x.segundos; modelo += x.modelo;
      });
      // Una referencia inicial de 12 s amortigua el primer ajuste.
      return {
        factor: (modelo + 12) / (segundos + 12),
        kmh: segundos ? 3.6 * metros / segundos : null,
        metros: metros, segundos: segundos
      };
    }
    function agregar(d, p) {
      // p.t en ms, p.s en metros desde el inicio, velocidad en m/s o null.
      if (!d.conPerfil || !p || !Number.isFinite(p.t) || !Number.isFinite(p.s) ||
          p.s < 0 || p.s > d.longitud || !(p.precision > 0 && p.precision <= 25) ||
          (Number.isFinite(p.velocidad) && (p.velocidad < 0.2 || p.velocidad > 3.2))) {
        cortar(); return;
      }
      if (!origen) { cortar(p); return; }
      var dt = (p.t - anterior.t) / 1000;
      if (dt <= 0) return;
      if (dt > 20 || Math.abs(p.s - anterior.s) > dt * 3.2 + Math.max(8, p.precision)) {
        cortar(p); return;
      }
      anterior = p;
      // Sin dato de velocidad, cortar la ventana si no hay avance sostenido.
      if (Math.abs(p.s - avance.s) >= 3) avance = p;
      else if (p.t - avance.t >= 12000) { cortar(p); return; }
      var segundos = (p.t - origen.t) / 1000, metros = Math.abs(p.s - origen.s);
      if (segundos > 90) { cortar(p); return; }
      if (segundos < 15 || metros < Math.max(18, 1.4 * Math.max(p.precision, origen.precision))) return;
      var tiempo = p.s > origen.s ? d.tAdelante : d.tAtras;
      var modelo = Math.abs(interp(tiempo, indicePerfil(d, p.s)) - interp(tiempo, indicePerfil(d, origen.s)));
      if (metros / segundos <= 3.2 && metros / segundos >= 0.2 && modelo > 0) {
        // Se acotan lecturas atípicas y se conservan solo los ocho tramos recientes.
        tramos.push({ metros: metros, segundos: segundos,
          modelo: Math.max(0.22 * segundos, Math.min(1.65 * segundos, modelo)) });
        if (tramos.length > 8) tramos.shift();
      }
      cortar(p);
    }
    return { agregar: agregar, valor: valor, cortar: cortar, reiniciar: reiniciar };
  }

  /** Formatos de salida */
  // Formato de distancias y tiempos. Por defecto, español (coma decimal, «1 h 05 min»); otro idioma lo cambia con
  // configurarFormato({ dec, hm, m, menos }), con {h}, {mm} (minutos con dos cifras) y {m} en las plantillas.
  // Formato de cifras del idioma elegido: separador decimal, tiempos y unidades de distancia (el español es el de origen)
  var FMT = { dec: ',', hm: '{h} h {mm} min', m: '{m} min', menos: '< 1 min', mt: '{n} m', km: '{n} km' };
  function configurarFormato(f) { Object.keys(FMT).forEach(function (k) { if (f && typeof f[k] === 'string') FMT[k] = f[k]; }); }
  function plantilla(t, v) { return t.replace(/\{(\w+)\}/g, function (x, k) { return v[k]; }); }
  function fmtDist(m) {
    if (m === null || m === undefined || !isFinite(m)) return '—';
    if (m < 1000) return plantilla(FMT.mt, { n: Math.round(m) });
    return plantilla(FMT.km, { n: (m / 1000).toFixed(2).replace('.', FMT.dec) });
  }
  function fmtTiempo(s) {
    if (s === null || s === undefined || !isFinite(s)) return '—';
    var min = Math.round(s / 60);
    if (min < 1) return FMT.menos;
    if (min < 60) return plantilla(FMT.m, { m: min });
    var h = Math.floor(min / 60), m = min % 60;
    return plantilla(FMT.hm, { h: h, mm: (m < 10 ? '0' : '') + m, m: m });
  }
  /** «0 min» en el idioma elegido (llegada) */
  function fmtCero() { return plantilla(FMT.m, { m: 0 }); }
  function fmtDecimal(x, cifras) { return x.toFixed(cifras).replace('.', FMT.dec); }
  /** Una cifra ya formateada (texto) con la unidad de metros del idioma: «3 012 m», «3,012 م» */
  function fmtMetros(texto) { return plantilla(FMT.mt, { n: texto }); }

  /**
   * Vigía de salida del sendero. Decide cuándo mostrar el aviso de «fuera del sendero».
   * opciones: umbral (m, por defecto 25), regreso (m, 20; histéresis), espera (ms, 10 000).
   * actualizar(t, d, juzgable, enExtremo):
   *   t: hora de la lectura (ms); d: distancia (m) de la posición filtrada al sendero oficial más cercano;
   *   juzgable: la lectura es reciente y su precisión permite juzgar (si es false no cambia nada);
   *   enExtremo: el punto más cercano es un extremo del trazado (la persona salió por el inicio o el final: acceso, parqueo).
   *   armable (opcional, true si falta): false en los primeros metros desde un acceso (1.22.0): ahí estar sobre el
   *   sendero no arma el aviso, pero tampoco desarma lo ya armado.
   * Se arma al estar a regreso m o menos de un sendero; avisa si, armado, pasa más de umbral m durante espera ms.
   * cerrar() oculta el aviso hasta volver al sendero. reiniciar() olvida todo (al detener el GPS).
   * Devuelve { mostrar: bool, fuera: bool, armado: bool }.
   */
  function vigiaSendero(opciones) {
    opciones = opciones || {};
    var umbral = opciones.umbral || 25, regreso = opciones.regreso || 20, espera = opciones.espera === undefined ? 10000 : opciones.espera;
    var armado = false, desde = null, mostrar = false, cerrado = false, fuera = false;
    function estadoActual() { return { mostrar: mostrar, fuera: fuera, armado: armado }; }
    function actualizar(t, d, juzgable, enExtremo, armable) {
      if (!juzgable || !isFinite(d)) return estadoActual();
      if (enExtremo && d > regreso) {
        // Más allá del inicio o del final del trazado: salida normal por un acceso; no se avisa
        armado = false; desde = null; mostrar = false; cerrado = false; fuera = false;
      } else if (d <= regreso) {
        if (armable !== false) armado = true;
        desde = null; mostrar = false; cerrado = false; fuera = false;
      } else if (d > umbral) {
        fuera = true;
        if (armado) {
          if (desde === null) desde = t;
          if (!cerrado && t - desde >= espera) mostrar = true;
        }
      } else {
        // Entre regreso y umbral: sin cambio de situación (histéresis); un alejamiento breve no cuenta
        desde = null;
      }
      return estadoActual();
    }
    function cerrar() { if (mostrar) { mostrar = false; cerrado = true; } return estadoActual(); }
    function reiniciar() { armado = false; desde = null; mostrar = false; cerrado = false; fuera = false; }
    return { actualizar: actualizar, cerrar: cerrar, reiniciar: reiniciar, estado: estadoActual };
  }

  return {
    PASO_PERFIL: PASO_PERFIL, VENTANA_SUAVIZADO: VENTANA_SUAVIZADO, UMBRAL_DESNIVEL: UMBRAL_DESNIVEL,
    marcoLocal: marcoLocal, distancia: distancia, crearDEM: crearDEM, decodificarDEM: decodificarDEM,
    velocidadTobler: velocidadTobler, mediaMovil: mediaMovil, desnivel: desnivel,
    prepararSendero: prepararSendero, proyectar: proyectar, indicePerfil: indicePerfil,
    elevacionEn: elevacionEn, interpolarNodos: interpolarNodos, haciaExtremos: haciaExtremos, omitirDesvios: omitirDesvios, seguirDesvios: seguirDesvios, recorridoCompleto: recorridoCompleto, unirPartes: unirPartes,
    lineasGeoJSON: lineasGeoJSON, filtroPosicion: filtroPosicion, sentidoMarcha: sentidoMarcha, crearRitmo: crearRitmo, vigiaSendero: vigiaSendero,
    fmtDist: fmtDist, fmtTiempo: fmtTiempo, fmtCero: fmtCero, fmtDecimal: fmtDecimal, fmtMetros: fmtMetros, configurarFormato: configurarFormato, CRTM05: CRTM
  };
});
