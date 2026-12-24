// Cambios de la revisión 1.18.0 en jsdom: sección «GPS y batería» en Opciones (y Capas solo con el mapa), encabezado
// del sendero como h3, foco que no sale de la ventana abierta (Tab y Mayús+Tab), «Cómo leer el mapa» por parque,
// línea de instalación, «Idioma original» con el idioma de la interfaz, «Ir a los senderos», aviso de versión nueva
// y el comienzo en negrita de cada consejo de SOS (sin espacio de más en japonés y chino).
// Uso: node prueba_accesibilidad.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const err = [];
function abrir(consulta, ajustes) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (!/getContext|navigation/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  return new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html' + consulta, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
      w.isSecureContext = true;
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify(Object.assign({ parque: 'quetzales', seleccion: 'auto', ritmo: 1 }, ajustes || {})));
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition() { return 7; }, clearWatch() {} } });
    } }).window;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const tab = (w, shift) => { const ev = new w.KeyboardEvent('keydown', { key: 'Tab', shiftKey: !!shift, bubbles: true, cancelable: true }); (w.document.activeElement || w.document.body).dispatchEvent(ev); return ev.defaultPrevented; };
const visibles = (w, v) => [...v.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')].filter(el => !el.disabled && el.getAttribute('tabindex') !== '-1' && !el.closest('[hidden]') && w.getComputedStyle(el).display !== 'none' && w.getComputedStyle(el).visibility !== 'hidden');

(async () => {
  try {
    // ── Español, Los Quetzales ──
    let w = abrir('?parque=quetzales&sinbienvenida', { idioma: 'es' }); await espera(2500);
    let $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
    // GPS y batería en el primer nivel de Opciones; Capas solo con el mapa
    const gb = $('#p-menu fieldset.gps-bateria');
    assert.ok(gb, 'falta la sección GPS y batería');
    assert.strictEqual(gb.querySelector('legend').textContent.trim(), 'GPS y batería');
    for (const id of ['chk-pantalla', 'pantalla-estado', 'chk-flecha', 'chk-adherir', 'b-detener']) assert.ok(gb.querySelector('#' + id), id + ' fuera de GPS y batería');
    for (const id of ['chk-pantalla', 'chk-flecha', 'chk-adherir', 'pantalla-estado']) assert.ok(!$('#p-capas #' + id), id + ' sigue en Capas');
    assert.deepStrictEqual([...w.document.querySelectorAll('#p-capas input')].map(i => i.id || i.value), ['relieve', 'osm', 'esri', 'chk-curvas', 'chk-limites', 'chk-vias']);
    assert.match(t('#p-info'), /\(opción en Opciones → GPS y batería\)/);
    assert.ok(!/\(opción en Capas\)|en Capas se pueden dejar|activado de inicio, en Opciones\)/.test(t('#p-info')), 'Fuentes y método manda al lugar viejo');
    console.log('ok   GPS y batería en Opciones: pantalla, flecha, pegar el punto y Detener GPS; Capas solo con el mapa');
    // Encabezado del sendero: h3, ningún h1 en Opciones
    assert.strictEqual($('#h-nombre').tagName, 'H3'); assert.ok(!$('#p-menu h1'));
    // Foco dentro de Opciones
    $('#b-menu').click();
    const v = $('#p-menu'), e = visibles(w, v);
    assert.strictEqual(w.document.activeElement, v.querySelector('.cerrar'));
    assert.ok(tab(w, true) && w.document.activeElement === e[e.length - 1], 'Mayús+Tab en el primero no fue al último');
    assert.ok(tab(w) && w.document.activeElement === e[0], 'Tab en el último no volvió al primero');
    w.document.activeElement.blur(); assert.strictEqual(w.document.activeElement, w.document.body);
    assert.ok(tab(w) && v.contains(w.document.activeElement), 'Tab desde fuera no entró en la ventana');
    assert.ok(!tab(w) || v.contains(w.document.activeElement));
    console.log('ok   Tab y Mayús+Tab no salen de Opciones (' + e.length + ' controles)');
    // Cómo leer el mapa
    $('#b-leyenda').click();
    assert.ok(!$('#p-leyenda').hidden && $('#p-menu').hidden);
    assert.strictEqual(w.document.activeElement, $('#p-leyenda .cerrar'));
    assert.ok(!$('#ley-b').hidden && !$('#ley-privado').hidden, 'en Los Quetzales faltan la B o la propiedad privada');
    assert.strictEqual(w.document.querySelectorAll('#p-leyenda li:not([hidden])').length, 6);
    assert.ok(visibles(w, $('#p-leyenda')).length === 1 && tab(w) && w.document.activeElement === $('#p-leyenda .cerrar'));
    $('#p-leyenda .cerrar').click();
    console.log('ok   Cómo leer el mapa en Los Quetzales: 6 puntos, con la B y la propiedad privada');
    // Botón «?» del mapa (1.21.0): con nombre accesible, abre la misma leyenda y el foco vuelve a él al cerrarla
    assert.strictEqual($('#b-leyenda-mapa').getAttribute('aria-label'), 'Cómo leer el mapa');
    $('#b-leyenda-mapa').focus(); $('#b-leyenda-mapa').click();
    assert.ok(!$('#p-leyenda').hidden, 'el «?» del mapa no abrió la leyenda');
    $('#p-leyenda .cerrar').click();
    assert.ok($('#p-leyenda').hidden);
    console.log('ok   botón «?» en el mapa: abre Cómo leer el mapa');
    // Instalación (jsdom no está instalado como aplicación), versión nueva, Ir a los senderos
    assert.ok(!$('#m-instalar').hidden);
    assert.strictEqual(t('#actualizar'), 'Hay una versión nueva ya descargada. Tocá para usarla; no necesita señal.');
    assert.strictEqual(t('#bv-saltar'), 'Ir a los senderos');
    // SOS: comienzo de cada consejo en negrita, con el mismo texto de siempre
    const lis = [...w.document.querySelectorAll('#p-emergencia .e-lista li')];
    assert.strictEqual(lis.length, 7); assert.ok(lis.every(li => li.firstElementChild && li.firstElementChild.tagName === 'B'));
    assert.strictEqual(lis[0].textContent, 'Una persona se queda con quien necesita ayuda. Si está herida, no la muevan, salvo que corra un peligro mayor.');
    console.log('ok   instalación visible, aviso de versión nueva, «Ir a los senderos» y consejos de SOS con comienzo en negrita');
    // Bienvenida: el foco no sale de ella
    $('#b-menu').click(); $('#b-bienvenida').click();
    assert.ok(!$('#bienvenida').hidden);
    const eb = visibles(w, $('#bienvenida'));
    eb[eb.length - 1].focus(); assert.ok(tab(w) && w.document.activeElement === eb[0], 'Tab sale de la bienvenida');
    $('#bv-saltar').click(); $('#bv-si').click();
    console.log('ok   Tab no sale de la bienvenida (' + eb.length + ' controles)');
    // «Idioma original» en español
    $('#b-menu').click(); $('#b-idioma').click();
    assert.strictEqual($('#lista-idiomas small').getAttribute('lang'), w.document.documentElement.lang); assert.match(w.document.documentElement.lang, /^es/);
    w.close();

    // ── Tapantí: sin B ni propiedad privada en la leyenda ──
    w = abrir('?parque=tapanti&sinbienvenida', { parque: 'tapanti', idioma: 'es' }); await espera(2500);
    $ = s => w.document.querySelector(s);
    assert.ok($('#ley-b').hidden && $('#ley-privado').hidden);
    assert.strictEqual(w.document.querySelectorAll('#p-leyenda li:not([hidden])').length, 4);
    console.log('ok   Cómo leer el mapa en Tapantí: 4 puntos, sin la B ni la propiedad privada');
    w.close();

    // ── Inglés y japonés ──
    w = abrir('?parque=quetzales&sinbienvenida&idioma=en', { idioma: 'en' }); await espera(2500);
    $ = s => w.document.querySelector(s); t = s => $(s).textContent.replace(/\s+/g, ' ').trim();
    $('#b-menu').click(); $('#b-idioma').click();
    const sm = $('#lista-idiomas small');
    assert.strictEqual(sm.getAttribute('lang'), 'en'); assert.strictEqual(sm.textContent, 'Original language');
    assert.strictEqual($('#p-menu .gps-bateria legend').textContent.trim(), 'GPS and battery');
    assert.strictEqual(t('#bv-saltar'), 'Go to the trails');
    assert.strictEqual(t('#t-leyenda'), 'How to read the map');
    assert.strictEqual(w.document.querySelector('#p-emergencia .e-lista li').textContent, 'One person stays with whoever needs help. If they are injured, do not move them unless they are in greater danger.');
    console.log('ok   inglés: «Original language» con lang="en", GPS and battery, Go to the trails y consejo de SOS completo');
    w.close();
    w = abrir('?parque=quetzales&sinbienvenida&idioma=ja', { idioma: 'ja' }); await espera(2500);
    const li = w.document.querySelector('#p-emergencia .e-lista li');
    assert.strictEqual(li.textContent, '一人は助けが必要な人のそばに残ります。けがをしている場合は、より大きな危険がない限り動かさないでください。');
    console.log('ok   japonés: consejo de SOS sin espacio entre el comienzo en negrita y el resto');
    w.close();
  } catch (e) { console.error(e); err.push(String(e)); }
  console.log('ERRORES:', err.length ? '\n' + err.join('\n') : 'ninguno');
  process.exit(err.length ? 1 : 0);
})();
