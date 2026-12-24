// Idiomas en jsdom. 1) Cada diccionario (js/i18n/*.js) traduce todos los textos que extrae tools/textos.js, con las
// mismas {marcas}, y trae su formato de números y tiempos. 2) En cada idioma la interfaz abre sin errores, con lang y
// dir correctos (derecha a izquierda en hebreo y árabe), sin textos en español fuera de lo que queda en español a
// propósito, con el aviso de traducción en la bienvenida (normas) y en SOS, y con la ubicación para el 9-1-1 también
// en español. 3) El español queda igual que antes. 4) El cambio de idioma desde la bienvenida y desde Opciones.
// Uso: node prueba_idiomas.js <raíz del visor>
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path'), vm = require('vm'), { execFileSync } = require('child_process');
const raiz = process.argv[2];
const CODIGOS = ['en', 'fr', 'de', 'it', 'pt', 'ru', 'he', 'ar', 'fa', 'ja', 'zh'];
let fallar = null;
class Cargador extends ResourceLoader { fetch(u) { if (fallar && fallar.test(u)) return Promise.reject(new Error('sin red')); return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
const err = []; let navegaciones = 0;
function abrir(consulta, ajustes, sesion, idiomasTelefono) {
  const vc = new VirtualConsole();
  vc.on('jsdomError', e => { if (/navigation/.test(e.message)) { navegaciones++; return; } if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  return new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html' + consulta, runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: idiomasTelefono || ['es-CR'], configurable: true }); // idiomas del teléfono
      w.isSecureContext = true;
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify(Object.assign({ parque: 'quetzales', seleccion: 'auto', ritmo: 1 }, ajustes || {})));
      Object.keys(sesion || {}).forEach(k => w.sessionStorage.setItem(k, sesion[k]));
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(ok) { w.__gps = ok; return 7; }, clearWatch() {}, getCurrentPosition(ok) { w.__gps = ok; } } });
    } }).window;
}
const espera = ms => new Promise(r => setTimeout(r, ms));
const marcas = t => [...new Set((t.match(/\{\w+\}/g) || []))].sort().join(' ');
// Textos que quedan en español a propósito (nombres propios de senderos y lugares, la guía técnica, el 9-1-1 en español)
const NOMBRES = /^(Ojo de Agua|Barajas|Zeledonia|Principal|Mirador|Oropéndola|Pava-Catarata|Árboles Caídos|La Pava|Catarata|Sendero|I|F|B|SOS|9-1-1)$/;

(async () => {
  try {
    // 1) Diccionarios completos
    const claves = JSON.parse(execFileSync('node', [path.join(raiz, 'tools/textos.js'), raiz, require.resolve('jsdom')], { encoding: 'utf8' }));
    assert.ok(claves.length > 250, 'pocas claves: ' + claves.length);
    const dic = {};
    CODIGOS.forEach(c => {
      const ctx = { window: { Idiomas: { agregar: (k, d) => { dic[k] = d; } } } };
      vm.runInNewContext(fs.readFileSync(path.join(raiz, 'js/i18n', c + '.js'), 'utf8'), ctx);
      const d = dic[c];
      assert.ok(d, c + ': no llamó a Idiomas.agregar');
      ['dec', 'hm', 'm', 'menos'].forEach(f => assert.ok(typeof d._formato[f] === 'string' && d._formato[f], c + ': falta _formato.' + f));
      assert.match(d._formato.hm, /\{h\}.*\{mm\}/); assert.match(d._formato.m, /\{m\}/);
      const faltan = claves.filter(k => !(k in d));
      assert.deepStrictEqual(faltan, [], c + ': faltan traducciones');
      claves.forEach(k => {
        assert.ok(typeof d[k] === 'string' && d[k].trim(), c + ': vacía «' + k + '»');
        assert.strictEqual(marcas(d[k]), marcas(k), c + ': marcas distintas en «' + k + '»');
      });
      const sobran = Object.keys(d).filter(k => k !== '_formato' && claves.indexOf(k) === -1);
      assert.deepStrictEqual(sobran, [], c + ': traducciones de textos que ya no existen');
    });
    console.log('ok   ' + CODIGOS.length + ' diccionarios con las ' + claves.length + ' claves, mismas marcas y formato propio');
    // En árabe y persa, «9-1-1» tras letras de escritura árabe se vería 1-1-9 (los dígitos pasan a ser arábigos para el
    // algoritmo bidireccional): cada aparición va en un aislamiento de izquierda a derecha (U+2066…U+2069)
    ['ar', 'fa'].forEach(c => Object.keys(dic[c]).filter(k => k !== '_formato').forEach(k => {
      const v = dic[c][k];
      if (v.includes('9-1-1')) assert.strictEqual(v.split('9-1-1').length - 1, v.split('\u20669-1-1\u2069').length - 1, c + ': 9-1-1 sin aislar en «' + k + '»');
    }));
    console.log('ok   ar y fa: el 9-1-1 siempre aislado de izquierda a derecha');

    // 2) Cada idioma abre traducido
    for (const c of CODIGOS) {
      const w = abrir('?parque=quetzales&idioma=' + c);
      const $ = s => w.document.querySelector(s), t = s => $(s).textContent.replace(/[\u2066-\u2069]/g, '').replace(/[ \t\r\n]+/g, ' ').trim();  // conserva los espacios duros
      await espera(2500);
      const L = w.Idiomas.LISTA.filter(x => x.c === c)[0];
      assert.strictEqual(w.Idiomas.actual(), c);
      assert.strictEqual(w.document.documentElement.lang, L.lang);
      assert.strictEqual(w.document.documentElement.dir, L.dir);
      assert.strictEqual(w.document.documentElement.classList.contains('rtl'), L.dir === 'rtl');
      assert.ok(w.VisorPNLQ, c + ': la interfaz no arrancó');
      // Bienvenida traducida, con el aviso de traducción en «Tu visita» y en «Normas del parque» (no en «En el sendero»,
      // desde 1.21.0) y el código del idioma en el globo
      assert.ok(!$('#bienvenida').hidden);
      assert.strictEqual(t('#bv-titulo'), dic[c]['Bienvenido al {p}'].replace('{p}', dic[c]['Parque Nacional Los Quetzales']));
      assert.strictEqual(t('#bv-idioma-cod'), c.toUpperCase());
      for (let k = 0; k < 3; k++) {
        const av = $('#bv-cuerpo .bv-traduccion');
        if (k === 1) assert.ok(!av, c + ': el aviso de traducción se repite en «En el sendero»');
        else assert.ok(av && av.textContent.trim() === dic[c]['Traducción del texto oficial en español. Si hay diferencias, vale el texto en español.'], c + ': paso ' + (k + 1) + ' sin aviso de traducción');
        if (k < 2) $('#bv-siguiente').click();
      }
      assert.ok(t('#bv-cuerpo').includes(dic[c]['Portar armas de ningún tipo.']), c + ': norma sin traducir');
      // Texto de aceptación y botón traducidos, en el último paso y en la pregunta de «Ir directo»
      const acepta = dic[c]['Al continuar, confirmás que leíste la información de la visita y las normas del {p}, y que estás de acuerdo en cumplirlas.'].replace('{p}', dic[c]['Parque Nacional Los Quetzales']);
      assert.strictEqual(t('#bv-cuerpo .bv-acepta'), acepta, c + ': texto de aceptación');
      assert.strictEqual(t('#bv-siguiente'), dic[c]['Los leí y estoy de acuerdo']);
      $('#bv-saltar').click();
      assert.strictEqual(t('#bv-cuerpo .bv-acepta'), acepta, c + ': texto de aceptación en la pregunta');
      assert.strictEqual(t('#bv-cuerpo .bv-traduccion'), dic[c]['Esta es una traducción. Si hay diferencias, vale el texto en español.'], c + ': pregunta sin aviso de traducción');
      assert.strictEqual(t('#bv-si'), dic[c]['Los leí y estoy de acuerdo']);
      $('#bv-si').click();
      assert.ok($('#bienvenida').hidden);
      assert.ok(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).aceptado.quetzales, c + ': no se guardó la aceptación');
      // Opciones: el primer elemento es el idioma
      $('#b-menu').click();
      const primero = $('#p-menu').querySelector(':scope > :not(.p-cab)');
      assert.strictEqual(primero && primero.id, 'b-idioma', c + ': el idioma no es lo primero de Opciones');
      assert.strictEqual(t('#b-idioma-actual'), L.nombre);
      // Ningún texto visible en español (salvo nombres propios y lo que va en español a propósito)
      const ES = new Set(claves), restos = [];
      const tw = w.document.createTreeWalker(w.document.body, 4); let n;
      while ((n = tw.nextNode())) {
        if (n.parentElement.closest('[data-sin-traducir],script,style,#p-info .texto')) continue;
        const x = n.nodeValue.replace(/\s+/g, ' ').trim();
        if (x && ES.has(x) && !NOMBRES.test(x) && dic[c][x] !== x) restos.push(x);
      }
      w.document.querySelectorAll('[aria-label],[title],[alt]').forEach(e => ['aria-label', 'title', 'alt'].forEach(a => {
        const v = (e.getAttribute(a) || '').replace(/\s+/g, ' ').trim();
        if (v && ES.has(v) && !NOMBRES.test(v) && dic[c][v] !== v && !e.closest('[data-sin-traducir]')) restos.push(a + ': ' + v);
      }));
      assert.deepStrictEqual(restos, [], c + ': textos en español');
      assert.strictEqual(w.document.title, dic[c]['Senderos'] + ' · ' + dic[c]['PN Los Quetzales']);
      // SOS: aviso de traducción y ubicación también en español
      $('#b-emergencia').click();
      assert.ok(!$('#e-traduccion').hidden, c + ': SOS sin aviso de traducción');
      assert.strictEqual(t('#e-traduccion'), dic[c]['Esta es una traducción. Si hay diferencias, vale el texto en español.']);
      assert.strictEqual(t('#e-ubicacion'), dic[c]['Sin ubicación: el GPS está apagado. Tocá «Obtener mi ubicación».']);
      $('#e-gps').click();
      assert.ok(w.__gps, c + ': «Obtener mi ubicación» no encendió el GPS');
      w.__gps({ coords: { latitude: 9.6125, longitude: -83.8155, accuracy: 8, altitude: null, heading: null, speed: null }, timestamp: Date.now() });
      await espera(400);
      const ubic = $('#e-ubicacion').textContent;
      // De derecha a izquierda, las coordenadas van en un aislamiento de izquierda a derecha (no se invierte su orden)
      if (L.dir === 'rtl') assert.match(ubic.split('\n\n')[0], /\u2066\u20689\.61\d+\u2069,\u00a0\u2068-83\.81\d+\u2069\u2069/, c + ': coordenadas sin aislar');
      const partes = ubic.split(dic[c]['En español, para el 9-1-1:']);
      assert.strictEqual(partes.length, 2, c + ': falta la versión en español para el 9-1-1: ' + ubic);
      assert.match(partes[1], /Coordenadas: 9\.61\d+, -83\.81\d+ \(WGS84, GPS ±8 m/, c + ': la versión en español no trae las coordenadas');
      assert.match(partes[1], /PN Los Quetzales/, c + ': la versión en español no nombra el parque en español');
      const kc = 'Coordenadas: {lat}, {lon} (WGS84, GPS ±{p} m, {h}).';  // en portugués se escribe igual
      if (dic[c][kc] !== kc) assert.ok(!/Coordenadas/.test(partes[0]), c + ': la parte traducida quedó en español');
      // Fuentes y método queda en español, con su aviso
      assert.ok(!$('#i-solo-es').hidden);
      console.log('ok   ' + c + ': ' + L.dir + ', bienvenida, Opciones, SOS (ubicación también en español) y sin textos en español');
    }

    // 3) Español: sin avisos de traducción
    {
      // Teléfono en un idioma que no está entre los 12: sale la pantalla de idioma (1.21.0)
      const w = abrir('?parque=quetzales', {}, null, ['ko-KR']); const $ = s => w.document.querySelector(s);
      await espera(2500);
      assert.ok(!$('#pantalla-idioma').hidden, 'sin pantalla de idioma al abrir');
      $('#pi-lista [data-idioma="es"]').click();
      assert.strictEqual(w.document.documentElement.lang, 'es-CR'); assert.strictEqual(w.document.documentElement.dir, 'ltr');
      assert.ok(!$('#bv-cuerpo .bv-traduccion')); assert.ok($('#e-traduccion').hidden); assert.ok($('#i-solo-es').hidden);
      assert.strictEqual($('#bv-titulo').textContent.trim(), 'Bienvenido al Parque Nacional Los Quetzales');
      assert.strictEqual($('#bv-idioma-cod').textContent.trim(), 'ES');
      console.log('ok   es: sin avisos de traducción, lang es-CR');
      // 4) Cambio desde la bienvenida: el panel de idiomas queda encima, español primero; se guarda y recarga
      $('#bv-idioma').click();
      assert.ok(!$('#p-idioma').hidden, 'no abrió el panel de idiomas');
      assert.ok($('#velo').classList.contains('alto'));
      const bs = [...w.document.querySelectorAll('#lista-idiomas button')];
      assert.deepStrictEqual(bs.map(b => b.getAttribute('data-idioma')), ['es', ...CODIGOS]);
      assert.strictEqual(bs[0].getAttribute('aria-current'), 'true');
      ['he', 'ar', 'fa'].forEach(c => assert.strictEqual(w.document.querySelector('#lista-idiomas [data-idioma="' + c + '"]').getAttribute('dir'), 'rtl'));
      const antes = navegaciones;
      w.document.querySelector('#lista-idiomas [data-idioma="ja"]').click();
      assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).idioma, 'ja');
      assert.strictEqual(w.sessionStorage.getItem('pnlq-recarga-version'), null, 'desde la bienvenida debe volver a mostrarse');
      assert.strictEqual(navegaciones, antes + 1, 'no recargó');
      console.log('ok   cambio desde la bienvenida: panel encima, ' + (CODIGOS.length + 1) + ' idiomas, se guarda y recarga');
    }
    {
      // Al volver a abrir sin ?idioma se usa el guardado; desde Opciones se salta la bienvenida al recargar
      const w = abrir('?parque=quetzales', { idioma: 'ar' }); const $ = s => w.document.querySelector(s);
      await espera(2500);
      assert.strictEqual(w.Idiomas.actual(), 'ar'); assert.strictEqual(w.document.documentElement.dir, 'rtl');
      // La pantalla de idioma traducida, con el árabe guardado marcado; tocarlo sigue a la bienvenida
      // Con el idioma guardado no sale la pantalla de idioma: va directo a la bienvenida (normas sin aceptar)
      assert.ok($('#pantalla-idioma').hidden, 'con el idioma guardado salió la pantalla de idioma');
      assert.ok(!$('#bienvenida').hidden, 'con el idioma guardado no salió la bienvenida');
      // La pantalla de idioma, traducida, con el árabe marcado (se abre aquí a mano para revisarla)
      w.document.querySelector('#pantalla-idioma').hidden = false;
      $('#pi-lista').innerHTML = ''; // se pinta al abrirla de verdad; se comprueba el texto fijo traducido
      assert.strictEqual($('#pantalla-idioma .p-nota').textContent.trim(), dic.ar['Las traducciones son orientativas. Si hay diferencias, vale el texto en español.']);
      assert.strictEqual($('#pi-sos').getAttribute('aria-label'), dic.ar['Emergencia']);
      w.document.querySelector('#pantalla-idioma').hidden = true;
      $('#bv-siguiente').click(); $('#bv-siguiente').click(); $('#bv-siguiente').click();
      $('#b-menu').click(); $('#b-idioma').click();
      assert.ok(!$('#p-idioma').hidden);
      w.document.querySelector('#lista-idiomas [data-idioma="es"]').click();
      assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).idioma, 'es');
      assert.strictEqual(w.sessionStorage.getItem('pnlq-recarga-version'), '1');
      const w2 = abrir('?parque=quetzales', { idioma: 'es' }, { 'pnlq-recarga-version': '1' });
      await espera(2500);
      assert.strictEqual(w2.Idiomas.actual(), 'es'); assert.ok(w2.document.querySelector('#bienvenida').hidden, 'la bienvenida volvió tras cambiar desde Opciones');
      // Elegir otro idioma en la pantalla de idioma: se guarda y se vuelve a abrir con ?idioma=, directo en la bienvenida
      const w3 = abrir('?parque=quetzales', {}, null, ['ko-KR']); await espera(2000);
      assert.ok(!w3.document.querySelector('#pantalla-idioma').hidden, 'sin idioma guardado no salió la pantalla de idioma');
      const nav0 = navegaciones;
      w3.document.querySelector('#pi-lista [data-idioma="pt"]').click();
      assert.strictEqual(JSON.parse(w3.localStorage.getItem('pnlq-visor-ajustes')).idioma, 'pt');
      assert.strictEqual(navegaciones, nav0 + 1, 'no recargó al elegir otro idioma');
      assert.strictEqual(w3.sessionStorage.getItem('pnlq-recarga-version'), null);
      const w4 = abrir('?parque=quetzales&idioma=pt', { idioma: 'pt' }); await espera(2500);
      assert.ok(w4.document.querySelector('#pantalla-idioma').hidden, 'la pantalla de idioma se repitió tras elegir');
      assert.ok(!w4.document.querySelector('#bienvenida').hidden, 'tras elegir idioma no siguió la bienvenida');
      console.log('ok   idioma guardado al abrir; cambio desde Opciones sin repetir la bienvenida');
    }
    {
      // Simulación: rótulo traducido y la ubicación de SOS avisa, en los dos idiomas, que la posición es ficticia
      const w = abrir('?parque=quetzales&idioma=en&sinbienvenida&simular=barajas&desde=500&velocidad=0'); const $ = s => w.document.querySelector(s);
      await espera(3000);
      assert.strictEqual($('#simulacion').textContent, dic.en['Simulación · Salir ×']);
      $('#b-emergencia').click(); await espera(300);
      const u = $('#e-ubicacion').textContent, partes = u.split(dic.en['En español, para el 9-1-1:']);
      assert.ok(partes[0].startsWith(dic.en['SIMULACIÓN: posición ficticia de prueba, no es una ubicación real.']), 'simulación sin aviso: ' + u);
      assert.ok(partes[1].trim().startsWith('SIMULACIÓN: posición ficticia de prueba, no es una ubicación real.'), 'simulación sin aviso en español');
      const w2 = abrir('?parque=quetzales&sinbienvenida&simular=barajas&desde=500&velocidad=0'); await espera(3000);
      w2.document.querySelector('#b-emergencia').click(); await espera(300);
      assert.ok(w2.document.querySelector('#e-ubicacion').textContent.startsWith('SIMULACIÓN: posición ficticia de prueba'), 'simulación en español sin aviso');
      console.log('ok   simulación: rótulo traducido y SOS marca la posición como ficticia (en y es)');
    }
    {
      // Detección del idioma del teléfono (1.21.0): primera visita sin idioma guardado. Si el idioma del teléfono está
      // entre los 12, no sale la pantalla de idioma: abre la bienvenida en ese idioma, con el globo destacado; se
      // guarda al aceptar las normas. Si no está, sale la pantalla de idioma con el español marcado.
      const casos = [[['ja-JP', 'en-US'], 'ja', 'ltr'], [['de-CH', 'en'], 'de', 'ltr'], [['ar-EG'], 'ar', 'rtl'], [['iw-IL'], 'he', 'rtl'],
        [['pt-PT'], 'pt', 'ltr'], [['zh-TW'], 'zh', 'ltr'], [['ko-KR', 'fa-IR'], 'fa', 'rtl'], [['ko-KR'], 'es', 'ltr'], [['es-MX', 'en'], 'es', 'ltr']];
      for (const [tel, c, dir] of casos) {
        const w = abrir('?parque=quetzales', {}, null, tel); const $ = s => w.document.querySelector(s);
        await espera(2200);
        const nombre = tel.join(',') + ' → ' + c, hay = tel.some(x => /^(es|en|fr|de|it|pt|ru|he|iw|ar|fa|ja|zh)\b/.test(x));
        assert.strictEqual(w.Idiomas.actual(), c, nombre);
        assert.strictEqual(w.Idiomas.detectado(), hay ? c : null, nombre + ': detectado');
        assert.strictEqual(w.document.documentElement.dir, dir, nombre + ': dirección');
        const guardado = () => JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).idioma;
        assert.strictEqual(guardado(), undefined, nombre + ': se guardó al abrir');
        if (hay) {
          assert.ok($('#pantalla-idioma').hidden, nombre + ': salió la pantalla de idioma');
          assert.ok(!$('#bienvenida').hidden, nombre + ': no abrió la bienvenida');
          assert.ok($('#bv-idioma').classList.contains('resaltado'), nombre + ': el globo no está destacado');
          assert.strictEqual($('#bv-idioma-cod').textContent, c.toUpperCase());
          // Aceptar las normas guarda el idioma del teléfono y el globo deja de destacarse en la próxima visita
          $('#bv-siguiente').click(); $('#bv-siguiente').click(); $('#bv-siguiente').click();
          assert.ok($('#bienvenida').hidden, nombre + ': no se cerró la bienvenida');
          assert.strictEqual(guardado(), c, nombre + ': no se guardó al aceptar');
        } else {
          assert.ok(!$('#pantalla-idioma').hidden, nombre + ': sin pantalla de idioma');
          assert.strictEqual(w.document.querySelector('#pi-lista button.sel').getAttribute('data-idioma'), 'es');
        }
      }
      {
        // Elegir en el globo el mismo idioma detectado lo guarda y quita el destacado
        const w = abrir('?parque=quetzales', {}, null, ['it-IT']); const $ = s => w.document.querySelector(s);
        await espera(2200);
        $('#bv-idioma').click(); $('#lista-idiomas [data-idioma="it"]').click();
        assert.strictEqual(JSON.parse(w.localStorage.getItem('pnlq-visor-ajustes')).idioma, 'it');
        assert.ok(!$('#bv-idioma').classList.contains('resaltado'));
      }
      // El guardado y ?idioma= mandan sobre el teléfono
      let w = abrir('?parque=quetzales', { idioma: 'fr' }, null, ['ja-JP']); await espera(2200);
      assert.strictEqual(w.Idiomas.actual(), 'fr'); assert.strictEqual(w.Idiomas.detectado(), null);
      assert.ok(w.document.querySelector('#pantalla-idioma').hidden, 'con idioma guardado salió la pantalla de idioma');
      w = abrir('?parque=quetzales&idioma=it', {}, null, ['ja-JP']); await espera(2200);
      assert.strictEqual(w.Idiomas.actual(), 'it');
      console.log('ok   detección del idioma del teléfono: ' + casos.length + ' casos; con coincidencia abre la bienvenida en ese idioma con el globo destacado y lo guarda al aceptar; guardado y ?idioma= mandan');
    }
    {
      // Un código desconocido, o un diccionario que no carga, deja la interfaz en español
      let w = abrir('?parque=quetzales&idioma=xx'); await espera(2000);
      assert.strictEqual(w.Idiomas.actual(), 'es'); assert.ok(w.VisorPNLQ);
      // Las lenguas indígenas preparadas no tienen diccionario: no se pueden elegir ni aparecen en el selector
      assert.deepStrictEqual(Array.from(w.Idiomas.PREPARADOS, x => x.c), ['bzd', 'cjp', 'gym', 'gut', 'sab']);
      w.Idiomas.PREPARADOS.forEach(x => {
        assert.ok(!w.Idiomas.datos(x.c), x.c + ' está activa sin traducción');
        assert.ok(!fs.existsSync(path.join(raiz, 'js/i18n/' + x.c + '.js')) || w.Idiomas.datos(x.c), x.c + ': hay diccionario pero no está en la lista');
        assert.ok(!w.document.querySelector('#lista-idiomas [data-idioma="' + x.c + '"]'), x.c + ' aparece en el selector');
      });
      w = abrir('?parque=quetzales&idioma=bzd'); await espera(2000);
      assert.strictEqual(w.Idiomas.actual(), 'es');
      fallar = /i18n\/fr\.js/;
      const n = err.length;
      w = abrir('?parque=quetzales&idioma=fr'); await espera(2500);
      fallar = null;
      err.splice(n);  // jsdom informa la carga fallida del script; es lo que se prueba
      assert.strictEqual(w.Idiomas.actual(), 'es'); assert.ok(w.VisorPNLQ, 'sin diccionario la interfaz no arrancó');
      assert.strictEqual(w.document.querySelector('#bv-titulo').textContent.trim(), 'Bienvenido al Parque Nacional Los Quetzales');
      console.log('ok   código desconocido o diccionario que no carga: queda en español');
    }
    assert.deepStrictEqual(err, []);
    console.log('ERRORES: ninguno');
    process.exit(0);
  } catch (e) { console.error('FALLO:', e.message); if (err.length) console.error(err.join('\n')); process.exit(1); }
})();
