// Medición (solo medición, 1.23.0): tiempo de leer un GPX grande y de preparar su perfil, y espacio que ocupa al guardarlo.
// Uso: node medir_importar.js <raíz del visor>   (simulación en jsdom; los tiempos no son los de un teléfono)
const { JSDOM, ResourceLoader, VirtualConsole } = require('jsdom'); const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
class C extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, new URL(u).pathname.slice(1)))); } }
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html', runScripts: 'dangerously', resources: new C(), pretendToBeVisual: true, virtualConsole: new VirtualConsole(),
  beforeParse(w) { Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'] }); w.sessionStorage.setItem('pnlq-recarga-version', '1');
    w.fetch = u => { const b = fs.readFileSync(path.join(raiz, new URL(String(u), 'https://prueba.test/').pathname.slice(1))); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); };
    w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({ data: [] }) }); w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 }); } });
setTimeout(() => {
  const w = dom.window, N = w.Nucleo, E = w.VisorPNLQ.estado, out = {};
  for (const n of [5000, 20000]) {
    let g = '<?xml version="1.0"?><gpx version="1.1"><trk><name>prueba</name><trkseg>';
    for (let i = 0; i < n; i++) { const t = i / n; g += '<trkpt lat="' + (9.555 + 0.02 * t + 0.0003 * Math.sin(i / 7)).toFixed(7) + '" lon="' + (-83.81 + 0.02 * Math.sin(t * 3)).toFixed(7) + '"><ele>' + (2900 + 200 * t).toFixed(1) + '</ele></trkpt>'; }
    g += '</trkseg></trk></gpx>';
    let t0 = Date.now(); const l = w.Importar.leerGPX(g); const tl = Date.now() - t0;
    const coords = l[0].coords || l[0];
    t0 = Date.now(); const s = N.prepararSendero(coords, E.dem); const tp = Date.now() - t0;
    const guardado = JSON.stringify({ coords: coords.map(c => c.map((v, j) => j < 2 ? Math.round(v * 1e7) / 1e7 : Math.round(v * 10) / 10)) });
    out[n] = { bytesGPX: g.length, msLeer: tl, msPerfil: tp, longitud_m: Math.round(s.longitud), bytesGuardados: guardado.length };
  }
  console.log(JSON.stringify(out)); process.exit(0);
}, 2500);
