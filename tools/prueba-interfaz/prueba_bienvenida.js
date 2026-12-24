// Pantalla de bienvenida en jsdom: aparece al abrir hasta que se aceptan las normas, tres pasos con las normas oficiales
// del parque, «Siguiente», «Atrás», «Ir directo a los senderos» con la pregunta de deberes («Los leí y estoy de acuerdo»
// / «Leerlos»), el texto de aceptación, SOS desde la bienvenida, volver a abrirla desde Opciones, el idioma y la
// aceptación guardados (por parque y por texto de las normas), y nunca en simulación ni al recargar por una versión nueva. Uso: node prueba_bienvenida.js <raíz del visor> [quetzales|tapanti]
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2], parque = process.argv[3] || 'quetzales';
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const err = [];
function abrir(consulta, ajustes, sesion, recarga) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  return new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html' + consulta, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['ko-KR'], configurable: true }); // un idioma de teléfono que no está entre los 12: sale la pantalla de idioma, como antes de 1.21.0
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify(Object.assign({ parque, seleccion: 'auto', ritmo: 1 }, ajustes || {})));
      if (sesion) w.sessionStorage.setItem('pnlq-bienvenida-' + parque, '1');
      if (recarga) w.sessionStorage.setItem('pnlq-recarga-version', '1');
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
    } }).window;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const NORMAS = {
  quetzales: { nombre: 'Parque Nacional Los Quetzales', horario: 'Todos los días de 8:00 a. m. a 4:00 p. m. El último ingreso al parque es a las 2:00 p. m.',
    recomendaciones: 4, prohibiciones: 6, avisosSinac: 0, avisosPersonal: 2, frases: ['Portar armas de ningún tipo.', 'Cuidar sus pertenencias.', 'no dejemos basura ni huella de nuestra visita.', 'En los senderos casi no hay señal telefónica, y algunos proveedores no tienen cobertura en esta zona.'] },
  tapanti: { nombre: 'Parque Nacional Tapantí-Macizo de la Muerte', horario: 'De lunes a domingo, de 8:00 a. m. a 4:00 p. m., incluidos los días feriados.',
    recomendaciones: 2, prohibiciones: 8, avisosSinac: 2, avisosPersonal: 1, frases: ['Nadar en el río o quebradas.', 'Fumar (Ley N.º 9028).', 'pero no así las parrillas y el carbón.', 'En los senderos casi no hay señal telefónica, y algunos proveedores no tienen cobertura en esta zona.'] }
}[parque];
(async () => {
  try {
    // 0) Al abrir sale primero la pantalla de idioma, con el idioma guardado marcado y SOS; tocarlo sigue a la bienvenida
    let w = abrir('?parque=' + parque);
    let $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
    await espera(2500);
    assert.ok(!$('#pantalla-idioma').hidden, 'la pantalla de idioma no apareció al abrir');
    assert.ok($('#bienvenida').hidden, 'la bienvenida salió antes que la pantalla de idioma');
    const opciones = [...w.document.querySelectorAll('#pi-lista button')];
    assert.deepStrictEqual(opciones.map(b => b.getAttribute('data-idioma')), Array.from(w.Idiomas.LISTA, x => x.c));
    assert.strictEqual(opciones[0].getAttribute('data-idioma'), 'es');
    assert.strictEqual(w.document.activeElement, $('#pi-lista button.sel'));
    assert.strictEqual($('#pi-lista button.sel').getAttribute('data-idioma'), 'es');
    assert.ok($('#pi-sos'));
    $('#pi-lista button.sel').click();
    assert.ok($('#pantalla-idioma').hidden, 'la pantalla de idioma no se cerró');
    console.log('ok   al abrir, primero la pantalla de idioma (español marcado, ' + opciones.length + ' idiomas, SOS); tocarlo sigue a la bienvenida');
    // 1) Luego aparece la bienvenida, paso 1 de 3
    assert.ok(!$('#bienvenida').hidden, 'no apareció al abrir');
    assert.strictEqual(w.document.activeElement, $('#bv-cuerpo'));
    assert.strictEqual(t('#bv-titulo'), 'Bienvenido al ' + NORMAS.nombre);
    assert.ok(t('#bv-cuerpo').includes(NORMAS.horario), 'horario');
    assert.ok($('#bv-cuerpo a[href="https://serviciosenlinea.sinac.go.cr/"]'), 'enlace de compra');
    assert.strictEqual(t('#bv-parque'), 'Paso 1 de 3');
    // Desde 1.19.0, el paso 1 («Tu visita») trae también las recomendaciones del SINAC
    assert.strictEqual(t('#bv-cuerpo h2.bv-sub'), 'Tu visita');
    assert.strictEqual(w.document.querySelectorAll('#bv-cuerpo li').length, NORMAS.recomendaciones);
    assert.ok(t('#bv-cuerpo').includes('Recomendaciones'));
    assert.ok($('#bv-atras').disabled);
    assert.strictEqual(t('#bv-siguiente'), 'Siguiente');
    const textos = [t('#bv-cuerpo')];
    // 2) Siguiente: en el sendero (advertencias del SINAC, datos del personal del parque marcados como tales, SOS)
    $('#bv-siguiente').click();
    assert.strictEqual(t('#bv-titulo'), 'En el sendero');
    assert.strictEqual(w.document.querySelectorAll('#bv-cuerpo .bv-aviso').length, NORMAS.avisosSinac + NORMAS.avisosPersonal);
    const origen = [...w.document.querySelectorAll('#bv-cuerpo .bv-aviso .bv-origen')];
    assert.strictEqual(origen.length, NORMAS.avisosPersonal);
    assert.ok(origen.every(o => o.textContent === 'Información del personal del parque'));
    assert.ok(t('#bv-cuerpo').includes('botón rojo SOS'));
    // La línea de fuente del SINAC solo si el paso trae advertencias del SINAC, y antes de los datos del personal
    const fuente2 = $('#bv-cuerpo .bv-fuente');
    assert.strictEqual(!!fuente2, NORMAS.avisosSinac > 0, 'fuente del SINAC en el paso 2');
    if (fuente2) assert.ok(fuente2.compareDocumentPosition(origen[0]) & w.Node.DOCUMENT_POSITION_FOLLOWING, 'el dato del personal quedó antes de la fuente');
    assert.ok(!$('#bv-atras').disabled);
    textos.push(t('#bv-cuerpo'));
    // 3) Siguiente: normas del parque y botón final
    $('#bv-siguiente').click();
    assert.strictEqual(t('#bv-titulo'), 'Normas del parque');
    assert.strictEqual(t('#bv-cuerpo h3.bv-sub3'), 'En el parque no se permite');
    assert.strictEqual(w.document.querySelectorAll('#bv-cuerpo li').length, NORMAS.prohibiciones);
    assert.strictEqual(w.document.querySelectorAll('#bv-cuerpo .bv-aviso').length, 0);
    assert.strictEqual(t('#bv-siguiente'), 'Los leí y estoy de acuerdo');
    assert.strictEqual(t('#bv-cuerpo .bv-acepta'), 'Al continuar, confirmás que leíste la información de la visita y las normas del ' + NORMAS.nombre + ', y que estás de acuerdo en cumplirlas.');
    textos.push(t('#bv-cuerpo'));
    const todo = textos.join(' ');
    NORMAS.frases.forEach(f => assert.ok(todo.includes(f), 'falta: ' + f));
    // Los pasos con texto del SINAC citan la fuente oficial
    [0, 2].concat(NORMAS.avisosSinac ? [1] : []).forEach(k => assert.match(textos[k], /Fuente: página oficial del .* en el sitio del SINAC, consultada el 22 de diciembre de 2026/, 'paso ' + (k + 1) + ' sin fuente'));
    // Atrás
    $('#bv-atras').click();
    assert.strictEqual(t('#bv-titulo'), 'En el sendero');
    $('#bv-siguiente').click(); $('#bv-siguiente').click();
    assert.ok($('#bienvenida').hidden, '«Los leí y estoy de acuerdo» no la cerró');
    const aceptado = JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).aceptado;
    assert.ok(aceptado && typeof aceptado[parque] === 'string', 'no se guardó la aceptación');
    assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).idioma, 'es', 'no se guardó el idioma');
    console.log('ok   ' + parque + ': aparece al abrir, 3 pasos, fuente citada, Atrás y «Los leí y estoy de acuerdo» (guarda idioma y aceptación)');
    // 4) Volver a abrirla desde Opciones; «Ir directo a los senderos» pregunta por los deberes
    $('#b-menu').click(); $('#b-bienvenida').click();
    assert.ok(!$('#bienvenida').hidden && $('#p-menu').hidden, 'no se abrió desde Opciones');
    assert.strictEqual(t('#bv-parque'), 'Paso 1 de 3');
    assert.ok(!$('#bv-no-mostrar'), 'sigue la casilla «No mostrar al abrir»');
    $('#bv-saltar').click();
    assert.ok(!$('#bienvenida').hidden, '«Ir directo» cerró sin preguntar');
    assert.ok($('#bienvenida').classList.contains('pregunta'));
    assert.strictEqual(t('#bv-titulo'), '¿Conocés los deberes y responsabilidades para ingresar al parque?');
    assert.ok($('#bv-saltar').hidden);
    assert.strictEqual(t('#bv-si'), 'Los leí y estoy de acuerdo'); assert.strictEqual(t('#bv-leer'), 'Leerlos');
    assert.strictEqual(t('#bv-cuerpo .bv-acepta'), 'Al continuar, confirmás que leíste la información de la visita y las normas del ' + NORMAS.nombre + ', y que estás de acuerdo en cumplirlas.');
    assert.strictEqual(w.document.activeElement, $('#bv-si'));
    assert.strictEqual(t('#bv-cuerpo p:not(.bv-acepta):not(.bv-traduccion)'), 'Son el horario, las recomendaciones, las advertencias del sendero y las normas del ' + NORMAS.nombre + '.');
    // «Leerlos» lleva al paso 1 y de ahí, paso a paso, a las normas
    $('#bv-leer').click();
    assert.ok(!$('#bienvenida').classList.contains('pregunta'));
    assert.strictEqual(t('#bv-parque'), 'Paso 1 de 3');
    $('#bv-siguiente').click(); assert.strictEqual(t('#bv-titulo'), 'En el sendero');
    $('#bv-siguiente').click(); assert.strictEqual(t('#bv-titulo'), 'Normas del parque');
    $('#bv-siguiente').click(); assert.ok($('#bienvenida').hidden, '«Los leí y estoy de acuerdo» no la cerró tras leer');
    // «Los leí y estoy de acuerdo» en la pregunta va a los senderos
    $('#b-menu').click(); $('#b-bienvenida').click(); $('#bv-saltar').click(); $('#bv-si').click();
    assert.ok($('#bienvenida').hidden, '«Los leí y estoy de acuerdo» no la cerró');
    // Escape muestra la pregunta, no la salta
    $('#b-menu').click(); $('#b-bienvenida').click();
    w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
    assert.ok(!$('#bienvenida').hidden && $('#bienvenida').classList.contains('pregunta'), 'Escape no mostró la pregunta');
    $('#bv-si').click();
    // 5) SOS desde la bienvenida abre la ventana de emergencia
    $('#b-menu').click(); $('#b-bienvenida').click();
    $('#bv-sos').click();
    assert.ok($('#bienvenida').hidden && !$('#p-emergencia').hidden, 'SOS desde la bienvenida no abrió la emergencia');
    $('#p-emergencia .cerrar').click();
    console.log('ok   se abre desde Opciones; «Ir directo» pregunta por los deberes («Los leí y estoy de acuerdo» / «Leerlos») con el texto de aceptación, Escape pregunta, SOS abre la emergencia');
    w.close();
    // 6) Con el idioma y la aceptación guardados, abre directo en el mapa
    w = abrir('?parque=' + parque, { idioma: 'es', aceptado }); $ = s => w.document.querySelector(s);
    await espera(1500);
    assert.ok($('#pantalla-idioma').hidden && $('#bienvenida').hidden, 'con idioma y aceptación guardados no abrió directo en el mapa');
    w.close();
    // Idioma guardado sin aceptación: bienvenida sin pantalla de idioma. Aceptación con otro texto de las normas
    // (firma distinta) u otro parque: se vuelve a pedir. «No mostrar» de 1.11 ya no cuenta y se borra.
    const otro = parque === 'quetzales' ? 'tapanti' : 'quetzales';
    for (const [nombre, aj] of [['idioma guardado sin aceptación', { idioma: 'es' }], ['normas con otro texto', { idioma: 'es', aceptado: { [parque]: 'otra' } }],
      ['aceptación de otro parque', { idioma: 'es', aceptado: { [otro]: aceptado[parque] } }], ['«No mostrar» guardado en 1.11', { idioma: 'es', bienvenidaOculta: true }]]) {
      w = abrir('?parque=' + parque, aj); $ = s => w.document.querySelector(s);
      await espera(1500);
      assert.ok($('#pantalla-idioma').hidden, 'la pantalla de idioma apareció con ' + nombre);
      assert.ok(!$('#bienvenida').hidden, 'la bienvenida no apareció con ' + nombre);
      assert.ok(!('bienvenidaOculta' in JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes'))), 'quedó bienvenidaOculta');
      w.close();
    }
    // Sin idioma guardado sale la pantalla de idioma aunque las normas estén aceptadas; elegir el marcado no repite la bienvenida
    w = abrir('?parque=' + parque, { aceptado }); $ = s => w.document.querySelector(s);
    await espera(1500);
    assert.ok(!$('#pantalla-idioma').hidden, 'sin idioma guardado no salió la pantalla de idioma');
    $('#pi-lista button.sel').click();
    assert.ok($('#pantalla-idioma').hidden && $('#bienvenida').hidden, 'con las normas aceptadas repitió la bienvenida');
    assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).idioma, 'es');
    w.close();
    console.log('ok   idioma y aceptación guardados: abre en el mapa; se vuelve a pedir con otro texto de normas u otro parque');
    // No aparece en simulación, con ?sinbienvenida ni al recargar por una versión nueva (y solo esa vez)
    for (const [nombre, consulta, recarga] of [['simulación', '?parque=' + parque + '&simular=' + (parque === 'quetzales' ? 'barajas' : 'principal'), false],
      ['?sinbienvenida', '?parque=' + parque + '&sinbienvenida', false], ['recarga por versión nueva', '?parque=' + parque, true]]) {
      w = abrir(consulta, {}, false, recarga); $ = s => w.document.querySelector(s);
      await espera(1500);
      assert.ok($('#bienvenida').hidden, 'apareció con ' + nombre);
      assert.ok($('#pantalla-idioma').hidden, 'la pantalla de idioma apareció con ' + nombre);
      if (recarga) assert.strictEqual(w.sessionStorage.getItem('pnlq-recarga-version'), null, 'la marca de recarga no se borró');
      w.close();
    }
    // SOS desde la pantalla de idioma abre la emergencia
    w = abrir('?parque=' + parque); $ = s => w.document.querySelector(s);
    await espera(1500);
    $('#pi-sos').click();
    assert.ok($('#pantalla-idioma').hidden && !$('#p-emergencia').hidden, 'SOS desde la pantalla de idioma no abrió la emergencia');
    w.close();
    console.log('ok   no aparece en simulación, con ?sinbienvenida ni al recargar por una versión nueva');
  } catch (e) { err.push(String(e.stack || e).split('\n').slice(0, 3).join(' / ')); }
  console.log(parque + ' ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
})();
