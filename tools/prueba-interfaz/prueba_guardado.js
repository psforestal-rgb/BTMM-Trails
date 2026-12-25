// Lo que la página dice del guardado sin conexión (1.23.0), en jsdom, con un service worker simulado:
// - «Listo sin conexión» solo cuando el service worker confirma la copia completa (completo: true), aunque ya
//   hayan llegado todos los archivos;
// - si la primera instalación falla, la página deja de mostrar el avance y dice que el mapa no quedó guardado;
// - Opciones dice «Listo sin conexión» solo si la copia de esta versión tiene su registro de huellas; con todos los
//   archivos pero sin registro (una descarga cortada al final) dice que el mapa está sin guardar.
// Uso: node prueba_guardado.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
const espera = ms => new Promise(r => setTimeout(r, ms));
const VERSION = /var VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(raiz, 'js/app.js'), 'utf8'))[1];
const ARCHIVOS = /var ARCHIVOS = \[([\s\S]*?)\];/.exec(fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8'))[1].match(/'[^']+'/g).map(a => a.slice(1, -1));

function abrir(opc) {
  class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, new URL(u).pathname.slice(1)))); } }
  const vc = new VirtualConsole(), err = [];
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  const sw = { oyentes: {}, trabajador: null, lecturas: {} };
  const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=quetzales', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true });
      Object.defineProperty(w, 'isSecureContext', { value: true, configurable: true });
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ parque: 'quetzales', seleccion: 'auto', ritmo: 1, ritmoAdaptable: true }));
      w.fetch = u => { const p = path.join(raiz, new URL(String(u), 'https://prueba.test/').pathname.slice(1)); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
      // Service worker simulado: una instalación en curso, sin controlador (primera visita)
      const trabajador = { state: 'installing', oy: [], addEventListener(n, f) { if (n === 'statechange') this.oy.push(f); }, postMessage() {} };
      sw.trabajador = trabajador;
      Object.defineProperty(w.navigator, 'serviceWorker', { configurable: true, value: {
        controller: null,
        register: () => Promise.resolve({ installing: trabajador, waiting: null, addEventListener() {} }),
        addEventListener(n, f) { (sw.oyentes[n] = sw.oyentes[n] || []).push(f); }
      } });
      // Cache Storage con lo que indique la prueba
      const tiendas = opc.tiendas || new Map();
      w.caches = { keys: () => Promise.resolve(Array.from(tiendas.keys())),
        open: n => Promise.resolve({ keys: () => { sw.lecturas[n] = (sw.lecturas[n] || 0) + 1; return Promise.resolve((tiendas.get(n) || []).map(u => ({ url: u }))); },
          match: k => Promise.resolve((tiendas.get(n) || []).indexOf(new URL(k, 'https://prueba.test/').href) !== -1 ? {} : undefined) }),
        match: () => Promise.resolve(undefined) };
    } });
  const w = dom.window;
  return { w, err, sw,
    mensaje: avance => (sw.oyentes.message || []).forEach(f => f({ data: { avance } })),
    estadoSW: e => { sw.trabajador.state = e; sw.trabajador.oy.forEach(f => f()); } };
}
const base = 'https://prueba.test/';
const todos = () => ARCHIVOS.map(u => new URL(u, base).href);

(async () => {
  let fallos = 0;
  const prueba = async (nombre, f) => { try { await f(); console.log('ok   ' + nombre); } catch (e) { fallos++; console.log('FALLA ' + nombre + ': ' + e.message); } };

  await prueba('todos los archivos sin confirmación no dice «Listo sin conexión»; con la confirmación sí', async () => {
    const o = abrir({}); await espera(2000);
    const $ = s => o.w.document.querySelector(s);
    o.mensaje({ hechos: 10, total: ARCHIVOS.length, version: VERSION, completo: false });
    assert.match($('#bv-descarga').textContent, new RegExp('10 de ' + ARCHIVOS.length + ' '));
    o.mensaje({ hechos: ARCHIVOS.length, total: ARCHIVOS.length, version: VERSION, completo: false });
    assert.doesNotMatch($('#bv-descarga').textContent, /Listo/, 'anunció «Listo» sin confirmación');
    assert.match($('#bv-descarga').textContent, new RegExp(ARCHIVOS.length + ' de ' + ARCHIVOS.length + ' '));
    o.mensaje({ hechos: ARCHIVOS.length, total: ARCHIVOS.length, version: VERSION, completo: true });
    assert.equal($('#bv-descarga').textContent, 'Mapa guardado · Listo sin conexión');
    assert.deepEqual(o.err, []);
    o.w.close();
  });

  await prueba('si la primera instalación falla, el avance se reemplaza por «Mapa sin guardar…»', async () => {
    const o = abrir({}); await espera(2000);
    const $ = s => o.w.document.querySelector(s);
    o.mensaje({ hechos: 30, total: ARCHIVOS.length, version: VERSION, completo: false });
    o.estadoSW('redundant');
    assert.match($('#bv-descarga').textContent, /^Mapa sin guardar/);
    assert.ok(!$('#bv-descarga').hidden);
    // Con el mapa ya a la vista, el aviso flotante del avance también cambia
    $('#bienvenida').hidden = true; $('#pantalla-idioma').hidden = true;
    const o2 = abrir({}); await espera(2000);
    const $2 = s => o2.w.document.querySelector(s);
    $2('#bienvenida').hidden = true; $2('#pantalla-idioma').hidden = true;
    o2.mensaje({ hechos: 30, total: ARCHIVOS.length, version: VERSION, completo: false });
    assert.match($2('#aviso').textContent, new RegExp('30 de ' + ARCHIVOS.length + ' '));
    o2.estadoSW('redundant');
    assert.match($2('#aviso').textContent, /^Mapa sin guardar/);
    assert.deepEqual(o.err.concat(o2.err), []);
    o.w.close(); o2.w.close();
  });

  await prueba('instalación terminada: «Listo sin conexión» en la bienvenida y en el aviso', async () => {
    const o = abrir({}); await espera(2000);
    const $ = s => o.w.document.querySelector(s);
    o.mensaje({ hechos: 30, total: ARCHIVOS.length, version: VERSION, completo: false });
    o.estadoSW('installed');
    assert.equal($('#bv-descarga').textContent, 'Mapa guardado · Listo sin conexión');
    assert.equal($('#aviso').textContent, 'Mapa guardado · Listo sin conexión');
    o.w.close();
  });

  await prueba('Opciones: todos los archivos sin registro de huellas = «Mapa sin guardar»', async () => {
    const t = new Map([['pnlq-app-' + VERSION, todos()]]);
    const o = abrir({ tiendas: t }); await espera(2000);
    const $ = s => o.w.document.querySelector(s);
    $('#b-menu').click(); await espera(100);
    assert.match($('#m-sin-conexion').textContent, /^Mapa sin guardar/);
    assert.match($('#m-sin-conexion').className, /mal/);
    o.w.close();
  });

  await prueba('Opciones: archivos y registro de huellas = «Listo sin conexión»', async () => {
    const t = new Map([['pnlq-app-' + VERSION, todos().concat([base + 'huellas-guardadas.json'])]]);
    const o = abrir({ tiendas: t }); await espera(2000);
    const $ = s => o.w.document.querySelector(s);
    $('#b-menu').click(); await espera(100);
    assert.match($('#m-sin-conexion').textContent, /^Listo sin conexión/);
    assert.match($('#m-sin-conexion').className, /bien/);
    o.w.close();
  });

  await prueba('Opciones: registro presente pero falta un archivo = «Mapa sin guardar»', async () => {
    const t = new Map([['pnlq-app-' + VERSION, todos().slice(1).concat([base + 'huellas-guardadas.json'])]]);
    const o = abrir({ tiendas: t }); await espera(2000);
    const $ = s => o.w.document.querySelector(s);
    $('#b-menu').click(); await espera(100);
    assert.match($('#m-sin-conexion').textContent, /^Mapa sin guardar/);
    o.w.close();
  });

  await prueba('Opciones no lee la lista de piezas del mapa; Capas sí, y muestra cuántas hay', async () => {
    const t = new Map([['pnlq-app-' + VERSION, todos().concat([base + 'huellas-guardadas.json'])],
      ['pnlq-teselas-v1', Array.from({ length: 1500 }, (x, i) => 'https://tile.openstreetmap.org/16/' + i + '/0.png')]]);
    const o = abrir({ tiendas: t }); await espera(2000);
    const $ = s => o.w.document.querySelector(s);
    o.sw.lecturas = {};
    $('#b-menu').click(); await espera(100);
    assert.match($('#m-sin-conexion').textContent, /^Listo sin conexión/);
    assert.equal(o.sw.lecturas['pnlq-teselas-v1'] || 0, 0, 'Opciones leyó la lista de piezas');
    $('#b-capas').click(); await espera(100);
    assert.equal(o.sw.lecturas['pnlq-teselas-v1'], 1);
    assert.match($('#c-sin-conexion').textContent, /guardadas en el teléfono: 1\s?500\./);
    o.w.close();
  });

  console.log(fallos ? '\n' + fallos + ' FALLAS' : '\nERRORES: ninguno');
  process.exit(fallos ? 1 : 0);
})();
