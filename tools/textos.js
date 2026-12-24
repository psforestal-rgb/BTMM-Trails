// Lista de los textos en español que el visor traduce: los que app.js pasa a T() (literales dentro de la llamada,
// también en condiciones), los textos de datos que se traducen al mostrarlos (normas de la bienvenida, rótulos de los
// senderos, nombres de los desvíos, mensajes de importar.js) y el HTML fijo de index.html (nodos de texto y los
// atributos aria-label, title y alt, salvo lo marcado con data-sin-traducir).
// Uso: node tools/textos.js <raíz del visor> [ruta de jsdom]  → JSON con la lista ordenada.
const fs = require('fs'), path = require('path');
const raiz = process.argv[2] || path.join(__dirname, '..');
function literales(src) {
  const out = []; const re = /'((?:[^'\\]|\\.)*)'/g; let m;
  while ((m = re.exec(src))) out.push(m[1].replace(/\\'/g, "'").replace(/\\n/g, '\n'));
  return out;
}
function textosApp(src) {
  const claves = new Set();
  // Llamadas a T( y a tr( (tr es T o I.ES, la versión en español para el 9-1-1)
  const re = /(^|[^\w$.])(T|tr)\(/g; let mm;
  while ((mm = re.exec(src))) {
    const i = mm.index + mm[1].length + mm[2].length - 1;
    // argumento completo hasta el paréntesis que cierra; el primer argumento termina en la primera coma al nivel 0
    let j = i + 2, nivel = 0, primero = null, cad = null;
    for (; j < src.length; j++) {
      const c = src[j];
      if (cad) { if (c === '\\') j++; else if (c === cad) cad = null; continue; }
      if (c === "'" || c === '"') { cad = c; continue; }
      if ('([{'.includes(c)) nivel++;
      else if (')]}'.includes(c)) { if (nivel === 0) break; nivel--; }
      else if (c === ',' && nivel === 0 && primero === null) primero = j;
    }
    const arg = src.slice(i + 2, primero === null ? j : primero);
    // literales del primer argumento que no son claves de objetos ni nombres de propiedad
    literales(arg).forEach(t => { if (/[A-Za-zÁÉÍÓÚáéíóúñÑ¿¡]/.test(t) && !/^(inicio|fin|archivo|carretera)$/.test(t)) claves.add(t); });
    re.lastIndex = j;
  }
  return claves;
}
const app = fs.readFileSync(path.join(raiz, 'js/app.js'), 'utf8');
const claves = textosApp(app);
// Textos que llegan a T() desde variables: se listan aquí con su origen
const extra = [
  // RITMOS, etiquetas de extremo y sus formas «Vas…» (app.js)
  ...(app.match(/var RITMOS = \{([\s\S]*?)\};/)[1].match(/: '([^']*)'/g).map(x => x.slice(3, -1))),
  ...(app.match(/var VAS = \{([\s\S]*?)\};/)[1].match(/'([^']*)'/g).map(x => x.slice(1, -1))),
  'Ritmo rápido', 'Ritmo normal', 'Ritmo lento', 'Vas', 'Más rápido',
  // Rótulos de las vías
  ...(app.match(/var ROTULOS = \{([\s\S]*?)\};/)[1].match(/texto: '([^']*)'/g).map(x => x.slice(8, -1))),
  // Referencias con letra
  ...[...app.matchAll(/referencias: \[([\s\S]*?)\]/g)].flatMap(m => [...m[1].matchAll(/nombre: '([^']*)'/g)].map(x => x[1])),
  // Texto de aceptación de la bienvenida y datos del personal del parque que se suman en el paso «En el sendero»
  app.match(/var ACEPTA = '([^']*)'/)[1],
  ...[...app.matchAll(/personal\.push\('([^']*)'\)/g)].map(m => m[1]),
  // Rótulos importados (se guardan en español)
  'Inicio del trazado', 'Final del trazado', 'Inicio', 'Final'
];
// Normas de la bienvenida de cada parque
const bloque = app.match(/var PARQUES = \{([\s\S]*?)\n  \};/)[1];
[...bloque.matchAll(/bienvenida: \{([\s\S]*?)fuente:/g)].forEach(m => {
  literales(m[1]).forEach(t => { if (t && !/^https?:/.test(t)) extra.push(t); });
});
// Rótulos, etiquetas y desvíos que vienen en los datos de cada parque
['quetzales', 'tapanti'].forEach(p => {
  JSON.parse(fs.readFileSync(path.join(raiz, 'data', p, 'senderos.geojson'), 'utf8')).features.forEach(f => {
    const pr = f.properties;
    ['rotulo_inicio', 'rotulo_fin', 'etq_fin'].forEach(k => { if (pr[k]) extra.push(pr[k]); });
    (pr.hitos || []).forEach(h => { extra.push(h.nombre); extra.push('al ' + h.nombre.charAt(0).toLowerCase() + h.nombre.slice(1)); });
  });
});
// Mensajes de importar.js que se muestran (los que no llevan datos variables)
const imp = fs.readFileSync(path.join(raiz, 'js/importar.js'), 'utf8');
[...imp.matchAll(/new Error\('([^'+]*)'\)/g), ...imp.matchAll(/avisos\.push\('([^'+]*)'\)/g)].forEach(m => extra.push(m[1]));
// Errores de nucleo.js que llegan al aviso de importación (T(e.message))
const nuc = fs.readFileSync(path.join(raiz, 'js/nucleo.js'), 'utf8');
[...nuc.matchAll(/throw new Error\('([^'+]*)'\)/g)].forEach(m => extra.push(m[1]));
extra.forEach(t => claves.add(t));
// HTML fijo
const jsdomRuta = process.argv[3] || 'jsdom';
const { JSDOM } = require(jsdomRuta);
const dom = new JSDOM(fs.readFileSync(path.join(raiz, 'index.html'), 'utf8'));
const doc = dom.window.document, NF = dom.window.NodeFilter;
const clave = t => t.replace(/\s+/g, ' ').trim();
const SIN = /^[\s\d.,:;·•\-–—+±×≈<>↑↓()%/'"«»!?¡¿|]*$/;
const w = doc.createTreeWalker(doc.body, NF.SHOW_TEXT);
let n;
while ((n = w.nextNode())) {
  const p = n.parentNode;
  if (!p || p.closest('[data-sin-traducir], script, style')) continue;
  const k = clave(n.nodeValue); if (k && !SIN.test(k) && !/^(SOS|ES|GPS|OpenStreetMap|I|F|✕)$/.test(k)) claves.add(k);
}
doc.querySelectorAll('[aria-label], [title], [alt]').forEach(el => {
  if (el.closest('[data-sin-traducir]')) return;
  ['aria-label', 'title', 'alt'].forEach(a => { const t = el.getAttribute(a); if (t) claves.add(clave(t)); });
});
// Nombres propios y restos de código que no son textos
['ramal', 'al ', '−'].forEach(x => claves.delete(x));
const lista = [...claves].filter(x => x && !SIN.test(x)).sort((a, b) => a.localeCompare(b, 'es'));
if (require.main === module) console.log(JSON.stringify(lista, null, 1));
module.exports = { lista };
