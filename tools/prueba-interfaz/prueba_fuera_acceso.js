// Aviso «Fuera del sendero» solo después de avanzar 25 m por el sendero desde su inicio de acceso (1.22.0).
// Los Quetzales, Ojo de Agua (inicio de acceso): en los primeros 25 m, salir hacia un costado no avisa (es la zona del
// acceso: camino, parqueo); pasados los 25 m, sí, tras 10 s; al volver a la zona de acceso por el sendero y salir hacia
// un costado tampoco avisa. Tapantí, Oropéndola (inicio en un empalme, sin zona de acceso): avisa como siempre.
// Uso: node prueba_fuera_acceso.js <raíz del visor>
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
  const fallas = [];
  for (const [parque, id, conZona] of [['quetzales', 'Ojo de Agua', true], ['tapanti', 'Oropendola', false]]) {
    const { w, err, geo } = abrir(parque);
    await espera(2500);
    const $ = s => w.document.querySelector(s), E = w.VisorPNLQ.estado, N = w.Nucleo;
    $('#b-ubicacion').click();
    let ahora = Date.now(); w.Date.now = () => ahora;
    const s = E.senderos.find(x => x.id === id), d = s.datos, L = d.longitud;
    const punto = m => { const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, v = a => i >= a.length - 1 ? a[a.length - 1] : a[i] + (a[i + 1] - a[i]) * k; return [v(d.perfil.lon), v(d.perfil.lat)]; };
    // A m metros del inicio y h metros hacia un costado (perpendicular al sendero en ese punto)
    const costado = (m, h) => {
      const a = punto(Math.max(0, m - 2)), b = punto(Math.min(L, m + 2)), p = punto(m);
      const kx = 111320 * Math.cos(p[1] * Math.PI / 180), ky = 110574;
      let dx = (b[0] - a[0]) * kx, dy = (b[1] - a[1]) * ky; const n = Math.hypot(dx, dy); dx /= n; dy /= n;
      return [p[0] + (-dy * h) / kx, p[1] + (dx * h) / ky];
    };
    const leerP = (p, prec = 5) => { ahora += 1000; geo.exito({ timestamp: ahora, coords: { latitude: p[1], longitude: p[0], accuracy: prec, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } }); };
    const caminar = (m0, m1, paso = 1.2) => { const dir = m1 > m0 ? 1 : -1; for (let m = m0; dir * (m1 - m) > 0; m += dir * paso) leerP(punto(m)); leerP(punto(m1)); };
    const salir = (m, h, n = 16) => { for (let i = 0; i < 2; i++) leerP(costado(m, h)); for (let i = 0; i < n; i++) leerP(costado(m, h)); };
    const aviso = () => !$('#fuera-sendero').hidden && $('#fs-titulo').textContent === 'Fuera del sendero';
    try {
      // El lado elegido para salir no debe acercarse a otro sendero: se prueba a la izquierda y a la derecha
      const lejos = (m, h) => { const p = costado(m, h); return E.senderos.filter(x => x.oficial).every(x => N.proyectar(x.datos, p[0], p[1]).dist > 30); };
      const lado = m => lejos(m, 40) ? 40 : -40;
      // 1) Desde el inicio, 15 m por el sendero y salir 40 m hacia un costado
      for (let i = 0; i < 3; i++) leerP(punto(0));
      caminar(0, 15);
      salir(12, lado(12));
      if (conZona) assert.ok(!aviso(), id + ': avisó en los primeros 25 m desde el acceso');
      else assert.ok(aviso(), id + ': sin aviso cerca de un inicio en empalme');
      console.log('ok   ' + parque + ' ' + id + ': ' + (conZona ? 'sin aviso al salir en los primeros 25 m' : 'inicio en empalme: avisa igual'));
      // 2) Volver, caminar hasta 60 m y salir: avisa tras 10 s
      $('#fs-cerrar').click(); w.VisorPNLQ.estado.vigia.reiniciar();
      for (let i = 0; i < 3; i++) leerP(punto(12));
      caminar(12, 60);
      salir(55, lado(55), 4);
      assert.ok(!aviso(), id + ': avisó antes de 10 s');
      salir(55, lado(55), 10);
      assert.ok(aviso(), id + ': sin aviso a 40 m pasados los 25 m');
      console.log('ok   ' + parque + ' ' + id + ': pasados los 25 m, avisa tras 10 s fuera');
      if (conZona) {
        // 3) Volver al sendero, regresar a los primeros metros y salir hacia el acceso: sin aviso
        for (let i = 0; i < 3; i++) leerP(punto(55));
        assert.ok(!aviso(), id + ': el aviso siguió al volver');
        caminar(55, 10);
        salir(10, lado(10));
        assert.ok(!aviso(), id + ': avisó al salir por la zona de acceso al volver');
        console.log('ok   ' + parque + ' ' + id + ': de regreso, salir en los primeros 25 m no avisa');
      }
      assert.deepStrictEqual(err, [], 'errores de la página');
    } catch (e) { fallas.push(e.message); console.log('MAL  ' + e.message); }
    w.close();
  }
  console.log(fallas.length ? fallas.length + ' fallas' : 'ERRORES: ninguno');
  process.exit(fallas.length ? 1 : 0);
})();
