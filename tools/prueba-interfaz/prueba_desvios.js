// Prueba de los desvíos de ida y vuelta en jsdom, en cada parque y sendero que tenga uno (mirador de Barajas,
// final del desvío de Pava-Catarata): caminata con GPS de prueba por el sendero entero, entrando al desvío
// hasta la punta y saliendo. Comprueba que la posición no salta entre la ida y la vuelta, que el desvío
// queda visitado, que las distancias a los extremos lo cuentan una sola vez y que no aparece el aviso de salida.
// Uso: node prueba_desvios.js <carpeta del visor>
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
(async () => {
  let total = 0;
  for (const parque of ['quetzales', 'tapanti']) {
    const { w, err, geo } = abrir('?parque=' + parque, { parque, seleccion: 'auto', ritmo: 0 });
    await espera(2500);
    const $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
    const E = w.VisorPNLQ.estado, N = w.Nucleo;
    const leer = sel => { const x = t(sel).replace(/\s/g, ''); return /km$/.test(x) ? parseFloat(x.replace(',', '.')) * 1000 : parseFloat(x.replace('.', '')); };
    $('#b-ubicacion').click();
    const inicio = Date.now(); let ahora = inicio; w.Date.now = () => ahora;
    for (const sen of E.senderos.filter(s => s.desvios.length)) {
      // Selección fija del sendero, como quien lo elige en la lista
      $('#b-sendero').click(); $('#lista-senderos [data-id="' + sen.id + '"]').click();
      const d = sen.datos, v = sen.desvios[0], L = d.longitud;
      v.visitado = null; v.pasada = null; sen.ultimaS = null;
      // En el circuito Barajas–Ojo de Agua las tarjetas suman el tramo de Ojo de Agua del empalme a la salida
      const C = E.circuito;
      const cola = k => { if (!C || sen === C.salida || !C.miembros.includes(sen)) return 0; const e = C.empalmes.find(x => x.sendero === sen && x.extremo === k); return e ? e.s : 0; };
      const colaI = cola('inicio'), colaF = cola('fin');
      const posicion = m => {
        ahora += 1000;
        const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, val = a => a[i] + ((a[i + 1] === undefined ? a[i] : a[i + 1]) - a[i]) * k;
        geo.exito({ timestamp: ahora, coords: { latitude: val(d.perfil.lat), longitude: val(d.perfil.lon), accuracy: 5,
          altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } });
      };
      for (let q = 0; q < 30; q++) posicion(0);
      let sAnt = null, peor = 0, peorErr = 0, avisos = 0, enPunta = 0;
      for (let m = 0; m <= L; m += 1.2) {
        posicion(m);
        const s = E.proy.s;
        if (sAnt !== null) peor = Math.max(peor, Math.min(Math.abs(s - sAnt), Math.abs(2 * v.punta - s - sAnt)));
        sAnt = s;
        if (!$('#fuera-sendero').hidden) avisos++;
        if (Math.abs(m - v.punta) < 2) enPunta++;
        // Distancias verdaderas: al final, todo lo que falta del trazado (con el desvío si aún no se hizo);
        // al inicio, sin el desvío una vez visitado (el regreso no lo repite)
        const verdadFin = L - m + colaF, verdadIni = (m <= v.punta ? m : m <= v.b ? 2 * v.punta - m : m - (v.b - v.a)) + colaI;
        if (m > 40 && m < L - 40 && Math.abs(m - v.punta) > 15) {
          const e = Math.max(Math.abs(leer('#h-inicio .t-dist') - verdadIni), Math.abs(leer('#h-fin .t-dist') - verdadFin));
          peorErr = Math.max(peorErr, e);
          assert.ok(e <= 15, sen.nombre + ' a ' + m.toFixed(1) + ' m: al inicio ' + t('#h-inicio .t-dist') + ' (verdad ' +
            Math.round(verdadIni) + '), al final ' + t('#h-fin .t-dist') + ' (verdad ' + Math.round(verdadFin) + '), s ' + s.toFixed(1));
        }
      }
      assert.ok(enPunta > 0);
      assert.ok(peor <= 8, sen.nombre + ': salto de s entre lecturas de ' + peor.toFixed(1) + ' m');
      assert.ok(v.visitado, sen.nombre + ': desvío sin marcar como visitado');
      assert.strictEqual(avisos, 0, sen.nombre + ': aviso de salida');
      // Segunda caminata, sin entrar al desvío (de a se sigue en b, el mismo empalme). Hacia el final, antes
      // del empalme, el desvío cuenta (se hace a la ida). Pasado el empalme, al inicio: un desvío soloIda
      // (Pava-Catarata) no se cuenta nunca, porque el regreso no pasa por él; los demás (Barajas) sí, para
      // hacerlo al volver.
      ahora += 600000; v.visitado = null; v.pasada = null; sen.ultimaS = null;
      for (let q = 0; q < 30; q++) posicion(0);
      let peorSin = 0;
      for (let m = 0; m <= L; m += 1.2) {
        if (m > v.a && m < v.b) continue;
        posicion(m);
        const verdadFin = L - m + colaF, verdadIni = (m >= v.b && v.soloIda ? m - (v.b - v.a) : m) + colaI;
        if (m > 40 && m < L - 40 && Math.abs(m - v.a) > 20 && Math.abs(m - v.b) > 20) {
          const e = Math.max(Math.abs(leer('#h-inicio .t-dist') - verdadIni), Math.abs(leer('#h-fin .t-dist') - verdadFin));
          peorSin = Math.max(peorSin, e);
          assert.ok(e <= 15, sen.nombre + ' sin desvío a ' + m.toFixed(1) + ' m: al inicio ' + t('#h-inicio .t-dist') + ' (verdad ' +
            Math.round(verdadIni) + '), al final ' + t('#h-fin .t-dist') + ' (verdad ' + Math.round(verdadFin) + ')');
        }
        if (!$('#fuera-sendero').hidden) avisos++;
      }
      assert.strictEqual(v.visitado, null, sen.nombre + ': sin entrar, el desvío no debe quedar visitado');
      assert.strictEqual(avisos, 0, sen.nombre + ': aviso de salida sin entrar al desvío');
      const resumen = t('#h-resumen');
      assert.ok(v.soloIda ? /sin pasar por el desvío/.test(resumen) : /sin repetir el desvío/.test(resumen), sen.nombre + ': resumen «' + resumen + '»');
      console.log('ok   ' + parque + ' · ' + sen.nombre + (v.soloIda ? ' (desvío solo a la ida)' : '') +
        ': sin entrar al desvío, mayor diferencia en distancias ' + peorSin.toFixed(1) + ' m; resumen: ' + resumen);
      // Al final del sendero, ya visitado: ida y vuelta completa cuenta el desvío una vez
      console.log('ok   ' + parque + ' · ' + sen.nombre + ': desvío «' + v.nombre + '» de ' + Math.round(v.b - v.a) + ' m entre ' +
        Math.round(v.a) + ' y ' + Math.round(v.b) + ' m; mayor salto ' + peor.toFixed(1) + ' m; mayor diferencia en distancias ' + peorErr.toFixed(1) + ' m');
      total++;
    }
    w.Date.now = Date.now;
    igual(err, []);
    w.close();
  }
  assert.strictEqual(total, 2);
  console.log('ERRORES: ninguno');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
