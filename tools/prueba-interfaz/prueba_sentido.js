// Prueba del sentido de marcha en jsdom: en cada sendero de ambos parques, caminando con GPS de prueba hacia
// el final, parado, de regreso y parado mucho rato. Comprueba que la tarjeta del extremo hacia el que se
// camina se destaca («Vas al final»), que el sentido se conserva en una parada corta, que cambia tras dar
// media vuelta y caminar unos metros, y que deja de afirmarse tras 10 min parado o al cambiar de sendero.
// Uso: node prueba_sentido.js <carpeta del visor>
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
  let casos = 0;
  for (const parque of ['quetzales', 'tapanti']) {
    const { w, err, geo } = abrir('?parque=' + parque, { parque, seleccion: 'auto', ritmo: 0 });
    await espera(2500);
    const $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
    const E = w.VisorPNLQ.estado, N = w.Nucleo;
    $('#b-ubicacion').click();
    let ahora = Date.now(); w.Date.now = () => ahora;
    for (const sen of E.senderos) {
      $('#b-sendero').click(); $('#lista-senderos [data-id="' + sen.id + '"]').click();
      const d = sen.datos, L = d.longitud, ramal = sen.tipo === 'ramal';
      (sen.desvios || []).forEach(v => { v.visitado = null; v.pasada = null; }); sen.ultimaS = null;
      const etq = { inicio: ramal ? 'Al cruce' : 'Al inicio', fin: ramal ? (sen.props.etq_fin || 'Al final') : 'Al final' };
      // Circuito Barajas–Ojo de Agua: el inicio de Ojo de Agua es la salida; en Barajas cada lado lleva a la salida
      const C = E.circuito;
      if (C && sen === C.salida) etq[C.extremoSalida] = 'A la salida';
      if (C && sen !== C.salida && C.miembros.includes(sen)) for (const k of ['inicio', 'fin']) {
        const e = C.empalmes.find(x => x.sendero === sen && x.extremo === k);
        if (e) etq[k] = 'Salida por ' + (e.letra || (k === 'inicio' ? 'I' : 'F'));
      }
      const vas = k => /^Salida /.test(etq[k]) ? 'Vas a la s' + etq[k].slice(1) : 'Vas ' + etq[k][0].toLowerCase() + etq[k].slice(1);
      const posicion = m => {
        ahora += 1000;
        const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, val = a => a[i] + ((a[i + 1] === undefined ? a[i] : a[i + 1]) - a[i]) * k;
        geo.exito({ timestamp: ahora, coords: { latitude: val(d.perfil.lat), longitude: val(d.perfil.lon), accuracy: 5,
          altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } });
      };
      const ver = (esperado, donde) => {
        const nombre = sen.nombre + ' (' + donde + ')';
        const destinos = ['inicio', 'fin'].filter(k => $('#h-' + k).classList.contains('destino'));
        assert.strictEqual(JSON.stringify(destinos), JSON.stringify(esperado ? [esperado] : []), nombre + ': tarjeta destacada');
        assert.strictEqual($('.tarjetas').classList.contains('con-destino'), !!esperado, nombre + ': clase con-destino');
        for (const k of ['inicio', 'fin']) assert.strictEqual(t('#h-etq-' + k), k === esperado ? vas(k) : etq[k], nombre + ': etiqueta ' + k);
        assert.ok(esperado ? t('#h-lugar').startsWith(vas(esperado) + ' · GPS') : t('#h-lugar').startsWith('Desde aquí · GPS'),
          nombre + ': línea de lugar «' + t('#h-lugar') + '»');
        casos++;
      };
      // Tramo central sin desvíos, para que el avance medido sea el del caminante
      // (en un ramal muy corto, como el del mirador de 25 m, se recorre casi entero)
      const corto = L < 60, ini = corto ? 1 : Math.max(5, L * 0.3), tramo = corto ? L - 2 : Math.min(120, L * 0.35), paso = 1.2;
      for (let q = 0; q < 5; q++) posicion(ini);
      ver(null, 'quieto antes de caminar');
      let m = ini;
      for (let q = 0; q < 8; q++) posicion(m += paso);     // 9,6 m: aún no alcanza para decidir
      if (L >= 300) ver(null, 'tras 10 m');
      while (m < ini + tramo) posicion(m += paso);
      ver('fin', 'caminando hacia el final');
      for (let q = 0; q < 300; q++) posicion(m);           // parada de 5 min: el sentido se conserva
      ver('fin', 'parado 5 min');
      // Media vuelta: el sentido cambia cuando la posición en el sendero retrocede 15 m (8 m en ramales cortos).
      // La posición filtrada va unos 2 a 6 m detrás del caminante, así que se admite hasta 25 m caminados.
      const vuelta = m; let cambio = null;
      while (m > ini) { posicion(m -= paso); if (!cambio && $('#h-inicio').classList.contains('destino')) cambio = vuelta - m; }
      assert.ok(cambio !== null && cambio >= 5 && cambio <= 25, sen.nombre + ': cambio de sentido tras ' + cambio + ' m');
      console.log('ok  ', parque, '·', sen.nombre, ': media vuelta notada tras', cambio.toFixed(1), 'm');
      ver('inicio', 'de regreso');
      for (let q = 0; q < 660; q++) posicion(m);           // parada de 11 min: el sentido deja de afirmarse
      ver(null, 'parado 11 min');
      while (m < ini + tramo) posicion(m += paso);
      ver('fin', 'de nuevo hacia el final');
    }
    // Al cambiar de sendero el sentido medido no se arrastra
    const otro = E.senderos.find(s => s !== E.activo);
    $('#b-sendero').click(); $('#lista-senderos [data-id="' + otro.id + '"]').click();
    assert.strictEqual(E.sentido, null, 'sentido arrastrado al cambiar de sendero');
    assert.deepStrictEqual(err, [], parque + ': errores ' + err.join(' | '));
  }
  console.log('Casos de sentido comprobados:', casos);
  console.log('ERRORES: ninguno');
  process.exit(0);
})().catch(e => { console.error('FALLO', e.message); process.exit(1); });
