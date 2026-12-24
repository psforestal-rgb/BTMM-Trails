// Punto de referencia B (final de Barajas sobre Ojo de Agua) en jsdom: posición, marcador, ventana, perfil y título de F.
// Uso: node prueba_referencias.js <raíz del visor> [parque]
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2], parque = process.argv[3] || 'quetzales';
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const vc = new VirtualConsole(), err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=' + parque, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
    w.isSecureContext = true;
    w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
  } });
const w = dom.window, $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
const elegir = id => { $('#b-sendero').click(); $('#lista-senderos [data-id="' + id + '"]').click(); };
setTimeout(() => {
  const E = w.VisorPNLQ.estado, N = w.Nucleo;
  if (parque === 'tapanti') {
    assert.strictEqual(E.referencias.length, 0);
    assert.ok(!$('.referencia') && !$('#perfil .p-ref-t'));
    console.log('ok   Tapantí sin puntos de referencia');
  } else {
    assert.strictEqual(E.referencias.length, 1);
    const r = E.referencias[0], oa = E.senderos.find(s => s.id === 'Ojo de Agua'), ba = E.senderos.find(s => s.id === 'Barajas');
    const finB = ba.datos.coords[ba.datos.coords.length - 1];
    assert.strictEqual(r.letra, 'B'); assert.strictEqual(r.sobre, oa); assert.strictEqual(r.de, ba);
    assert.deepStrictEqual([r.lon, r.lat], [finB[0], finB[1]]);
    const pr = N.proyectar(oa.datos, r.lon, r.lat);
    assert.ok(pr.dist <= 3, 'distancia a Ojo de Agua ' + pr.dist);
    assert.ok(r.s > 830 && r.s < 865, 's ' + r.s);
    assert.strictEqual(t('.referencia b'), 'B');
    r.marcador.openPopup();
    const pop = w.document.createElement('div'); pop.innerHTML = r.marcador.getPopup().getContent();
    const txtPop = pop.textContent;
    assert.match(txtPop, /^B · Final de Barajas/);
    assert.ok(txtPop.includes('sobre Ojo de Agua, a ' + N.fmtDist(r.s) + ' del inicio de Ojo de Agua y a ' + N.fmtDist(oa.datos.longitud - r.s) + ' de su final'), txtPop);
    r.marcador.closePopup();
    console.log('ok   punto B en el final de Barajas, a ' + pr.dist.toFixed(1) + ' m de Ojo de Agua · ' + txtPop);
    elegir('Ojo de Agua');
    assert.strictEqual(t('#perfil .p-ref-t'), 'B');
    const xr = parseFloat($('#perfil .p-ref').getAttribute('x1'));
    console.log('ok   perfil de Ojo de Agua con la marca B en x=' + xr);
    assert.ok(!$('.referencia.junto-extremo'), 'B apartada con Ojo de Agua activo');
    elegir('Barajas');
    // Con Barajas activo, la B también se ve en su perfil, en el final (x del borde derecho del perfil)
    assert.strictEqual(t('#perfil .p-ref-t'), 'B', 'B en el perfil de Barajas');
    const svg = $('#perfil'), anchoP = parseFloat(svg.getAttribute('viewBox').split(' ')[2]);
    const xb = parseFloat($('#perfil .p-ref').getAttribute('x1'));
    assert.ok(Math.abs(xb - (anchoP - 10)) < 0.2, 'B en el final del perfil de Barajas: x=' + xb + ' de ' + anchoP);
    // En el mapa, la B queda encima de la F y apartada de su círculo
    assert.ok($('.referencia.junto-extremo'), 'B sin apartar del círculo F');
    // El puntito de la B no tapa la letra F (en jsdom se comprueba la regla del CSS)
    assert.match(require('fs').readFileSync(process.argv[2] + '/css/estilos.css', 'utf8'), /\.referencia\.junto-extremo i\{display:none\}/);
    const zB = parseInt($('.referencia').style.zIndex, 10);
    const zF = Math.max(...[...w.document.querySelectorAll('.extremo')].map(e => parseInt(e.style.zIndex, 10)));
    assert.ok(zB > zF, 'B debajo de F: ' + zB + ' ≤ ' + zF);
    console.log('ok   Barajas: B en su perfil (x=' + xb + ') y encima de F en el mapa');
    const titulos = [...w.document.querySelectorAll('.leaflet-marker-icon')].map(e => e.getAttribute('title')).filter(Boolean);
    assert.ok(titulos.includes('Final · punto B sobre Ojo de Agua'), titulos.join(' | '));
    assert.ok($('.referencia'), 'el punto B desapareció al elegir Barajas');
    console.log('ok   Barajas: su F dice «' + 'Final · punto B sobre Ojo de Agua' + '» y la B sigue en el mapa');
    elegir('Zeledonia');
    assert.ok(!$('#perfil .p-ref-t') && $('.referencia') && !$('.referencia.junto-extremo'));
    console.log('ok   Zeledonia: sin B en su perfil, B visible en el mapa');
  }
  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
}, 2500);
