// Mediciones de la interfaz en jsdom para comparar dos versiones del visor con los mismos escenarios (1.23.0, auditoría
// de rendimiento). Cuenta operaciones (reemplazos del perfil, marcadores creados, proyecciones, medidas del DOM,
// archivos pedidos) y guarda el estado visible tras cada lectura para comprobar que dos versiones muestran lo mismo.
// Es una simulación: jsdom no dibuja, así que los milisegundos que informa no son los de un teléfono.
// Uso: node medir_interfaz.js <raíz del visor> <salida.json> [estados.json]
// Variables: TAMANO=<ancho>x<alto> (pantalla simulada), SOLO_RECORRIDOS=1 (solo las 60 lecturas y el acercamiento)
'use strict';
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = path.resolve(process.argv[2]), salida = process.argv[3], salidaEstados = process.argv[4];
const espera = ms => new Promise(r => setTimeout(r, ms));

function abrir(parque, opc = {}) {
  const recursos = [], err = [], geo = {}, retenidos = [], tiempos = {}, t0 = Date.now();
  class Cargador extends ResourceLoader {
    fetch(u) {
      const f = new URL(u).pathname.slice(1); recursos.push(f); tiempos[f] = Date.now() - t0;
      const b = fs.readFileSync(path.join(raiz, f));
      // Diccionario de otro idioma con 300 ms de demora de red simulada: muestra si los datos esperan por él
      if (opc.demoraIdioma && /^js\/i18n\//.test(f)) return new Promise(r => setTimeout(() => r(b), opc.demoraIdioma));
      return Promise.resolve(b);
    }
  }
  const vc = new VirtualConsole();
  for (const e of ['error', 'warn', 'jsdomError']) vc.on(e, (...a) => { if (!/getContext/.test(String(a[0] && a[0].message || a[0]))) err.push(String((a[0] && a[0].stack) || a)); });
  const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), {
    url: 'https://prueba.test/index.html?parque=' + parque + (opc.consulta || ''), runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true });
      w.isSecureContext = true;
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify(Object.assign({ parque, seleccion: 'auto', ritmo: 1, ritmoAdaptable: true,
        aceptado: { quetzales: 'x', tapanti: 'x' } }, opc.ajustes || {})));
      w.sessionStorage.setItem('pnlq-recarga-version', '1'); // sin bienvenida: se mide el mapa
      w.fetch = u => {
        const f = new URL(String(u), 'https://prueba.test/').pathname.slice(1); recursos.push(f); if (!(f in tiempos)) tiempos[f] = Date.now() - t0;
        let b; try { b = fs.readFileSync(path.join(raiz, f)); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); }
        const resp = { ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
        if (opc.retener && opc.retener.test(f)) return new Promise(res => retenidos.push(() => res(resp)));
        return Promise.resolve(resp);
      };
      if (opc.caches) w.caches = opc.caches;
      w.SVGSVGElement.prototype.createSVGRect = () => ({});
      w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } });
      w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito) { geo.exito = exito; return 7; }, clearWatch() {} } });
      // Tamaño de pantalla (TAMANO=360x780, por ejemplo): el visor elige la disposición con innerWidth e innerHeight
      if (process.env.TAMANO) { const [an, al] = process.env.TAMANO.split('x').map(Number);
        Object.defineProperty(w, 'innerWidth', { value: an, configurable: true }); Object.defineProperty(w, 'innerHeight', { value: al, configurable: true }); }
      if (opc.antes) opc.antes(w);
    } });
  return { w: dom.window, geo, err, recursos, tiempos, t0, liberar: () => retenidos.splice(0).forEach(f => f()) };
}
async function listo(w, ms = 6000) {
  const $ = s => w.document.querySelector(s);
  for (let t = 0; t < ms && !(w.VisorPNLQ && w.VisorPNLQ.estado.senderos.length && $('#cargando').hidden); t += 25) await espera(25);
}

// Recorrido: 5 lecturas para estabilizar, luego 30 quieto y 30 avanzando 1,2 m por lectura, con SOS abierto (flechas)
async function recorrido(parque, id) {
  const { w, geo, err } = abrir(parque);
  await listo(w); await espera(300);
  const $ = s => w.document.querySelector(s), E = w.VisorPNLQ.estado, N = w.Nucleo, M = w.VisorPNLQ.mapa;
  const d = E.senderos.find(s => s.id === id).datos;
  let t = Date.UTC(2026, 11, 24, 15, 0, 0); w.Date.now = () => t;
  $('#b-ubicacion').click();
  const leer = (m, prec = 5) => {
    t += 1000; const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, at = a => a[i] + ((a[i + 1] === undefined ? a[i] : a[i + 1]) - a[i]) * k;
    geo.exito({ timestamp: t, coords: { latitude: at(d.perfil.lat), longitude: at(d.perfil.lon), accuracy: prec, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } });
  };
  for (let i = 0; i < 5; i++) leer(300);
  if (E.siguiendo) M.fire('dragstart');
  $('#b-emergencia').click();
  const c = { proyectar: 0, haciaExtremos: 0, recorridoCompleto: 0, perfilCompleto: 0, perfilCaracteres: 0, marcadoresFlecha: 0, resumen: 0, ms: 0 };
  for (const n of ['proyectar', 'haciaExtremos', 'recorridoCompleto']) { const o = N[n]; N[n] = function () { c[n]++; return o.apply(this, arguments); }; }
  const om = w.L.marker; w.L.marker = function (a, op) { if (op && op.icon && op.icon.options && op.icon.options.className === 'flecha-salida') c.marcadoresFlecha++; return om.apply(this, arguments); };
  const ih = Object.getOwnPropertyDescriptor(w.Element.prototype, 'innerHTML');
  Object.defineProperty($('#perfil'), 'innerHTML', { get: ih.get, set(s) { c.perfilCompleto++; c.perfilCaracteres += s.length; ih.set.call(this, s); }, configurable: true });
  const tc = Object.getOwnPropertyDescriptor(w.Node.prototype, 'textContent');
  Object.defineProperty($('#h-resumen'), 'textContent', { get: tc.get, set(v) { c.resumen++; tc.set.call(this, v); }, configurable: true });
  const estados = [];
  for (let i = 0; i < 60; i++) {
    const t0 = process.hrtime.bigint();
    leer(300 + 1.2 * Math.max(0, i - 29));
    c.ms += Number(process.hrtime.bigint() - t0) / 1e6;
    estados.push([$('#hoja').outerHTML, $('#p-emergencia').outerHTML, $('#fuera-sendero').outerHTML,
      Array.from(w.document.querySelectorAll('.flecha-salida')).map(e => e.outerHTML + e.style.transform).join('|'),
      JSON.stringify([E.marca, E.flecha, E.proy])]);
  }
  c.ms = +(c.ms / 60).toFixed(3);
  // Un acercamiento: zoomend y moveend seguidos, y lo que se mide del DOM para los rótulos
  const gb = w.Element.prototype.getBoundingClientRect; let medidas = 0;
  w.Element.prototype.getBoundingClientRect = function () { medidas++; return gb.call(this); };
  const f0 = c.marcadoresFlecha;
  M.fire('zoomend'); M.fire('moveend');
  await espera(60);
  c.zoomMarcadoresNuevos = c.marcadoresFlecha - f0; c.zoomMedidasDOM = medidas;
  // Acercamiento real (un nivel) y alejamiento: lo que queda dibujado después del fotograma se compara entre versiones
  const foto = () => [Array.from(w.document.querySelectorAll('.flecha-salida')).map(e => e.outerHTML).join('|'),
    Array.from(w.document.querySelectorAll('.rotulo')).map(e => e.style.visibility + e.className).join('|'), JSON.stringify(E.flecha)];
  M.setZoom(M.getZoom() + 1, { animate: false }); await espera(60); estados.push(foto());
  M.setZoom(M.getZoom() - 2, { animate: false }); await espera(60); estados.push(foto());
  // Arrastre del dedo sobre el perfil: 10 movimientos en el mismo fotograma
  medidas = 0;
  const caja = $('#perfil');
  for (let k = 0; k < 10; k++) { const ev = new w.MouseEvent('pointermove', { clientX: 60 + k * 10, bubbles: true }); Object.defineProperty(ev, 'pointerType', { value: 'mouse' }); caja.dispatchEvent(ev); }
  const medidasSincronas = medidas;
  await espera(60);
  c.cursorMedidasEnElMismoFotograma = medidasSincronas; c.cursorMedidasTotal = medidas;
  w.Element.prototype.getBoundingClientRect = gb;
  // El cursor quedó en la última posición del dedo
  const cur = $('#p-cursor');
  c.cursorVisible = !!cur && cur.style.display !== 'none';
  c.cursorTexto = cur ? cur.querySelector('text').textContent : null;
  const errores = err.slice(); w.close();
  return { parque, id, contadores: c, estados, errores };
}

async function apertura(parque, opc, nombre) {
  const r = abrir(parque, opc);
  const $ = s => r.w.document.querySelector(s);
  let mapaListo = null;
  for (let t = 0; t < (opc.esperar || 2500); t += 10) {
    if (mapaListo === null && r.w.document.querySelector('#cargando') && r.w.document.querySelector('#cargando').hidden) mapaListo = Date.now() - r.t0;
    await espera(10);
  }
  const E = r.w.VisorPNLQ && r.w.VisorPNLQ.estado;
  const res = { nombre, parque, senderosListos: E ? E.senderos.length : 0, cargandoOculto: $('#cargando').hidden,
    datos: r.recursos.filter(f => /^data\//.test(f)).map(f => f.replace('data/' + parque + '/', '')) };
  if (opc.retener) {
    r.liberar(); await espera(400);
    res.trasLiberar = { senderosListos: E ? E.senderos.length : 0, cargandoOculto: $('#cargando').hidden, construido: !!(E && E.meta) };
  }
  if (opc.demoraIdioma) res.tiempos = { idioma: r.tiempos['js/i18n/en.js'], senderos: r.tiempos['data/' + parque + '/senderos.geojson'], mapaListo };
  if (opc.orden) res.orden = r.recursos.filter(f => !/^vendor\/leaflet\/images/.test(f)).slice(0, 16);
  if (opc.trasAbrir) Object.assign(res, await opc.trasAbrir(r));
  res.errores = r.err.slice(); r.w.close();
  return res;
}

// Cache Storage falsa con 1 500 piezas de mapa y la copia del visor, para contar lo que lee Opciones
function cachesFalsas(cuenta) {
  const tiendas = new Map();
  const C = n => ({ n, keys() { cuenta.keys++; cuenta[n] = (cuenta[n] || 0) + 1; const e = tiendas.get(n); return Promise.resolve(e.map(u => ({ url: u }))); }, match() { return Promise.resolve(undefined); } });
  return { _t: tiendas, keys: () => Promise.resolve(Array.from(tiendas.keys())), open: n => Promise.resolve(C(n)), match: () => Promise.resolve(undefined) };
}

(async () => {
  const r = { raiz, recorridos: [], aperturas: [] };
  const todosEstados = {};
  for (const [p, id] of [['quetzales', 'Barajas'], ['tapanti', 'Principal']]) {
    const x = await recorrido(p, id);
    todosEstados[p + '/' + id] = x.estados; delete x.estados;
    r.recorridos.push(x);
  }
  if (process.env.SOLO_RECORRIDOS) {
    fs.writeFileSync(salida, JSON.stringify(r, null, 2) + '\n');
    if (salidaEstados) fs.writeFileSync(salidaEstados, JSON.stringify(todosEstados));
    return;
  }
  r.aperturas.push(await apertura('quetzales', {}, 'normal'));
  r.aperturas.push(await apertura('quetzales', { ajustes: { curvas: false, limites: false, vias: false }, trasAbrir: async (o) => {
    const E = o.w.VisorPNLQ, $ = s => o.w.document.querySelector(s);
    const antes = o.recursos.filter(f => /curvas|limites|vias/.test(f)).length;
    // Al activar las curvas desde Capas, se cargan y se dibujan
    $('#b-menu').click(); $('#b-capas').click();
    const chk = $('#chk-curvas'); if (chk) { chk.checked = true; chk.dispatchEvent(new o.w.Event('change', { bubbles: true })); }
    await espera(400);
    let curvas = 0; E.mapa.eachLayer(l => { if (l.options && l.options.pane === 'curvas' && l.feature) curvas++; });
    return { pedidasAlAbrir: antes, curvasDibujadasAlActivar: curvas, pidioCurvasAlActivar: o.recursos.filter(f => /curvas/.test(f)).length };
  } }, 'capas-ocultas'));
  r.aperturas.push(await apertura('tapanti', { ajustes: { curvas: false, limites: false, vias: false } }, 'capas-ocultas-tapanti'));
  r.aperturas.push(await apertura('quetzales', { retener: /meta\.json$/, esperar: 1500 }, 'meta-retenido'));
  r.aperturas.push(await apertura('tapanti', { retener: /meta\.json$/, esperar: 1500 }, 'meta-retenido-tapanti'));
  r.aperturas.push(await apertura('quetzales', { consulta: '&idioma=en', esperar: 2500, demoraIdioma: 300 }, 'ingles'));
  // Selector: reescrituras de la lista al elegir un sendero a mano
  r.aperturas.push(await apertura('quetzales', { trasAbrir: async (o) => {
    const $ = s => o.w.document.querySelector(s), lista = $('#lista-senderos');
    const ih = Object.getOwnPropertyDescriptor(o.w.Element.prototype, 'innerHTML'); let n = 0;
    Object.defineProperty(lista, 'innerHTML', { get: ih.get, set(s) { n++; ih.set.call(this, s); }, configurable: true });
    $('#b-sendero').click(); const n0 = n;
    $('#lista-senderos [data-id="Barajas"]').click();
    return { listaAlAbrir: n0, listaAlElegir: n - n0, botones: o.w.document.querySelectorAll('#lista-senderos button').length,
      elegido: o.w.VisorPNLQ.estado.activo.id, titulo: $('#b-sendero-txt').textContent };
  } }, 'selector'));
  // Opciones con 1 500 piezas de mapa guardadas
  const cuenta = { keys: 0 };
  r.aperturas.push(await apertura('quetzales', { antes: (w) => {
    const cs = cachesFalsas(cuenta);
    const v = /var VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(raiz, 'js/app.js'), 'utf8'))[1];
    cs._t.set('pnlq-app-' + v, []); cs._t.set('pnlq-teselas-v1', Array.from({ length: 1500 }, (x, i) => 'https://tile.openstreetmap.org/16/' + i + '/0.png'));
    w.caches = cs; Object.defineProperty(w.navigator, 'serviceWorker', { value: { register: () => new Promise(() => {}), addEventListener() {}, controller: null }, configurable: true });
  }, trasAbrir: async (o) => {
    const $ = s => o.w.document.querySelector(s);
    cuenta.keys = 0; cuenta['pnlq-teselas-v1'] = 0;
    $('#b-menu').click(); await espera(200);
    const menu = { enumeraciones: cuenta.keys, teselasLeidas: cuenta['pnlq-teselas-v1'] || 0, texto: $('#m-sin-conexion').textContent };
    $('#p-menu .cerrar').click(); cuenta.keys = 0; cuenta['pnlq-teselas-v1'] = 0;
    $('#b-menu').click(); $('#b-capas').click(); await espera(200);
    return { opciones: menu, capas: { enumeraciones: cuenta.keys, teselasLeidas: cuenta['pnlq-teselas-v1'] || 0, texto: $('#c-sin-conexion').textContent } };
  } }, 'opciones'));
  fs.writeFileSync(salida, JSON.stringify(r, null, 2) + '\n');
  if (salidaEstados) fs.writeFileSync(salidaEstados, JSON.stringify(todosEstados));
  console.log(JSON.stringify(r, null, 2));
})().catch(e => { console.error(e.stack); process.exit(1); });
