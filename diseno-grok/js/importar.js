/*
 * Lectura de trazados propios: GPX, KML, KMZ y GeoJSON.
 * Devuelve [{nombre, coords:[[lon,lat,z?]...], conElevacion}] en WGS84.
 */
(function (raiz) {
  'use strict';
  var N = raiz.Nucleo;

  function num(v) { var x = parseFloat(v); return isFinite(x) ? x : null; }

  function hijosPorNombre(el, nombre) {
    var r = [];
    for (var i = 0; i < el.childNodes.length; i++) {
      var h = el.childNodes[i];
      if (h.nodeType === 1 && (h.localName === nombre)) r.push(h);
    }
    return r;
  }
  function todos(el, nombre) { return Array.prototype.slice.call(el.getElementsByTagNameNS('*', nombre)); }
  function textoHijo(el, nombre) {
    var h = hijosPorNombre(el, nombre)[0];
    return h ? (h.textContent || '').trim() : '';
  }

  function parsearXML(texto) {
    var doc = new DOMParser().parseFromString(texto, 'application/xml');
    if (doc.getElementsByTagName('parsererror').length) throw new Error('El archivo no es XML válido.');
    return doc;
  }

  function puntosGPX(lista) {
    return lista.map(function (p) {
      var lat = num(p.getAttribute('lat')), lon = num(p.getAttribute('lon'));
      var ele = hijosPorNombre(p, 'ele')[0];
      var z = ele ? num(ele.textContent) : null;
      return z === null ? [lon, lat] : [lon, lat, z];
    }).filter(function (c) { return c[0] !== null && c[1] !== null; });
  }

  function leerGPX(texto) {
    var doc = parsearXML(texto), res = [];
    todos(doc, 'trk').forEach(function (trk, k) {
      var nombre = textoHijo(trk, 'name') || ('Track ' + (k + 1));
      var partes = hijosPorNombre(trk, 'trkseg').map(function (s) { return puntosGPX(hijosPorNombre(s, 'trkpt')); });
      N.unirPartes(partes, 20).forEach(function (c, i, t) {
        res.push({ nombre: t.length > 1 ? nombre + ' (' + (i + 1) + ')' : nombre, coords: c });
      });
    });
    todos(doc, 'rte').forEach(function (rte, k) {
      var c = puntosGPX(hijosPorNombre(rte, 'rtept'));
      if (c.length > 1) res.push({ nombre: textoHijo(rte, 'name') || ('Ruta ' + (k + 1)), coords: c });
    });
    return res;
  }

  function coordsKML(texto) {
    return texto.trim().split(/\s+/).map(function (t) {
      var p = t.split(',').map(num);
      if (p.length < 2 || p[0] === null || p[1] === null) return null;
      return p.length > 2 && p[2] !== null ? [p[0], p[1], p[2]] : [p[0], p[1]];
    }).filter(Boolean);
  }

  function leerKML(texto) {
    var doc = parsearXML(texto), res = [];
    todos(doc, 'Placemark').forEach(function (pm, k) {
      var nombre = textoHijo(pm, 'name') || ('Trazado ' + (k + 1));
      var partes = [];
      todos(pm, 'LineString').forEach(function (ls) {
        var c = todos(ls, 'coordinates')[0];
        if (c) partes.push(coordsKML(c.textContent));
      });
      todos(pm, 'Track').forEach(function (tr) {
        partes.push(todos(tr, 'coord').map(function (c) {
          var p = c.textContent.trim().split(/\s+/).map(num);
          if (p.length < 2 || p[0] === null || p[1] === null) return null;
          return p.length > 2 && p[2] !== null ? [p[0], p[1], p[2]] : [p[0], p[1]];
        }).filter(Boolean));
      });
      // Algunas herramientas guardan la altitud 0 con altitudeMode clampToGround: no es elevación.
      var suelo = todos(pm, 'altitudeMode').some(function (a) { return /clampToGround/i.test(a.textContent); }) ||
        !todos(pm, 'altitudeMode').length;
      N.unirPartes(partes, 20).forEach(function (c, i, t) {
        if (suelo && c.every(function (p) { return p.length < 3 || p[2] === 0; })) c = c.map(function (p) { return [p[0], p[1]]; });
        res.push({ nombre: t.length > 1 ? nombre + ' (' + (i + 1) + ')' : nombre, coords: c });
      });
    });
    return res;
  }

  /** Lee un ZIP (KMZ) y devuelve el texto del primer .kml (doc.kml si existe). */
  function leerKMZ(buffer) {
    var v = new DataView(buffer), u8 = new Uint8Array(buffer);
    // Fin del directorio central
    var fin = -1;
    for (var i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) {
      if (v.getUint32(i, true) === 0x06054b50) { fin = i; break; }
    }
    if (fin < 0) return Promise.reject(new Error('El KMZ no es un ZIP válido.'));
    var total = v.getUint16(fin + 10, true), off = v.getUint32(fin + 16, true);
    var entradas = [];
    for (var k = 0; k < total; k++) {
      if (v.getUint32(off, true) !== 0x02014b50) break;
      var metodo = v.getUint16(off + 10, true), comp = v.getUint32(off + 20, true);
      var ln = v.getUint16(off + 28, true), le = v.getUint16(off + 30, true), lc = v.getUint16(off + 32, true);
      var local = v.getUint32(off + 42, true);
      var nombre = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + ln));
      entradas.push({ nombre: nombre, metodo: metodo, comp: comp, local: local });
      off += 46 + ln + le + lc;
    }
    var kmls = entradas.filter(function (e) { return /\.kml$/i.test(e.nombre); });
    if (!kmls.length) return Promise.reject(new Error('El KMZ no contiene ningún archivo .kml.'));
    var e = kmls.filter(function (x) { return /(^|\/)doc\.kml$/i.test(x.nombre); })[0] || kmls[0];
    var lnl = v.getUint16(e.local + 26, true), lel = v.getUint16(e.local + 28, true);
    var datos = u8.subarray(e.local + 30 + lnl + lel, e.local + 30 + lnl + lel + e.comp);
    if (e.metodo === 0) return Promise.resolve(new TextDecoder().decode(datos));
    if (e.metodo !== 8) return Promise.reject(new Error('Compresión del KMZ no admitida (método ' + e.metodo + ').'));
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('Este navegador no puede descomprimir KMZ. Exportá el trazado como KML o GPX.'));
    }
    var flujo = new Blob([datos]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Response(flujo).text();
  }

  /** Convierte coordenadas CRTM05 a WGS84 si el GeoJSON viene en ese sistema. */
  function normalizarGeoJSON(obj) {
    var crs = obj.crs && obj.crs.properties && String(obj.crs.properties.name || '');
    var esCRTM = /5367|8908|CRTM/i.test(crs || '');
    var lineas = N.lineasGeoJSON(obj);
    if (!esCRTM && lineas.length && lineas[0].coords.length) {
      var p = lineas[0].coords[0];
      esCRTM = N.CRTM05.pareceCRTM05(p[0], p[1]);
    }
    if (esCRTM) {
      lineas.forEach(function (l) {
        l.coords = l.coords.map(function (c) {
          var ll = N.CRTM05.inversa(c[0], c[1]);
          return c.length > 2 ? [ll[0], ll[1], c[2]] : ll;
        });
      });
    }
    return { lineas: lineas, convertidoDesdeCRTM05: esCRTM };
  }

  function validar(lineas) {
    return lineas.map(function (l) {
      var c = l.coords.filter(function (p) {
        return p && isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 90;
      });
      var conZ = c.length > 1 && c.every(function (p) { return p.length > 2 && isFinite(p[2]) && p[2] > -500 && p[2] < 9000; });
      return { nombre: l.nombre, coords: c, conElevacion: conZ };
    }).filter(function (l) { return l.coords.length > 1; });
  }

  /** Lee un File y devuelve una promesa con {lineas, avisos}. */
  function leerArchivo(archivo) {
    var nombre = archivo.name || '';
    var ext = (nombre.split('.').pop() || '').toLowerCase();
    var avisos = [];
    var p;
    if (ext === 'kmz') {
      p = archivo.arrayBuffer().then(leerKMZ).then(function (t) { return leerKML(t); });
    } else {
      p = archivo.text().then(function (t) {
        var s = t.replace(/^﻿/, '').trim();
        if (ext === 'gpx' || /<gpx[\s>]/i.test(s.slice(0, 2000))) return leerGPX(s);
        if (ext === 'kml' || /<kml[\s>]/i.test(s.slice(0, 2000))) return leerKML(s);
        if (ext === 'geojson' || ext === 'json' || s.charAt(0) === '{') {
          var obj;
          try { obj = JSON.parse(s); } catch (e) { throw new Error('El archivo no es JSON válido.'); }
          var r = normalizarGeoJSON(obj);
          if (r.convertidoDesdeCRTM05) avisos.push('Las coordenadas venían en CRTM05 y se convirtieron a WGS84.');
          return r.lineas;
        }
        throw new Error('Formato no reconocido. Usá GPX, KML, KMZ o GeoJSON.');
      });
    }
    return p.then(function (lineas) {
      var v = validar(lineas);
      if (!v.length) throw new Error('No encontré ninguna línea (track o ruta) en el archivo.');
      return { lineas: v, avisos: avisos };
    });
  }

  raiz.Importar = { leerArchivo: leerArchivo, leerGPX: leerGPX, leerKML: leerKML, leerKMZ: leerKMZ, normalizarGeoJSON: normalizarGeoJSON };
})(self);
