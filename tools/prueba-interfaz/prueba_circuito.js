// Circuito Barajas–Ojo de Agua en jsdom con GPS de prueba (±5 m, una lectura por segundo, 1,2 m/s):
//  1. Entrar por Barajas: Ojo de Agua 0→111 m, Barajas completo (con el mirador), Ojo de Agua desde B hasta el inicio.
//  2. Al revés: Ojo de Agua 0→B, Barajas de B a su inicio, Ojo de Agua 111→0 m.
//  3. Con Barajas elegido a mano: al seguir por Ojo de Agua desde B la selección pasa a Ojo de Agua sin aviso de salida.
// Comprueba el cambio de sendero en cada empalme, el sentido, la distancia a la salida y que el ritmo medido se conserva.
// Uso: node prueba_circuito.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const vc = new VirtualConsole(), err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
const geo = {};
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=quetzales', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
    w.isSecureContext = true;
    w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito, error) { Object.assign(geo, { exito, error }); return 7; }, clearWatch() {} } });
  } });
const w = dom.window, $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
const leer = sel => { const x = t(sel).replace(/\s/g, ''); return /km$/.test(x) ? parseFloat(x.replace(',', '.')) * 1000 : parseFloat(x.replace('.', '')); };
setTimeout(() => {
  const E = w.VisorPNLQ.estado, N = w.Nucleo;
  const cerca = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, msg + ': ' + a + ' vs ' + b);
  const oa = E.senderos.find(s => s.id === 'Ojo de Agua'), ba = E.senderos.find(s => s.id === 'Barajas');
  const C = E.circuito;
  assert.ok(C && C.salida === oa && C.empalmes.length === 2, 'circuito');
  const eI = C.empalmes.find(e => e.extremo === 'inicio'), eB = C.empalmes.find(e => e.extremo === 'fin');
  assert.strictEqual(eB.letra, 'B'); assert.strictEqual(eI.letra, null);
  console.log('empalmes: inicio de Barajas a ' + eI.s.toFixed(1) + ' m y B a ' + eB.s.toFixed(1) + ' m del inicio de Ojo de Agua');
  const LB = ba.datos.longitud;
  // Sin GPS, en Opciones: el circuito completo en los dos sentidos
  $('#b-sendero').click(); $('#lista-senderos [data-id="Barajas"]').click();
  const resumen = t('#h-resumen');
  const mc = /Circuito Barajas y Ojo de Agua desde la salida: ([\d,]+) km, ≈ (\d+) min entrando por Barajas o ≈ (\d+) min entrando por Ojo de Agua/.exec(resumen);
  assert.ok(mc, resumen);
  cerca(parseFloat(mc[1].replace(',', '.')) * 1000, eI.s + LB + eB.s, 10, 'largo del circuito');
  assert.ok(Math.abs(mc[2] - mc[3]) <= 5 && mc[2] > 20 && mc[2] < 80, 'tiempos del circuito ' + mc[2] + ' y ' + mc[3]);
  $('#b-sendero').click(); $('#lista-senderos [data-id="Ojo de Agua"]').click();
  assert.match(t('#h-resumen'), /Circuito Barajas y Ojo de Agua desde la salida/);
  $('#b-sendero').click(); $('#lista-senderos [data-id="Zeledonia"]').click();
  assert.doesNotMatch(t('#h-resumen'), /Circuito/);
  $('#b-sendero').click(); $('#lista-senderos [data-id="auto"]').click();
  assert.strictEqual(w.VisorPNLQ.ajustes.seleccion, 'auto');
  console.log('ok   plan sin GPS: ' + mc[0]);
  const inicio = Date.now(); let ahora = inicio, seg = 0;
  w.Date.now = () => ahora;
  const punto = (d, m) => { const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, v = a => i >= a.length - 1 ? a[a.length - 1] : a[i] + (a[i + 1] - a[i]) * k; return [v(d.perfil.lon), v(d.perfil.lat)]; };
  const leerGPS = (lon, lat) => { seg++; ahora = inicio + seg * 1000; geo.exito({ timestamp: ahora, coords: { latitude: lat, longitude: lon, accuracy: 5, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } }); };
  const avisos = () => { if (!$('#fuera-sendero').hidden) throw new Error('aviso de salida del sendero en el segundo ' + seg + ' (' + E.activo.nombre + ')'); };
  // Camina por `s` de m0 a m1 a 1,2 m/s; en cada lectura llama a cada(m)
  const caminar = (s, m0, m1, cada) => {
    const paso = m1 > m0 ? 1.2 : -1.2;
    for (let m = m0; paso > 0 ? m <= m1 : m >= m1; m += paso) { const p = punto(s.datos, m); leerGPS(p[0], p[1]); avisos(); if (cada) cada(m); }
  };
  const quieto = (s, m, n) => { const p = punto(s.datos, m); for (let i = 0; i < n; i++) leerGPS(p[0], p[1]); };
  $('#b-ubicacion').click();
  assert.ok(geo.exito, 'GPS sin iniciar');

  // ── 1. Entrar por Barajas ──
  let marcas = {};
  caminar(oa, 0, eI.s);
  assert.strictEqual(E.activo, oa);
  caminar(ba, 0, LB, m => {
    if (!marcas.entra && m >= 60) marcas.entra = { activo: E.activo.id, tr: E.transicion && E.transicion.empalme, etq: t('#h-etq-fin'), fin: leer('#h-fin .t-dist'), ini: leer('#h-inicio .t-dist'), nota: t('#h-fin .t-nota'), m };
    if (!marcas.medio && m >= 500) marcas.medio = { etq: t('#h-etq-fin'), etqI: t('#h-etq-inicio'), fin: leer('#h-fin .t-dist'), ini: leer('#h-inicio .t-dist'), tiempo: t('#h-fin .t-tiempo'), marcha: t('#marcha'), m, lugar: t('#h-lugar') };
  });
  assert.strictEqual(marcas.entra.activo, 'Barajas');
  assert.strictEqual(marcas.entra.tr, 'I');
  assert.strictEqual(marcas.entra.etq, 'Vas a la salida por B');
  const sB = E.proy.s;
  // Al final de Barajas por B (con el mirador aún por delante) y luego 846 m por Ojo de Agua
  cerca(marcas.entra.fin, (LB - marcas.entra.m) + eB.s, 15, 'entrando: a la salida por B');
  cerca(marcas.entra.ini, marcas.entra.m + eI.s, 12, 'entrando: a la salida por el inicio');
  assert.match(marcas.entra.nota, /^B a .*, luego 846 m por Ojo de Agua$/);
  cerca(marcas.medio.ini, marcas.medio.m + eI.s, 12, 'a mitad de Barajas, de regreso');
  assert.strictEqual(marcas.medio.etqI, 'Salida por I');
  assert.match(marcas.medio.marcha, /A tu ritmo/);
  console.log('ok   entrar por Barajas: ' + JSON.stringify(marcas.entra) + '\n     a mitad: ' + JSON.stringify(marcas.medio));
  // Pasa a Ojo de Agua en B y sigue hacia la salida
  marcas = {};
  caminar(oa, eB.s, 0, m => {
    if (!marcas.b && E.activo === oa) marcas.b = { m, tr: E.transicion.empalme, marcha: t('#marcha') };
    if (!marcas.vas && /Vas a la salida/.test(t('#h-etq-inicio'))) marcas.vas = { m, recorridos: eB.s - m, ini: leer('#h-inicio .t-dist'), tiempo: t('#h-inicio .t-tiempo') };
  });
  assert.ok(marcas.b && marcas.b.tr === 'B', 'no pasó a Ojo de Agua en B');
  assert.ok(marcas.b.m > eB.s - 30, 'cambio tardío a Ojo de Agua: a ' + (eB.s - marcas.b.m).toFixed(0) + ' m de B');
  assert.match(marcas.b.marcha, /A tu ritmo/, 'se perdió el ritmo medido al pasar a Ojo de Agua');
  assert.ok(marcas.vas && marcas.vas.recorridos <= 25, 'sentido hacia la salida tardío: ' + JSON.stringify(marcas.vas));
  cerca(marcas.vas.ini, marcas.vas.m, 6, 'a la salida por Ojo de Agua');
  assert.strictEqual(E.activo, oa);
  console.log('ok   B → Ojo de Agua: cambio a ' + (eB.s - marcas.b.m).toFixed(0) + ' m de B, ritmo conservado («' + marcas.b.marcha + '»), «Vas a la salida» tras ' + marcas.vas.recorridos.toFixed(0) + ' m: ' + JSON.stringify(marcas.vas));

  // ── 2. Al revés: entrar por Ojo de Agua ──
  quieto(oa, 0, 40);
  marcas = {};
  caminar(oa, 0, eB.s, m => { if (!marcas.oa && m >= 400) marcas.oa = { etq: t('#h-etq-fin'), activo: E.activo.id }; });
  assert.strictEqual(marcas.oa.activo, 'Ojo de Agua'); assert.strictEqual(marcas.oa.etq, 'Vas al final');
  caminar(ba, LB, 0, m => {
    if (!marcas.ba && E.activo === ba) marcas.ba = { m: LB - m, tr: E.transicion.empalme };
    if (!marcas.vas && /Vas a la salida por I/.test(t('#h-etq-inicio'))) marcas.vas = { recorridos: LB - m, ini: leer('#h-inicio .t-dist'), m };
    if (!marcas.medio && m <= 500) marcas.medio = { ini: leer('#h-inicio .t-dist'), fin: leer('#h-fin .t-dist'), etq: t('#h-etq-inicio'), etqF: t('#h-etq-fin'), m };
  });
  assert.strictEqual(marcas.ba.tr, 'B');
  assert.ok(marcas.ba.m <= 30, 'cambio tardío a Barajas');
  assert.ok(marcas.vas.recorridos <= 25, 'sentido tardío en Barajas al revés: ' + marcas.vas.recorridos);
  // El mirador ya se visitó en la primera vuelta (hace menos de 4 h): de regreso no se cuenta otra vez
  const v = ba.desvios[0];
  assert.ok(v.visitado, 'mirador sin visitar');
  cerca(marcas.vas.ini, marcas.vas.m - (marcas.vas.m > v.b ? v.b - v.a : 0) + eI.s, 12, 'al revés: a la salida por I');
  cerca(marcas.medio.ini, marcas.medio.m + eI.s, 12, 'al revés, a mitad');
  assert.strictEqual(marcas.medio.etq, 'Vas a la salida por I'); assert.strictEqual(marcas.medio.etqF, 'Salida por B');
  marcas.fin = {};
  caminar(oa, eI.s, 0, m => { if (!marcas.fin.tr && E.activo === oa) marcas.fin = { tr: E.transicion.empalme, m }; });
  assert.strictEqual(marcas.fin.tr, 'I');
  assert.match(t('#h-etq-inicio'), /Vas a la salida/);
  console.log('ok   al revés: Barajas desde B tras ' + marcas.ba.m.toFixed(0) + ' m, «Vas a la salida por I» tras ' + marcas.vas.recorridos.toFixed(0) + ' m; a mitad ' + JSON.stringify(marcas.medio));

  // ── 3. Barajas elegido a mano ──
  quieto(oa, 0, 40);
  $('#b-sendero').click(); $('#lista-senderos [data-id="Barajas"]').click();
  assert.strictEqual(w.VisorPNLQ.ajustes.seleccion, 'Barajas');
  caminar(oa, 0, eI.s); caminar(ba, 0, LB);
  marcas = {};
  caminar(oa, eB.s, eB.s - 200, m => { if (!marcas.sel && E.activo === oa) marcas.sel = { m: eB.s - m, sel: w.VisorPNLQ.ajustes.seleccion }; });
  assert.ok(marcas.sel, 'con Barajas elegido no pasó a Ojo de Agua');
  assert.strictEqual(marcas.sel.sel, 'Ojo de Agua');
  assert.match(t('#h-etq-inicio'), /Vas a la salida/);
  console.log('ok   selección fija: pasó a Ojo de Agua a ' + marcas.sel.m.toFixed(0) + ' m de B, sin aviso de salida');

  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
}, 2500);
