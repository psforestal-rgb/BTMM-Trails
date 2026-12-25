// Capas que se cargan al mostrarse y meta.json fuera del camino del mapa (1.23.0), en jsdom:
// - con límites, vías y curvas apagadas en Capas, al abrir no se pide ninguno de sus archivos;
// - al encenderlas se piden una sola vez y se dibujan (también al apagar y volver a encender);
// - sus archivos están en la lista de la copia sin conexión del service worker, así que se pueden encender sin señal;
// - el mapa se muestra aunque meta.json no haya llegado; «Fuentes y método» abierto antes muestra la fecha al llegar.
// Uso: node prueba_capas.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
const espera = ms => new Promise(r => setTimeout(r, ms));

function abrir(parque, ajustes, retener) {
  class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, new URL(u).pathname.slice(1)))); } }
  const vc = new VirtualConsole(), err = [], pedidos = [], retenidos = [];
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=' + parque, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true });
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify(Object.assign({ parque, seleccion: 'auto', ritmo: 1, ritmoAdaptable: true }, ajustes)));
      w.fetch = u => {
        const f = new URL(String(u), 'https://prueba.test/').pathname.slice(1); pedidos.push(f);
        let b; try { b = fs.readFileSync(path.join(raiz, f)); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); }
        const resp = { ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) };
        if (retener && retener.test(f)) return new Promise(r => retenidos.push(() => r(resp)));
        return Promise.resolve(resp);
      };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
    } });
  return { w: dom.window, err, pedidos, liberar: () => retenidos.splice(0).forEach(f => f()) };
}
function contar(w, pane) { let n = 0; w.VisorPNLQ.mapa.eachLayer(l => { if (l.feature && ((pane && l.options.pane === pane) || (!pane && l.options.dashArray))) n++; }); return n; }
function rotulosVia(w) { return w.document.querySelectorAll('.rotulo-via').length; }

(async () => {
  let fallos = 0;
  const prueba = async (nombre, f) => { try { await f(); console.log('ok   ' + nombre); } catch (e) { fallos++; console.log('FALLA ' + nombre + ': ' + e.message); } };
  const sw = fs.readFileSync(path.join(raiz, 'sw.js'), 'utf8');

  for (const parque of ['quetzales', 'tapanti']) {
    await prueba(parque + ': capas apagadas no se piden; al encenderlas se piden una vez y se dibujan', async () => {
      const o = abrir(parque, { curvas: false, limites: false, vias: false });
      await espera(2500);
      const $ = s => o.w.document.querySelector(s), capas = /(limites\.geojson|vias\.geojson|curvas\.json)$/;
      assert.ok(o.w.VisorPNLQ.estado.senderos.length > 0 && $('#cargando').hidden, 'el mapa no se mostró');
      assert.deepEqual(o.pedidos.filter(f => capas.test(f)), [], 'se pidieron capas apagadas');
      assert.equal(contar(o.w, 'curvas'), 0);
      $('#b-menu').click(); $('#b-capas').click();
      const encender = (id, v) => { const c = $(id); c.checked = v; c.dispatchEvent(new o.w.Event('change', { bubbles: true })); };
      encender('#chk-curvas', true); encender('#chk-limites', true);
      if (parque === 'quetzales') encender('#chk-vias', true);
      await espera(500);
      const curvas = contar(o.w, 'curvas'), limites = contar(o.w, null);
      assert.ok(curvas > 0, 'no se dibujaron las curvas');
      assert.ok(limites > 0, 'no se dibujaron los límites');
      if (parque === 'quetzales') { assert.equal(rotulosVia(o.w), 2, 'no se dibujaron las vías'); assert.deepEqual(o.w.VisorPNLQ.estado.vias, ['interamericana', 'providencia']); }
      // Apagar y volver a encender no las vuelve a pedir y dibuja lo mismo
      encender('#chk-curvas', false); await espera(50); assert.equal(contar(o.w, 'curvas'), 0);
      encender('#chk-curvas', true); await espera(200); assert.equal(contar(o.w, 'curvas'), curvas);
      const veces = n => o.pedidos.filter(f => f.endsWith(n)).length;
      assert.equal(veces('curvas.json'), 1); assert.equal(veces('limites.geojson'), 1);
      assert.equal(veces('vias.geojson'), parque === 'quetzales' ? 1 : 0);
      // Las tres van en la copia sin conexión (se pueden encender sin señal)
      for (const a of ['curvas.json', 'limites.geojson'].concat(parque === 'quetzales' ? ['vias.geojson'] : []))
        assert.ok(sw.indexOf("'data/" + parque + '/' + a + "'") !== -1, a + ' no está en la copia sin conexión');
      assert.deepEqual(o.err, []);
      o.w.close();
    });

    await prueba(parque + ': con las capas encendidas (predeterminado) se piden al abrir y se dibujan igual', async () => {
      const o = abrir(parque, {});
      await espera(2500);
      assert.ok(contar(o.w, 'curvas') > 0 && contar(o.w, null) > 0);
      if (parque === 'quetzales') assert.equal(rotulosVia(o.w), 2);
      assert.deepEqual(o.err, []);
      o.w.close();
    });
  }

  await prueba('el mapa se muestra sin esperar meta.json; «Fuentes y método» se completa cuando llega', async () => {
    const o = abrir('quetzales', {}, /meta\.json$/);
    await espera(2500);
    const $ = s => o.w.document.querySelector(s);
    assert.ok($('#cargando').hidden && o.w.VisorPNLQ.estado.senderos.length === 3, 'el mapa esperó a meta.json');
    $('#b-menu').click(); $('#b-info').click();
    assert.equal($('#i-version').textContent.indexOf('datos generados'), -1);
    o.liberar(); await espera(200);
    assert.match($('#i-version').textContent, /datos generados \d/);
    const meta = JSON.parse(fs.readFileSync(path.join(raiz, 'data/quetzales/meta.json'), 'utf8'));
    if (meta.limites && meta.limites.fuente) assert.equal($('#i-limites').textContent, meta.limites.fuente);
    assert.deepEqual(o.err, []);
    o.w.close();
  });

  await prueba('selector: al elegir un sendero la lista se escribe una vez y queda marcada la elección', async () => {
    const o = abrir('quetzales', {});
    await espera(2500);
    const $ = s => o.w.document.querySelector(s), lista = $('#lista-senderos');
    const ih = Object.getOwnPropertyDescriptor(o.w.Element.prototype, 'innerHTML'); let n = 0;
    Object.defineProperty(lista, 'innerHTML', { get: ih.get, set(v) { n++; ih.set.call(this, v); }, configurable: true });
    $('#b-sendero').click();
    $('#lista-senderos [data-id="Barajas"]').click();
    assert.equal(n, 1, 'la lista se escribió ' + n + ' veces');
    assert.equal(o.w.VisorPNLQ.estado.activo.id, 'Barajas');
    assert.equal($('#b-sendero-txt').textContent, 'Barajas');
    assert.ok($('#lista-senderos [data-id="Barajas"]').classList.contains('sel') && !$('#lista-senderos [data-id="auto"]').classList.contains('sel'));
    $('#b-sendero').click(); assert.equal(n, 1, 'abrir el selector sin cambios reescribió la lista');
    $('#lista-senderos [data-id="auto"]').click();
    assert.ok($('#lista-senderos [data-id="auto"]').classList.contains('sel') && !$('#lista-senderos [data-id="Barajas"]').classList.contains('sel'));
    assert.match($('#b-sendero').getAttribute('aria-label'), /Selección automática$/);
    assert.deepEqual(o.err, []);
    o.w.close();
  });

  console.log(fallos ? '\n' + fallos + ' FALLAS' : '\nERRORES: ninguno');
  process.exit(fallos ? 1 : 0);
})();
