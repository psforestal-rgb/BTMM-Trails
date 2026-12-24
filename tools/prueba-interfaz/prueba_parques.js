// Prueba del cambio de parque en jsdom: datos por parque, selector, textos, importados y aviso de ubicación.
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
function abrir(consulta, ajustes, importados) {
  const vc = new VirtualConsole(), err = [], geo = {};
  vc.on('jsdomError', e => { if (!/getContext|navigation/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html' + consulta,
    runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
      w.isSecureContext = true;
      if (ajustes) w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify(ajustes));
      if (importados) w.localStorage.setItem('pnlq-visor-importados', JSON.stringify(importados));
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito, error) { Object.assign(geo, { exito, error }); return 7; }, clearWatch() {} } });
    } });
  return { w: dom.window, err, geo };
}
const igual = (a, b) => assert.strictEqual(JSON.stringify(a), JSON.stringify(b));
const espera = ms => new Promise(r => setTimeout(r, ms));
const linea = (lon, lat) => [[lon, lat], [lon + 0.002, lat + 0.001], [lon + 0.004, lat + 0.001]];
(async () => {
  // 1. Tapantí por dirección, con ajustes guardados de Los Quetzales (selección de un sendero de allá)
  const imp = (id, lon, lat) => ({ id, nombre: id, tipo: 'importado', oficial: false, coords: linea(lon, lat), props: {} });
  let { w, err, geo } = abrir('?parque=tapanti', { parque: 'quetzales', seleccion: 'Barajas', ritmoAdaptable: true, ritmo: 0 },
    [imp('imp-q', -83.82, 9.60), imp('imp-t', -83.79, 9.75), imp('imp-afuera', -84.10, 9.90)]);
  await espera(2500);
  let $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
  const E = w.VisorPNLQ.estado;
  assert.strictEqual(w.VisorPNLQ.parque, 'tapanti');
  igual(E.senderos.filter(s => s.oficial).map(s => s.id),
    ['Principal', 'Arboles_Caidos', 'Oropendola', 'Pava_Catarata', 'Mirador_Catarata']);
  igual(E.senderos.filter(s => !s.oficial).map(s => s.id), ['imp-t', 'imp-afuera']);
  assert.strictEqual(w.VisorPNLQ.ajustes.seleccion, 'auto');
  assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).parque, 'tapanti');
  assert.strictEqual(t('#b-parque-txt'), 'PN Tapantí');
  assert.strictEqual(w.document.title, 'Senderos · PN Tapantí');
  assert.strictEqual(t('#b-otro-parque-txt'), 'Ver PN Los Quetzales');
  assert.ok($('input[name="parque"][value="tapanti"]').checked && !$('input[name="parque"][value="quetzales"]').checked);
  // Límite del parque con su estilo y relieve de su carpeta
  const lim = Object.values(w.VisorPNLQ.mapa._layers).filter(l => l.feature && l.feature.properties && 'es_parque' in l.feature.properties);
  assert.ok(lim.some(l => l.feature.properties.es_parque && l.options.color === '#675377'), 'límite de Tapantí');
  assert.ok(Object.values(w.VisorPNLQ.mapa._layers).some(l => l._url === 'data/tapanti/relieve.jpg'));
  // Ramal: textos propios
  $('#b-sendero').click();
  assert.match(t('#lista-senderos [data-id="Mirador_Catarata"]'), /Solo desde el cruce con Principal/);
  // El desvío de Pava-Catarata es parte del sendero, de ida y vuelta
  assert.match(t('#lista-senderos [data-id="Pava_Catarata"]'), /^Pava-Catarata ?489 m .*Incluye ida y vuelta al final del desvío \(111 m\), solo a la ida$/);
  assert.ok(!/Solo desde el cruce/.test(t('#lista-senderos [data-id="Pava_Catarata"]')));
  $('#lista-senderos [data-id="Mirador_Catarata"]').click();
  assert.strictEqual(t('#b-sendero-txt'), 'Mirador de la Catarata');
  assert.strictEqual(t('#h-etq-fin'), 'Al mirador');
  assert.strictEqual(t('#marcha'), 'Empalme con Principal');
  // Fuentes y método
  $('#b-menu').click(); $('#b-info').click();
  assert.match(t('#i-trazados'), /^PN Tapantí\. .*17 de agosto de 2022/);
  assert.match(t('#i-limites'), /P24/);
  assert.strictEqual(t('#i-sep'), '107');
  assert.match(t('#i-inicio'), /entrada del parque/);
  console.log('Tapantí:', t('#i-senderos').slice(0, 160), '…');
  // Ubicación en Los Quetzales estando en Tapantí: aviso una vez
  $('.cerrar').click();
  $('#b-ubicacion').click();
  const ahora = Date.now();
  geo.exito({ timestamp: ahora, coords: { latitude: 9.608, longitude: -83.818, accuracy: 8, altitude: null, altitudeAccuracy: null, heading: null, speed: 0 } });
  assert.match(t('#aviso'), /Tu ubicación está en el PN Los Quetzales/);
  // Cambio con el selector: guarda el parque y la selección automática antes de recargar
  $('#b-sendero').click();
  $('input[name="parque"][value="quetzales"]').click();
  const guardado = JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes'));
  assert.strictEqual(guardado.parque, 'quetzales'); assert.strictEqual(guardado.seleccion, 'auto');
  igual(err, []);
  w.close();

  // 2. Sin parámetro: abre el parque guardado; Los Quetzales con sus 3 senderos (el mirador va dentro de Barajas)
  ({ w, err } = abrir('', guardado, [imp('imp-q', -83.82, 9.60), imp('imp-t', -83.79, 9.75)]));
  await espera(2500);
  $ = s => w.document.querySelector(s); t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
  assert.strictEqual(w.VisorPNLQ.parque, 'quetzales');
  igual(w.VisorPNLQ.estado.senderos.map(s => s.id), ['Ojo de Agua', 'Barajas', 'Zeledonia', 'imp-q']);
  assert.strictEqual(t('#b-parque-txt'), 'PN Los Quetzales');
  assert.strictEqual(t('#b-otro-parque-txt'), 'Ver PN Tapantí');
  $('#b-sendero').click();
  assert.match(t('#lista-senderos [data-id="Barajas"]'), /^Barajas ?1,35 km .*Incluye ida y vuelta al mirador \(119 m\)$/);
  $('#lista-senderos [data-id="Barajas"]').click();
  assert.strictEqual(t('#b-sendero-txt'), 'Barajas');
  // Punta del desvío en el mapa y en el perfil; ida 1,35 km, ida y vuelta sin repetir el mirador
  igual([...w.document.querySelectorAll('.leaflet-marker-icon.hito')].map(e => e.textContent), ['Mirador']);
  assert.match(t('#h-fin'), /1,35 km/); assert.match(t('#h-inicio'), /2,58 km/);
  assert.match(t('#h-resumen'), /sin repetir el desvío/);
  const B = w.VisorPNLQ.estado.activo;
  assert.strictEqual(B.desvios.length, 1);
  assert.ok(Math.abs(B.desvios[0].b - B.desvios[0].a - 119) < 1, 'desvío de 119 m');
  $('#b-menu').click(); $('#b-info').click();
  assert.match(t('#i-trazados'), /GPSMAP 65s/); assert.match(t('#i-limites'), /P28/);
  assert.match(t('#i-senderos'), /Barajas: 1,35 km con la ida y vuelta del desvío \(1,23 km sin él; antes 1,37 km\)/);
  // Botón de Opciones
  $('#b-otro-parque').click();
  assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).parque, 'tapanti');
  igual(err, []);
  console.log('ERRORES: ninguno');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
