/* Idiomas del visor. El español es el idioma de origen: cada texto de la interfaz se escribe en español y se busca
 * su traducción en el diccionario del idioma elegido (js/i18n/<código>.js). Si falta, se muestra el español.
 * Se carga antes de app.js; si el idioma no es el español, carga su diccionario y app.js arranca cuando está listo. */
(function () {
  'use strict';
  var LISTA = [
    { c: 'es', nombre: 'Español', lang: 'es-CR', locale: 'es-CR', dir: 'ltr' },
    { c: 'en', nombre: 'English', lang: 'en', locale: 'en-US', dir: 'ltr' },
    { c: 'fr', nombre: 'Français', lang: 'fr', locale: 'fr-FR', dir: 'ltr' },
    { c: 'de', nombre: 'Deutsch', lang: 'de', locale: 'de-DE', dir: 'ltr' },
    { c: 'it', nombre: 'Italiano', lang: 'it', locale: 'it-IT', dir: 'ltr' },
    { c: 'pt', nombre: 'Português (Brasil)', lang: 'pt-BR', locale: 'pt-BR', dir: 'ltr' },
    { c: 'ru', nombre: 'Русский', lang: 'ru', locale: 'ru-RU', dir: 'ltr' },
    { c: 'he', nombre: 'עברית', lang: 'he', locale: 'he-IL', dir: 'rtl' },
    { c: 'ar', nombre: 'العربية', lang: 'ar', locale: 'ar-u-nu-latn', dir: 'rtl' },
    { c: 'fa', nombre: 'فارسی', lang: 'fa', locale: 'fa-IR-u-nu-latn', dir: 'rtl' },
    { c: 'ja', nombre: '日本語', lang: 'ja', locale: 'ja-JP', dir: 'ltr' },
    { c: 'zh', nombre: '中文（简体）', lang: 'zh-Hans', locale: 'zh-CN', dir: 'ltr' }
  ];
  /* Lenguas indígenas de Costa Rica con hablantes, preparadas para agregarse cuando haya traducción hecha por
   * hablantes (código ISO 639-3). No tienen diccionario ni texto: no aparecen en el selector ni se pueden elegir con
   * ?idioma=. Para activar una, ver «Agregar una lengua indígena» en README.md. El nombre que se mostrará en el
   * selector, la escritura y el formato de números los confirman los hablantes que traduzcan. */
  var PREPARADOS = [
    { c: 'bzd', lengua: 'bribri' },
    { c: 'cjp', lengua: 'cabécar' },
    { c: 'gym', lengua: 'ngäbere' },
    { c: 'gut', lengua: 'maléku jaíka' },
    { c: 'sab', lengua: 'buglere' }
  ];
  var CLAVE_AJUSTES = 'pnlqg-visor-ajustes';
  var porCodigo = {};
  LISTA.forEach(function (x) { porCodigo[x.c] = x; });

  // Idioma elegido: ?idioma=xx (para pruebas) o el guardado en los ajustes; si no hay ninguno, el primero de los idiomas
  // del teléfono (navigator.languages, en su orden) que esté en la lista, por su código principal (pt-PT → pt de
  // Brasil, zh-TW → chino simplificado, iw → he); si ninguno está, español (1.21.0). Con un idioma detectado no sale la
  // pantalla de idioma: la bienvenida abre en ese idioma, con el globo destacado para cambiarlo. Se guarda al aceptar
  // las normas o al elegirlo en el globo.
  var codigo = 'es', detectado = null;
  function detectar() {
    var l = [];
    try { l = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]; } catch (e) { l = []; }
    for (var i = 0; i < l.length; i++) {
      var p = String(l[i] || '').toLowerCase().split(/[-_]/)[0];
      if (p === 'iw') p = 'he';
      if (porCodigo[p]) return p;
    }
    return null;
  }
  try {
    var q = new URLSearchParams(location.search).get('idioma');
    var guardado = JSON.parse(localStorage.getItem(CLAVE_AJUSTES) || '{}').idioma;
    if (porCodigo[q]) codigo = q;
    else if (porCodigo[guardado]) codigo = guardado;
    else { detectado = detectar(); codigo = detectado || 'es'; }
  } catch (e) { codigo = 'es'; }

  var diccionarios = {};
  var SIN_TRADUCIR = /^[\s\d.,:;·•\-–—+±×≈<>↑↓()%/'"«»!?¡¿|]*$/;

  /** Texto en el idioma elegido. es: texto de origen en español; v: valores para {nombre} */
  function T(es, v) {
    var d = diccionarios[codigo], t = (d && Object.prototype.hasOwnProperty.call(d, es)) ? d[es] : es;
    // De derecha a izquierda, cada valor (nombre de sendero, letra, cifra con su unidad) va aislado (U+2068…U+2069)
    // para que el algoritmo bidireccional no lo mezcle con la puntuación y las palabras de alrededor
    var aislar = porCodigo[codigo].dir === 'rtl';
    if (v) t = t.replace(/\{(\w+)\}/g, function (m, k) {
      if (v[k] === undefined || v[k] === null) return m;
      var x = String(v[k]);
      return aislar && x ? '\u2068' + x + '\u2069' : x;
    });
    return t;
  }
  /** De derecha a izquierda, aísla un fragmento armado fuera de T() (p. ej. «GPS ±8 m») del texto de alrededor */
  function aislar(x) { return porCodigo[codigo].dir === 'rtl' && x ? '\u2068' + x + '\u2069' : x; }
  /** El mismo texto siempre en español (para lo que se le dicta al 9-1-1) */
  function ES(es, v) {
    var t = es;
    if (v) t = t.replace(/\{(\w+)\}/g, function (m, k) { return v[k] === undefined || v[k] === null ? m : String(v[k]); });
    return t;
  }

  // Traducción del HTML fijo: cada nodo de texto y los atributos aria-label, title y alt cuyo texto completo
  // (sin espacios de más) tiene traducción. Lo marcado con data-sin-traducir queda en español.
  function clave(t) { return t.replace(/\s+/g, ' ').trim(); }
  function traducirDOM(raiz) {
    if (codigo === 'es') return;
    var d = diccionarios[codigo] || {};
    var andar = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT, {
      acceptNode: function (n) {
        var p = n.parentNode;
        if (!p || p.closest('[data-sin-traducir], script, style')) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    var n, cambios = [];
    while ((n = andar.nextNode())) {
      var k = clave(n.nodeValue);
      if (k && !SIN_TRADUCIR.test(k) && Object.prototype.hasOwnProperty.call(d, k)) cambios.push(n);
    }
    cambios.forEach(function (nodo) {
      // Se conservan los espacios de los bordes (separan el texto de un <input> o de un <small>)
      var v = nodo.nodeValue, ini = v.match(/^\s*/)[0], fin = v.match(/\s*$/)[0];
      nodo.nodeValue = ini + d[clave(v)] + fin;
    });
    raiz.querySelectorAll('[aria-label], [title], [alt]').forEach(function (el) {
      if (el.closest('[data-sin-traducir]')) return;
      ['aria-label', 'title', 'alt'].forEach(function (a) {
        var t = el.getAttribute(a); if (!t) return;
        var k2 = clave(t);
        if (Object.prototype.hasOwnProperty.call(d, k2)) el.setAttribute(a, d[k2]);
      });
    });
  }

  /** Idioma, dirección del texto y formatos de números y tiempos en la página y en Nucleo */
  function aplicar() {
    var x = porCodigo[codigo];
    document.documentElement.lang = x.lang;
    document.documentElement.dir = x.dir;
    document.documentElement.classList.toggle('rtl', x.dir === 'rtl');
    var f = (diccionarios[codigo] || {})._formato;
    if (window.Nucleo && window.Nucleo.configurarFormato && f) window.Nucleo.configurarFormato(f);
  }

  window.Idiomas = {
    LISTA: LISTA,
    PREPARADOS: PREPARADOS,
    actual: function () { return codigo; },
    detectado: function () { return detectado; },
    datos: function (c) { return porCodigo[c || codigo]; },
    locale: function () { return porCodigo[codigo].locale; },
    rtl: function () { return porCodigo[codigo].dir === 'rtl'; },
    agregar: function (c, d) { diccionarios[c] = d; },
    diccionario: function (c) { return diccionarios[c || codigo] || null; },
    T: T, ES: ES, aislar: aislar, traducirDOM: traducirDOM, aplicar: aplicar, clave: clave
  };

  // El diccionario del idioma elegido se carga al abrir (todos quedan guardados para usar sin conexión). La interfaz
  // (app.js) arranca con listo(), cuando el diccionario está cargado; si no se pudo cargar, arranca en español.
  var esperando = [], cargado = codigo === 'es';
  function arrancar() { cargado = true; esperando.splice(0).forEach(function (f) { f(); }); }
  window.Idiomas.listo = function (f) { if (cargado) f(); else esperando.push(f); };
  if (!cargado) {
    var sc = document.createElement('script');
    sc.src = 'js/i18n/' + codigo + '.js';
    sc.onload = function () { if (!diccionarios[codigo]) codigo = 'es'; arrancar(); };
    sc.onerror = function () { codigo = 'es'; arrancar(); };
    document.head.appendChild(sc);
  }
})();
