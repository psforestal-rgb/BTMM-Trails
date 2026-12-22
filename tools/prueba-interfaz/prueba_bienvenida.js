// Pantalla de bienvenida en jsdom: aparece al abrir, tres pasos con las normas oficiales del parque, «Siguiente»,
// «Atrás», «Ir directo a los senderos», «No mostrar al abrir», volver a abrirla desde Opciones, una vez por sesión,
// y nunca en simulación. Uso: node prueba_bienvenida.js <raíz del visor> [quetzales|tapanti]
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2], parque = process.argv[3] || 'quetzales';
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const err = [];
function abrir(consulta, ajustes, sesion) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  return new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html' + consulta, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify(Object.assign({ parque, seleccion: 'auto', ritmo: 1 }, ajustes || {})));
      if (sesion) w.sessionStorage.setItem('pnlq-bienvenida-' + parque, '1');
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
    } }).window;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const NORMAS = {
  quetzales: { nombre: 'Parque Nacional Los Quetzales', horario: 'Todos los días de 8:00 a. m. a 4:00 p. m. El último ingreso al parque es a las 2:00 p. m.',
    recomendaciones: 4, prohibiciones: 6, avisos: 0, frases: ['Portar armas de ningún tipo.', 'Cuidar sus pertenencias.', 'no dejemos basura ni huella de nuestra visita.'] },
  tapanti: { nombre: 'Parque Nacional Tapantí-Macizo de la Muerte', horario: 'De lunes a domingo, de 8:00 a. m. a 4:00 p. m., incluidos los días feriados.',
    recomendaciones: 2, prohibiciones: 8, avisos: 2, frases: ['Nadar en el río o quebradas.', 'Fumar (Ley N.º 9028).', 'pero no así las parrillas y el carbón.'] }
}[parque];
(async () => {
  try {
    // 1) Al abrir aparece, paso 1 de 3
    let w = abrir('?parque=' + parque);
    let $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
    await espera(2500);
    assert.ok(!$('#bienvenida').hidden, 'no apareció al abrir');
    assert.strictEqual(w.document.activeElement, $('#bv-cuerpo'));
    assert.strictEqual(t('#bv-titulo'), 'Bienvenido al ' + NORMAS.nombre);
    assert.ok(t('#bv-cuerpo').includes(NORMAS.horario), 'horario');
    assert.ok($('#bv-cuerpo a[href="https://serviciosenlinea.sinac.go.cr/"]'), 'enlace de compra');
    assert.strictEqual(t('#bv-parque'), 'Paso 1 de 3');
    assert.ok($('#bv-atras').disabled);
    assert.strictEqual(t('#bv-siguiente'), 'Siguiente');
    assert.strictEqual(w.sessionStorage.getItem('pnlq-bienvenida-' + parque), '1');
    const textos = [t('#bv-cuerpo')];
    // 2) Siguiente: recomendaciones
    $('#bv-siguiente').click();
    assert.strictEqual(t('#bv-titulo'), 'Recomendaciones');
    assert.strictEqual(w.document.querySelectorAll('#bv-cuerpo li').length, NORMAS.recomendaciones);
    assert.ok(!$('#bv-atras').disabled);
    textos.push(t('#bv-cuerpo'));
    // 3) Siguiente: prohibiciones, avisos y botón final
    $('#bv-siguiente').click();
    assert.strictEqual(t('#bv-titulo'), 'En el parque no se permite');
    assert.strictEqual(w.document.querySelectorAll('#bv-cuerpo li').length, NORMAS.prohibiciones);
    assert.strictEqual(w.document.querySelectorAll('#bv-cuerpo .bv-aviso').length, NORMAS.avisos);
    assert.strictEqual(t('#bv-siguiente'), 'Ir a los senderos');
    assert.ok(t('#bv-cuerpo').includes('botón rojo SOS'));
    textos.push(t('#bv-cuerpo'));
    const todo = textos.join(' ');
    NORMAS.frases.forEach(f => assert.ok(todo.includes(f), 'falta: ' + f));
    // Cada paso cita la fuente oficial
    textos.forEach((x, k) => assert.match(x, /Fuente: página oficial del .* en el sitio del SINAC, consultada el 22 de diciembre de 2026/, 'paso ' + (k + 1) + ' sin fuente'));
    // Atrás
    $('#bv-atras').click();
    assert.strictEqual(t('#bv-titulo'), 'Recomendaciones');
    $('#bv-siguiente').click(); $('#bv-siguiente').click();
    assert.ok($('#bienvenida').hidden, 'Ir a los senderos no la cerró');
    console.log('ok   ' + parque + ': aparece al abrir, 3 pasos, fuente citada, Atrás y «Ir a los senderos»');
    // 4) Volver a abrirla desde Opciones, saltar con «Ir directo a los senderos»
    $('#b-menu').click(); $('#b-bienvenida').click();
    assert.ok(!$('#bienvenida').hidden && $('#p-menu').hidden, 'no se abrió desde Opciones');
    assert.strictEqual(t('#bv-parque'), 'Paso 1 de 3');
    $('#bv-saltar').click();
    assert.ok($('#bienvenida').hidden);
    // Escape la cierra
    $('#b-menu').click(); $('#b-bienvenida').click();
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.ok($('#bienvenida').hidden, 'Escape no la cerró');
    // 5) «No mostrar al abrir» se guarda
    $('#b-menu').click(); $('#b-bienvenida').click();
    $('#bv-no-mostrar').click();
    assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).bienvenidaOculta, true);
    console.log('ok   se abre desde Opciones, «Ir directo a los senderos» y Escape la cierran, «No mostrar al abrir» se guarda');
    w.close();
    // 6) Con la opción marcada no aparece; en la misma sesión tampoco; en simulación tampoco
    for (const [nombre, consulta, aj, ses] of [['oculta', '?parque=' + parque, { bienvenidaOculta: true }, false],
      ['misma sesión', '?parque=' + parque, {}, true], ['simulación', '?parque=' + parque + '&simular=' + (parque === 'quetzales' ? 'barajas' : 'principal'), {}, false],
      ['?sinbienvenida', '?parque=' + parque + '&sinbienvenida', {}, false]]) {
      w = abrir(consulta, aj, ses); $ = s => w.document.querySelector(s);
      await espera(1500);
      assert.ok($('#bienvenida').hidden, 'apareció con ' + nombre);
      w.close();
    }
    console.log('ok   no aparece si se pidió no mostrarla, ya se vio en la sesión, en simulación ni con ?sinbienvenida');
  } catch (e) { err.push(String(e.stack || e).split('\n').slice(0, 3).join(' / ')); }
  console.log(parque + ' ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
})();
