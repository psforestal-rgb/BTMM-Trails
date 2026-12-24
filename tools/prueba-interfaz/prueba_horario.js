// Avisos según la hora (1.20.0) en jsdom, con la zona horaria del proceso puesta lejos de Costa Rica (Asia/Tokyo) para
// probar que la hora usada es la de Costa Rica (UTC−6):
// - Los Quetzales, fuera de un sendero: cuánto falta para el último ingreso (2:00 p. m.) desde 30 min antes, y que ya
//   pasó esa hora; nada antes de esos 30 min; nada con la pantalla de idioma o la bienvenida abiertas; una vez cada uno.
// - Sobre un sendero (con GPS): cierre cerca (llegarías a la salida 30 min o menos antes de las 4:00 p. m.), llegarías
//   después del cierre, y el parque ya cerró; con el tiempo a la salida que muestra la hoja. Desde 1.21.0 van en una
//   franja fija que se actualiza mientras dure; «Cerrar» la oculta hasta que la situación empeore.
// - Tapantí: sin aviso de último ingreso (su página del SINAC no da esa hora); sí los del cierre.
// - En inglés y en árabe, la hora con el formato del idioma.
// Uso: node prueba_horario.js <raíz del visor>
process.env.TZ = 'Asia/Tokyo';
const assert = require('node:assert/strict');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const fs = require('fs'), path = require('path');
const raiz = process.argv[2];
function abrir(parque, idioma) {
  class Cargador extends ResourceLoader { fetch(u) { return Promise.resolve(fs.readFileSync(path.join(raiz, u.replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')))); } }
  const vc = new VirtualConsole(), err = [];
  vc.on('jsdomError', e => { if (!/getContext/.test(e.message)) err.push(String(e.stack || e).split('\n').slice(0, 4).join(' / ')); });
  vc.on('error', (...a) => err.push(a.map(x => (x && x.stack) || x).join(' ')));
  vc.on('warn', (...a) => err.push('console.warn ' + a.join(' ')));
  const geo = {};
  const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'), { url: 'https://prueba.test/index.html?parque=' + parque + (idioma ? '&idioma=' + idioma : ''), runScripts: 'dangerously', resources: new Cargador(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      Object.defineProperty(w.navigator, 'languages', { value: ['es-CR'], configurable: true }); // el visor detecta el idioma del teléfono
      w.isSecureContext = true;
      w.localStorage.setItem('pnlq-visor-ajustes', JSON.stringify({ parque, seleccion: 'auto', ritmo: 1, ritmoAdaptable: false }));
      w.fetch = u => { const p = path.join(raiz, String(u).replace(/^https:\/\/prueba.test\//, '').replace(/[?].*/, '')); try { const b = fs.readFileSync(p); return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }); } catch (e) { return Promise.resolve({ ok: false, status: 404 }); } };
      w.SVGSVGElement.prototype.createSVGRect = () => ({}); w.HTMLCanvasElement.prototype.getContext = function () { return new Proxy({}, { get: (o, k) => (k in o ? o[k] : () => ({ data: [] })), set: (o, k, v) => { o[k] = v; return true; } }); }; w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 40, height: 12 });
      Object.defineProperty(w.navigator, 'geolocation', { value: { watchPosition(exito) { Object.assign(geo, { exito }); return 7; }, clearWatch() {} } });
    } });
  return { w: dom.window, err, geo };
}
const espera = ms => new Promise(r => setTimeout(r, ms));
// Hora de Costa Rica (24 dic. 2026) en milisegundos UTC
const cr = (h, m) => Date.UTC(2026, 11, 24, h + 6, m);
(async () => {
  const errores = [];
  for (const [parque, idioma] of [['quetzales'], ['tapanti'], ['quetzales', 'en'], ['quetzales', 'ar']]) {
    const nombre = parque + (idioma ? ' ' + idioma : '');
    const { w, err, geo } = abrir(parque, idioma);
    await espera(2500);
    const $ = s => w.document.querySelector(s), V = w.VisorPNLQ, E = V.estado, N = w.Nucleo;
    let ahora = cr(13, 20); w.Date.now = () => ahora;
    const texto = () => $('#aviso').hidden ? null : $('#aviso').textContent;
    const franja = () => $('#aviso-hora').hidden ? null : $('#ah-texto').textContent;
    const limpiar = () => { $('#aviso').hidden = true; };
    const revisar = () => { limpiar(); V.revisarHorario(); return texto(); };
    const hora = (h, m) => new Date(Date.UTC(2000, 0, 1, h, m)).toLocaleTimeString(w.document.documentElement.lang === 'en' ? 'en-US' : idioma === 'ar' ? 'ar-u-nu-latn' : 'es-CR', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
    try {
      // Con la pantalla de idioma o la bienvenida a la vista no sale nada
      const pantallas = ['#pantalla-idioma', '#bienvenida'];
      ahora = cr(13, 40);
      for (const p of pantallas) {
        pantallas.forEach(q => { $(q).hidden = q !== p; });
        assert.strictEqual(revisar(), null, nombre + ': aviso con ' + p + ' abierta');
      }
      pantallas.forEach(q => { $(q).hidden = true; });
      console.log('ok   ' + nombre + ': nada con la pantalla de idioma o la bienvenida abiertas');
      if (parque === 'quetzales') {
        ahora = cr(13, 29);
        assert.strictEqual(revisar(), null, nombre + ': aviso a 31 min del último ingreso');
        ahora = cr(13, 40);
        const t1 = revisar();
        const esperado = idioma === 'en' ? '20 min left until the last entry to the park, at ' + hora(14, 0) + '.' :
          idioma === 'ar' ? null : 'El último ingreso al parque es a las 2:00 p. m.: faltan 20 min.';
        assert.ok(t1, nombre + ': sin aviso a 20 min del último ingreso');
        if (esperado) assert.strictEqual(t1, esperado, nombre + ': texto del último ingreso');
        else assert.ok(t1.includes(hora(14, 0)) && t1.includes('20'), nombre + ': hora o minutos en árabe: ' + t1);
        assert.strictEqual(revisar(), null, nombre + ': el aviso del último ingreso se repite');
        console.log('ok   ' + nombre + ': ' + t1);
        ahora = cr(14, 10);
        const t2 = revisar();
        assert.ok(t2 && t2.includes(hora(14, 0)), nombre + ': sin aviso de que pasó el último ingreso');
        if (!idioma) assert.strictEqual(t2, 'Ya pasó la hora del último ingreso al parque (2:00 p. m.).');
        assert.strictEqual(revisar(), null, nombre + ': se repite que pasó el último ingreso');
        console.log('ok   ' + nombre + ': ' + t2);
        ahora = cr(16, 5);
        assert.strictEqual(revisar(), null, nombre + ': aviso fuera del sendero después del cierre');
      } else {
        for (const [h, m] of [[13, 40], [14, 10], [15, 50]]) { ahora = cr(h, m); assert.strictEqual(revisar(), null, nombre + ': aviso de último ingreso en Tapantí a las ' + h + ':' + m); }
        console.log('ok   ' + nombre + ': sin aviso de último ingreso');
      }
      // Sobre un sendero, con GPS
      $('#b-ubicacion').click();
      const s = E.senderos.find(x => x.oficial && x.datos.longitud > 800) || E.senderos[0], d = s.datos;
      $('#b-sendero').click(); $('#lista-senderos [data-id="' + s.id + '"]').click();
      const punto = m => { const f = N.indicePerfil(d, m), i = Math.floor(f), k = f - i, v = a => i >= a.length - 1 ? a[a.length - 1] : a[i] + (a[i + 1] - a[i]) * k; return [v(d.perfil.lon), v(d.perfil.lat)]; };
      const leer = m => { ahora += 1000; const p = punto(m); geo.exito({ timestamp: ahora, coords: { latitude: p[1], longitude: p[0], accuracy: 5, altitude: null, altitudeAccuracy: null, heading: null, speed: 1.2 } }); };
      ahora = cr(9, 0);
      for (let i = 0; i < 15; i++) leer(d.longitud / 2);
      const f = E.salidaRapida;
      assert.ok(f && f.valor && f.valor.tiempo > 0, nombre + ': sin tiempo a la salida');
      const min = f.valor.tiempo / 60, tt = N.fmtTiempo(f.valor.tiempo);
      assert.strictEqual(texto(), null, nombre + ': aviso a las 9 a. m. sobre el sendero');
      assert.strictEqual(franja(), null, nombre + ': franja a las 9 a. m.');
      // Llegarías a la salida 20 min antes del cierre: la franja sale con la próxima lectura del GPS
      ahora = cr(16, 0) - (min + 20) * 60000 - 1000; leer(d.longitud / 2);
      const t3 = franja();
      assert.ok(t3 && t3.includes(hora(16, 0)) && t3.includes(tt), nombre + ': sin franja de cierre cerca: ' + t3);
      assert.ok(!$('#aviso-hora').classList.contains('grave'), nombre + ': cierre cerca marcado como grave');
      if (!idioma) assert.strictEqual(t3, 'A las 4:00 p. m. cierra el parque. A tu ritmo, la salida está a ≈ ' + tt + '.');
      if (idioma === 'en') assert.strictEqual(t3, 'The park closes at ' + hora(16, 0) + '. At your pace, the exit is ≈ ' + tt + ' away.');
      leer(d.longitud / 2);
      assert.strictEqual(franja(), t3, nombre + ': la franja de cierre cerca no se queda');
      // Cerrarla: no vuelve con la misma situación
      $('#ah-cerrar').click(); leer(d.longitud / 2);
      assert.strictEqual(franja(), null, nombre + ': la franja cerrada volvió con la misma situación');
      console.log('ok   ' + nombre + ': ' + t3);
      // Llegarías después del cierre: vuelve, porque empeoró
      ahora = cr(16, 0) - (min - 5) * 60000 - 1000; leer(d.longitud / 2);
      const t4 = franja();
      assert.ok(t4 && t4.includes(hora(16, 0)) && t4.includes(tt), nombre + ': sin franja de llegar después del cierre: ' + t4);
      assert.ok($('#aviso-hora').classList.contains('grave'), nombre + ': llegar tarde sin marca de grave');
      if (!idioma) assert.strictEqual(t4, 'A tu ritmo llegarías a la salida después del cierre (4:00 p. m.). La salida está a ≈ ' + tt + '.');
      console.log('ok   ' + nombre + ': ' + t4);
      // Ya cerró
      ahora = cr(16, 10); leer(d.longitud / 2);
      const t5 = franja();
      assert.ok(t5 && t5.includes(hora(16, 0)) && t5.includes(N.fmtTiempo(E.salidaRapida.valor.tiempo)), nombre + ': sin franja de parque cerrado: ' + t5);
      if (!idioma) assert.strictEqual(t5, 'El parque ya cerró (4:00 p. m.). La salida está a ≈ ' + N.fmtTiempo(E.salidaRapida.valor.tiempo) + '.');
      $('#ah-cerrar').click(); leer(d.longitud / 2);
      assert.strictEqual(franja(), null, nombre + ': la franja de parque cerrado volvió tras cerrarla');
      // Al día siguiente a las 9 a. m. no queda nada
      ahora = cr(9, 0) + 86400000; leer(d.longitud / 2);
      assert.strictEqual(franja(), null, nombre + ': franja al día siguiente');
      assert.strictEqual(texto(), null, nombre + ': aviso breve sobre el sendero (ahora van en la franja)');
      console.log('ok   ' + nombre + ': ' + t5);
      assert.deepStrictEqual(err, [], nombre + ': errores de la página');
    } catch (e) { errores.push(e.message); console.log('MAL  ' + e.message); }
    w.close();
  }
  console.log(errores.length ? errores.length + ' fallas' : 'todas bien');
  process.exit(errores.length ? 1 : 0);
})();
