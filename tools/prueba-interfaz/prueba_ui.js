// Prueba funcional de la interfaz en jsdom (sin diseño visual): carga, simulación, hoja, perfil.
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
const consulta = process.argv[3] || '?simular=barajas&velocidad=40';
const vc = new VirtualConsole();
const errores = [];
vc.on('jsdomError', e => errores.push(String(e.stack || e)));
vc.on('error', (...a) => errores.push('console.error ' + a.map(x => (x && x.stack) || x).join(' ')));
vc.on('warn', e => errores.push('console.warn ' + e));
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), {
  url: 'file://' + raiz + '/index.html' + consulta, runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true,
  virtualConsole: vc,
  beforeParse(w) {
    Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
    w.fetch = (u) => {
      const p = path.join(raiz, String(u).replace(/^file:\/\/[^?]*\/app\//, ''));
      try {
        const b = fs.readFileSync(p);
        return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b.toString('utf8'))),
          arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) });
      } catch (e) { return Promise.resolve({ ok: false, status: 404 }); }
    };
    w.SVGSVGElement.prototype.createSVGRect = () => ({});
    w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); };
    w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
    w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {} });
    Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition: () => 1, clearWatch() {}, getCurrentPosition() {} } });
  }
});
const w = dom.window;
setTimeout(() => {
  const $ = s => w.document.querySelector(s);
  const t = s => ($(s) ? $(s).textContent.replace(/\s+/g, ' ').trim() : '(falta ' + s + ')');
  console.log('cargando oculto:', $('#cargando').hidden);
  console.log('chip:', t('#b-sendero'));
  console.log('simulación:', t('#simulacion'));
  console.log('nombre:', t('#h-nombre'), '|', t('#h-tipo'));
  console.log('resumen:', t('#h-resumen'));
  console.log('lugar:', t('#h-lugar'));
  console.log('inicio:', t('#h-inicio'));
  console.log('fin:', t('#h-fin'));
  console.log('extra:', t('#h-extra'));
  console.log('perfil: elementos', $('#perfil').querySelectorAll('*').length, 'clases', [...new Set([...$('#perfil').querySelectorAll('[class]')].map(e => e.getAttribute('class')))].join(','));
  console.log('lista senderos:', [...w.document.querySelectorAll('#l-senderos button, .lista button')].map(b => b.textContent.replace(/\s+/g, ' ').trim()).join(' || '));
  $('#b-menu').click(); $('#b-info').click();
  console.log('info senderos:', t('#i-senderos'));
  console.log('versión:', t('#i-version'));
  console.log('capas mapa:', Object.keys(w.VisorPNLQ.mapa._layers).length);
  console.log('ERRORES:', errores.length ? '\n' + errores.join('\n') : 'ninguno');
  process.exit(errores.length ? 1 : 0);
}, Number(process.argv[4] || 4000));
