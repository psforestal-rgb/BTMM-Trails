const assert = require('node:assert/strict');
const geo = {};
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
class Cargador extends ResourceLoader { fetch(u, o) { const p = require('path').join(process.argv[2], u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); return Promise.resolve(require('fs').readFileSync(p)); } } const fs = require('fs'), path = require('path');
const raiz = process.argv[2]; const vc = new VirtualConsole(); const err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack||e).split('\n').slice(0,4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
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
  // Sin ubicación: la ida lleva el desvío al mirador de ida y vuelta; la ida y vuelta lo cuenta una sola vez
  const desvios = w.VisorPNLQ.estado.activo.desvios, rc = w.Nucleo.recorridoCompleto(d, desvios);
  assert.strictEqual(desvios.length, 1);
  assert.strictEqual(t('#h-fin .t-dist'), w.Nucleo.fmtDist(d.longitud));
  assert.strictEqual(t('#h-inicio .t-dist'), w.Nucleo.fmtDist(2 * d.longitud - (desvios[0].b - desvios[0].a)));
  assert.strictEqual(t('#h-inicio .t-tiempo'), '≈ ' + w.Nucleo.fmtTiempo(rc.idaYVuelta.tiempo));
  assert.ok(rc.idaYVuelta.tiempo < d.estad.tiempoIda + d.estad.tiempoVuelta);
  assert.strictEqual(t('#perfil .p-hito-t'), 'Mirador');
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
  // Barajas es parte del circuito con Ojo de Agua: cada tarjeta suma el tramo de Ojo de Agua del empalme a la salida
  const Cc = w.VisorPNLQ.estado.circuito, emp = k => Cc.empalmes.find(e => e.sendero.id === 'Barajas' && e.extremo === k);
  const colaI = emp('inicio').s, colaF = emp('fin').s;
  posicion(0, 500);
  assert.strictEqual(t('#h-inicio .t-dist'), w.Nucleo.fmtDist(500 + colaI));
  assert.strictEqual(t('#h-etq-fin'), 'Salida por B');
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
  // Salto de una sola lectura a ~875 m: el punto se queda donde estaba (espera una segunda lectura) y no avisa
  const retenidasAntes = w.VisorPNLQ.estado.retenidas;
  posicion(62, 547, 5, 0.008);
  assert.strictEqual(w.VisorPNLQ.estado.retenidas, retenidasAntes + 1);
  assert.ok($('#perfil .p-yo') && $('.yo-punto') && !/en línea recta/.test(t('#marcha')));
  assert.ok($('#fuera-sendero').hidden);
  posicion(63, 548);
  assert.ok($('#perfil .p-yo') && $('#fuera-sendero').hidden);
  // Punto pegado: una lectura a ~22 m del trazado (el filtro la acerca a la estimación anterior) queda sobre la línea
  const E = w.VisorPNLQ.estado;
  posicion(64, 549, 5, 0.0002);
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
  // Caminata por el desvío al mirador (de ida hasta la punta y de vuelta): sin saltos entre ida y vuelta,
  // y las distancias a los extremos no repiten el desvío después de visitarlo
  const v = desvios[0], L = d.longitud;
  const leer = sel => { const x = t(sel).replace(/\s/g, ''); return /km$/.test(x) ? parseFloat(x.replace(',', '.')) * 1000 : parseFloat(x.replace('.', '')); };
  let seg = 121, sAnt = null, peorSalto = 0;
  // Primero quieto al empezar, para que el filtro de posición deje atrás la lectura anterior (a 400 m)
  for (; seg < 151; seg++) posicion(seg, v.a - 60);
  const control = {};
  for (let m = Math.round(v.a - 60); m <= Math.round(v.b + 40); m += 1.5, seg++) {
    posicion(seg, m);
    // En la punta la ida y la vuelta son el mismo lugar (s espejo 2·punta − s)
    const salto = Math.min(Math.abs(E.proy.s - sAnt), Math.abs(2 * v.punta - E.proy.s - sAnt));
    if (sAnt !== null && salto > peorSalto) { peorSalto = salto; if (salto > 6) console.log('salto en', m, sAnt, E.proy.s); }
    sAnt = E.proy.s;
    for (const k of [v.punta - 20, v.punta + 20, v.b + 30]) if (!control[k] && m >= k) control[k] = { m, s: E.proy.s, ini: leer('#h-inicio .t-dist'), fin: leer('#h-fin .t-dist') };
  }
  assert.ok(peorSalto <= 6, 'salto de s entre lecturas: ' + peorSalto.toFixed(1) + ' m');
  assert.ok(v.visitado, 'mirador visitado');
  const ida = control[v.punta - 20], vuelta = control[v.punta + 20], despues = control[v.b + 30];
  const cerca = (x, y, msg) => assert.ok(Math.abs(x - y) <= 12, msg + ': ' + x + ' vs ' + y);
  cerca(ida.ini, ida.m + colaI, 'ida, al inicio'); cerca(ida.fin, L - ida.m + colaF, 'ida, al final con la visita al mirador');
  cerca(vuelta.ini, 2 * v.punta - vuelta.m + colaI, 'vuelta, al inicio sin repetir el desvío'); cerca(vuelta.fin, L - vuelta.m + colaF, 'vuelta, al final');
  cerca(despues.ini, despues.m - (v.b - v.a) + colaI, 'después del desvío, al inicio sin él'); cerca(despues.fin, L - despues.m + colaF, 'después, al final');
  assert.ok($('#fuera-sendero').hidden, 'sin aviso de salida en el desvío');
  console.log('ok   desvío al mirador: ida', JSON.stringify(ida), 'vuelta', JSON.stringify(vuelta), 'después', JSON.stringify(despues));
  // Un salto lejano confirmado por una segunda lectura sí mueve el punto: a más de 500 m no se marca en el perfil
  posicion(seg, v.b + 40);
  posicion(seg + 1, v.b + 40, 5, 0.008);
  assert.ok($('#perfil .p-yo') && !/en línea recta/.test(t('#marcha')), 'una sola lectura lejana movió el punto');
  posicion(seg + 2, v.b + 40, 5, 0.008);
  assert.ok(!$('#perfil .p-yo') && /en línea recta/.test(t('#marcha')), 'el salto confirmado no movió el punto');
  assert.ok($('#fuera-sendero').hidden, 'aviso de salida tras un salto de 875 m'); // lejos de los extremos: no avisa
  console.log('ok   salto del GPS: una lectura se retiene, dos seguidas lo confirman');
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
  assert.match(t('#gps-estado'), /iPhone.*Localización.*Android.*Permisos → Ubicación.*«Mi ubicación»/, 'sin los pasos para volver a permitir la ubicación');
  assert.strictEqual(w.VisorPNLQ.estado.vigilancia, null);
  assert.ok(!w.localStorage.getItem('pnlq-visor-ajustes').includes('latitude'));
  w.Date.now = Date.now;
  console.log('ok   GPS impreciso, alejado, vencido, detenido y denegado');
  $('#b-menu').click(); $('#b-info').click(); console.log('info visible:', !$('#p-info').hidden, '|', t('#i-senderos').slice(0, 300), '|', t('#i-version'));
  $('#p-info .cerrar').click(); console.log('info cerrado:', $('#p-info').hidden, 'velo', $('#velo').hidden);
  $('#b-menu').click(); $('#b-capas').click(); console.log('capas visible:', !$('#p-capas').hidden, [...w.document.querySelectorAll('#p-capas input')].map(i => i.name + '=' + i.value + (i.checked ? '*' : '')).join(' '));
  $('#p-capas .cerrar').click();
  $('#b-sendero').click(); const bs = [...w.document.querySelectorAll('#p-senderos button:not(.cerrar)')]; console.log('selector:', bs.length);
  bs[bs.length - 1].click(); console.log('elegido:', t('#h-nombre'), '| chip:', t('#b-sendero'), '| panel cerrado:', $('#p-senderos').hidden);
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
