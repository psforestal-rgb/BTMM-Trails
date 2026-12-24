// Carretera Interamericana y camino a Providencia en jsdom: se cargan en Los Quetzales, se ocultan y vuelven con la casilla,
// no existen en Tapantí, llevan la atribución de OpenStreetMap y no cambian el sendero activo.
// Uso: node prueba_vias.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const err = [];
function abrir(parque) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  return new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?sinbienvenida&parque=' + parque, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ parque, seleccion: 'auto', ritmo: 1 }));
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
    } }).window;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  try {
    // Datos: dos vías, dentro de la extensión, con fuente y licencia
    const g = JSON.parse(fs.readFileSync(path.join(raiz, 'data/quetzales/vias.geojson'), 'utf8'));
    assert.deepStrictEqual(g.features.map(f => f.properties.id), ['interamericana', 'providencia']);
    assert.match(g.licencia, /OpenStreetMap.*ODbL/);
    g.features.forEach(f => { assert.match(f.properties.fuente, /OpenStreetMap/); f.geometry.coordinates.flat().forEach(c => assert.ok(c[0] >= -83.882 && c[0] <= -83.780 && c[1] >= 9.52 && c[1] <= 9.65, 'punto fuera: ' + c)); });
    const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');
    assert.ok(sw.includes("'data/quetzales/vias.geojson'"), 'vias.geojson no está en la precarga');
    // Los Quetzales
    let w = abrir('quetzales'), $ = s => w.document.querySelector(s);
    await espera(2500);
    const E = w.VisorPNLQ.estado;
    assert.deepStrictEqual(E.vias, ['interamericana', 'providencia']);
    assert.ok(!$('#o-vias').hidden && $('#chk-vias').checked);
    const rot = [...w.document.querySelectorAll('.rotulo-via span')].map(e => e.textContent);
    assert.deepStrictEqual(rot.sort(), ['Camino a Providencia', 'Interamericana (ruta 2)']);
    assert.match($('.leaflet-control-attribution').textContent, /OpenStreetMap/);
    const activo = E.activo && E.activo.id;
    $('#chk-vias').click();
    assert.strictEqual(w.document.querySelectorAll('.rotulo-via').length, 0, 'no se ocultaron');
    assert.doesNotMatch($('.leaflet-control-attribution').textContent, /Vías © OpenStreetMap/);
    assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).vias, false);
    $('#chk-vias').click();
    assert.strictEqual(w.document.querySelectorAll('.rotulo-via').length, 2, 'no volvieron');
    assert.strictEqual(E.activo && E.activo.id, activo, 'cambió el sendero activo');
    assert.ok(!E.senderos.some(s => /interamericana|providencia/i.test(s.id)), 'una vía entró como sendero');
    console.log('ok   Los Quetzales: dos vías con rótulos, casilla, atribución OSM y sin tocar los senderos');
    w.close();
    // Tapantí: sin vías ni casilla
    w = abrir('tapanti'); $ = s => w.document.querySelector(s);
    await espera(2000);
    assert.ok($('#o-vias').hidden, 'casilla visible en Tapantí');
    assert.strictEqual(w.document.querySelectorAll('.rotulo-via').length, 0);
    console.log('ok   Tapantí: sin vías ni casilla');
    w.close();
  } catch (e) { err.push(String(e.stack || e).split('\n').slice(0, 3).join(' / ')); }
  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
})();
