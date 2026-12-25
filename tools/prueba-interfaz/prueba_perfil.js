// Perfil que se actualiza por partes y flechas reutilizadas (1.23.0), en jsdom, en los 8 senderos de los dos parques
// y en un idioma de derecha a izquierda:
// - recorre cada sendero entero con el GPS, luego fuera del sendero, con GPS impreciso, con la lectura vencida y de
//   vuelta; cada 3 lecturas compara el SVG del perfil con el que se arma entero desde cero (deben ser idénticos);
// - durante las lecturas el perfil no se vuelve a armar entero (solo cambia la parte de tu punto);
// - con SOS abierto, las flechas hacia la salida son las que indica el estado (cantidad, rumbo y etiqueta) y no se
//   crean marcadores nuevos salvo cuando hacen falta más flechas que en la lectura anterior.
// Uso: node prueba_perfil.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
const espera = ms => new Promise(r => setTimeout(r, ms));

function abrir(parque, seleccion, idioma) {
  class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, new URL(u).pathname.slice(1)))); } }
  const vc = new VirtualConsole(), err = [], geo = {};
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=' + parque + (idioma ? '&idioma=' + idioma : ''), runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true });
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ parque, seleccion, ritmo: 1, ritmoAdaptable: true }));
      w.sessionStorage.setItem('pnlq-recarga-version', '1'); // sin bienvenida: directo al mapa
      w.isSecureContext = true;
      w.fetch = u => { const p = path.join(raiz, new URL(String(u), 'https://prueba.test/').pathname.slice(1)); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito) { geo.exito = exito; return 7; }, clearWatch() {} } });
    } });
  return { w: dom.window, err, geo };
}

async function recorrer(parque, id, idioma) {
  const { w, err, geo } = abrir(parque, id, idioma);
  await espera(2500);
  const $ = s => w.document.querySelector(s), V = w.VisorPNLQ, E = V.estado, N = w.Nucleo;
  assert.equal(E.activo.id, id, 'no se activó ' + id);
  const d = E.activo.datos, L = d.longitud;
  let t = Date.now(); w.Date.now = () => t;
  $('#b-ubicacion').click();
  const punto = (m, lado = 0) => {
    const f = N.indicePerfil(d, Math.max(0, Math.min(L, m))), i = Math.floor(f), k = f - i, j = Math.min(i + 1, d.perfil.lon.length - 1);
    const lon = d.perfil.lon[i] + (d.perfil.lon[j] - d.perfil.lon[i]) * k, lat = d.perfil.lat[i] + (d.perfil.lat[j] - d.perfil.lat[i]) * k;
    return [lon + lado / (111320 * Math.cos(lat * Math.PI / 180)), lat];
  };
  const leer = (m, lado = 0, prec = 5, paso = 1000) => {
    t += paso; const p = punto(m, lado);
    geo.exito({ timestamp: t, coords: { latitude: p[1], longitude: p[0], accuracy: prec, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } });
  };
  // El perfil completo no se vuelve a armar durante las lecturas
  const perfil = $('#perfil'), ih = Object.getOwnPropertyDescriptor(w.Element.prototype, 'innerHTML');
  let completos = 0, propios = 0;
  Object.defineProperty(perfil, 'innerHTML', { get: ih.get, set(v) { completos++; ih.set.call(this, v); }, configurable: true });
  let comparaciones = 0, n = 0;
  const comparar = (que) => {
    if (++n % 3) return;
    const antes = perfil.innerHTML;
    propios++; V.perfilCompleto();
    assert.equal(antes, perfil.innerHTML, id + ': el perfil por partes difiere del armado entero (' + que + ', lectura ' + n + ')');
    comparaciones++;
  };
  for (let i = 0; i < 4; i++) { leer(Math.min(10, L / 4)); comparar('inicio'); }
  // A lo largo del sendero, de 15 en 15 m (pasa por las referencias y los desvíos)
  for (let m = 10; m <= L; m += 15) { leer(m); comparar('sobre el sendero, ' + Math.round(m) + ' m'); }
  for (let i = 0; i < 4; i++) { leer(L); comparar('quieto en el final'); }
  // De vuelta a la mitad, quieto (sin cambios en el perfil)
  for (let m = L; m >= L / 2; m -= 15) { leer(m); comparar('regreso'); }
  for (let i = 0; i < 6; i++) { leer(L / 2); comparar('quieto'); }
  // Fuera del sendero (40 m al costado), con GPS impreciso y con la lectura vencida
  for (let i = 0; i < 14; i++) { leer(L / 2, 40 + i); comparar('fuera del sendero'); }
  for (let i = 0; i < 6; i++) { leer(L / 2, 0, 45); comparar('GPS impreciso'); }
  t += 31000; w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.ok(E.vencida, 'la lectura no venció');
  n = 2; comparar('lectura vencida');
  for (let i = 0; i < 6; i++) { leer(L / 2); comparar('de vuelta'); }
  const durante = completos - propios;
  // Flechas con SOS: lo dibujado coincide con el estado; con el mismo número de flechas no se crean marcadores nuevos
  $('#b-emergencia').click();
  let creados = 0; const om = w.L.marker;
  w.L.marker = function (a, op) { if (op && op.icon && op.icon.options.className === 'flecha-salida') creados++; return om.apply(this, arguments); };
  // Solo se crean marcadores cuando hacen falta más flechas que en la lectura anterior (cerca de un extremo caben menos)
  let previas = w.document.querySelectorAll('.flecha-salida').length, esperados = 0;
  for (let m = L / 2; m <= L / 2 + 60; m += 3) {
    leer(m);
    const fl = [...w.document.querySelectorAll('.flecha-salida')];
    esperados += Math.max(0, fl.length - previas); previas = fl.length;
    if (E.flecha) {
      assert.equal(fl.length, E.flecha.flechas, 'flechas dibujadas ' + fl.length + ' y en el estado ' + E.flecha.flechas);
      fl.forEach((f, k) => assert.equal(f.querySelector('i').style.transform, 'rotate(' + E.flecha.rumbos[k].toFixed(0) + 'deg)'));
      const etq = fl.map(f => f.querySelector('span')).filter(Boolean);
      assert.equal(etq.length, 1, 'la etiqueta de la flecha no está en una sola flecha');
      assert.equal(etq[0].textContent, E.flecha.etiqueta);
    } else assert.equal(fl.length, 0);
  }
  assert.equal(creados, esperados, 'se crearon ' + creados + ' marcadores de flecha y hacían falta ' + esperados);
  assert.deepEqual(err, []);
  w.close();
  return { comparaciones, durante };
}

(async () => {
  let fallos = 0;
  // Los 8 senderos oficiales, tomados de los datos de cada parque, y Barajas en hebreo (de derecha a izquierda)
  const ids = p => JSON.parse(fs.readFileSync(path.join(raiz, 'data/' + p + '/senderos.geojson'))).features.map(f => f.properties.id);
  const lista = ids('quetzales').map(i => ['quetzales', i]).concat(ids('tapanti').map(i => ['tapanti', i]));
  assert.equal(lista.length, 8, 'se esperaban 8 senderos y hay ' + lista.length);
  for (const [p, id, idioma] of lista.concat([['quetzales', 'Barajas', 'he']])) {
    const nombre = p + '/' + id + (idioma ? ' (' + idioma + ')' : '');
    try {
      const r = await recorrer(p, id, idioma);
      assert.equal(r.durante, 0, 'el perfil se armó entero ' + r.durante + ' veces durante las lecturas');
      console.log('ok   ' + nombre + ': ' + r.comparaciones + ' comparaciones con el perfil armado entero, todas idénticas; flechas reutilizadas');
    } catch (e) { fallos++; console.log('FALLA ' + nombre + ': ' + e.message); }
  }
  console.log(fallos ? '\n' + fallos + ' FALLAS' : '\nERRORES: ninguno');
  process.exit(fallos ? 1 : 0);
})();
