// Pantalla encendida con el GPS activo (Screen Wake Lock) en jsdom: activada por defecto, se pide al encender
// el GPS, se suelta al ocultar el visor, al apagar la opción y al detener el GPS, y se pide de nuevo al volver.
// Uso: node prueba_pantalla.js <raíz del visor> [sin-wakelock]
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2], sinAPI = process.argv[3] === 'sin-wakelock';
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const vc = new VirtualConsole(), err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
const geo = {}, wl = { pedidos: 0, soltados: 0, activos: [] };
let oculto = false;
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
    w.isSecureContext = true;
    w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito, error) { Object.assign(geo, { exito, error }); return 7; }, clearWatch(id) { geo.cancelado = id; } } });
    Object.defineProperty(w.document, 'hidden', { get: () => oculto });
    if (!sinAPI) {
      Object.defineProperty(w.navigator, 'wakeLock', { value: { request(tipo) {
        assert.strictEqual(tipo, 'screen'); wl.pedidos++;
        const oy = [];
        const b = { released: false, addEventListener(n, f) { if (n === 'release') oy.push(f); },
          release() { if (!b.released) { b.released = true; wl.soltados++; wl.activos = wl.activos.filter(x => x !== b); oy.forEach(f => f()); } return Promise.resolve(); } };
        wl.activos.push(b);
        return Promise.resolve(b);
      } } });
    }
  } });
const w = dom.window, $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
const espera = () => new Promise(r => setTimeout(r, 20));
const visibilidad = async v => { oculto = !v; if (!v) wl.activos.slice().forEach(b => b.release()); w.document.dispatchEvent(new w.Event('visibilitychange')); await espera(); };
setTimeout(async () => {
  assert.strictEqual(w.VisorPNLQ.ajustes.pantalla, true, 'la opción no viene activada por defecto');
  assert.strictEqual($('#chk-pantalla').checked, true);
  if (sinAPI) {
    $('#b-ubicacion').click(); await espera();
    assert.match(t('#pantalla-estado'), /no permite mantener la pantalla encendida/);
    console.log('ok   sin Wake Lock: se explica que el GPS se pausa con la pantalla apagada ·', t('#pantalla-estado'));
  } else {
    assert.strictEqual(wl.pedidos, 0, 'pidió la pantalla sin GPS');
    assert.match(t('#pantalla-estado'), /al encender el GPS/);
    $('#b-ubicacion').click(); await espera();
    assert.strictEqual(wl.pedidos, 1); assert.strictEqual(wl.activos.length, 1);
    assert.match(t('#pantalla-estado'), /Pantalla encendida/);
    console.log('ok   al encender el GPS se pide la pantalla encendida ·', t('#pantalla-estado'));
    await visibilidad(false);
    assert.strictEqual(wl.activos.length, 0);
    await visibilidad(true);
    assert.strictEqual(wl.pedidos, 2); assert.strictEqual(wl.activos.length, 1);
    console.log('ok   al salir del visor el sistema la suelta y al volver se pide otra vez');
    // La opción está en Opciones → GPS y batería (desde 1.18.0)
    $('#b-menu').click(); assert.ok($('#p-menu .gps-bateria #chk-pantalla')); $('#chk-pantalla').click(); await espera();
    assert.strictEqual(wl.activos.length, 0); assert.strictEqual(w.VisorPNLQ.ajustes.pantalla, false);
    assert.match(t('#pantalla-estado'), /^Apagado/);
    assert.ok(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).pantalla === false);
    $('#chk-pantalla').click(); await espera();
    assert.strictEqual(wl.activos.length, 1);
    console.log('ok   la opción la apaga y la vuelve a encender, y queda guardada');
    $('#p-menu .cerrar').click();
    $('#b-menu').click(); $('#b-detener').click(); await espera();
    assert.strictEqual(wl.activos.length, 0); assert.strictEqual(geo.cancelado, 7);
    await visibilidad(false); await visibilidad(true);
    assert.strictEqual(wl.activos.length, 0, 'pidió la pantalla con el GPS detenido');
    console.log('ok   al detener el GPS se suelta y no se vuelve a pedir · pedidos', wl.pedidos, 'soltados', wl.soltados);
  }
  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
}, 2500);
