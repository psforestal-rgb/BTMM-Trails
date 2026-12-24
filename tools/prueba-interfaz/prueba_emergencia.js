// Botón de emergencias en jsdom: texto aprobado, llamada al 9-1-1, ubicación para dictar (sin GPS, esperando,
// sobre Barajas y fuera del sendero), copiar y enviar por mensaje. Desde 1.18.0: foco en el 9-1-1 al abrir, «Ver la flecha
// en el mapa» y «Detener GPS» dentro de SOS.
// Uso: node prueba_emergencia.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const vc = new VirtualConsole(), err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
const geo = {}, portapapeles = [], compartido = [];
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=quetzales', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
    w.isSecureContext = true;
    w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ parque: 'quetzales', seleccion: 'auto', ritmo: 1, ritmoAdaptable: true }));
    w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito) { Object.assign(geo, { exito }); return 7; }, clearWatch() {} } });
    Object.defineProperty(w.navigator, 'clipboard', { value: { writeText(t) { portapapeles.push(t); return Promise.resolve(); } } });
    w.navigator.share = d => { compartido.push(d); return Promise.resolve(); };
  } });
const w = dom.window, $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
const espera = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await espera(2500);
  const E = w.VisorPNLQ.estado, N = w.Nucleo;
  assert.strictEqual(t('#b-emergencia'), 'SOS');
  $('#b-emergencia').click();
  assert.ok(!$('#p-emergencia').hidden);
  assert.strictEqual($('#e-911').getAttribute('href'), 'tel:911');
  assert.strictEqual(w.document.activeElement, $('#e-911'), 'al abrir SOS el foco no está en el 9-1-1');
  assert.ok($('#e-detener').hidden && $('#e-ver-flecha').hidden, 'Detener GPS o Ver la flecha visibles sin GPS');
  // Texto aprobado
  const texto = t('#p-emergencia');
  for (const frase of [
    'Llamar al 9-1-1', 'Desde un Android compatible, el 9-1-1 recibe tu ubicación durante la llamada. Desde iPhone todavía no, así que hay que dictarla.',
    'Tu ubicación para dictar', 'Si estás acompañado',
    'Una persona se queda con quien necesita ayuda. Si está herida, no la muevan, salvo que corra un peligro mayor.',
    'Otra persona llama al 9-1-1 y da la ubicación de esta pantalla. Si no hay señal, camina por el sendero hacia la salida hasta tenerla y vuelve a llamar.',
    'Mantengan a la persona abrigada y seca: en estos bosques de altura, la lluvia y el viento enfrían rápido.',
    'Si estás solo', 'Detenete y quedate en el sendero. No tomés atajos por el bosque ni bajés por quebradas.',
    'Llamá al 9-1-1. Si la llamada no entra, mandá tu ubicación por mensaje a alguien de confianza. El mensaje puede salir cuando aparezca señal.',
    'Si estás perdido o no podés caminar, quedate en un lugar visible, abrigate y usá un silbato o la luz del teléfono.',
    'Ahorrá batería: bajá el brillo y, cuando ya diste tu ubicación, tocá «Detener GPS».'
  ]) assert.ok(texto.includes(frase), 'falta: ' + frase);
  // Sin GPS
  assert.match(t('#e-ubicacion'), /^Sin ubicación: el GPS está apagado/);
  assert.ok(!$('#e-gps').hidden && $('#e-copiar').disabled && $('#e-enviar').disabled);
  $('#e-gps').click();
  assert.ok(geo.exito, 'no encendió el GPS');
  assert.match(t('#e-ubicacion'), /^Esperando una lectura del GPS/);
  assert.ok($('#e-gps').hidden);
  console.log('ok   texto aprobado completo, 9-1-1 con tel:911, sin GPS y esperando lectura');
  // Sobre Barajas a 300 m
  const ba = E.senderos.find(s => s.id === 'Barajas');
  let ahora = Date.now(); w.Date.now = () => ahora;
  const punto = (d, m, dx = 0) => { const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, v = a => a[i] + (a[i + 1] - a[i]) * k; return [v(d.perfil.lon) + dx, v(d.perfil.lat)]; };
  const leer = (m, dx) => { ahora += 1000; const p = punto(ba.datos, m, dx); geo.exito({ timestamp: ahora, coords: { latitude: p[1], longitude: p[0], accuracy: 6, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } }); return p; };
  let p; for (let i = 0; i < 10; i++) p = leer(300);
  const u = $('#e-ubicacion').textContent;
  const lineas = u.split('\n');
  assert.strictEqual(lineas[0], 'PN Los Quetzales, sendero Barajas.');
  assert.match(lineas[1], /^Salida por I: \d+ m \(≈ \d+ min\)\.$/);
  assert.ok(lineas[2].startsWith('Coordenadas: ' + E.posicion.lat.toFixed(6) + ', ' + E.posicion.lon.toFixed(6) + ' (WGS84, GPS ±6 m, '), lineas[2]);
  const en = N.CRTM05.adelante(E.posicion.lon, E.posicion.lat);
  assert.match(lineas[3], /^CRTM05: [\d\s ]+ E, [\d\s ]+ N\.$/);
  const este = parseInt(/^CRTM05: ([^E]+) E/.exec(lineas[3])[1].replace(/\D/g, ''));
  assert.ok(Math.abs(este - Math.round(en[0])) <= 1, 'CRTM05 E ' + este + ' vs ' + en[0]);
  assert.ok(!$('#e-copiar').disabled && !$('#e-enviar').disabled);
  $('#e-copiar').click(); await espera(20);
  assert.strictEqual(portapapeles[0], u);
  $('#e-enviar').click(); await espera(20);
  assert.strictEqual(compartido[0].text, u);
  console.log('ok   sobre Barajas:\n' + u.replace(/^/gm, '     '));
  // Con el GPS activo y la flecha dibujada: «Detener GPS» y «Ver la flecha en el mapa» visibles
  assert.ok(!$('#e-detener').hidden, '«Detener GPS» oculto con el GPS activo');
  assert.ok(E.flecha && !$('#e-ver-flecha').hidden, '«Ver la flecha en el mapa» oculto con la flecha dibujada');
  w.VisorPNLQ.mapa.setView([9.6, -83.8], 13);
  $('#e-ver-flecha').click();
  assert.ok($('#p-emergencia').hidden, '«Ver la flecha» no cerró SOS');
  assert.ok(E.siguiendo, '«Ver la flecha» no sigue la ubicación');
  await espera(400);
  const mp = w.VisorPNLQ.mapa, m = E.marca || [E.posicion.lat, E.posicion.lon];
  // centrarEn deja el punto en el centro del área libre (descontando la hoja y los botones), no en el centro exacto;
  // en jsdom el mapa no tiene tamaño real, así que se mide la distancia al centro
  assert.ok(mp.getZoom() >= 17 && mp.distance(mp.getCenter(), m) < 300, 'no centró en tu punto: ' + mp.distance(mp.getCenter(), m).toFixed(0) + ' m, zoom ' + mp.getZoom());
  assert.ok(w.document.querySelectorAll('.flecha-salida').length > 0, 'la flecha no sigue en el mapa');
  console.log('ok   «Ver la flecha en el mapa» cierra SOS, centra en tu punto (zoom ' + mp.getZoom() + ', a ' + mp.distance(mp.getCenter(), m).toFixed(0) + ' m del centro) y la flecha sigue');
  $('#b-emergencia').click();
  assert.strictEqual(w.document.activeElement, $('#e-911'));
  // Fuera del sendero (~110 m al este): sin «salida», con la distancia al sendero
  for (let i = 0; i < 15; i++) leer(300, 0.001);
  const u2 = $('#e-ubicacion').textContent.split('\n');
  assert.match(u2[1], /^A \d+ m del sendero .* en línea recta\.$/);
  console.log('ok   fuera del sendero: ' + u2[1]);
  // «Detener GPS» desde SOS: apaga el GPS, la ventana sigue abierta y el foco pasa a «Obtener mi ubicación»
  $('#e-detener').click();
  assert.strictEqual(E.vigilancia, null, 'no detuvo el GPS');
  assert.ok(!$('#p-emergencia').hidden, 'cerró SOS al detener el GPS');
  assert.ok($('#e-detener').hidden && !$('#e-gps').hidden);
  assert.strictEqual(w.document.activeElement, $('#e-gps'));
  assert.match(t('#e-ubicacion'), /^Sin ubicación: el GPS está apagado/);
  console.log('ok   «Detener GPS» en SOS apaga el GPS sin cerrar la ventana; el foco queda en «Obtener mi ubicación»');
  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
