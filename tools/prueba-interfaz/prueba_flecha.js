// Flecha hacia la salida más rápida en jsdom: lado elegido, rumbo de las flechas a lo largo del sendero,
// salto de un desvío ya visitado, aparición al tocar SOS, ocultar desde SOS, «siempre visible» en GPS y batería y GPS impreciso.
// Los Quetzales y Tapantí.
// Uso: node prueba_flecha.js <raíz del visor>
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
  for (const parque of ['quetzales', 'tapanti']) {
    const { w, err, geo } = abrir(parque);
    await espera(2500);
    const $ = s => w.document.querySelector(s), E = w.VisorPNLQ.estado, N = w.Nucleo;
    $('#b-ubicacion').click();
    let ahora = Date.now(); w.Date.now = () => ahora;
    const elegir = id => { $('#b-sendero').click(); $('#lista-senderos [data-id="' + id + '"]').click(); };
    const punto = (d, m) => { const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, v = a => i >= a.length - 1 ? a[a.length - 1] : a[i] + (a[i + 1] - a[i]) * k; return [v(d.perfil.lon), v(d.perfil.lat)]; };
    const leer = (s, m, prec = 5) => { ahora += 1000; const p = punto(s.datos, m); geo.exito({ timestamp: ahora, coords: { latitude: p[1], longitude: p[0], accuracy: prec, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } }); };
    const quieto = (s, m, n = 20) => { for (let i = 0; i < n; i++) leer(s, m); };
    // Rumbo esperado a lo largo del sendero entre s y s ± 3 m
    const rumbo = (d, m, dir) => { const a = punto(d, m), b = punto(d, m + dir * 3); return Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI; };
    const difAng = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
    const ver = (s, m, lado, texto, nombre) => {
      elegir(s.id); quieto(s, m);
      const f = E.flecha;
      assert.ok(f, nombre + ': sin flecha');
      assert.strictEqual(f.lado, lado, nombre + ': lado');
      assert.ok(f.flechas >= 2, nombre + ': flechas ' + f.flechas);
      const dir = lado === 'fin' ? 1 : -1;
      f.ss.forEach((sm, k) => assert.ok(difAng(f.rumbos[k], rumbo(s.datos, sm, dir)) < 1, nombre + ': rumbo ' + k));
      assert.ok(dir > 0 ? f.ss[0] > E.proy.s : f.ss[0] < E.proy.s, nombre + ': las flechas no van hacia ' + lado);
      assert.strictEqual(w.document.querySelectorAll('.flecha-salida').length, f.flechas);
      assert.match(w.document.querySelector('.flecha-salida span').textContent, texto, nombre + ': etiqueta');
      // La etiqueta va en una sola flecha y en uno de los cuatro lugares probados
      assert.ok(f.lugarEtiqueta && ['der', 'izq', 'abajo', 'arriba'].includes(f.lugarEtiqueta.lado), nombre + ': lugar de la etiqueta');
      assert.strictEqual(w.document.querySelectorAll('.flecha-salida span').length, 1, nombre + ': una sola etiqueta');
      assert.ok(w.document.querySelector('.flecha-salida span').classList.contains(f.lugarEtiqueta.lado), nombre + ': clase de la etiqueta');
      console.log('ok   ' + nombre + ': ' + f.etiqueta + ' (' + f.flechas + ' flechas)');
    };
    const S = id => E.senderos.find(s => s.id === id);
    // Sin tocar SOS no hay flecha; al abrir SOS aparece, la ventana la describe y sigue al cerrarla
    {
      const s0 = E.senderos[0];
      elegir(s0.id); quieto(s0, Math.min(250, s0.datos.longitud / 2));
      assert.ok(!$('.flecha-salida') && E.flecha === null, 'flecha antes de tocar SOS');
      assert.ok(!$('#chk-flecha').checked, '«siempre visible» marcado de entrada');
      $('#b-emergencia').click();
      assert.ok($('.flecha-salida') && E.flecha, 'sin flecha al abrir SOS');
      assert.match($('#e-flecha').textContent, /^En el mapa, las flechas sobre el sendero señalan hacia dónde caminar para llegar antes a la salida \(.+\)\. Siguen visibles al cerrar esta ventana\.$/);
      assert.strictEqual($('#e-flecha-b').textContent, 'Ocultar la flecha');
      $('#p-emergencia .cerrar').click();
      quieto(s0, Math.min(251, s0.datos.longitud / 2), 2);
      assert.ok($('.flecha-salida'), 'la flecha se fue al cerrar SOS');
      console.log('ok   flecha al tocar SOS: ' + $('#e-flecha').textContent);
    }
    if (parque === 'quetzales') {
      const ba = S('Barajas'), oa = S('Ojo de Agua'), ze = S('Zeledonia');
      ver(ba, 300, 'inicio', /^Más rápido: salida por I · ≈ \d+ min$/, 'Barajas a 300 m');
      ver(ba, 1250, 'fin', /^Más rápido: salida por B · ≈ \d+ min$/, 'Barajas a 100 m de B');
      ver(oa, 1200, 'inicio', /^A la salida · ≈ \d+ min$/, 'Ojo de Agua pasado B');
      ver(ze, 300, 'inicio', /^Al inicio · ≈ \d+ min$/, 'Zeledonia');
      // Mirador visitado: desde justo después del desvío, hacia I la flecha salta el desvío (no entra al mirador)
      const v = ba.desvios[0];
      elegir('Barajas');
      for (let m = v.a - 20; m <= v.b + 8; m += 1.2) leer(ba, m);
      assert.ok(v.visitado, 'mirador visitado');
      // Ya pasado el desvío, la salida por I queda más cerca (sin repetir el mirador) y las flechas no entran al desvío
      const f1 = E.flecha;
      assert.strictEqual(f1.lado, 'inicio');
      assert.ok(f1.ss.every(x => x <= v.a + 0.5 || x >= v.b - 0.5), 'flecha dentro del desvío visitado: ' + f1.ss.join(', '));
      assert.ok(f1.ss[0] < v.a, 'la primera flecha no saltó el desvío: ' + f1.ss[0]);
      console.log('ok   mirador visitado: hacia I las flechas saltan el desvío (s ' + f1.ss.map(x => x.toFixed(0)).join(', ') + '; desvío ' + v.a.toFixed(0) + '–' + v.b.toFixed(0) + ')');
      // Ocultar desde SOS, volver a mostrar, «siempre visible» en GPS y batería y GPS impreciso
      $('#b-emergencia').click(); $('#e-flecha-b').click();
      assert.strictEqual(E.flecha, null); assert.ok(!$('.flecha-salida'));
      assert.strictEqual($('#e-flecha').textContent, 'La flecha está oculta.'); assert.strictEqual($('#e-flecha-b').textContent, 'Mostrar la flecha');
      $('#p-emergencia .cerrar').click(); quieto(ba, 300, 2); assert.ok(!$('.flecha-salida'), 'flecha oculta que volvió sola');
      $('#b-emergencia').click(); assert.ok($('.flecha-salida'), 'abrir SOS de nuevo no la mostró'); $('#p-emergencia .cerrar').click();
      $('#b-emergencia').click(); $('#e-flecha-b').click(); $('#p-emergencia .cerrar').click();
      $('#chk-flecha').click(); quieto(ba, 300, 2); assert.ok($('.flecha-salida'), '«siempre visible» no la muestra');
      $('#b-emergencia').click(); assert.ok($('#e-flecha-b').hidden, 'botón de ocultar con «siempre visible»'); $('#p-emergencia .cerrar').click();
      leer(ba, 301, 45);
      assert.ok(!$('.flecha-salida'), 'flecha con GPS de ±45 m');
      console.log('ok   ocultar desde SOS, «siempre visible» en GPS y batería y sin flecha con GPS impreciso');
    } else {
      const ac = S('Arboles_Caidos'), pr = S('Principal'), pc = S('Pava_Catarata');
      ver(ac, ac.datos.longitud - 80, 'fin', /^Más rápido: salida por F · ≈ \d+ min$/, 'Árboles Caídos a 80 m de su final');
      ver(ac, 60, 'inicio', /^Más rápido: salida por I · ≈ \d+ min$/, 'Árboles Caídos a 60 m de su inicio');
      ver(pr, 1500, 'inicio', /^A la salida · ≈ \d+ min$/, 'Principal');
      ver(pc, 250, 'inicio', /^Salida por I · ≈ \d+ min$/, 'Pava-Catarata');
    }
    console.log(parque + ' ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
    if (err.length) process.exit(1);
  }
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
