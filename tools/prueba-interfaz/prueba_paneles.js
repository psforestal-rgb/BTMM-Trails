const assert = require('node:assert/strict');
const geo = {};
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
class Cargador extends ResourceLoader { fetch(u, o) { const p = require('path').join(process.argv[2], u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); return Promise.resolve(require('fs').readFileSync(p)); } } const fs = require('fs'), path = require('path');
const raiz = process.argv[2]; const vc = new VirtualConsole(); const err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack||e).split('\n').slice(0,4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    w.isSecureContext = true;
    w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ ritmo: 1, hojaCompacta: true }));
    w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito, error) { Object.assign(geo, { exito, error }); return 7; },
      clearWatch(id) { geo.cancelado = id; } } });
  } });
const w = dom.window, $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
setTimeout(async () => {
  console.log('sin posición → inicio:', t('#h-inicio'), '| fin:', t('#h-fin'), '| lugar:', t('#h-lugar'));
  // Señal simulada sin solicitar ubicación real ni depender del reloj.
  assert.strictEqual(t('#h-etq-inicio'), 'Ida y vuelta');
  assert.strictEqual(t('#h-etq-fin'), 'Ida');
  assert.ok($('#perfil .p-linea') && !$('#perfil .p-yo'));
  assert.strictEqual(w.VisorPNLQ.ajustes.ritmo, 0);
  assert.strictEqual(geo.exito, undefined);
  $('#b-sendero').click();
  $('#lista-senderos [data-id="Barajas"]').click();
  const d = w.VisorPNLQ.estado.activo.datos;
  assert.strictEqual(t('#h-inicio .t-dist'), w.Nucleo.fmtDist(d.longitud * 2));
  assert.strictEqual(t('#h-inicio .t-tiempo'), '≈ ' + w.Nucleo.fmtTiempo(d.estad.tiempoIda + d.estad.tiempoVuelta));
  $('#b-ubicacion').click();
  const inicio = Date.now();
  let ahora = inicio;
  w.Date.now = () => ahora;
  const posicion = (seg, m, precision = 5, dx = 0) => {
    ahora = inicio + seg * 1000;
    const f = w.Nucleo.indicePerfil(d, m), i = Math.floor(f), k = f - i;
    const valor = v => v[i] + (v[i + 1] - v[i]) * k;
    geo.exito({timestamp: ahora, coords: {latitude: valor(d.perfil.lat), longitude: valor(d.perfil.lon) + dx,
      accuracy: precision, altitude: null, altitudeAccuracy: null, heading: null, speed: 0.75}});
  };
  posicion(0, 500);
  assert.strictEqual(t('#h-inicio .t-dist'), '500 m');
  assert.strictEqual(t('#h-etq-fin'), 'Al final');
  assert.ok($('#perfil .p-yo') && $('.yo-punto'));
  const previo = t('#h-fin .t-tiempo');
  for (let seg = 1; seg <= 60; seg++) posicion(seg, 500 + seg * 0.75);
  assert.match(t('#marcha'), /A tu ritmo/);
  assert.notStrictEqual(t('#h-fin .t-tiempo'), previo);
  console.log('GPS de prueba en Barajas:', t('#marcha'), '· al final', previo, '→', t('#h-fin .t-tiempo'));
  posicion(61, 546, 40);
  // GPS impreciso: el perfil marca el punto más cercano con un círculo hueco punteado, no el punto lleno
  assert.ok($('#perfil .p-yo.dudosa') && !$('#perfil .p-yo:not(.dudosa):not(.fuera)') && !$('#gps-estado').hidden);
  assert.match(t('#perfil .p-yo-t'), /GPS ±40 m/);
  assert.strictEqual(t('#h-etq-inicio'), 'Ida y vuelta');
  posicion(62, 547, 5, 0.008);
  assert.ok(!$('#perfil .p-yo') && /en línea recta/.test(t('#marcha'))); // a más de 500 m no se marca en el perfil
  assert.ok($('#fuera-sendero').hidden); // salto de una sola lectura: no avisa
  posicion(63, 548);
  assert.ok($('#perfil .p-yo') && $('#fuera-sendero').hidden);
  // Punto pegado: a ~11 m del trazado el punto azul queda sobre la línea
  const E = w.VisorPNLQ.estado;
  posicion(64, 549, 5, 0.0001);
  assert.ok(E.proy.dist > 5 && E.proy.dist <= 25, 'dist ' + E.proy.dist);
  assert.strictEqual(JSON.stringify(E.marca), JSON.stringify([E.proy.punto[1], E.proy.punto[0]]));
  assert.ok($('.yo.adherido'));
  $('#b-menu').click(); $('#chk-adherir').click();
  assert.strictEqual(JSON.stringify(E.marca), JSON.stringify([E.posicion.lat, E.posicion.lon]));
  $('#chk-adherir').click(); $('#p-menu .cerrar').click();
  // Salida del sendero (~45 m al este): perfil con punto hueco y aviso solo tras 10 s seguidos
  // El filtro de posición acerca la lectura en pocos segundos: se cuenta desde la primera estimación a más de 25 m
  let salida = null;
  for (let seg = 65; seg <= 79; seg++) {
    posicion(seg, 550, 5, 0.0004);
    if (salida === null && E.proy.dist > 25) salida = seg;
    if (salida !== null && seg < salida + 10) assert.ok($('#fuera-sendero').hidden, 'aviso antes de 10 s: ' + seg);
  }
  assert.ok(salida !== null && salida <= 69, 'salida ' + salida);
  assert.ok($('#perfil .p-yo.fuera') && /Estás a \d+ m/.test(t('#perfil .p-yo-t')));
  assert.ok(!$('#fuera-sendero').hidden);
  assert.match(t('#fs-texto'), /Está prohibido salir de los senderos/);
  $('#fs-cerrar').click();
  assert.ok($('#fuera-sendero').hidden);
  for (let seg = 80; seg <= 90; seg++) posicion(seg, 550, 5, 0.0004);
  assert.ok($('#fuera-sendero').hidden); // cerrado: no vuelve mientras siga fuera
  for (let seg = 91; seg <= 95; seg++) posicion(seg, 551);
  assert.ok(E.proy.dist <= 20, 'regreso ' + E.proy.dist);
  for (let seg = 96; seg <= 115; seg++) posicion(seg, 552, 5, 0.0004);
  assert.ok(!$('#fuera-sendero').hidden); // salida nueva tras volver: aparece de nuevo
  for (let seg = 116; seg <= 120; seg++) posicion(seg, 553);
  assert.ok($('#fuera-sendero').hidden); // regreso a 20 m o menos: se oculta solo
  console.log('ok   perfil fuera del sendero, punto pegado y aviso de salida con Cerrar');
  ahora += 31000;
  w.document.dispatchEvent(new w.Event('visibilitychange'));
  assert.ok(!$('#perfil .p-yo') && !$('.yo-punto'));
  $('#b-menu').click();
  $('#b-detener').click();
  assert.strictEqual(geo.cancelado, 7);
  posicion(100, 570);
  assert.ok(!$('#perfil .p-yo') && !$('.yo-punto'));
  $('#b-ubicacion').click();
  geo.error({code: 1});
  assert.match(t('#gps-estado'), /denegada/);
  assert.strictEqual(w.VisorPNLQ.estado.vigilancia, null);
  assert.ok(!w.localStorage.getItem('pnlq-visor-ajustes').includes('latitude'));
  w.Date.now = Date.now;
  console.log('ok   GPS impreciso, alejado, vencido, detenido y denegado');
  $('#b-menu').click(); $('#b-info').click(); console.log('info visible:', !$('#p-info').hidden, '|', t('#i-senderos').slice(0, 300), '|', t('#i-version'));
  $('#p-info .cerrar').click(); console.log('info cerrado:', $('#p-info').hidden, 'velo', $('#velo').hidden);
  $('#b-menu').click(); $('#b-capas').click(); console.log('capas visible:', !$('#p-capas').hidden, [...w.document.querySelectorAll('#p-capas input')].map(i => i.name + '=' + i.value + (i.checked ? '*' : '')).join(' '));
  $('#p-capas .cerrar').click();
  $('#b-sendero').click(); const bs = [...w.document.querySelectorAll('#p-senderos button:not(.cerrar)')]; console.log('selector:', bs.length);
  bs[4].click(); console.log('elegido:', t('#h-nombre'), '| chip:', t('#b-sendero'), '| panel cerrado:', $('#p-senderos').hidden);
  console.log('hoja compacta al abrir:', $('#hoja').classList.contains('compacta'), '| botón:', t('#h-mas'));
  w.document.querySelector('input[name="ritmo"][value="0.6"]').click(); console.log('ritmo lenta →', t('#h-fin'), '|', t('#ritmo-nota'));
  w.document.querySelector('input[name="ritmo"][value="1.2"]').click(); console.log('ritmo rápida →', t('#h-fin'), '|', t('#ritmo-nota'));
  $('#h-mas').click(); console.log('hoja compacta tras tocar Perfil:', $('#hoja').classList.contains('compacta'), '| botón:', t('#h-mas'));
  $('#h-mas').click(); console.log('hoja compacta tras reabrir el perfil:', $('#hoja').classList.contains('compacta'));
  // importar GPX
  const gpx = '<?xml version="1.0"?><gpx version="1.1" creator="x"><trk><name>Prueba GPX</name><trkseg>' +
    [[-83.818, 9.614, 3000], [-83.817, 9.615, 3010], [-83.816, 9.616, 3030], [-83.815, 9.617, 3040]].map(p => `<trkpt lat="${p[1]}" lon="${p[0]}"><ele>${p[2]}</ele></trkpt>`).join('') + '</trkseg></trk></gpx>';
  const f = new w.File([gpx], 'prueba.gpx', { type: 'application/gpx+xml' });
  if (!f.text) f.text = () => Promise.resolve(gpx);
  Object.defineProperty($('#archivo'), 'files', { value: [f], configurable: true });
  $('#archivo').dispatchEvent(new w.Event('change'));
  await new Promise(r => setTimeout(r, 800));
  console.log('importado:', t('#h-nombre'), '|', t('#h-tipo'), '|', t('#h-resumen'), '| aviso:', t('#aviso'), '| guardado:', (w.localStorage.getItem('pnlq-visor-importados') || '').length, 'bytes');
  console.log('chk elev visible:', !$('#h-elev-archivo').hidden, 'borrar visible:', !$('#h-borrar').hidden);
  console.log('ERRORES:', err.length ? err.join('\n') : 'ninguno'); process.exit(err.length ? 1 : 0);
}, 3000);
