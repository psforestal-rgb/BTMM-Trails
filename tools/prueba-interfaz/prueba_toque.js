// Toque en el mapa en jsdom: fuera de los senderos no abre nada; sobre un sendero lo elige y abre una ventana en el
// punto más cercano con distancia y tiempo a inicio y final y la altitud, sin coordenadas. Las vías no abren ventana.
// Uso: node prueba_toque.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const vc = new VirtualConsole(), err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
const w = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?sinbienvenida&parque=quetzales', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
    w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ parque: 'quetzales', seleccion: 'auto', ritmo: 1 }));
    w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
  } }).window;
const $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
const espera = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  try {
    await espera(2500);
    const V = w.VisorPNLQ, E = V.estado, N = w.Nucleo, L = w.L;
    // 1) Toque fuera de los senderos: nada
    V.mapa.fire('click', { latlng: L.latLng(9.59, -83.85), originalEvent: {} });
    assert.ok(!$('.leaflet-popup'), 'se abrió una ventana fuera del sendero');
    // 2) Toque sobre Barajas a 300 m del inicio, 4 m al lado de la línea
    const ba = E.senderos.find(s => s.id === 'Barajas'), d = ba.datos;
    const f = N.indicePerfil(d, 300), i = Math.floor(f), k = f - i, v = a => a[i] + (a[i + 1] - a[i]) * k;
    const lon = v(d.perfil.lon) + 0.00004, lat = v(d.perfil.lat);
    ba.toque.fire('click', { latlng: L.latLng(lat, lon), originalEvent: {} });
    assert.ok($('.leaflet-popup.popup-punto'), 'no se abrió la ventana del punto');
    assert.strictEqual(E.activo.id, 'Barajas', 'no eligió Barajas');
    const txt = t('.popup-punto .leaflet-popup-content');
    assert.match(txt, /^Barajas/);
    assert.match(txt, /Al inicio \(I\)\s*\d+ m · ≈ \d+ min/);
    assert.match(txt, /Al final \(B\)\s*[\d,]+ (m|km) · ≈ \d+ min/);
    assert.match(txt, /Altitud\s*≈ [\d  ]+ m/);
    assert.doesNotMatch(txt, /CRTM05|WGS84|\d+\.\d{5}/, 'muestra coordenadas');
    const P = E.ultimoPunto;
    assert.ok(Math.abs(P.s - 300) < 6, 's del punto ' + P.s);
    const ll = $('.leaflet-popup') && V.mapa._popup.getLatLng();
    const pr = N.proyectar(d, ll.lng, ll.lat);
    assert.ok(pr.dist < 0.5, 'la ventana no está sobre la línea: ' + pr.dist);
    // Las distancias coinciden con el cálculo del núcleo a ritmo normal (sin desvíos visitados el mirador cuenta al final)
    const ref = N.haciaExtremos(d, P.s, 1);
    assert.ok(Math.abs(P.valores.inicio.distancia - ref.inicio.distancia) < 0.5 && Math.abs(P.valores.fin.distancia - ref.fin.distancia) < 0.5);
    console.log('ok   toque en Barajas: ' + txt);
    // 3) Dentro del desvío al Mirador, el título lo nombra
    const dv = ba.desvios[0], m = (dv.a + dv.punta) / 2, f2 = N.indicePerfil(d, m), i2 = Math.floor(f2), k2 = f2 - i2, v2 = a => a[i2] + (a[i2 + 1] - a[i2]) * k2;
    ba.toque.fire('click', { latlng: L.latLng(v2(d.perfil.lat), v2(d.perfil.lon)), originalEvent: {} });
    assert.match(t('.popup-punto .pt-titulo'), /^Barajas · Mirador/);
    // 4) Ojo de Agua: final con su letra F; un toque fuera cierra la ventana
    const oa = E.senderos.find(s => s.id === 'Ojo de Agua'), q = oa.datos.coords[Math.floor(oa.datos.coords.length / 2)];
    oa.toque.fire('click', { latlng: L.latLng(q[1], q[0]), originalEvent: {} });
    assert.strictEqual(E.activo.id, 'Ojo de Agua');
    assert.match(t('.popup-punto .leaflet-popup-content'), /^Ojo de Agua.*Al inicio \(I\).*Al final \(F\)/);
    V.mapa.fire('preclick', { latlng: L.latLng(9.59, -83.85) }); V.mapa.fire('click', { latlng: L.latLng(9.59, -83.85), originalEvent: {} });
    assert.ok(!$('.leaflet-popup'), 'el toque fuera no cerró la ventana');
    console.log('ok   desvío nombrado, letra F en Ojo de Agua y el toque fuera cierra la ventana');
  } catch (e) { err.push(String(e.stack || e).split('\n').slice(0, 3).join(' / ')); }
  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
})();
