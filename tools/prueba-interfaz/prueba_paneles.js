const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
class Cargador extends ResourceLoader { fetch(u, o) { const p = require('path').join(process.argv[2], u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); return Promise.resolve(require('fs').readFileSync(p)); } } const fs = require('fs'), path = require('path');
const raiz = process.argv[2]; const vc = new VirtualConsole(); const err = [];
vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack||e).split('\n').slice(0,4).join(' / ')); });
vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html', runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
  beforeParse(w) {
    w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition: () => 1, clearWatch() {}, getCurrentPosition() {} } });
  } });
const w = dom.window, $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
setTimeout(async () => {
  console.log('sin posición → inicio:', t('#h-inicio'), '| fin:', t('#h-fin'), '| lugar:', t('#h-lugar'));
  $('#b-info').click(); console.log('info visible:', !$('#p-info').hidden, '|', t('#i-senderos').slice(0, 300), '|', t('#i-version'));
  $('#p-info .cerrar').click(); console.log('info cerrado:', $('#p-info').hidden, 'velo', $('#velo').hidden);
  $('#b-capas').click(); console.log('capas visible:', !$('#p-capas').hidden, [...w.document.querySelectorAll('#p-capas input')].map(i => i.name + '=' + i.value + (i.checked ? '*' : '')).join(' '));
  $('#p-capas .cerrar').click();
  $('#b-sendero').click(); const bs = [...w.document.querySelectorAll('#p-senderos button:not(.cerrar)')]; console.log('selector:', bs.length);
  bs[4].click(); console.log('elegido:', t('#h-nombre'), '| chip:', t('#b-sendero'), '| panel cerrado:', $('#p-senderos').hidden);
  console.log('hoja compacta al abrir:', $('#hoja').classList.contains('compacta'), '| botón:', t('#h-mas'));
  w.document.querySelector('input[name="ritmo"][value="0.6"]').click(); console.log('ritmo lenta →', t('#h-fin'), '|', t('#ritmo-nota'));
  w.document.querySelector('input[name="ritmo"][value="1.2"]').click(); console.log('ritmo rápida →', t('#h-fin'), '|', t('#ritmo-nota'));
  $('#h-mas').click(); console.log('hoja compacta tras tocar Perfil:', $('#hoja').classList.contains('compacta'), '| botón:', t('#h-mas'));
  $('#h-asa').click(); console.log('hoja compacta tras tocar el asa:', $('#hoja').classList.contains('compacta'));
  // importar GPX
  const gpx = '<?xml version="1.0"?><gpx version="1.1" creator="x"><trk><name>Prueba GPX</name><trkseg>' +
    [[-83.818, 9.614, 3000], [-83.817, 9.615, 3010], [-83.816, 9.616, 3030], [-83.815, 9.617, 3040]].map(p => `<trkpt lat="${p[1]}" lon="${p[0]}"><ele>${p[2]}</ele></trkpt>`).join('') + '</trkseg></trk></gpx>';
  const f = new w.File([gpx], 'prueba.gpx', { type: 'application/gpx+xml' });
  if (!f.text) f.text = () => Promise.resolve(gpx);
  Object.defineProperty($('#archivo'), 'files', { value: [f], configurable: true });
  $('#archivo').dispatchEvent(new w.Event('change'));
  await new Promise(r => setTimeout(r, 800));
  console.log('importado:', t('#h-nombre'), '|', t('#h-tipo'), '|', t('#h-resumen'), '| aviso:', t('#aviso'), '| guardado:', (w.localStorage.getItem('pnlq-visor-importados') || '').length, 'bytes');
  console.log('chk elev visible:', !$('#h-elev-archivo').hidden, 'borrar visible:', !$('#h-borrar').hidden);
  console.log('ERRORES:', err.length ? err.join('\n') : 'ninguno'); process.exit(0);
}, 3000);
