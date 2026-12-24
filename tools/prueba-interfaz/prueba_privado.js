// Aviso de propiedad privada al pasar más de 25 m el final de Ojo de Agua, en jsdom.
// Uso: node prueba_privado.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
function abrir(parque) {
  class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
  const vc = new VirtualConsole(), err = [];
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  const geo = {};
  const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=' + parque, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
      w.isSecureContext = true;
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ parque, seleccion: 'auto', ritmo: 1, ritmoAdaptable: true }));
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito) { Object.assign(geo, { exito }); return 7; }, clearWatch() {} } });
    } });
  return { w: dom.window, err, geo };
}
const espera = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const { w, err, geo } = abrir('quetzales');
  await espera(2500);
  const $ = s => w.document.querySelector(s), E = w.VisorPNLQ.estado, N = w.Nucleo;
  $('#b-ubicacion').click();
  let ahora = Date.now(); w.Date.now = () => ahora;
  const oa = E.senderos.find(s => s.id === 'Ojo de Agua'), d = oa.datos, L = d.longitud;
  const punto = m => { const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, v = a => i >= a.length - 1 ? a[a.length - 1] : a[i] + (a[i + 1] - a[i]) * k; return [v(d.perfil.lon), v(d.perfil.lat)]; };
  // Más allá de un extremo, siguiendo la dirección de sus últimos 10 m
  const mas = (extremo, m) => {
    const a = extremo === 'fin' ? punto(L - 10) : punto(10), b = extremo === 'fin' ? punto(L) : punto(0);
    const k = m / 10; return [b[0] + (b[0] - a[0]) * k, b[1] + (b[1] - a[1]) * k];
  };
  const leerP = (p, prec = 5) => { ahora += 1000; geo.exito({ timestamp: ahora, coords: { latitude: p[1], longitude: p[0], accuracy: prec, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } }); };
  const caminar = (m0, m1, paso = 1.2) => { const dir = m1 > m0 ? 1 : -1; for (let m = m0; dir * (m1 - m) > 0; m += dir * paso) leerP(punto(m)); };
  const aviso = () => !$('#fuera-sendero').hidden;
  const titulo = () => $('#fs-titulo').textContent;
  try {
    // Quien llega por fuera (sin venir por el sendero) no recibe el aviso
    for (let i = 0; i < 2; i++) leerP(mas('fin', 40 + i));
    for (let i = 0; i < 15; i++) leerP(mas('fin', 40 + i * 0.3));
    assert.ok(!aviso(), 'aviso sin haber venido por el sendero');
    console.log('ok   sin aviso para quien no venía por el sendero');
    // Por el sendero hasta el final y 40 m más allá
    for (let i = 0; i < 2; i++) leerP(punto(L - 300));
    caminar(L - 300, L);
    assert.ok(!aviso(), 'aviso sobre el sendero');
    for (let m = 1; m <= 24; m += 1.2) leerP(mas('fin', m));
    for (let i = 0; i < 12; i++) leerP(mas('fin', 24));
    assert.ok(!aviso(), 'aviso a menos de 25 m del final');
    for (let m = 28; m <= 40; m += 4) leerP(mas('fin', m)); // 4 lecturas a más de 25 m
    for (let i = 0; i < 4; i++) leerP(mas('fin', 40));
    assert.ok(!aviso(), 'aviso antes de 10 s');
    for (let i = 0; i < 10; i++) leerP(mas('fin', 40));
    assert.ok(aviso(), 'sin aviso a 40 m del final tras 10 s');
    assert.strictEqual(titulo(), 'Propiedad privada');
    assert.match($('#fs-texto').textContent, /^Pasaste el final del sendero Ojo de Agua: estás a (39|40|41) m\. Desde aquí el camino sigue por propiedad privada\. Regresá al sendero\.$/);
    console.log('ok   aviso a 40 m del final: ' + $('#fs-texto').textContent);
    // Volver al sendero lo quita
    for (let m = 40; m >= 0; m -= 1.2) leerP(mas('fin', m));
    leerP(punto(L - 5)); leerP(punto(L - 8));
    assert.ok(!aviso(), 'el aviso sigue de vuelta en el sendero');
    console.log('ok   de vuelta en el sendero, sin aviso');
    // Cerrar lo deja cerrado mientras siga allá; al volver al sendero y salir otra vez, reaparece
    for (let m = 0; m <= 40; m += 1.2) leerP(mas('fin', m));
    for (let i = 0; i < 12; i++) leerP(mas('fin', 40));
    assert.ok(aviso());
    $('#fs-cerrar').click();
    for (let i = 0; i < 15; i++) leerP(mas('fin', 42));
    assert.ok(!aviso(), 'reapareció tras cerrarlo');
    for (let m = 42; m >= 0; m -= 1.2) leerP(mas('fin', m));
    leerP(punto(L - 5)); leerP(punto(L - 8));
    for (let m = 0; m <= 40; m += 1.2) leerP(mas('fin', m));
    for (let i = 0; i < 12; i++) leerP(mas('fin', 40));
    assert.ok(aviso() && titulo() === 'Propiedad privada', 'no reapareció al salir otra vez');
    console.log('ok   cerrar lo oculta hasta volver al sendero y salir otra vez');
    // Más allá del inicio (el acceso) no hay aviso de ningún tipo
    for (let m = 40; m >= 0; m -= 1.2) leerP(mas('fin', m));
    caminar(L, 0, 6);
    for (let m = 1; m <= 45; m += 1.2) leerP(mas('inicio', m));
    for (let i = 0; i < 15; i++) leerP(mas('inicio', 45));
    assert.ok(!aviso(), 'aviso más allá del inicio');
    console.log('ok   sin aviso más allá del inicio (acceso)');
    // El aviso de salida del sendero sigue con su título
    caminar(0, 600, 6);
    const p = punto(600), q = punto(603), nx = -(q[1] - p[1]), ny = (q[0] - p[0]) * Math.cos(p[1] * Math.PI / 180);
    const n = Math.hypot(nx, ny), off = m => [p[0] + nx / n * m / (111320 * Math.cos(p[1] * Math.PI / 180)), p[1] + ny / n * m / 110574];
    for (let m = 0; m <= 40; m += 1.2) leerP(off(m));
    for (let i = 0; i < 12; i++) leerP(off(40));
    if (aviso()) { assert.strictEqual(titulo(), 'Fuera del sendero'); console.log('ok   el aviso de salida al costado del sendero conserva su título'); }
    else console.log('nota el punto al costado quedó cerca de otro sendero: sin aviso de salida');
  } catch (e) { err.push(String(e.stack || e)); }
  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  w.close();
  process.exit(0);
})();
