// Revisión automática de los diccionarios de traducción (js/i18n/<código>.js), sin navegador ni dependencias.
// Comprueba: sintaxis; claves sin repetir, iguales y en el mismo orden en todos los idiomas; marcas {…} iguales a las
// de su clave (también cuántas veces aparecen); solo los caracteres invisibles previstos para cada idioma; controles
// bidireccionales equilibrados antes y después de T(); en persa y árabe, el 9-1-1 y las coordenadas aislados; en
// persa, el signo ± junto a su cifra; cifras latinas; unidades de persa (متر, کیلومتر) y de portugués (m, km);
// nombres oficiales y letras I, F y B sin traducir; y las frases que arma app.js (etiquetas «Vas…», salida más
// rápida, desvíos y paso de un sendero a otro).
// Uso: node tools/prueba_diccionarios.js [raíz del visor]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
const raiz = process.argv[2] || path.join(__dirname, '..');
const leer = (r) => fs.readFileSync(path.join(raiz, r), 'utf8');
const CODIGOS = ['en', 'fr', 'de', 'it', 'pt', 'ru', 'he', 'ar', 'fa', 'ja', 'zh'];
const RTL = ['he', 'ar', 'fa'];
let fallas = 0, avisos = 0, pruebas = 0;
function prueba(nombre, f) {
  pruebas++;
  try { f(); console.log('ok  ' + nombre); } catch (e) { fallas++; console.log('MAL ' + nombre + '\n    ' + e.message); }
}
function aviso(t) { avisos++; console.log('AVISO ' + t); }
const u = (ch) => 'U+' + ch.codePointAt(0).toString(16).toUpperCase().padStart(4, '0');

// ── Carga: cada idioma en su propio entorno, con js/idiomas.js tal cual y el diccionario como lo carga el navegador
function cargar(c) {
  const ctx = {
    URLSearchParams, console,
    location: { search: '?idioma=' + c },
    localStorage: { getItem: () => null, setItem: () => {} },
    document: {
      createElement: () => ({}),
      head: { appendChild: (sc) => { vm.runInContext(leer(sc.src), ctx, { filename: sc.src }); sc.onload(); } },
      documentElement: { classList: { toggle() {} } }
    }
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(leer('js/idiomas.js'), ctx, { filename: 'js/idiomas.js' });
  return ctx.Idiomas;
}
// Claves en el orden del archivo, leídas del texto (un objeto de JavaScript esconde las repetidas)
function clavesDelArchivo(texto) {
  const out = [];
  texto.split('\n').forEach((l) => { const m = l.match(/^ ("(?:[^"\\]|\\.)*"): /); if (m) out.push(JSON.parse(m[1])); });
  return out;
}
const marcas = (t) => (t.match(/\{\w+\}/g) || []).sort();

const I = {}, D = {}, ORDEN = {};
CODIGOS.forEach((c) => {
  prueba(c + ': el diccionario se carga y es el idioma activo', () => {
    I[c] = cargar(c);
    assert.strictEqual(I[c].actual(), c, 'idiomas.js no activó ' + c);
    D[c] = I[c].diccionario(c);
    assert.ok(D[c] && typeof D[c] === 'object', 'sin diccionario');
  });
  ORDEN[c] = clavesDelArchivo(leer('js/i18n/' + c + '.js'));
});
const ES = Object.keys(D.en).filter((k) => k !== '_formato');

prueba('claves sin repetir, las mismas y en el mismo orden en los 11 idiomas', () => {
  CODIGOS.forEach((c) => {
    const vistas = new Set(), rep = ORDEN[c].filter((k) => vistas.has(k) || !vistas.add(k));
    assert.deepStrictEqual(rep, [], c + ': claves repetidas');
    assert.deepStrictEqual(ORDEN[c], Object.keys(D[c]), c + ': el archivo y el objeto cargado no coinciden');
    assert.deepStrictEqual(ORDEN[c].filter((k) => k !== '_formato'), ES, c + ': claves u orden distintos de en');
  });
});

prueba('_formato completo (y unidades propias en ru, he, ar y fa)', () => {
  CODIGOS.forEach((c) => {
    const f = D[c]._formato;
    ['dec', 'hm', 'm', 'menos'].forEach((k) => assert.ok(typeof f[k] === 'string' && f[k], c + ': falta _formato.' + k));
    if (['ru', 'he', 'ar', 'fa'].includes(c)) ['mt', 'km'].forEach((k) => assert.ok(/\{n\}/.test(f[k] || ''), c + ': falta _formato.' + k));
  });
  assert.strictEqual(D.fa._formato.mt, '{n} متر');
  assert.strictEqual(D.fa._formato.km, '{n} کیلومتر');
  assert.ok(!('mt' in D.pt._formato) && !('km' in D.pt._formato), 'pt usa m y km del núcleo');
});

prueba('cada traducción tiene texto y las mismas marcas {…} que su clave, con las mismas repeticiones', () => {
  CODIGOS.forEach((c) => ES.forEach((k) => {
    const v = D[c][k];
    assert.ok(typeof v === 'string' && v.trim(), c + ': vacía: ' + k);
    assert.deepStrictEqual(marcas(v), marcas(k), c + ': marcas distintas en «' + k + '»');
  }));
});

// Caracteres invisibles permitidos: espacio indivisible en todos; espacio fino indivisible en francés; ZWNJ en persa;
// LRI, PDI, LRM y RLM solo en los idiomas de derecha a izquierda. El FSI (U+2068) lo pone T() al sustituir: no se guarda.
const PERMITIDOS = { todos: ['\u00a0'], fr: ['\u202f'], fa: ['\u200c'], rtl: ['\u2066', '\u2069', '\u200e', '\u200f'] };
prueba('solo los caracteres invisibles previstos para cada idioma', () => {
  CODIGOS.forEach((c) => {
    const ok = new Set([...PERMITIDOS.todos, ...(PERMITIDOS[c] || []), ...(RTL.includes(c) ? PERMITIDOS.rtl : [])]);
    ES.forEach((k) => {
      for (const ch of D[c][k]) {
        if (ch === ' ' || ok.has(ch)) continue;
        assert.ok(!/[\p{Cf}\p{Cc}\p{Zs}\p{Zl}\p{Zp}]/u.test(ch), c + ': ' + u(ch) + ' no previsto en «' + k + '»');
      }
    });
    // ZWNJ: nunca dos seguidos ni al borde de una palabra
    if (c === 'fa') ES.forEach((k) => assert.ok(!/\u200c\u200c|(^|[\s\u00a0])\u200c|\u200c($|[\s\u00a0.,،؛:])/.test(D.fa[k]), 'fa: ZWNJ suelto en «' + k + '»'));
  });
});

// Aislamientos (LRI, RLI, FSI) cerrados por su PDI, sin PDI sueltos; LRE/RLE/PDF y anulaciones no se usan
function equilibrado(t) {
  let n = 0;
  for (const ch of t) {
    if ('\u2066\u2067\u2068'.includes(ch)) n++;
    else if (ch === '\u2069') { n--; if (n < 0) return false; }
    else if ('\u202a\u202b\u202c\u202d\u202e'.includes(ch)) return false;
  }
  return n === 0;
}
const VALORES = { p: '8', lat: '9.567812', lon: '-83.812345', h: '10:42', d: '37 m', d2: '1.20 km', x: 'B', n: '2', s: 'Barajas',
  de: 'Barajas', a: 'Ojo de Agua', lugar: 'en el punto B', dest: 'al mirador', t: '5 min', e: 'error', z: '2815' };
prueba('controles bidireccionales equilibrados en el texto guardado y después de T()', () => {
  CODIGOS.forEach((c) => ES.forEach((k) => {
    assert.ok(equilibrado(D[c][k]), c + ': controles sin cerrar en «' + k + '»');
    const val = {};
    marcas(k).forEach((m) => { const n = m.slice(1, -1); val[n] = VALORES[n] || n + '7'; });
    const r = I[c].T(k, val);
    assert.ok(equilibrado(r), c + ': controles sin cerrar después de T() en «' + k + '»');
    assert.ok(!/\{\w+\}/.test(r), c + ': marca sin sustituir en «' + k + '»');
    if (RTL.includes(c)) marcas(k).forEach((m) => assert.ok(r.includes('\u2068' + val[m.slice(1, -1)] + '\u2069'), c + ': T() no aisló ' + m));
    else assert.ok(!/[\u2066-\u2069]/.test(r), c + ': aislamiento en un idioma de izquierda a derecha');
  }));
});

prueba('persa y árabe: cada 9-1-1 aislado de izquierda a derecha, una sola vez', () => {
  ['fa', 'ar'].forEach((c) => ES.filter((k) => k.includes('9-1-1')).forEach((k) => {
    const v = D[c][k], n = (k.match(/9-1-1/g) || []).length;
    assert.strictEqual((v.match(/9-1-1/g) || []).length, n, c + ': número de 9-1-1 en «' + k + '»');
    assert.strictEqual((v.match(/\u20669-1-1\u2069/g) || []).length, n, c + ': 9-1-1 sin aislar en «' + k + '»');
    assert.ok(!v.includes('\u2066\u20669-1-1') && !v.includes('9-1-1\u2069\u2069'), c + ': aislamiento repetido en «' + k + '»');
  }));
});

const COORD = 'Coordenadas: {lat}, {lon} (WGS84, GPS ±{p} m, {h}).';
prueba('persa y árabe: latitud y longitud juntas en un aislamiento, con espacio indivisible', () => {
  ['fa', 'ar'].forEach((c) => assert.ok(D[c][COORD].includes('\u2066{lat},\u00a0{lon}\u2069'), c + ': coordenadas'));
  ['fa', 'ar', 'he'].forEach((c) => {
    const r = I[c].T(COORD, { lat: '9.567812', lon: '-83.812345', p: '12', h: '10:42' });
    assert.ok(r.indexOf('9.567812') < r.indexOf('-83.812345'), c + ': la latitud va antes que la longitud');
  });
});

// En un texto de derecha a izquierda, T() aísla cada valor: el ± que lo antecede ya no se une a la cifra y el
// algoritmo bidireccional lo deja del otro lado («8±»). Por eso el ± y su marca van dentro de un aislamiento LRI…PDI.
function signosSueltos(v) {
  const malos = [];
  const re = /±\s*\{\w+\}/g; let m;
  while ((m = re.exec(v))) {
    const antes = v.slice(0, m.index), despues = v.slice(m.index + m[0].length);
    const abiertos = (antes.match(/\u2066/g) || []).length - (antes.match(/\u2069/g) || []).length;
    if (!(abiertos > 0 && despues.includes('\u2069'))) malos.push(m[0]);
    if (antes.endsWith('\u200e')) malos.push('LRM ante ' + m[0]);
  }
  return malos;
}
prueba('persa: cada ± que antecede a un valor va con él dentro de un aislamiento LRI…PDI', () => {
  ES.forEach((k) => assert.deepStrictEqual(signosSueltos(D.fa[k]), [], 'fa: «' + k + '»'));
  ['ar', 'he'].forEach((c) => ES.forEach((k) => {
    const s = signosSueltos(D[c][k]);
    if (s.length) aviso(c + ': ± separado de su cifra en «' + k + '» (pendiente, fuera de esta revisión)');
  }));
});

prueba('cifras latinas en todos los idiomas', () => {
  CODIGOS.forEach((c) => ES.forEach((k) => assert.ok(!/[\u0660-\u0669\u06f0-\u06f9]/.test(D[c][k]), c + ': cifras no latinas en «' + k + '»')));
});

prueba('unidades: persa con متر y کیلومتر, portugués con m y km, junto a su valor', () => {
  ES.forEach((k) => {
    const fa = D.fa[k], pt = D.pt[k];
    assert.ok(!/(\d|\}|\u2069)\s*(m|km|km\/h)(?![\p{L}])/u.test(fa), 'fa: unidad latina en «' + k + '»');
    (k.match(/\{\w+\} m\b/g) || []).forEach((x) => {
      const marca = x.split(' ')[0];
      assert.ok(fa.includes(marca + ' متر') || fa.includes(marca + '\u2069 متر'), 'fa: ' + marca + ' sin متر en «' + k + '»');
      assert.ok(pt.includes(marca + ' m'), 'pt: ' + marca + ' sin m en «' + k + '»');
    });
  });
});

const NOMBRES = ['Ojo de Agua', 'Barajas', 'Zeledonia', 'Árboles Caídos', 'Oropéndola', 'Pava-Catarata', 'Mirador de la Catarata',
  'Interamericana', 'Providencia', 'SINAC', 'Los Quetzales', 'Tapantí', '9-1-1', 'WGS84', 'CRTM05', 'GPS', 'SOS', 'GPX', 'KML',
  'KMZ', 'GeoJSON', '9028', 'Copernicus', 'OpenStreetMap', 'Principal'];
prueba('nombres oficiales, siglas y letras I, F y B sin traducir', () => {
  CODIGOS.forEach((c) => ES.forEach((k) => {
    const v = D[c][k];
    NOMBRES.forEach((n) => { if (k.includes(n)) assert.ok(v.includes(n), c + ': falta «' + n + '» en «' + k + '»'); });
    // Las letras de los marcadores (p. ej. «de I a F») siguen en la traducción; «I» en inglés también es «yo»
    const letras = (s) => (s.match(/(?<![A-Za-zÀ-ÿ0-9{])[IFB](?![A-Za-zÀ-ÿ0-9}])/gu) || []);
    const quedan = letras(v);
    letras(k).forEach((x) => { const i = quedan.indexOf(x); assert.ok(i >= 0, c + ': falta la letra ' + x + ' en «' + k + '»'); quedan.splice(i, 1); });
  }));
});

// ── Frases que arma app.js: se toman de su código (VAS y textoEtiqueta) para probar lo mismo que ve el visitante
const app = leer('js/app.js');
const VAS = (0, eval)('(' + app.match(/var VAS = (\{[\s\S]*?\});/)[1] + ')');
const cuerpo = app.match(/function textoEtiqueta\(e, tr, vas\) \{([\s\S]*?)\n  \}/)[1];
const CLAVES_ETQ = ['Al inicio', 'Al final', 'Al cruce', 'A la salida', 'Salida por {x}', 'Al mirador'];
prueba('etiquetas de los extremos y su forma «Vas…» en los 11 idiomas', () => {
  assert.deepStrictEqual(Object.keys(VAS).sort(), CLAVES_ETQ.slice().sort(), 'app.js cambió las etiquetas: revisar esta prueba');
  CODIGOS.forEach((c) => {
    const T = I[c].T, minus = (t) => t;   // minus() solo cambia el español
    const textoEtiqueta = new Function('VAS', 'minus', 'e', 'tr', 'vas', cuerpo).bind(null, VAS, minus);
    [...CLAVES_ETQ, ...Object.values(VAS), 'Vas', 'Más rápido', 'Más rápido: salida por {x}'].forEach((k) => assert.ok(k in D[c], c + ': falta «' + k + '»'));
    CLAVES_ETQ.forEach((k) => [false, true].forEach((vas) => {
      const r = textoEtiqueta({ clave: k, x: 'B' }, T, vas);
      assert.ok(r && !/\{\w+\}/.test(r) && equilibrado(r), c + ': «' + k + '» ' + vas);
      if (k.includes('{x}')) assert.strictEqual((r.match(/B/g) || []).length, 1, c + ': la letra B en «' + k + '»');
      if (vas) assert.strictEqual(r, T(VAS[k], { x: 'B' }), c + ': forma «Vas…» de «' + k + '»');
    }));
    const flecha = T('Más rápido: salida por {x}', { x: 'B' });
    assert.ok(flecha.includes('B') && equilibrado(flecha), c + ': salida más rápida');
  });
});

prueba('paso de un sendero a otro y destinos de los desvíos', () => {
  CODIGOS.forEach((c) => {
    const T = I[c].T;
    const lugares = [T('en el punto {x}', { x: 'B' }), T('en el inicio de {s}', { s: 'Ojo de Agua' }), T('en el final de {s}', { s: 'Barajas' })];
    lugares.forEach((lugar) => {
      const r = T('Pasaste de {de} a {a} {lugar}.', { de: 'Barajas', a: 'Ojo de Agua', lugar });
      assert.ok(r.includes('Barajas') && r.includes('Ojo de Agua') && r.includes(lugar) && equilibrado(r), c + ': ' + r);
    });
    ['al mirador', 'al final del desvío'].forEach((k) => {
      assert.ok(k in D[c], c + ': falta el destino «' + k + '»');
      ['Incluye ida y vuelta {dest} ({d})', 'Incluye ida y vuelta {dest} ({d}), solo a la ida'].forEach((f) => {
        const r = T(f, { dest: T(k), d: '119 m' });
        assert.ok(r.includes(D[c][k]) && r.includes('119 m') && equilibrado(r), c + ': ' + r);
      });
    });
  });
});

console.log('\n' + (pruebas - fallas) + ' de ' + pruebas + ' pruebas bien' + (avisos ? ', ' + avisos + ' avisos' : ''));
process.exit(fallas ? 1 : 0);
