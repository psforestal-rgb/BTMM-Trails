/* Visor de senderos de los PN Los Quetzales y Tapantí — interfaz. Depende de Leaflet, Nucleo, Importar e Idiomas.
 * Arranca cuando está cargado el diccionario del idioma elegido (en español, enseguida). */
// Precarga (1.23.0): los datos del parque no dependen del idioma, así que se piden ya, mientras se carga el diccionario
// (en otro idioma que el español la interfaz espera a tenerlo). Se usan una sola vez, en obtener(); el parque y el fondo
// se leen de la dirección y de los ajustes guardados como lo hace la interfaz, y si no coinciden la precarga
// simplemente no se usa.
window.PrecargaVisor = (function () {
  var pre = {};
  try {
    var ids = ['quetzales', 'tapanti'], g = {};
    try { g = JSON.parse(localStorage.getItem('pnlqr-visor-ajustes')) || {}; } catch (e) { /* sin almacenamiento */ }
    var p = new URLSearchParams(location.search).get('parque');
    if (ids.indexOf(p) === -1) p = ids.indexOf(g.parque) !== -1 ? g.parque : 'quetzales';
    var datos = '../data/' + p + '/';
    ['senderos.geojson', 'dem.json', 'dem-r.bin', 'relieve.json', 'meta.json'].forEach(function (a) {
      var pr = fetch(datos + a);
      pr.catch(function () { /* el error se informa al usarla */ });
      pre[datos + a] = pr;
    });
    // El relieve es el fondo predeterminado: su imagen empieza a bajar ya y el mapa la toma de la caché del navegador
    if (!g.base || g.base === 'relieve') { var im = new Image(); im.src = datos + 'relieve.jpg'; pre.imagen = im; }
  } catch (e) { /* navegador viejo: se pide todo después, como antes */ }
  return pre;
})();

window.Idiomas.listo(function () {
  'use strict';
  var N = window.Nucleo;
  // Idioma: el español es el de origen; T() da el texto en el idioma elegido (js/idiomas.js y js/i18n/<código>.js)
  var I = window.Idiomas, T = I.T, IDIOMA = I.actual();
  I.aplicar();
  I.traducirDOM(document.body);
  // En japonés y chino las oraciones van seguidas, sin espacio: se quita el que separa el comienzo en negrita de cada
  // consejo de SOS del resto de la frase
  if (IDIOMA === 'ja' || IDIOMA === 'zh') document.querySelectorAll('.e-lista b').forEach(function (b) {
    var n = b.nextSibling; if (n && n.nodeType === 3) n.nodeValue = n.nodeValue.replace(/^\s+/, '');
  });
  var VERSION = '1.23.0-p1';
  var CLAVE_AJUSTES = 'pnlqr-visor-ajustes';
  var CLAVE_IMPORTADOS = 'pnlqr-visor-importados';
  var CERCA = 25; // m desde el trazado, independiente de la precisión
  var EDAD_MAX = 30000; // ms antes de quitar la posición del perfil
  var PRECISION_BAJA = 30; // m: por encima se avisa que la ubicación es poco precisa
  var DESVIO_VIGENTE = 4 * 3600000; // ms: un desvío visitado deja de contarse hacia los extremos durante 4 h
  var ANCHO_LATERAL = 760;
  var REGRESO = 20; // m: a esta distancia o menos vuelve a contar como sobre el sendero (histéresis del aviso)
  var ESPERA_AVISO = 10000; // ms seguidos a más de CERCA antes de avisar que saliste del sendero
  // m que hay que avanzar por el sendero desde su inicio de acceso antes de que el aviso «Fuera del sendero» quede
  // armado (1.22.0, pedido del personal del parque: asegurar que ya se empezó a caminar el sendero)
  var ARMA_AVANCE = 25;
  var PERFIL_LEJOS = 500; // m: hasta esta distancia se marca en el perfil el punto del sendero más cercano

  var $ = function (s) { return document.querySelector(s); };
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function miles(n) { return Math.round(n).toLocaleString(I.locale()); }
  /** Primera letra en minúscula, solo en español (para encajar una etiqueta dentro de una frase) */
  function minus(t) { return IDIOMA === 'es' ? t.charAt(0).toLowerCase() + t.slice(1) : t; }

  // ── Estado ──────────────────────────────────────────────────────────────
  var ajustes = Object.assign({ base: 'relieve', curvas: true, limites: true, vias: true, seleccion: 'auto', adherir: true, pantalla: true, flechaSiempre: false },
    leerJSON(CLAVE_AJUSTES) || {});
  var RITMOS = {
    '0': 'Con GPS, el tiempo se adapta a tu avance y a la pendiente. Las pausas detectadas se excluyen.',
    '1.2': 'Ritmo rápido · 6 km/h en llano, sin paradas.',
    '1': 'Ritmo normal · 5 km/h en llano, sin paradas.',
    '0.6': 'Ritmo lento · 3 km/h en llano, sin paradas.'
  };
  // El 1 de 1.2 era el valor inicial, no distinguía selección explícita de predeterminado.
  if (!ajustes.ritmoAdaptable) {
    if (![0.6, 1.2].includes(ajustes.ritmo)) ajustes.ritmo = 0;
    ajustes.ritmoAdaptable = true;
    ajustes.hojaCompacta = false;
    ajustes.gpsActivo = false;
  }
  if (!Object.prototype.hasOwnProperty.call(RITMOS, ajustes.ritmo)) ajustes.ritmo = 0;
  var ritmoMedido = N.crearRitmo(), vencimiento, sesionGPS = 0;
  var vista = 'todos'; // todos, activo, libre o gps
  var estado = {
    senderos: [],          // {id, nombre, tipo, oficial, props, datos (Nucleo), capa}
    activo: null,          // sendero mostrado
    posicion: null,        // {lon, lat, precision, altitud, precAlt, rumbo, velocidad, hora}
    proy: null,            // proyección de la posición sobre el sendero activo
    siguiendo: false,
    vigilancia: null,
    dem: null,
    simulacion: null,
    filtro: N.filtroPosicion(), // suaviza el temblor del GPS y descarta lecturas muy imprecisas
    historial: [],         // [{t, s}] avance sobre el sendero activo, para saber hacia dónde se camina
    sentido: null,         // {hacia: 'inicio'|'fin', t}: último sentido de marcha medido, que dura en las paradas
    descartadas: 0,
    retenidas: 0,          // saltos grandes del GPS que esperaron una segunda lectura (ver N.filtroPosicion)
    situacion: null,
    vencida: false,
    marca: null,           // [lat, lon] donde se dibuja el punto azul (pegado al sendero o la posición filtrada)
    vigia: N.vigiaSendero({ umbral: CERCA, regreso: REGRESO, espera: ESPERA_AVISO }),
    privado: { armado: false, desde: null, mostrar: false, cerrado: false }, // aviso de propiedad privada tras un extremo
    flechaSOS: false,      // la flecha a la salida se muestra desde que se abre SOS (o siempre, si se eligió en Capas)
    avisoDist: null        // última distancia escrita en el aviso de fuera del sendero
  };

  // ── Parque ──────────────────────────────────────────────────────────────
  // Cada parque tiene sus datos en data/<id>/. «ext» es el recorte del relieve y del modelo de
  // elevación (meta.json de cada parque): decide en qué parque se muestra un trazado importado y
  // si tu ubicación cae en el otro parque.
  var PARQUES = {
    quetzales: { nombre: 'PN Los Quetzales', centro: [9.609, -83.818],
      // Carretera Interamericana y camino a Providencia (OpenStreetMap, data/quetzales/vias.geojson)
      vias: true,
      // Pantalla de bienvenida: horario, recomendaciones y prohibiciones copiadas de la página oficial del parque
      // en el sitio del SINAC (consultada el 22 de diciembre de 2026). No se agrega ninguna norma que no esté ahí.
      bienvenida: {
        nombreLargo: 'Parque Nacional Los Quetzales',
        horario: 'Todos los días de 8:00 a. m. a 4:00 p. m. El último ingreso al parque es a las 2:00 p. m.',
        entradas: 'Las entradas se adquieren únicamente mediante el sistema en línea del SINAC.',
        recomendaciones: ['Vestir ropa cómoda y calzado cerrado para las caminatas.',
          'Transitar solamente por los senderos o zonas de uso público.',
          'No alimentar ni tocar los animales silvestres.',
          'Cuidar sus pertenencias.'],
        prohibiciones: ['Ingresar en estado de embriaguez, así como ingerir o consumir drogas.',
          'Extraer piedras, plantas u otro recurso natural del área silvestre.',
          'Ingresar con animales domésticos o mascotas.',
          'Portar armas de ningún tipo.',
          'Causar daños a la infraestructura, vegetación, animales u otros recursos del área silvestre.',
          'Instalar o pegar propaganda de cualquier índole.'],
        avisos: [],
        // Advertencias que no vienen de la página del SINAC: la de la señal la dio el personal del parque (23-dic-2026)
        avisosParque: ['En los senderos casi no hay señal telefónica, y algunos proveedores no tienen cobertura en esta zona.'],
        cierre: 'Ayúdenos a mantener las áreas silvestres limpias, no dejemos basura ni huella de nuestra visita.',
        fuente: 'https://www.sinac.go.cr/es/ac/accvc/pnlq/paginas/default.aspx' },
      ext: { oeste: -83.882, este: -83.780, sur: 9.520, norte: 9.650 },
      trazados: 'Los senderos vienen del catálogo de la aplicación Mantenimiento de Senderos PNLQ (repositorio ' +
        'BTMM-Senderos), en CRTM05, convertidos a WGS84. Ese repositorio no documenta cómo se levantaron. En diciembre ' +
        'de 2026, Ojo de Agua y Barajas se corrigieron con seis caminatas registradas con un GPS Garmin GPSMAP 65s entre ' +
        'julio y octubre de 2026: en cada tramo el trazado sigue la grabación con los puntos más seguidos, para conservar ' +
        'las curvas cerradas, se centra en la mediana de las pasadas donde hay varias y se suaviza con un filtro gaussiano ' +
        'de 2 m. Los puntos de esas caminatas quedaron separados entre unos 20 y 70 m, así que una curva más corta que ' +
        'eso puede no verse y la distancia puede quedar algo corta. El desvío al mirador sigue como en el catálogo porque ' +
        'el GPS no lo recorrió. Zeledonia se redibujó el 17 de diciembre de 2026 con 37 puntos marcados a mano con el ' +
        'mismo GPS a lo largo del sendero, uno cada 14 m en promedio, unidos en orden y sin suavizar para conservar las ' +
        'vueltas; las de los primeros 100 m tienen tramos de 4 a 9 m, del orden del error del GPS bajo el bosque. Su perfil ' +
        'conserva el nivel del modelo de elevación, pero la forma se ajustó con el altímetro del GPS de esa misma caminata ' +
        '(ver Elevación y perfil). Barajas incluye el desvío al mirador de ida y de vuelta sobre la misma línea, así que ' +
        'su largo cuenta la visita al mirador. Su final cae sobre Ojo de Agua; en el mapa ese punto lleva la letra B ' +
        '(«B · Final de Barajas»), y en el perfil de Ojo de Agua una línea punteada con la B marca el mismo lugar. ' +
        'Barajas empieza sobre Ojo de Agua a 113 m de su inicio, así que forma un circuito con él: con GPS, en Barajas ' +
        'cada tarjeta da la distancia y el tiempo hasta la salida (el inicio de Ojo de Agua) por ese lado, y al pasar ' +
        'de un sendero al otro en un empalme el visor lo detecta y conserva el ritmo medido.',
      inicio: 'El inicio de cada sendero es el extremo más cercano al acceso común (centroide de las entradas marcadas ' +
        'en ese catálogo).',
      // Puntos de referencia con letra: el extremo de un sendero que cae sobre otro. La posición se toma del
      // extremo del trazado («de»), así sigue al dato si se redibuja; se comprueba que esté sobre «sobre».
      referencias: [{ letra: 'B', nombre: 'Final de Barajas', de: 'Barajas', extremo: 'fin', sobre: 'Ojo de Agua' }],
      // Circuito: Barajas empieza y termina sobre Ojo de Agua (a unos 80 m del inicio y en B). La salida es el inicio de
      // Ojo de Agua. En Barajas, cada tarjeta da la distancia y el tiempo hasta la salida por ese lado: lo que falta de
      // Barajas más el tramo de Ojo de Agua desde el empalme hasta su inicio. Al pasar de un sendero al otro por un
      // empalme, el visor sigue al sendero nuevo (también con la selección fija) y conserva el ritmo medido.
      circuito: { senderos: ['Ojo de Agua', 'Barajas'], salida: { sendero: 'Ojo de Agua', extremo: 'inicio' } },
      // Horas del horario oficial (página del SINAC, la misma de la bienvenida), para los avisos según la hora
      horas: { cierra: '16:00', ultimoIngreso: '14:00' },
      // Extremos donde el camino sigue por propiedad privada: se avisa al pasar más de CERCA m de ese extremo
      // (dato del personal del parque, 22 dic. 2026)
      privados: [{ sendero: 'Ojo de Agua', extremo: 'fin' }] },
    tapanti: { nombre: 'PN Tapantí', centro: [9.747, -83.780],
      bienvenida: {
        nombreLargo: 'Parque Nacional Tapantí-Macizo de la Muerte',
        horario: 'De lunes a domingo, de 8:00 a. m. a 4:00 p. m., incluidos los días feriados.',
        entradas: 'Las entradas se adquieren solo mediante el sistema en línea del SINAC.',
        recomendaciones: ['Debido a las altas precipitaciones, traer paraguas o capa, así como ropa extra en cualquier época del año; además de repelente, bloqueador solar y sombrero.',
          'Se permite el ingreso con alimentos, pero no así las parrillas y el carbón.'],
        prohibiciones: ['Nadar en el río o quebradas.',
          'Ingresar en estado de embriaguez, así como ingerir o consumir drogas.',
          'Ingresar con animales domésticos o mascotas.',
          'Ingresar con vehículos o motos que generen exceso de ruido o sin silenciador.',
          'Extraer piedras, plantas u otro recurso natural del área silvestre.',
          'Transitar fuera de los senderos o zonas destinadas al uso público.',
          'Fumar (Ley N.º 9028).',
          'Botar basura.'],
        avisos: ['Los senderos Principal y Mirador están en una zona de alto riesgo ante eventos naturales: por eso o por falta de personal pueden cerrarse en cualquier momento, si así lo considera la administración.',
          'No ingresar a las zonas de acceso restringido. No permanecer en las zonas de deslizamiento o de alto riesgo.'],
        // Advertencia que no viene de la página del SINAC: la dio el personal del parque (23-dic-2026)
        avisosParque: ['En los senderos casi no hay señal telefónica, y algunos proveedores no tienen cobertura en esta zona.'],
        cierre: '',
        fuente: 'https://www.sinac.go.cr/es/ac/accvc/pntpmm/paginas/default.aspx' },
      // Horas del horario oficial (página del SINAC): la página no da una hora de último ingreso
      horas: { cierra: '16:00' },
      ext: { oeste: -83.805, este: -83.755, sur: 9.715, norte: 9.780 },
      trazados: 'Los senderos vienen de recorridos de GPS Garmin grabados el 17 de agosto de 2022 (archivo «senderos», ' +
        'CRTM05), convertidos a WGS84. Se unieron los tramos de cada grabación y se quitaron las paradas, las idas y ' +
        'vueltas cortas y los rizos del GPS. Donde el mismo tramo se grabó más de una vez (Principal y Pava-Catarata) se ' +
        'tomó la mediana de las pasadas. Después se suavizó con un filtro gaussiano de 2 a 2,5 m, que conserva las ' +
        'curvas cerradas. Árboles Caídos y Oropéndola tienen una sola pasada y conservan parte del temblor del GPS. El ' +
        'tramo de 68 m que une las dos vueltas de Oropéndola se caminó de ida y de vuelta: se promedió en una sola línea ' +
        'que se recorre dos veces. En ' +
        'tramos rectos el GPS grabó pocos puntos, por eso hay vértices muy separados. Pava-Catarata incluye su desvío ' +
        'de 56 m de ida y de vuelta sobre la misma línea, así que su largo cuenta llegar al final del desvío. Ese desvío ' +
        'se hace solo a la ida: la distancia al inicio no lo cuenta.',
      inicio: 'Principal empieza en la entrada del parque (extremo norte) y termina en el mirador de la catarata. ' +
        'Árboles Caídos, Oropéndola y Pava-Catarata empiezan en su empalme con Principal: Árboles Caídos vuelve a ' +
        'Principal más al sur y Oropéndola es un circuito que vuelve al mismo empalme. El ramal Mirador de la Catarata ' +
        'empieza en su empalme. La salida es el inicio de Principal (la entrada del parque): con GPS, en los demás ' +
        'senderos cada tarjeta suma el tramo de Principal desde su empalme hasta la entrada.',
      circuito: { senderos: ['Principal', 'Arboles_Caidos', 'Oropendola', 'Pava_Catarata', 'Mirador_Catarata'],
        salida: { sendero: 'Principal', extremo: 'inicio' } } }
  };
  var parque = (function () {
    var p = null;
    try { p = new URLSearchParams(location.search).get('parque'); } catch (e) { /* navegador viejo */ }
    if (!Object.prototype.hasOwnProperty.call(PARQUES, p)) p = null;
    if (!p) p = Object.prototype.hasOwnProperty.call(PARQUES, ajustes.parque) ? ajustes.parque : 'quetzales';
    return p;
  })();
  var DATOS = '../data/' + parque + '/';
  // La selección guardada es de un sendero del parque anterior: se vuelve a la automática
  if (ajustes.parque && ajustes.parque !== parque) ajustes.seleccion = 'auto';
  ajustes.parque = parque;
  estado.parque = parque;
  function parqueEn(lon, lat) {
    var ids = Object.keys(PARQUES);
    for (var i = 0; i < ids.length; i++) {
      var e = PARQUES[ids[i]].ext;
      if (lon > e.oeste && lon < e.este && lat > e.sur && lat < e.norte) return ids[i];
    }
    return null;
  }
  /** Parque donde cae un trazado (el de su primer vértice dentro de alguno), o null si queda fuera de los dos */
  function parqueDeTrazado(coords) {
    for (var i = 0; i < coords.length; i++) { var p = parqueEn(coords[i][0], coords[i][1]); if (p) return p; }
    return null;
  }
  function cambiarParque(p) {
    if (!Object.prototype.hasOwnProperty.call(PARQUES, p) || p === parque) return;
    ajustes.parque = p; ajustes.seleccion = 'auto';
    // En simulación no se guardan ajustes: el parque viaja en la dirección
    guardarAjustes();
    location.replace(location.pathname + '?parque=' + p + (IDIOMA !== 'es' ? '&idioma=' + IDIOMA : ''));
  }

  function leerJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function guardarAjustes() {
    // En simulación la selección del sendero simulado no se guarda: se conserva la que había
    if (estado.simulacion) return;
    var copia = Object.assign({}, ajustes);
    try { localStorage.setItem(CLAVE_AJUSTES, JSON.stringify(copia)); } catch (e) { /* sin almacenamiento */ }
  }

  // ── Mapa ────────────────────────────────────────────────────────────────
  var mapa = L.map('mapa', { zoomControl: false, attributionControl: true, minZoom: 11, maxZoom: 19, preferCanvas: false,
    tap: false, zoomSnap: 0.5 });
  // Vista provisional sobre el parque mientras cargan los datos (el mapa necesita una vista para dibujar capas)
  mapa.setView(PARQUES[parque].centro, 13);
  mapa.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(mapa);
  var lienzo = L.canvas({ padding: 0.3 });

  mapa.createPane('relieve'); mapa.getPane('relieve').style.zIndex = 150;
  mapa.createPane('curvas'); mapa.getPane('curvas').style.zIndex = 380;
  mapa.createPane('vias'); mapa.getPane('vias').style.zIndex = 400;
  mapa.createPane('senderos'); mapa.getPane('senderos').style.zIndex = 420;
  mapa.createPane('posicion'); mapa.getPane('posicion').style.zIndex = 640;

  var bases = {
    relieve: null, // se crea al cargar relieve.json
    osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, crossOrigin: 'anonymous',
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">' + esc(T('colaboradores de OpenStreetMap')) + '</a>'
    }),
    esri: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, maxNativeZoom: 18, crossOrigin: 'anonymous',
      attribution: esc(T('Imagen © Esri, Maxar, Earthstar Geographics y la comunidad de usuarios SIG'))
    })
  };
  var capaCurvas = null, capaLimites = null, capaVias = null, capaExtremos = L.layerGroup().addTo(mapa), capaReferencias = L.layerGroup().addTo(mapa),
    capaFlecha = L.layerGroup().addTo(mapa);
  var marcadorCursor = L.circleMarker([0, 0], { pane: 'posicion', radius: 7, color: '#fff', weight: 2, fillColor: '#7a3cff', fillOpacity: 1, interactive: false });

  // ── Área visible del mapa (descontando la hoja, la barra y la botonera) ──
  function esAncho() { return window.innerWidth >= ANCHO_LATERAL || (window.innerWidth >= 550 && window.innerHeight <= 470); }
  function margenes() {
    var hoja = $('#hoja'), barra = document.querySelector('.barra');
    var arriba = barra ? barra.getBoundingClientRect().bottom + 8 : 60;
    if (esAncho()) return { izq: hoja.getBoundingClientRect().right + 22, arr: 25, der: 76, aba: 82 };
    var aviso = $('#fuera-sendero');
    // Con el aviso de salida visible, el área útil empieza debajo de él para que tu punto no quede tapado
    if (aviso && !aviso.hidden) arriba = Math.max(arriba, aviso.getBoundingClientRect().bottom + 4);
    return { izq: 24, arr: arriba + (estado.simulacion ? 42 : 16), der: 73, aba: hoja.offsetHeight + 85 };
  }
  /** fitBounds dejando el sendero en la parte del mapa que no tapa la hoja */
  function encuadrar(limites, maxZoom) {
    var m = margenes();
    mapa.fitBounds(limites, { paddingTopLeft: [m.izq, m.arr], paddingBottomRight: [m.der, m.aba], maxZoom: maxZoom || 18, animate: false });
  }
  /** Centra un punto en el área visible (sobre la hoja), no en el centro de la pantalla */
  function centrarEn(ll, zoom, animar) {
    zoom = zoom === undefined ? mapa.getZoom() : zoom;
    var m = margenes(), t = mapa.getSize();
    var dx = (m.izq + (t.x - m.der)) / 2 - t.x / 2, dy = (m.arr + (t.y - m.aba)) / 2 - t.y / 2;
    var centro = mapa.unproject(mapa.project(L.latLng(ll), zoom).subtract([dx, dy]), zoom);
    mapa.setView(centro, zoom, { animate: !!animar });
  }
  var grupo, ultimoAlto = -1;
  function ajustarAltoHoja() {
    var alto = esAncho() ? 0 : $('#hoja').offsetHeight;
    if (alto === ultimoAlto) return;
    ultimoAlto = alto;
    document.documentElement.style.setProperty('--hoja-alto', alto + 'px');
    reencuadrar();
  }
  function reencuadrar() {
    if (!estado.activo || !grupo) return;
    if (vista === 'todos') encuadrar(grupo.getBounds(), 16);
    else if (vista === 'activo') encuadrarActivo();
    else if (vista === 'gps' && estado.posicion && !estado.vencida) {
      centrarEn(estado.marca || [estado.posicion.lat, estado.posicion.lon], undefined, false);
    }
  }
  if (window.ResizeObserver) new ResizeObserver(ajustarAltoHoja).observe($('#hoja'));
  window.addEventListener('resize', function () {
    ajustarAltoHoja();
    requestAnimationFrame(function () { mapa.invalidateSize({pan:false}); reencuadrar(); });
  });
  ajustarAltoHoja();


  // ── Carga de datos ──────────────────────────────────────────────────────
  function obtener(url, tipo) {
    var pre = window.PrecargaVisor && window.PrecargaVisor[url];
    if (pre) delete window.PrecargaVisor[url];
    return (pre || fetch(url)).then(function (r) {
      if (!r.ok) throw new Error('No se pudo cargar ' + url + ' (' + r.status + ')');
      return tipo === 'bin' ? r.arrayBuffer() : r.json();
    });
  }

  // meta.json (fecha de los datos y fuente de los límites) solo se muestra en «Fuentes y método»: ya no detiene el
  // mapa (1.23.0). Si ese panel está abierto cuando llega, se vuelve a pintar.
  obtener(DATOS + 'meta.json').then(function (m) {
    estado.meta = m;
    if (!$('#p-info').hidden) pintarInfo();
  }).catch(function (e) { console.warn(e); });
  // DEM en formato reversible (dem-r.bin, 1.23.0): los mismos valores que dem.bin, unos 40 % más livianos. Si no se
  // pudiera leer (archivo dañado), se pide dem.bin, que sigue publicado (con conexión).
  function obtenerDEM(meta) {
    return obtener(DATOS + 'dem-r.bin', 'bin').then(function (b) {
      var x = N.decodificarDEM(b);
      if (x.columnas !== meta.columnas || x.filas !== meta.filas) throw new Error('dem-r.bin no coincide con dem.json');
      return x.datos;
    }).catch(function (e) {
      console.warn(e);
      return obtener(DATOS + 'dem.bin', 'bin').then(function (b) { return new Uint16Array(b); });
    });
  }
  Promise.all([
    obtener(DATOS + 'senderos.geojson'), obtener(DATOS + 'dem.json').then(function (m) {
      return obtenerDEM(m).then(function (datos) { return { meta: m, datos: datos }; });
    }),
    obtener(DATOS + 'relieve.json')
  ]).then(function (r) {
    estado.dem = N.crearDEM(r[1].datos, r[1].meta);
    var rel = r[2];
    bases.relieve = L.imageOverlay(DATOS + 'relieve.jpg', [[rel.sur, rel.oeste], [rel.norte, rel.este]],
      { pane: 'relieve', className: 'relieve-pnlq', attribution: esc(T('Relieve')) + ': Copernicus GLO-30 (© DLR, © Airbus, ESA)', interactive: false });
    ponerBase(ajustes.base);
    r[0].features.forEach(function (f) {
      agregarSendero({ id: f.properties.id, nombre: f.properties.nombre, tipo: f.properties.tipo, oficial: true,
        props: f.properties, coords: f.geometry.coordinates });
    });
    (leerJSON(CLAVE_IMPORTADOS) || []).forEach(function (imp) {
      // Un trazado importado se muestra en el parque donde cae; si no cae en ninguno, en los dos
      try { var p = parqueDeTrazado(imp.coords); if (p && p !== parque) return; agregarSendero(imp); } catch (e) { console.warn('Trazado importado inválido', e); }
    });
    crearReferencias();
    crearCircuito();
    grupo = L.featureGroup(estado.senderos.filter(function (s) { return s.oficial; }).map(function (s) { return s.capa; }));
    var elegido = buscar(ajustes.seleccion);
    if (!elegido) ajustes.seleccion = 'auto';
    vista = elegido ? 'activo' : 'todos';
    activar(elegido || estado.senderos[0], false);
    ajustarAltoHoja();
    reencuadrar();
    cargarCapasSecundarias();
    iniciarSimulacionSiSePide();
    reanudarGPSsiHayPermiso();
    actualizarRotulos();
    $('#cargando').hidden = true;
  }).catch(function (e) {
    console.error(e);
    $('#cargando').textContent = T('No se pudieron cargar los datos del visor: {e}. Si es la primera vez que la abrís, necesitás conexión una vez.', { e: e.message });
  });

  // ── Puntos de referencia con letra (por ejemplo, B: final de Barajas sobre Ojo de Agua) ──
  var REF_TOLERANCIA = 10; // m: el extremo debe quedar sobre el otro sendero
  function crearReferencias() {
    estado.referencias = [];
    capaReferencias.clearLayers();
    (PARQUES[parque].referencias || []).forEach(function (r) {
      var de = buscar(r.de), sobre = buscar(r.sobre);
      if (!de || !sobre || !de.oficial || !sobre.oficial) return;
      var c = de.datos.coords, p = r.extremo === 'inicio' ? c[0] : c[c.length - 1];
      var pr = N.proyectar(sobre.datos, p[0], p[1]);
      if (!(pr.dist <= REF_TOLERANCIA)) { console.warn('Referencia ' + r.letra + ' fuera de ' + r.sobre + ': ' + pr.dist.toFixed(1) + ' m'); return; }
      var ref = { letra: r.letra, nombre: r.nombre, de: de, sobre: sobre, extremo: r.extremo, lon: p[0], lat: p[1], s: pr.s };
      var texto = r.letra + ' · ' + T(r.nombre);
      // Va encima de las marcas I y F (que la taparían cuando su sendero está activo) y debajo del punto azul
      var mk = L.marker([p[1], p[0]], { pane: 'posicion', keyboard: false, title: texto, alt: texto, riseOnHover: true, zIndexOffset: 500,
        icon: L.divIcon({ className: 'referencia', html: '<i></i><b>' + esc(r.letra) + '</b>', iconSize: [14, 14], iconAnchor: [7, 7] }) });
      var z = estado.dem ? estado.dem.elevacion(p[0], p[1]) : null;
      mk.bindPopup('<b>' + esc(texto) + '</b><br>' + esc(T('{ref} sobre {sobre}, a {d1} del inicio de {sobre} y a {d2} de su final.',
        { ref: T(r.nombre), sobre: sobre.nombre, d1: N.fmtDist(pr.s), d2: N.fmtDist(sobre.datos.longitud - pr.s) })) +
        (z === null ? '' : '<br>' + esc(T('{z} m s.n.m. (modelo)', { z: miles(z) }))), { maxWidth: 260 });
      mk.addTo(capaReferencias);
      ref.marcador = mk;
      estado.referencias.push(ref);
    });
  }
  /**
   * Empalmes del circuito: cada extremo de un sendero del circuito que cae sobre el sendero de la salida.
   * {sendero, extremo, sobre, s (sobre el sendero de la salida), lon, lat, letra}
   */
  var EMPALME_CERCA = 60; // m: una transición entre senderos solo se reconoce cerca de un empalme
  function crearCircuito() {
    estado.circuito = null;
    var C = PARQUES[parque].circuito;
    if (!C) return;
    var miembros = C.senderos.map(buscar), salida = buscar(C.salida.sendero);
    if (!salida || miembros.some(function (x) { return !x || !x.oficial; })) return;
    var empalmes = [];
    miembros.forEach(function (x) {
      if (x === salida) return;
      var antes = empalmes.length;
      ['inicio', 'fin'].forEach(function (k) {
        var c = x.datos.coords, p = k === 'inicio' ? c[0] : c[c.length - 1];
        var pr = N.proyectar(salida.datos, p[0], p[1]);
        if (!(pr.dist <= REF_TOLERANCIA)) return; // ese extremo no toca el sendero de la salida (un mirador, un final)
        var ref = referenciaDeExtremo(x, k);
        empalmes.push({ sendero: x, extremo: k, sobre: salida, s: pr.s, lon: p[0], lat: p[1], letra: ref ? ref.letra : null });
      });
      if (empalmes.length === antes) console.warn('Ningún extremo de ' + x.nombre + ' cae sobre ' + salida.nombre);
    });
    estado.circuito = { miembros: miembros, salida: salida, extremoSalida: C.salida.extremo, empalmes: empalmes };
  }
  function enCircuito(s) { return !!(estado.circuito && estado.circuito.miembros.indexOf(s) !== -1); }
  function empalmeDe(s, extremo) {
    return estado.circuito ? estado.circuito.empalmes.filter(function (e) { return e.sendero === s && e.extremo === extremo; })[0] : null;
  }
  /** Empalme entre dos senderos del circuito a EMPALME_CERCA m o menos de la posición, o null. */
  function empalmeEntre(a, b, pos) {
    if (!estado.circuito || !enCircuito(a) || !enCircuito(b) || a === b) return null;
    return estado.circuito.empalmes.filter(function (e) {
      return ((e.sendero === a && e.sobre === b) || (e.sendero === b && e.sobre === a)) &&
        N.distancia([e.lon, e.lat], [pos.lon, pos.lat]) <= EMPALME_CERCA;
    })[0] || null;
  }
  /**
   * Para un sendero del circuito que no es el de la salida: suma a cada tarjeta el tramo del sendero de la salida
   * desde el empalme de ese extremo hasta la salida (distancia, tiempo al mismo ritmo y desnivel).
   */
  function hastaLaSalida(s, valores, factor) {
    var C = estado.circuito;
    if (!C || !enCircuito(s) || s === C.salida) return null;
    var extra = {};
    ['inicio', 'fin'].forEach(function (k) {
      var e = empalmeDe(s, k); if (!e) return;
      var cola = N.haciaExtremos(C.salida.datos, e.s, factor, N.omitirDesvios(desviosVigentes(C.salida), e.s))[C.extremoSalida];
      var v = valores[k];
      extra[k] = { empalme: e, hastaEmpalme: v.distancia, cola: cola.distancia };
      valores[k] = {
        distancia: v.distancia + cola.distancia,
        tiempo: v.tiempo === null || cola.tiempo === null ? null : v.tiempo + cola.tiempo,
        sube: v.sube === null || cola.sube === null ? null : v.sube + cola.sube,
        baja: v.baja === null || cola.baja === null ? null : v.baja + cola.baja
      };
    });
    return extra;
  }
  /**
   * El circuito completo desde la salida, en los dos sentidos, para planear (sin GPS): Ojo de Agua hasta un empalme,
   * todo Barajas (con el mirador) y Ojo de Agua desde el otro empalme hasta la salida. null si no aplica.
   */
  /**
   * N.recorridoCompleto de un sendero (ida, regreso e ida y vuelta al ritmo de referencia, sin la posición): depende
   * solo del trazado y sus desvíos, así que se calcula una vez por sendero y no en cada lectura (1.23.0). Si cambian los
   * datos del sendero (otra elevación) o sus desvíos, se vuelve a calcular.
   */
  var memoRecorrido = typeof WeakMap === 'function' ? new WeakMap() : null;
  function recorridoDe(s) {
    var d = s.datos, m = memoRecorrido && memoRecorrido.get(d);
    if (m && m.desvios === s.desvios) return m.valor;
    var valor = N.recorridoCompleto(d, s.desvios);
    if (memoRecorrido) memoRecorrido.set(d, { desvios: s.desvios, valor: valor });
    return valor;
  }
  /** circuitoCompleto con el mismo ritmo y los mismos senderos que la vez anterior: el mismo resultado (1.23.0) */
  var memoCircuito = null;
  function circuitoCompleto(factor) {
    var C = estado.circuito;
    if (!C) return null;
    var otroM = C.miembros.filter(function (x) { return x !== C.salida; })[0];
    if (memoCircuito && memoCircuito.factor === factor && memoCircuito.C === C && memoCircuito.dS === C.salida.datos &&
      memoCircuito.dO === (otroM && otroM.datos) && memoCircuito.desviosO === (otroM && otroM.desvios)) return memoCircuito.valor;
    var valor = calcularCircuitoCompleto(factor);
    memoCircuito = { factor: factor, C: C, dS: C.salida.datos, dO: otroM && otroM.datos, desviosO: otroM && otroM.desvios, valor: valor };
    return valor;
  }
  function calcularCircuitoCompleto(factor) {
    var C = estado.circuito; if (!C || C.miembros.length !== 2) return null;
    var otro = C.miembros.filter(function (x) { return x !== C.salida; })[0];
    var eI = empalmeDe(otro, 'inicio'), eF = empalmeDe(otro, 'fin');
    if (!eI || !eF || C.extremoSalida !== 'inicio') return null;
    var S = C.salida.datos, O = otro.datos;
    var hastaDesdeSalida = function (x) { // de la salida (s = 0) hasta x por el sendero de la salida
      var a = N.haciaExtremos(S, 0, factor).fin, b = N.haciaExtremos(S, x, factor).fin;
      return { distancia: x, tiempo: a.tiempo === null ? null : a.tiempo - b.tiempo };
    };
    var aLaSalida = function (x) { return N.haciaExtremos(S, x, factor).inicio; };
    var suma = function (partes) {
      return partes.reduce(function (t, p) {
        return { distancia: t.distancia + p.distancia, tiempo: t.tiempo === null || p.tiempo === null ? null : t.tiempo + p.tiempo };
      }, { distancia: 0, tiempo: 0 });
    };
    var ida = recorridoDe(otro).ida; // todo el otro sendero de I a F, con sus desvíos
    var idaT = { distancia: ida.distancia, tiempo: ida.tiempo === null ? null : ida.tiempo / factor };
    var vuelta = N.haciaExtremos(O, O.longitud, factor).inicio; // de F a I por la misma línea (pasa por los desvíos)
    return {
      otro: otro, salida: C.salida,
      porOtro: suma([hastaDesdeSalida(eI.s), idaT, aLaSalida(eF.s)]),
      porSalida: suma([hastaDesdeSalida(eF.s), vuelta, aLaSalida(eI.s)])
    };
  }
  function nombreEmpalme(e) { return e.letra || (e.extremo === 'inicio' ? 'I' : 'F'); }
  function lugarEmpalme(e) {
    return e.letra ? T('en el punto {x}', { x: e.letra }) : T(e.extremo === 'inicio' ? 'en el inicio de {s}' : 'en el final de {s}', { s: e.sendero.nombre });
  }
  /** Al pasar de un sendero del circuito al otro: se avisa y se anota (el sentido se vuelve a medir en el nuevo). */
  function anunciarTransicion(de, a, e, pos) {
    estado.transicion = { de: de.id, a: a.id, empalme: nombreEmpalme(e), t: pos.hora };
    if (!estado.simulacion) aviso(T('Pasaste de {de} a {a} {lugar}.', { de: de.nombre, a: a.nombre, lugar: lugarEmpalme(e) }), 5000);
  }

  function referenciaDeExtremo(s, extremo) {
    return (estado.referencias || []).filter(function (r) { return r.de === s && r.extremo === extremo; })[0];
  }

  // Capas de referencia (límites, vías, curvas). Desde 1.23.0 cada una se baja y se arma la primera vez que se muestra:
  // al abrir solo las que están activas en Capas, y las demás al activarlas. Sus archivos van en la copia sin conexión,
  // así que también se pueden activar sin señal. Cada una se pide una sola vez (la promesa queda guardada).
  var cargandoCapa = {};
  function cargarCapa(nombre, armar) {
    if (!cargandoCapa[nombre]) cargandoCapa[nombre] = armar().catch(function (e) { delete cargandoCapa[nombre]; console.warn(e); });
    return cargandoCapa[nombre];
  }
  function cargarLimites() {
    return cargarCapa('limites', function () { return obtener(DATOS + 'limites.geojson').then(function (g) {
      capaLimites = L.geoJSON(g, {
        renderer: lienzo, interactive: false,
        style: function (f) {
          return f.properties.es_parque ? { color: '#675377', weight: 2, opacity: 0.82, fill: false, dashArray: '9 6' }
            : { color: '#656454', weight: 1.3, opacity: 0.68, fill: false, dashArray: '3 6' };
        }
      });
      if (ajustes.limites) capaLimites.addTo(mapa);
    }); });
  }
  function cargarVias() {
    if (!PARQUES[parque].vias) return Promise.resolve();
    return cargarCapa('vias', function () { return obtener(DATOS + 'vias.geojson').then(function (g) {
      // Carreteras y caminos de acceso: solo de referencia. No cuentan para el sendero activo, la distancia ni el aviso de salida.
      var lienzoVias = L.canvas({ pane: 'vias', padding: 0.3 });
      var ATR = esc(T('Vías')) + ' © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
      // Líneas enteras, anchas y algo transparentes, debajo de los senderos. Sin ventana: solo los senderos la abren.
      var linea = L.geoJSON(g, { pane: 'vias', renderer: lienzoVias, attribution: ATR, interactive: false,
        style: function (f) {
          return f.properties.clase === 'carretera' ? { color: '#4a5058', weight: 8, opacity: 0.55, lineCap: 'round', lineJoin: 'round' }
            : { color: '#9a6a3c', weight: 6, opacity: 0.6, lineCap: 'round', lineJoin: 'round' };
        } });
      // Rótulos en un punto fijo de cada vía (el más cercano a «rotulo» en cada una)
      var ROTULOS = { interamericana: { lonlat: [-83.8124, 9.6161], texto: 'Interamericana (ruta 2)' },
        providencia: { lonlat: [-83.8226, 9.6069], texto: 'Camino a Providencia' } };
      var rotulos = [];
      g.features.forEach(function (f) {
        var r = ROTULOS[f.properties.id]; if (!r) return;
        var mejor = null, dm = Infinity;
        f.geometry.coordinates.forEach(function (t) { t.forEach(function (c) { var dd = Math.hypot(c[0] - r.lonlat[0], c[1] - r.lonlat[1]); if (dd < dm) { dm = dd; mejor = c; } }); });
        if (mejor) rotulos.push(L.marker([mejor[1], mejor[0]], { pane: 'vias', interactive: false, keyboard: false,
          icon: L.divIcon({ className: 'rotulo-via ' + f.properties.clase, html: '<span>' + esc(T(r.texto)) + '</span>', iconSize: [0, 0] }) }));
      });
      capaVias = L.layerGroup([linea].concat(rotulos));
      estado.vias = g.features.map(function (f) { return f.properties.id; });
      if (ajustes.vias) capaVias.addTo(mapa);
    }); });
  }
  function cargarCurvas() {
    return cargarCapa('curvas', function () { return obtener(DATOS + 'curvas.json').then(function (c) {
      capaCurvas = L.geoJSON(curvasGeoJSON(c), {
        pane: 'curvas', renderer: L.canvas({ pane: 'curvas', padding: 0.3 }), interactive: false,
        style: function (f) {
          return f.properties.maestra ? { color: '#6b4a2b', weight: 1.3, opacity: 0.75 } : { color: '#8a6a4a', weight: 0.6, opacity: 0.55 };
        }
      });
      if (ajustes.curvas) capaCurvas.addTo(mapa);
    }); });
  }
  function cargarCapasSecundarias() {
    if (ajustes.limites) cargarLimites();
    if (ajustes.vias) cargarVias();
    if (ajustes.curvas) cargarCurvas();
  }

  /** Curvas de nivel guardadas en formato compacto (1.21.0, tools/compactar_curvas.py): por curva, [altitud, maestra
   *  (1/0), línea, línea…]; cada línea, x0, y0 y luego las diferencias con el punto anterior, en enteros de
   *  1/escala grados. Se devuelven como GeoJSON (MultiLineString, propiedades elev_m y maestra). */
  function curvasGeoJSON(c) {
    var e = c.escala;
    return { type: 'FeatureCollection', features: c.curvas.map(function (k) {
      return { type: 'Feature', properties: { elev_m: k[0], maestra: !!k[1] }, geometry: { type: 'MultiLineString',
        coordinates: k.slice(2).map(function (d) {
          var x = 0, y = 0, l = [];
          for (var i = 0; i + 1 < d.length; i += 2) { x += d[i]; y += d[i + 1]; l.push([x / e, y / e]); }
          return l;
        }) } };
    }) };
  }

  function ponerBase(nombre) {
    Object.keys(bases).forEach(function (k) { if (bases[k] && mapa.hasLayer(bases[k])) mapa.removeLayer(bases[k]); });
    if (!bases[nombre]) nombre = 'relieve';
    bases[nombre].addTo(mapa);
    ajustes.base = nombre; guardarAjustes();
    document.querySelectorAll('input[name="base"]').forEach(function (i) { i.checked = i.value === nombre; });
  }

  // ── Senderos ────────────────────────────────────────────────────────────
  function buscar(id) { for (var i = 0; i < estado.senderos.length; i++) if (estado.senderos[i].id === id) return estado.senderos[i]; return null; }

  function agregarSendero(def) {
    var usarZ = !def.oficial && def.conElevacion && def.usarElevacionArchivo !== false;
    var corr = def.oficial && def.props && def.props.correccion_z ? def.props.correccion_z.nodos : null;
    var datos = N.prepararSendero(def.coords, estado.dem, { elevacionesPropias: usarZ, correccionZ: corr });
    var s = { id: def.id, nombre: def.nombre, tipo: def.tipo || 'sendero', oficial: !!def.oficial, props: def.props || {},
      def: def, datos: datos, usaElevArchivo: usarZ };
    var lls = datos.coords.map(function (c) { return [c[1], c[0]]; });
    s.capa = L.polyline(lls, Object.assign(estiloSendero(s, false), { interactive: false }));
    // Franja invisible y ancha para poder tocar el sendero con el dedo
    s.toque = L.polyline(lls, { pane: 'senderos', color: '#000', opacity: 0, weight: 22, interactive: true });
    s.toque.on('click', function (ev) { L.DomEvent.stopPropagation(ev); elegir(s.id); abrirPunto(s, ev.latlng); });
    s.capa.addTo(mapa); s.toque.addTo(mapa);
    // Puntas de los desvíos de ida y vuelta que forman parte del sendero (mirador de Barajas,
    // final del desvío de Pava-Catarata): s sobre la ida, que termina justo en la punta.
    s.hitos = (s.props.hitos || []).map(function (h) {
      return { nombre: h.nombre, lon: h.lon, lat: h.lat, vuelta: !!h.vuelta, s: N.proyectar(datos, h.lon, h.lat).s };
    });
    // Cada desvío como tramo [a, b] de s: a en el empalme a la ida, punta y b = regreso al empalme.
    // visitado: última hora en que se lo dio por visitado (N.seguirDesvios); deja de contarse hacia los extremos.
    s.desvios = (s.props.hitos || []).map(function (h, i) {
      if (!h.vuelta || !h.empalme) return null;
      var punta = s.hitos[i].s, a = N.proyectar(datos, h.empalme[0], h.empalme[1]).s;
      if (!(a < punta)) return null;
      return { nombre: h.nombre, a: a, punta: punta, b: Math.min(datos.longitud, 2 * punta - a), visitado: null,
        soloIda: !!h.solo_ida };
    }).filter(Boolean);
    // Rótulo con el nombre a mitad del tramo más largo fuera de los desvíos, para que no tape
    // el nombre de la punta del desvío (en Pava-Catarata la mitad del trazado cae dentro del desvío).
    var medio = puntoEnDistancia(datos.coords, centroFueraDeDesvios(datos.longitud, s.desvios));
    s.rotulo = L.marker([medio[1], medio[0]], { interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'rotulo-sendero ' + (s.oficial ? (s.tipo === 'ramal' ? 'ramal' : 'oficial') : 'importado'),
        html: '<span>' + esc(nombreCorto(s)) + '</span>', iconSize: null }) });
    s.zoomRotulo = datos.longitud < 300 ? 17 : 14;
    s.ultimaS = null;
    estado.senderos.push(s);
    return s;
  }

  function estiloSendero(s, activo) {
    var color = s.oficial ? (activo ? '#af1b53' : s.tipo === 'ramal' ? '#b45c0a' : '#205e49') : '#1565c0';
    return { pane: 'senderos', color: color, weight: activo ? 5.5 : 3.5, opacity: activo ? 1 : 0.87,
      dashArray: s.oficial ? null : '8 6', lineCap: 'round', lineJoin: 'round' };
  }
  // Borde blanco bajo el sendero activo: se distingue de los demás y se lee sobre la imagen satelital
  var bordeActivo = L.polyline([], { pane: 'senderos', color: '#fff', weight: 10, opacity: 0.95, interactive: false,
    lineCap: 'round', lineJoin: 'round' });

  /** Distancia s (m) del centro del tramo más largo que no está dentro de un desvío [a, b] */
  function centroFueraDeDesvios(longitud, desvios) {
    var cortes = desvios.map(function (v) { return [v.a, v.b]; }).sort(function (p, q) { return p[0] - q[0]; });
    var mejor = [0, 0], desde = 0;
    cortes.concat([[longitud, longitud]]).forEach(function (c) {
      if (c[0] - desde > mejor[1] - mejor[0]) mejor = [desde, c[0]];
      desde = Math.max(desde, c[1]);
    });
    return (mejor[0] + mejor[1]) / 2;
  }
  /** Punto del trazado a la distancia «objetivo» (m) desde el inicio */
  function puntoEnDistancia(c, objetivo) {
    var i, tramos = [];
    for (i = 1; i < c.length; i++) tramos.push(N.distancia(c[i - 1], c[i]));
    var falta = Math.max(0, objetivo);
    for (i = 1; i < c.length; i++) {
      if (falta <= tramos[i - 1] || i === c.length - 1) {
        var k = tramos[i - 1] > 0 ? Math.min(falta / tramos[i - 1], 1) : 0;
        return [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * k, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * k];
      }
      falta -= tramos[i - 1];
    }
    return c[0];
  }
  function nombreCorto(s) {
    // «Sendero · ramal» → «Ramal»: el sendero principal ya lleva su rótulo
    var partes = String(s.nombre).split(' · ');
    var t = partes.length > 1 ? partes[partes.length - 1] : s.nombre;
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  /** Rótulos con el nombre de cada sendero: solo con suficiente acercamiento para no tapar el mapa */
  function actualizarRotulos() {
    var z = mapa.getZoom();
    var cajas = ['.barra', '.botonera', '.acciones-mapa', '#hoja', '#sin-red', '#simulacion'].map(function (sel) {
      return $(sel).getBoundingClientRect();
    });
    // Nombres de las puntas de los desvíos: el rótulo del sendero no debe taparlos
    Array.prototype.forEach.call(document.querySelectorAll('.hito span'), function (e) { cajas.push(e.getBoundingClientRect()); });
    estado.senderos.forEach(function (s) {
      var ver = z >= s.zoomRotulo && !(s.tipo === 'ramal' && s === estado.activo);
      if (ver && !mapa.hasLayer(s.rotulo)) s.rotulo.addTo(mapa);
      if (!ver && mapa.hasLayer(s.rotulo)) mapa.removeLayer(s.rotulo);
      var el = s.rotulo.getElement();
      if (!el) return;
      el.classList.toggle('activo', s === estado.activo);
      // Un rótulo parcialmente tapado puede inducir a confundir dos recorridos.
      var rect = el.querySelector('span').getBoundingClientRect();
      var tapado = rect.left < 3 || rect.right > window.innerWidth - 3 || rect.top < 3 ||
        rect.bottom > window.innerHeight - 3 || cajas.some(function (c) {
          return c.width && c.height && rect.right > c.left && rect.left < c.right &&
            rect.top < c.bottom && rect.bottom > c.top;
        });
      el.style.visibility = tapado ? 'hidden' : '';
    });
  }
  // Al mover o acercar el mapa, los rótulos y la flecha se recolocan una vez por fotograma (1.23.0): antes se hacía en
  // cada evento (zoomend y moveend seguidos dibujaban la flecha dos veces) y midiendo el DOM en medio del movimiento.
  // Si la flecha ya se volvió a dibujar después del último movimiento (una lectura del GPS), no se repite.
  var marcoMapa = null, flechaAlMover = 0;
  function trasMoverMapa() {
    flechaAlMover = dibujosFlecha;
    if (marcoMapa !== null) return;
    var pedir = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
    marcoMapa = pedir(function () {
      marcoMapa = null;
      actualizarRotulos();
      if (ultimaFlecha && dibujosFlecha === flechaAlMover) pintarFlecha(ultimaFlecha);
    });
  }
  mapa.on('zoomend moveend', trasMoverMapa);

  function elegir(id) {
    ajustes.seleccion = id; guardarAjustes();
    var s = id === 'auto' ? null : buscar(id);
    ponerSeguimiento(false);
    vista = s ? 'activo' : 'todos';
    if (s) activar(s, false);
    else { actualizarPosicionEnSendero(true); if (!estado.posicion) activar(estado.activo || estado.senderos[0], false); }
    cerrarPaneles();
    pintarSelector();
    reencuadrar();
  }

  function activar(s, conEncuadre, transicion) {
    if (!s) return;
    estado.senderos.forEach(function (x) { x.capa.setStyle(estiloSendero(x, x === s)); });
    bordeActivo.setLatLngs(s.capa.getLatLngs());
    if (!mapa.hasLayer(bordeActivo)) bordeActivo.addTo(mapa);
    bordeActivo.bringToFront();
    s.capa.bringToFront();
    if (estado.activo !== s) {
      estado.historial = [];
      estado.sentido = null;
      // Al pasar a otro sendero del circuito por un empalme se conserva el ritmo medido: es el de la misma persona
      if (transicion) ritmoMedido.cortar(); else ritmoMedido.reiniciar();
      salirPerfil();
    }
    estado.activo = s;
    capaExtremos.clearLayers();
    var c = s.datos.coords;
    var ini = c[0], fin = c[c.length - 1];
    L.marker([ini[1], ini[0]], { pane: 'posicion', icon: iconoExtremo('I', '#206843'), title: rotuloInicio(s), keyboard: false })
      .addTo(capaExtremos);
    L.marker([fin[1], fin[0]], { pane: 'posicion', icon: iconoExtremo('F', '#9d2048'), title: rotuloFin(s), keyboard: false })
      .addTo(capaExtremos);
    // Con su propio sendero activo, la letra de referencia (B) se aparta del círculo I/F para que se vean ambas
    (estado.referencias || []).forEach(function (r) {
      if (!r.marcador) return;
      var el = r.marcador.getElement && r.marcador.getElement();
      if (el) el.classList.toggle('junto-extremo', r.de === s);
      r.marcador.options.icon.options.className = 'referencia' + (r.de === s ? ' junto-extremo' : '');
    });
    s.hitos.forEach(function (h) {
      L.marker([h.lat, h.lon], { pane: 'posicion', keyboard: false, title: T('{n} (ida y vuelta, {d} desde el inicio)', { n: T(h.nombre), d: N.fmtDist(h.s) }),
        icon: L.divIcon({ className: 'hito', html: '<i></i><span>' + esc(T(h.nombre)) + '</span>', iconSize: [14, 14], iconAnchor: [7, 7] }) })
        .addTo(capaExtremos);
    });
    if (conEncuadre) vista = 'activo';
    estado.proy = estado.posicion ? N.proyectar(s.datos, estado.posicion.lon, estado.posicion.lat, sPrevia(s, estado.posicion)) : null;
    pintarHoja();
    pintarSelector();
    actualizarRotulos();
    if (conEncuadre) reencuadrar();
  }
  function encuadrarActivo() { if (estado.activo) encuadrar(estado.activo.capa.getBounds(), estado.activo.datos.longitud < 200 ? 19 : 18); }

  function iconoExtremo(letra, color) {
    return L.divIcon({ className: 'extremo', html: '<span style="background:' + color + '">' + letra + '</span>', iconSize: [26, 26], iconAnchor: [13, 13] });
  }
  function rotuloInicio(s) { return conReferencia(T(s.props.rotulo_inicio || 'Inicio'), referenciaDeExtremo(s, 'inicio')); }
  function rotuloFin(s) { return conReferencia(T(s.props.rotulo_fin || 'Final'), referenciaDeExtremo(s, 'fin')); }
  function conReferencia(t, r) { return r ? T('{t} · punto {x} sobre {s}', { t: t, x: r.letra, s: r.sobre.nombre }) : t; }

  // ── Posición (GPS) ──────────────────────────────────────────────────────
  var capaPos = L.layerGroup().addTo(mapa);
  var circuloPrec = L.circle([0, 0], { pane: 'posicion', radius: 1, color: '#1a73e8', weight: 1, fillColor: '#1a73e8', fillOpacity: 0.12, interactive: false });
  // zIndexOffset: el punto azul queda siempre sobre las marcas I y F (Leaflet ordena los marcadores por latitud)
  var puntoPos = L.marker([0, 0], { pane: 'posicion', interactive: false, keyboard: false, zIndexOffset: 1000,
    icon: L.divIcon({ className: 'yo', html: '<span class="yo-rumbo"></span><span class="yo-punto"></span>', iconSize: [44, 44], iconAnchor: [22, 22] }) });
  // Con el punto pegado al sendero, la lectura del GPS se sigue mostrando: un punto hueco unido por una línea punteada
  var puntoGPS = L.circleMarker([0, 0], { pane: 'posicion', radius: 4, color: '#1a73e8', weight: 2, fillColor: '#fff', fillOpacity: 1, interactive: false });
  var enlaceGPS = L.polyline([[0, 0], [0, 0]], { pane: 'posicion', color: '#1a73e8', weight: 1.5, opacity: 0.85, dashArray: '3 4', interactive: false });

  function detenerGPS() {
    sesionGPS++;
    if (estado.vigilancia !== null) navigator.geolocation.clearWatch(estado.vigilancia);
    estado.vigilancia = null;
    clearTimeout(vencimiento);
    estado.posicion = estado.proy = null;
    estado.historial = [];
    estado.sentido = null;
    estado.vencida = false;
    capaPos.clearLayers();
    estado.filtro.reiniciar();
    ritmoMedido.reiniciar();
    estado.vigia.reiniciar();
    reiniciarPrivado();
    estado.marca = null;
    pintarAdvertencia(null);
    ponerSeguimiento(false);
    ajustes.gpsActivo = false;
    guardarAjustes();
    pantallaEncendida();
    avisoGPS('');
    pintarHoja();
  }

  function iniciarGPS() {
    if (estado.simulacion || estado.vigilancia !== null) return;
    if (!navigator.geolocation || !window.isSecureContext) {
      avisoGPS(T('Para usar el GPS, abrí el enlace seguro en el navegador del teléfono.'), 'error');
      return;
    }
    var sesion = ++sesionGPS;
    avisoGPS(T('Buscando señal GPS…'), 'espera');
    try {
      estado.vigilancia = navigator.geolocation.watchPosition(
        function (p) { if (sesion === sesionGPS) nuevaPosicion(p); },
        function (e) { if (sesion === sesionGPS) errorGPS(e); },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
      ajustes.gpsActivo = true;
      guardarAjustes();
      pantallaEncendida();
      pintarHoja();
    } catch (e) { errorGPS({code: 1}); }
  }

  // ── Pantalla encendida mientras el GPS está activo ──────────────────────
  // Con la pantalla apagada o la app en segundo plano, el navegador deja de entregar lecturas del GPS a la página.
  // Mientras el visor está a la vista y el GPS activo, se pide al teléfono que no apague la pantalla (Screen Wake
  // Lock). El sistema suelta ese pedido al salir de la app, al bloquear el teléfono o con poca batería; al volver
  // a la app se pide de nuevo. No se puede seguir el GPS con la pantalla bloqueada: eso lo decide el navegador.
  var bloqueoPantalla = null, pidiendoBloqueo = false, falloPantalla = false;
  function pantallaEncendida() {
    var quiere = !!(ajustes.pantalla && estado.vigilancia !== null && !document.hidden);
    if (!('wakeLock' in navigator)) { pintarPantalla(); return; }
    if (quiere && !bloqueoPantalla && !pidiendoBloqueo) {
      pidiendoBloqueo = true;
      navigator.wakeLock.request('screen').then(function (b) {
        pidiendoBloqueo = false; falloPantalla = false;
        bloqueoPantalla = b;
        b.addEventListener('release', function () { if (bloqueoPantalla === b) bloqueoPantalla = null; pintarPantalla(); });
        // Si mientras tanto se apagó el GPS o la opción, se suelta enseguida
        if (!(ajustes.pantalla && estado.vigilancia !== null && !document.hidden)) pantallaEncendida();
        pintarPantalla();
      }).catch(function () { pidiendoBloqueo = false; bloqueoPantalla = null; falloPantalla = true; pintarPantalla(); });
    } else if (!quiere && bloqueoPantalla) {
      var b = bloqueoPantalla; bloqueoPantalla = null;
      b.release().catch(function () {});
    }
    pintarPantalla();
  }
  // Algunos navegadores solo conceden el pedido tras un toque: si se negó al abrir, se reintenta al tocar la pantalla
  document.addEventListener('pointerdown', function () {
    if (ajustes.pantalla && estado.vigilancia !== null && !bloqueoPantalla && !pidiendoBloqueo) pantallaEncendida();
  }, { passive: true });
  function pintarPantalla() {
    var el = $('#pantalla-estado'); if (!el) return;
    var txt, clase = 'offline';
    if (!('wakeLock' in navigator)) {
      txt = T('Este navegador no permite mantener la pantalla encendida. Si se apaga, el GPS se pausa hasta que la enciendas.'); clase += ' mal';
    } else if (!ajustes.pantalla) {
      txt = T('Apagado. Si la pantalla se apaga sola, el GPS se pausa hasta que la enciendas.');
    } else if (bloqueoPantalla) {
      txt = T('Pantalla encendida mientras el GPS sigue tu ubicación.'); clase += ' bien';
    } else if (falloPantalla && estado.vigilancia !== null) {
      txt = T('El teléfono no permitió mantener la pantalla encendida (por ejemplo, con ahorro de batería).'); clase += ' mal';
    } else if (estado.vigilancia === null) {
      txt = T('Se activa al encender el GPS.');
    } else {
      txt = T('Se activa al volver al visor.');
    }
    el.textContent = txt; el.className = clase;
  }

  function reanudarGPSsiHayPermiso() {
    if (!ajustes.gpsActivo || estado.simulacion || !navigator.permissions) return;
    navigator.permissions.query({ name: 'geolocation' }).then(function (p) {
      if (p.state === 'granted' && ajustes.gpsActivo) iniciarGPS();
    }).catch(function () { /* el botón de GPS sigue disponible */ });
  }

  function invalidarLectura(texto) {
    clearTimeout(vencimiento);
    estado.vencida = true;
    capaPos.clearLayers();
    estado.historial = [];
    ritmoMedido.cortar();
    estado.filtro.reiniciar();
    estado.marca = null;
    pintarAdvertencia(null); // sin lectura vigente no se afirma una distancia; reaparece con la próxima lectura si seguís fuera
    avisoGPS(texto, 'espera');
    pintarHoja();
  }
  function errorGPS(e) {
    if (e.code === 1) {
      detenerGPS();
      // Con los pasos para volver a permitirla (1.21.0): los menús cambian entre versiones, así que van en general
      avisoGPS(T('Ubicación denegada. Para permitirla: en iPhone, abrí Ajustes → Privacidad y seguridad → Localización y elegí tu navegador; en Android, tocá el candado junto a la dirección y abrí Permisos → Ubicación. Después tocá «Mi ubicación».'), 'error');
    } else {
      invalidarLectura(T('Sin lectura GPS reciente. Sigo buscando señal.'));
    }
  }
  function revisarEdad() {
    if (estado.posicion && !estado.vencida && !estado.simulacion &&
        Date.now() - estado.posicion.hora >= EDAD_MAX) {
      invalidarLectura(T('Última ubicación hace más de 30 s. Esperando una lectura nueva.'));
    }
  }
  document.addEventListener('visibilitychange', function () {
    if (!document.hidden) revisarEdad();
    pantallaEncendida(); // el sistema suelta el bloqueo al salir de la app; al volver se pide otra vez
  });

  function nuevaPosicion(p) {
    var c = p.coords, hora = p.timestamp || Date.now();
    if (!Number.isFinite(c.longitude) || !Number.isFinite(c.latitude) || !Number.isFinite(c.accuracy) ||
        c.accuracy <= 0 || Date.now() - hora >= EDAD_MAX ||
        (estado.posicion && hora <= estado.posicion.hora)) return;
    var f = estado.filtro.actualizar(c.longitude, c.latitude, c.accuracy, hora, c.speed);
    if (f.descartada) {
      estado.descartadas++;
      invalidarLectura(T('GPS impreciso (±{p} m). Esperando mejor señal.', { p: miles(c.accuracy) }));
      return;
    }
    // Salto grande sin confirmar: el punto se queda donde estaba hasta la próxima lectura (normalmente 1 s).
    // No se invalida la ubicación anterior; si no llega otra lectura, la revisión de edad la vence a los 30 s.
    if (f.retenida) { estado.retenidas++; return; }
    var primera = !estado.posicion;
    estado.vencida = false;
    // Una vez por sesión: si la ubicación cae en el otro parque, se indica cómo cambiar
    if (!estado.simulacion && !estado.avisoParque && c.accuracy <= 500) {
      var pq = parqueEn(f.lon, f.lat);
      if (pq && pq !== parque) {
        estado.avisoParque = true;
        aviso(T('Tu ubicación está en el {p}. Para ver sus senderos, tocá el nombre del parque arriba o «Ver {p}» en Opciones.', { p: T(PARQUES[pq].nombre) }), 12000);
      }
    }
    estado.posicion = { lon: f.lon, lat: f.lat, precision: c.accuracy, sigma: f.sigma, altitud: c.altitude,
      precAlt: c.altitudeAccuracy, rumbo: c.heading, velocidad: c.speed, hora: hora };
    clearTimeout(vencimiento);
    if (!estado.simulacion) vencimiento = setTimeout(revisarEdad, Math.max(0, hora + EDAD_MAX + 10 - Date.now()));
    if (c.accuracy > PRECISION_BAJA) {
      avisoGPS(T('GPS impreciso (±{p} m). Esperando mejor señal.', { p: miles(c.accuracy) }), 'espera');
    } else avisoGPS('');
    var ll = [f.lat, f.lon];
    // El círculo muestra la precisión que informa el teléfono para la última lectura
    circuloPrec.setLatLng(ll).setRadius(Math.max(c.accuracy || 0, 1));
    puntoPos.setLatLng(ll);
    var rumbo = puntoPos.getElement() && puntoPos.getElement().querySelector('.yo-rumbo');
    if (rumbo) {
      var conRumbo = c.heading !== null && isFinite(c.heading) && (c.speed || 0) > 0.4;
      rumbo.style.display = conRumbo ? 'block' : 'none';
      if (conRumbo) rumbo.style.transform = 'rotate(' + c.heading + 'deg)';
    }
    if (!capaPos.hasLayer(puntoPos)) { capaPos.addLayer(circuloPrec); capaPos.addLayer(puntoPos); }
    actualizarPosicionEnSendero(false);
    var centro = estado.marca || ll;
    if (estado.siguiendo && estado.dem.contiene(f.lon, f.lat) && c.accuracy <= PRECISION_BAJA) {
      centrarEn(centro, primera ? Math.max(mapa.getZoom(), 16) : undefined, !primera);
    } else if (estado.siguiendo && !estado.dem.contiene(f.lon, f.lat) && estado.activo.oficial) {
      ponerSeguimiento(false);
    } else if (estado.siguiendo && !estado.activo.oficial && c.accuracy <= PRECISION_BAJA) {
      centrarEn(centro, undefined, true);
    }
  }

  /** Elige el sendero en modo automático y recalcula la proyección. */
  function actualizarPosicionEnSendero(forzar) {
    var pos = estado.posicion;
    if (!pos) { pintarHoja(); return; }
    if (ajustes.seleccion === 'auto' && !estado.vencida && pos.precision <= PRECISION_BAJA) {
      var mejor = null, actual = null;
      estado.senderos.forEach(function (s) {
        var pr = N.proyectar(s.datos, pos.lon, pos.lat, sPrevia(s, pos));
        if (!mejor || pr.dist < mejor.pr.dist) mejor = { s: s, pr: pr };
        if (s === estado.activo) actual = { s: s, pr: pr };
      });
      // Histéresis de 10 m para no saltar entre senderos que corren juntos
      var elegido = (actual && (mejor.pr.dist > CERCA ||
        (!forzar && mejor.s !== actual.s && actual.pr.dist <= CERCA &&
         actual.pr.dist - mejor.pr.dist < Math.min(10, pos.precision)))) ? actual : mejor;
      if (elegido.s !== estado.activo) {
        var previo = estado.activo, emp = previo ? empalmeEntre(previo, elegido.s, pos) : null;
        activar(elegido.s, false, !!emp);
        if (emp) anunciarTransicion(previo, elegido.s, emp, pos);
      }
      estado.proy = elegido.pr;
    } else if (estado.activo) {
      estado.proy = N.proyectar(estado.activo.datos, pos.lon, pos.lat, sPrevia(estado.activo, pos));
      // Selección fija en un sendero del circuito: si la persona sigue por el otro sendero desde un empalme,
      // la selección pasa a ese sendero (en vez de quedar «fuera» del elegido)
      if (!estado.vencida && pos.precision <= PRECISION_BAJA && estado.proy.dist > CERCA && enCircuito(estado.activo)) {
        var actual2 = estado.activo, salto = null;
        estado.circuito.miembros.forEach(function (o) {
          if (o === actual2 || salto) return;
          var e2 = empalmeEntre(actual2, o, pos); if (!e2) return;
          var pr2 = N.proyectar(o.datos, pos.lon, pos.lat, sPrevia(o, pos));
          if (pr2.dist <= CERCA) salto = { s: o, pr: pr2, e: e2 };
        });
        if (salto) {
          ajustes.seleccion = salto.s.id; guardarAjustes();
          activar(salto.s, false, true);
          estado.proy = salto.pr;
          anunciarTransicion(actual2, salto.s, salto.e, pos);
        }
      }
    }
    // Las lecturas imprecisas, alejadas o caducadas no generan distancias restantes.
    if (ubicacionValida()) {
      // En un desvío de ida y vuelta, tras la punta o la media vuelta la posición pasa al tramo de regreso
      estado.proy.s = N.seguirDesvios(estado.activo.desvios, estado.proy.s, pos.hora);
      estado.activo.ultimaS = { s: estado.proy.s, t: pos.hora };
      var lectura = { t: pos.hora, s: estado.proy.s, precision: pos.precision, velocidad: pos.velocidad };
      estado.historial.push(lectura);
      while (estado.historial.length && estado.historial[0].t < pos.hora - 60000) estado.historial.shift();
      ritmoMedido.agregar(estado.activo.datos, lectura);
    } else {
      estado.historial = [];
      ritmoMedido.cortar();
    }
    pintarMarca();
    vigilarSalida(pos);
    pintarHoja();
  }

  /**
   * s de la última lectura válida en este sendero, si es de hace 2 min o menos: permite seguir la ida
   * y la vuelta de un desvío que el sendero pisa dos veces sin saltar entre ellas.
   */
  function sPrevia(s, pos) {
    var u = s.ultimaS;
    return u && pos && Math.abs(pos.hora - u.t) <= 120000 ? u.s : null;
  }

  /**
   * Desvíos para N.omitirDesvios: visitado solo si fue hace DESVIO_VIGENTE o menos. Los soloIda van
   * siempre, porque el camino al inicio no pasa por ellos aunque no se hayan visitado.
   */
  function desviosVigentes(s) {
    var ahora = estado.posicion ? estado.posicion.hora : Date.now();
    return s.desvios.map(function (v) {
      var vigente = v.visitado && ahora - v.visitado <= DESVIO_VIGENTE;
      return { a: v.a, punta: v.punta, b: v.b, soloIda: v.soloIda, visitado: vigente ? v.visitado : null };
    }).filter(function (v) { return v.visitado || v.soloIda; });
  }

  /** Punto azul: sobre la línea del sendero (proyección ortogonal) si la lectura es válida y está a CERCA m o menos. */
  function pintarMarca() {
    var pos = estado.posicion;
    if (!pos || estado.vencida) return;
    var gps = [pos.lat, pos.lon], marca = gps;
    var adherido = !!(ajustes.adherir && ubicacionValida() && estado.proy.punto);
    if (adherido) marca = [estado.proy.punto[1], estado.proy.punto[0]];
    estado.marca = marca;
    puntoPos.setLatLng(marca);
    var el = puntoPos.getElement();
    if (el) el.classList.toggle('adherido', adherido);
    if (adherido && estado.proy.dist >= 2) {
      puntoGPS.setLatLng(gps); enlaceGPS.setLatLngs([gps, marca]);
      if (!capaPos.hasLayer(enlaceGPS)) { capaPos.addLayer(enlaceGPS); capaPos.addLayer(puntoGPS); }
    } else {
      capaPos.removeLayer(enlaceGPS); capaPos.removeLayer(puntoGPS);
    }
  }

  /** Aviso de salida: distancia al sendero oficial más cercano (no solo al elegido), con la lectura filtrada. */
  function vigilarSalida(pos) {
    var lista = estado.senderos.filter(function (s) { return s.oficial; });
    if (!lista.length) lista = estado.senderos;
    var mejor = null;
    lista.forEach(function (s) {
      var pr = N.proyectar(s.datos, pos.lon, pos.lat);
      if (!mejor || pr.dist < mejor.pr.dist) mejor = { s: s, pr: pr };
    });
    if (!mejor) return;
    // El punto más cercano es el inicio o el final del trazado: la persona está más allá de un extremo (acceso, parqueo)
    // La punta de un desvío de ida y vuelta (un mirador) cuenta igual que un extremo.
    var enExtremo = mejor.pr.s <= 0.5 || mejor.pr.s >= mejor.s.datos.longitud - 0.5 ||
      mejor.s.hitos.some(function (h) { return h.vuelta && Math.abs(mejor.pr.s - h.s) <= 0.5; });
    // Primeros ARMA_AVANCE m desde un inicio de acceso (rótulo «Inicio (acceso)»): ahí el aviso no se arma, y salir hacia
    // un costado cuenta como salir por el acceso (parqueo, camino), igual que más allá del extremo. Los inicios en un
    // empalme con otro sendero y los finales no tienen esta zona.
    var zonaAcceso = mejor.pr.s < ARMA_AVANCE && /acceso/i.test((mejor.s.props && mejor.s.props.rotulo_inicio) || '');
    var juzgable = !estado.vencida && pos.precision <= PRECISION_BAJA && Date.now() - pos.hora < EDAD_MAX + 1000 &&
      (!estado.dem || estado.dem.contiene(pos.lon, pos.lat));
    var r = estado.vigia.actualizar(pos.hora, mejor.pr.dist, juzgable, enExtremo || zonaAcceso, !zonaAcceso);
    var pv = vigilarPrivado(pos, mejor, juzgable);
    if (pv) { if (juzgable) pintarAdvertencia({ dist: mejor.pr.dist, s: mejor.s, precision: pos.precision, privado: true }); }
    else if (!r.mostrar) pintarAdvertencia(null);
    // Con una lectura imprecisa el aviso que ya estaba se mantiene tal cual: no prueba que volviste ni da una distancia confiable
    else if (juzgable) pintarAdvertencia({ dist: mejor.pr.dist, s: mejor.s, precision: pos.precision });
  }

  // Propiedad privada más allá de un extremo (PARQUES.<p>.privados). Se arma al caminar sobre el sendero en los últimos
  // PRIVADO_ARMA m antes de ese extremo y avisa tras ESPERA_AVISO ms seguidos a más de CERCA m del extremo. Quien no
  // venía por el sendero (por ejemplo, por un camino cercano) no recibe el aviso. Se quita al volver al sendero.
  var PRIVADO_ARMA = 150;
  function reiniciarPrivado() { estado.privado = { armado: false, desde: null, mostrar: false, cerrado: false }; }
  function extremoPrivado(s, prS) {
    var lista = PARQUES[parque].privados || [];
    return lista.some(function (x) {
      if (x.sendero !== s.id) return false;
      return x.extremo === 'fin' ? prS >= s.datos.longitud - 0.5 : prS <= 0.5;
    });
  }
  function cercaDeExtremoPrivado(s, prS) {
    var lista = PARQUES[parque].privados || [];
    return lista.some(function (x) {
      return x.sendero === s.id && (x.extremo === 'fin' ? prS >= s.datos.longitud - PRIVADO_ARMA : prS <= PRIVADO_ARMA);
    });
  }
  function vigilarPrivado(pos, mejor, juzgable) {
    var P = estado.privado;
    if (!juzgable) return P.mostrar;
    var d = mejor.pr.dist;
    if (d <= REGRESO) {
      // Sobre un sendero: se arma solo cerca de un extremo con propiedad privada; volver quita el aviso
      P.armado = cercaDeExtremoPrivado(mejor.s, mejor.pr.s); P.desde = null; P.mostrar = false; P.cerrado = false;
    } else if (d > CERCA && P.armado && extremoPrivado(mejor.s, mejor.pr.s)) {
      if (P.desde === null) P.desde = pos.hora;
      if (!P.cerrado && pos.hora - P.desde >= ESPERA_AVISO) P.mostrar = true;
    } else if (d > CERCA) {
      // Lejos de ese extremo (al costado de otro tramo): lo decide el aviso de salida del sendero
      P.desde = null; P.mostrar = false;
    } else P.desde = null;
    return P.mostrar;
  }

  function pintarAdvertencia(a) {
    var el = $('#fuera-sendero');
    if (!a) { el.hidden = true; estado.avisoDist = null; estado.avisoPrivado = false; return; }
    // El texto se reescribe solo si la distancia cambió 5 m o más (o cambió el tipo de aviso): no se vuelve a anunciar con cada lectura
    if (el.hidden || estado.avisoDist === null || Math.abs(a.dist - estado.avisoDist) >= 5 || estado.avisoPrivado !== !!a.privado) {
      estado.avisoDist = a.dist;
      estado.avisoPrivado = !!a.privado;
      el.classList.toggle('privado', !!a.privado);
      var ramal = a.s.tipo === 'ramal', vd = { d: miles(a.dist), s: a.s.nombre };
      $('#fs-titulo').textContent = T(a.privado ? 'Propiedad privada' : 'Fuera del sendero');
      $('#fs-texto').textContent = a.privado ?
        T(ramal ? 'Pasaste el final del ramal {s}: estás a {d} m. Desde aquí el camino sigue por propiedad privada. Regresá al sendero.' :
          'Pasaste el final del sendero {s}: estás a {d} m. Desde aquí el camino sigue por propiedad privada. Regresá al sendero.', vd) :
        // En español, un ramal puede traer su propia frase («del ramal al mirador de la catarata»)
        (IDIOMA === 'es' && ramal && a.s.props.en_frase ?
          'Estás a ' + vd.d + ' m ' + a.s.props.en_frase + '. Está prohibido salir de los senderos del parque. Regresá a la línea marcada en el mapa.' :
          T(ramal ? 'Estás a {d} m del ramal {s}. Está prohibido salir de los senderos del parque. Regresá a la línea marcada en el mapa.' :
            'Estás a {d} m del sendero {s}. Está prohibido salir de los senderos del parque. Regresá a la línea marcada en el mapa.', vd));
      $('#fs-gps').textContent = T('En línea recta desde tu posición estimada · GPS ±{p} m', { p: miles(a.precision) });
    }
    var nuevo = el.hidden;
    el.hidden = false;
    // Al aparecer, si tu punto queda debajo del aviso, se mueve el mapa para que siga a la vista
    if (nuevo && estado.marca && !esAncho()) {
      var y = mapa.latLngToContainerPoint(estado.marca).y + mapa.getContainer().getBoundingClientRect().top;
      if (y < el.getBoundingClientRect().bottom + 16) centrarEn(estado.marca, undefined, true);
    }
  }
  $('#fs-cerrar').addEventListener('click', function () {
    estado.vigia.cerrar();
    if (estado.privado.mostrar) { estado.privado.mostrar = false; estado.privado.cerrado = true; }
    pintarAdvertencia(null);
  });

  function ubicacionValida() {
    return !!(estado.posicion && !estado.vencida && estado.posicion.precision <= PRECISION_BAJA &&
      estado.proy && estado.proy.dist <= CERCA);
  }


  function avisoGPS(texto, tipo) {
    var el = $('#gps-estado');
    el.textContent = texto || ''; el.className = 'gps-estado ' + (tipo || '');
    el.hidden = !texto;
  }

  /**
   * 'inicio', 'fin' o null: hacia dónde se camina, según el avance sobre el sendero (sin tocar nada).
   * Cambia cuando en los últimos 30 s se avanzó al menos 15 m (8 m en ramales cortos) hacia un extremo,
   * así que dar media vuelta lo invierte tras unos 15 m. En una parada (o con lecturas fuera del sendero)
   * se conserva el último sentido medido hasta SENTIDO_VIGENTE; null antes de la primera medición.
   */
  var SENTIDO_VIGENTE = 10 * 60000;
  function sentidoActual() {
    var s = estado.activo; if (!s) return null;
    var ahora = estado.posicion ? estado.posicion.hora : Date.now();
    if (estado.historial.length) {
      var ultimo = estado.historial[estado.historial.length - 1];
      var medido = N.sentidoMarcha(estado.historial, ultimo.t, 30, s.datos.longitud < 300 ? 8 : 15);
      if (medido) estado.sentido = { hacia: medido, t: ultimo.t };
    }
    var u = estado.sentido;
    return u && ahora - u.t <= SENTIDO_VIGENTE ? u.hacia : null;
  }

  // ── Hoja inferior ───────────────────────────────────────────────────────
  function pintarHoja() {
    var s = estado.activo;
    if (!s) return;
    var d = s.datos, e = d.estad;
    $('#h-nombre').textContent = s.nombre;
    $('#h-tipo').textContent = T(s.oficial ? (s.tipo === 'ramal' ? 'Ramal' : 'Sendero') : 'Trazado importado');
    var linea = N.fmtDist(d.longitud);
    if (e) linea += ' · ' + T(s.usaElevArchivo ? 'de I a F sube {s} m, baja {b} m · {z1}–{z2} m (archivo)' : 'de I a F sube {s} m, baja {b} m · {z1}–{z2} m (modelo)',
      { s: miles(e.sube), b: miles(e.baja), z1: miles(e.zMin), z2: miles(e.zMax) });
    else linea += ' · ' + T('sin perfil de elevación (fuera del modelo)');
    // El resumen se arma entero y se escribe una vez, y solo si cambió (1.23.0; antes se escribía tres veces por lectura)
    var resumen = linea;

    var pos = estado.vencida ? null : estado.posicion, pr = estado.proy;
    var lugar = $('#h-lugar'), cerca = ubicacionValida(), ramal = s.tipo === 'ramal';
    var medido = ritmoMedido.valor();
    var factor = ajustes.ritmo || (cerca ? medido.factor : 1);
    var ritmoFijo = { '1.2': 'Ritmo rápido', '1': 'Ritmo normal', '0.6': 'Ritmo lento' };
    var nota = T(ajustes.ritmo ? ritmoFijo[ajustes.ritmo] : 'Ritmo automático');
    $('#b-detener').hidden = estado.vigilancia === null;
    var valores, destino, flecha = null;
    if (cerca) {
      lugar.className = 'lugar sobre';
      lugar.textContent = T('Desde aquí') + ' · ' + I.aislar('GPS ±' + N.fmtMetros(miles(pos.precision)));
      if (!ajustes.ritmo && e) nota = pos.precision > 25 ? T('Esperando más precisión para medir') :
        medido.kmh === null ? T('Midiendo tu ritmo…') :
        T('A tu ritmo') + ' · ' + N.fmtDecimal(medido.kmh, 1) + ' km/h';
      destino = sentidoActual();
      // El extremo hacia el que se camina se dice en su tarjeta («Vas al final») y arriba de las tarjetas.
      // Cada etiqueta es {clave, x}: clave es el texto en español («Al inicio», «Salida por {x}»…) y su forma «Vas…»
      var etq = { inicio: { clave: ramal ? 'Al cruce' : 'Al inicio' }, fin: { clave: ramal ? (s.props.etq_fin || 'Al final') : 'Al final' } };
      var C = estado.circuito, porCircuito = null;
      if (C && s === C.salida) etq[C.extremoSalida] = { clave: 'A la salida' };
      if (C && enCircuito(s) && s !== C.salida) ['inicio', 'fin'].forEach(function (k) {
        var e = empalmeDe(s, k); if (e) etq[k] = { clave: 'Salida por {x}', x: nombreEmpalme(e) };
      });
      var vas = function (k) { return textoEtiqueta(etq[k], T, true); };
      $('#h-etq-inicio').textContent = destino === 'inicio' ? vas('inicio') : textoEtiqueta(etq.inicio, T);
      $('#h-etq-fin').textContent = destino === 'fin' ? vas('fin') : textoEtiqueta(etq.fin, T);
      if (destino) lugar.textContent = vas(destino) + ' · ' + I.aislar('GPS ±' + N.fmtMetros(miles(pos.precision)));
      valores = N.haciaExtremos(d, pr.s, factor, N.omitirDesvios(desviosVigentes(s), pr.s));
      porCircuito = hastaLaSalida(s, valores, factor);
      flecha = salidaMasRapida(s, valores, etq);
      estado.salidaRapida = flecha;
    } else {
      var fuera = pos && pos.precision <= PRECISION_BAJA && pr && pr.dist > CERCA;
      lugar.className = fuera ? 'lugar fuera' : 'lugar';
      lugar.textContent = T(ramal ? 'Ramal desde el cruce' : 'Recorrido completo');
      if (fuera) nota = T(ramal ? 'A {d} del ramal en línea recta' : 'A {d} del sendero en línea recta', { d: N.fmtDist(pr.dist) });
      else if (ramal) nota = T(s.props.rotulo_inicio || 'Desde el empalme');
      else if (!ajustes.ritmo) nota = T('Tiempo estimado sin paradas');
      $('#h-etq-inicio').textContent = T('Ida y vuelta');
      $('#h-etq-fin').textContent = T(ramal ? (s.props.etq_fin || 'Ida') : 'Ida');
      // Ida de I a F con los desvíos; ida y vuelta con cada desvío una sola vez (el regreso no lo repite)
      var rc = recorridoDe(s);
      var porRitmo = function (x) { return { distancia: x.distancia, tiempo: x.tiempo === null ? null : x.tiempo / factor, sube: x.sube, baja: x.baja }; };
      valores = { inicio: porRitmo(rc.idaYVuelta), fin: porRitmo(rc.ida) };
    }
    $('#marcha').textContent = nota;
    if (e) resumen += ' · ' + T(!s.desvios.length ? 'Regreso ≈ {t}' :
      s.desvios.every(function (v) { return v.soloIda; }) ? 'Regreso ≈ {t} sin pasar por el desvío' : 'Regreso ≈ {t} sin repetir el desvío',
      { t: N.fmtTiempo(recorridoDe(s).regreso.tiempo / factor) });
    var cc = e && enCircuito(s) ? circuitoCompleto(factor) : null;
    if (cc && cc.porOtro.tiempo !== null && cc.porSalida.tiempo !== null) {
      resumen += ' · ' + T('Circuito {a} y {b} desde la salida: {d}, ≈ {t1} entrando por {a} o ≈ {t2} entrando por {b}',
        { a: cc.otro.nombre, b: cc.salida.nombre, d: N.fmtDist(cc.porOtro.distancia), t1: N.fmtTiempo(cc.porOtro.tiempo), t2: N.fmtTiempo(cc.porSalida.tiempo) });
    }
    var elResumen = $('#h-resumen');
    if (elResumen.textContent !== resumen) elResumen.textContent = resumen;
    // En la vista previa se lee ida y luego el recorrido de ida y vuelta. Con GPS el orden sigue al perfil.
    var tarjetas = document.querySelector('.tarjetas');
    tarjetas.classList.toggle('plan', !cerca);
    tarjetas.classList.toggle('con-destino', !!destino);
    var primero = cerca ? $('#h-inicio') : $('#h-fin');
    if (tarjetas.firstElementChild !== primero) tarjetas.insertBefore(primero, tarjetas.firstElementChild);
    ['inicio', 'fin'].forEach(function (k) {
      var t = $('#h-' + k);
      pintarTarjeta('#h-' + k, valores[k], null);
      t.classList.toggle('destino', destino === k);
      var pc = porCircuito && porCircuito[k];
      // En Barajas: cuánto falta hasta el empalme y cuánto de Ojo de Agua hasta la salida
      t.querySelector('.t-nota').textContent = pc ? T('{x} a {d1}, luego {d2} por {s}', { x: nombreEmpalme(pc.empalme), d1: N.fmtDist(pc.hastaEmpalme),
        d2: N.fmtDist(pc.cola), s: pc.empalme.sobre.nombre }) : (destino === k ? T('Vas hacia acá') : '');
      t.classList.toggle('circuito', !!pc);
    });
    pintarFlecha(flecha);
    if (!cerca) estado.salidaRapida = null;
    if (!$('#p-emergencia').hidden) pintarEmergencia();
    var ficha = $('#perfil-dato');
    ficha.classList.toggle('aqui', cerca);
    ficha.textContent = !e ? T('Sin elevación') : cerca ?
      T('Aquí ≈ {z} m', { z: miles(N.elevacionEn(d, pr.s)) }) :
      '↑ ' + N.fmtMetros(miles(e.sube)) + '   ↓ ' + N.fmtMetros(miles(e.baja));
    $('#perfil').setAttribute('aria-label', T('Perfil altitudinal de {s}.', { s: s.nombre }) + ' ' +
      (cerca ? T('Tu posición a {d} del inicio.', { d: N.fmtDist(pr.s) }) + ' ' :
        (pos && pr && pr.dist <= PERFIL_LEJOS ? T('Estás a {d} m del trazado; el punto más cercano está a {d2} del inicio.', { d: miles(pr.dist), d2: N.fmtDist(pr.s) }) + ' ' : '')) +
      ficha.textContent);

    var extra = [];
    if (pos) {
      var zDem = estado.dem.elevacion(pos.lon, pos.lat);
      if (zDem !== null) extra.push(T('Elevación del modelo aquí: {z} m', { z: miles(zDem) }));
      if (pos.altitud !== null && isFinite(pos.altitud)) extra.push('GPS: ' + N.fmtMetros(miles(pos.altitud)) + (pos.precAlt ? ' ±' + miles(pos.precAlt) : ''));
      var en = N.CRTM05.adelante(pos.lon, pos.lat);
      extra.push('CRTM05: ' + miles(en[0]) + ' E, ' + miles(en[1]) + ' N');
    }
    if (!s.oficial) extra.push(T(s.usaElevArchivo ? 'Elevación del archivo' : (e ? 'Elevación del modelo Copernicus' : 'Sin datos de elevación')));
    $('#h-extra').textContent = extra.join(' · ');
    $('#h-elev-archivo').hidden = s.oficial || !s.def.conElevacion;
    $('#chk-elev-archivo').checked = !!s.usaElevArchivo;
    $('#h-borrar').hidden = s.oficial;
    dibujarPerfil();
    revisarHorario();
  }

  // ── Flecha hacia la salida más rápida ───────────────────────────────────
  /**
   * Hacia qué extremo del sendero activo conviene caminar para salir antes. Solo cuentan los lados que llevan
   * a la salida: en el sendero de la salida, su inicio; en los demás senderos del circuito, cada extremo que cae
   * sobre el sendero de la salida; en un sendero fuera del circuito, su inicio. Gana el menor tiempo (o la menor
   * distancia si no hay perfil). Devuelve {lado, valor, etiqueta, opciones} o null.
   */
  /**
   * Texto de una etiqueta de extremo {clave, x} en un idioma (tr = T o I.ES). vas: la forma «Vas al inicio».
   * Las claves son los textos en español: «Al inicio», «Al final», «Al cruce», «A la salida», «Salida por {x}» o la
   * etiqueta propia de un ramal («Al mirador»).
   */
  var VAS = { 'Al inicio': 'Vas al inicio', 'Al final': 'Vas al final', 'Al cruce': 'Vas al cruce', 'A la salida': 'Vas a la salida',
    'Salida por {x}': 'Vas a la salida por {x}', 'Al mirador': 'Vas al mirador' };
  function textoEtiqueta(e, tr, vas) {
    if (vas && VAS[e.clave]) return tr(VAS[e.clave], { x: e.x });
    if (vas) return tr('Vas') + ' ' + minus(tr(e.clave, { x: e.x }));
    return tr(e.clave, { x: e.x });
  }
  /** «Más rápido: salida por I · ≈ 5 min» o «A la salida · ≈ 3 min» */
  function etiquetaFlecha(f, tr) {
    var base = f.opciones > 1 ? (f.etiqueta.clave === 'Salida por {x}' ? tr('Más rápido: salida por {x}', { x: f.etiqueta.x }) :
      tr('Más rápido') + ': ' + minus(textoEtiqueta(f.etiqueta, tr))) : textoEtiqueta(f.etiqueta, tr);
    return base + (f.valor.tiempo === null ? ' · ' + N.fmtDist(f.valor.distancia) : ' · ≈ ' + N.fmtTiempo(f.valor.tiempo));
  }
  function salidaMasRapida(s, valores, etq) {
    var C = estado.circuito, lados;
    if (C && s === C.salida) lados = [C.extremoSalida];
    else if (C && enCircuito(s)) lados = ['inicio', 'fin'].filter(function (k) { return !!empalmeDe(s, k); });
    else lados = ['inicio'];
    if (!lados.length) lados = ['inicio'];
    var clave = function (k) { var v = valores[k]; return v.tiempo === null ? v.distancia : v.tiempo; };
    var lado = lados.reduce(function (a, b) { return clave(b) < clave(a) ? b : a; });
    return { lado: lado, valor: valores[lado], etiqueta: etq[lado], opciones: lados.length };
  }
  /** Punto del perfil a m metros del inicio (lon, lat). */
  function puntoEnS(d, m) {
    var f = N.indicePerfil(d, Math.max(0, Math.min(d.longitud, m))), i = Math.floor(f), k = f - i, P = d.perfil;
    var j = Math.min(i + 1, P.lon.length - 1);
    return [P.lon[i] + (P.lon[j] - P.lon[i]) * k, P.lat[i] + (P.lat[j] - P.lat[i]) * k];
  }
  // Delante de tu posición, sobre el sendero: a 36, 72 y 108 px en la pantalla (al menos 14, 30 y 46 m), para que
  // las flechas no se amontonen sobre tu punto con el mapa alejado
  var FLECHA_PX = [36, 72, 108], FLECHA_MIN = [14, 30, 46], ultimaFlecha = null;
  // Las tres flechas se reutilizan de una lectura a la siguiente (1.23.0): se mueven y solo se rehace su dibujo si cambió
  // el rumbo o la etiqueta, en vez de borrarlas y crear marcadores nuevos cada vez
  var marcadoresFlecha = [], dibujosFlecha = 0;
  function quitarFlechas(desde) {
    for (var k = desde; k < marcadoresFlecha.length; k++) capaFlecha.removeLayer(marcadoresFlecha[k]);
    marcadoresFlecha.length = Math.min(marcadoresFlecha.length, desde);
  }
  function pintarFlecha(f) {
    ultimaFlecha = f;
    dibujosFlecha++;
    estado.flecha = null;
    var s = estado.activo, pr = estado.proy;
    if (!f || !(ajustes.flechaSiempre || estado.flechaSOS) || !s || !s.datos.perfil || !ubicacionValida()) { quitarFlechas(0); return; }
    var d = s.datos, dir = f.lado === 'fin' ? 1 : -1;
    // Los desvíos que no se cuentan en ese sentido (ya visitados o solo de ida) se saltan: la flecha sigue el camino real
    var omit = N.omitirDesvios(desviosVigentes(s), pr.s)[f.lado];
    var avanzar = function (m, paso) {
      var x = m + dir * paso;
      omit.forEach(function (t) { if (dir < 0 && x < t[1] && x > t[0] && m >= t[1] - 0.01) x = t[0] - (t[1] - x); if (dir > 0 && x > t[0] && x < t[1] && m <= t[0] + 0.01) x = t[1] + (x - t[0]); });
      return Math.max(0, Math.min(d.longitud, x));
    };
    var mpp = 40075016.686 * Math.cos(estado.posicion.lat * Math.PI / 180) / Math.pow(2, mapa.getZoom() + 8);
    var metas = FLECHA_PX.map(function (px, k) { return Math.max(FLECHA_MIN[k], px * mpp); });
    // Si el sendero termina antes de la última flecha (cerca de un extremo), se juntan para que quepan las tres
    var disponible = 0, mx = pr.s;
    while (disponible < metas[2]) { var sx = avanzar(mx, 1); if (sx === mx) break; mx = sx; disponible += 1; }
    if (disponible < metas[2]) metas = metas.map(function (x) { return x * Math.max(disponible - 3, 0) / metas[2]; });
    var m = pr.s, recorrido = 0, puestos = [];
    for (var n = 0; n < metas.length; n++) {
      var fin = false;
      while (recorrido < metas[n]) { var sig = avanzar(m, 1); if (sig === m) { fin = true; break; } m = sig; recorrido += 1; }
      if (fin) break;
      var a = puntoEnS(d, m), b = puntoEnS(d, avanzar(m, 3));
      var dx = (b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), dy = b[1] - a[1];
      if (!dx && !dy) break;
      puestos.push({ punto: a, s: m, rumbo: Math.atan2(dx, dy) * 180 / Math.PI });
    }
    var etiqueta = etiquetaFlecha(f, T);
    puestos = puestos.filter(function (p, k) { return k === 0 || Math.abs(p.s - puestos[k - 1].s) >= 6; });
    var tam = mapa.getSize(), yo = estado.marca ? mapa.latLngToContainerPoint(estado.marca) : null;
    var centros = puestos.map(function (p) { return mapa.latLngToContainerPoint([p.punto[1], p.punto[0]]); });
    // Lo que la etiqueta no debe tapar: las tres flechas (círculos de 22 px) y tu punto
    var obstaculos = centros.map(function (c) { return [c.x - 13, c.y - 13, c.x + 13, c.y + 13]; });
    if (yo) obstaculos.push([yo.x - 14, yo.y - 14, yo.x + 14, yo.y + 14]);
    var w = anchoTexto(etiqueta), h = 15;
    var cruce = function (a, b) { return Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1])); };
    // Se prueban cuatro lugares junto a cada flecha, empezando por la más lejana, y se elige el que no tape nada y quepa en pantalla
    var mejor = null;
    for (var q = centros.length - 1; q >= 0; q--) {
      var c = centros[q];
      var lados = (yo && c.x < yo.x) ? ['izq', 'abajo', 'arriba', 'der'] : ['der', 'abajo', 'arriba', 'izq'];
      lados.forEach(function (ld, orden) {
        var caja = ld === 'der' ? [c.x + 16, c.y - 9, c.x + 16 + w, c.y - 9 + h] :
          ld === 'izq' ? [c.x - 16 - w, c.y - 9, c.x - 16, c.y - 9 + h] :
          ld === 'abajo' ? [c.x - w / 2, c.y + 15, c.x + w / 2, c.y + 15 + h] : [c.x - w / 2, c.y - 15 - h, c.x + w / 2, c.y - 15];
        var fuera = Math.max(0, 4 - caja[0]) + Math.max(0, caja[2] - (tam.x - 4)) + Math.max(0, 4 - caja[1]) + Math.max(0, caja[3] - (tam.y - 4));
        var tapa = obstaculos.reduce(function (t, o) { return t + cruce(caja, o); }, 0);
        // Salirse de la pantalla pesa más que rozar una flecha; a igualdad, gana la flecha más lejana y el orden preferido
        var costo = fuera * h * 4 + tapa + (centros.length - 1 - q) * 2 + orden;
        if (!mejor || costo < mejor.costo) mejor = { costo: costo, k: q, lado: ld, limpio: !fuera && !tapa };
      });
    }
    puestos.forEach(function (p, k) {
      var txt = mejor && k === mejor.k ? '<span class="' + mejor.lado + '">' + esc(etiqueta) + '</span>' : '';
      var html = '<i style="transform:rotate(' + p.rumbo.toFixed(0) + 'deg)"></i>' + txt;
      var icono = function () { return L.divIcon({ className: 'flecha-salida', iconSize: [22, 22], iconAnchor: [11, 11], html: html }); };
      // La que lleva la etiqueta va encima de las otras
      var z = txt ? 1000 : 0, mk = marcadoresFlecha[k], ll = [p.punto[1], p.punto[0]];
      if (!mk) {
        mk = L.marker(ll, { pane: 'posicion', interactive: false, keyboard: false, zIndexOffset: z, icon: icono() }).addTo(capaFlecha);
        mk._htmlFlecha = html; marcadoresFlecha[k] = mk;
        return;
      }
      if (mk._htmlFlecha !== html) { mk.setIcon(icono()); mk._htmlFlecha = html; }
      if (mk.options.zIndexOffset !== z) mk.options.zIndexOffset = z;
      mk.setLatLng(ll);
    });
    quitarFlechas(puestos.length);
    estado.flecha = { lado: f.lado, etiqueta: etiqueta, lugarEtiqueta: mejor && { flecha: mejor.k, lado: mejor.lado, limpio: mejor.limpio }, flechas: puestos.length, rumbos: puestos.map(function (p) { return p.rumbo; }), ss: puestos.map(function (p) { return p.s; }) };
  }

  /** Ancho aproximado de un texto de 12 px en el perfil (1.21.0, antes 11 px; los caracteres chinos y japoneses son
   *  más anchos). Se usa también como estimación del texto de la etiqueta de la flecha (11,5 px) sin canvas. */
  function anchoTexto11(t) {
    var w = 4;
    for (var i = 0; i < t.length; i++) w += /[\u2e80-\u9fff\uf900-\ufaff\uff00-\uffef]/.test(t.charAt(i)) ? 12 : 6.8;
    return w;
  }
  // Ancho del texto de la etiqueta en px (con la misma letra que usa el CSS); sin canvas, una estimación por carácter
  var lienzoTexto = null;
  function anchoTexto(t) {
    if (lienzoTexto === null) {
      try { var cv = document.createElement('canvas'); lienzoTexto = (cv.getContext && !/jsdom/i.test(navigator.userAgent) && cv.getContext('2d')) || false; }
      catch (e) { lienzoTexto = false; }
    }
    if (lienzoTexto) { lienzoTexto.font = '700 11.5px system-ui, sans-serif'; var m = lienzoTexto.measureText(t).width; if (m > 0) return m + 6; }
    return anchoTexto11(t) + 2;
  }


  function pintarTarjeta(sel, v, nota) {
    var el = $(sel);
    el.querySelector('.t-dist').textContent = N.fmtDist(v.distancia);
    el.querySelector('.t-tiempo').textContent = v.tiempo === null ? T('Sin estimación') :
      (v.distancia < 0.5 ? N.fmtCero() : (v.tiempo < 30 ? N.fmtTiempo(0) : '≈ ' + N.fmtTiempo(v.tiempo)));
    el.querySelector('.t-desn').textContent = v.sube === null ? '' : T('sube {s} m · baja {b} m', { s: miles(v.sube), b: miles(v.baja) });
    el.querySelector('.t-nota').textContent = nota || '';
  }

  // ── Perfil altitudinal (SVG) ────────────────────────────────────────────
  var perfilSVG = $('#perfil');
  // El perfil tiene una parte fija por sendero y tamaño (guías, ejes, área y línea, el cursor y la zona de toque) y una
  // parte que cambia con cada lectura del GPS (tu punto, y las letras de referencia y los nombres de los desvíos, que se
  // corren para no taparlo). Desde 1.23.0 la parte fija se arma una vez y en cada lectura solo se reemplazan los
  // elementos de la parte que cambia, y solo si cambió: el SVG queda igual, elemento por elemento, al que se armaría
  // entero (lo comprueba tools/prueba-interfaz/prueba_perfil.js).
  var perfilFijo = null, plantillaPerfil = null;
  function armarPerfilFijo(d, ancho, alto) {
    var izq = 40, der = 10, arr = 10, aba = 22;
    var pd = d.perfil.d, zs = d.perfil.zs, L = d.longitud;
    var zmin = d.estad.zMin, zmax = d.estad.zMax;
    var rango = Math.max(zmax - zmin, 20), medio = (zmax + zmin) / 2;
    var z0 = medio - rango * 0.6, z1 = medio + rango * 0.6;
    var X = function (m) { return izq + (ancho - izq - der) * (L > 0 ? m / L : 0); };
    var Y = function (z) { return arr + (alto - arr - aba) * (1 - (z - z0) / (z1 - z0)); };
    var camino = '';
    for (var i = 0; i < pd.length; i++) camino += (i ? 'L' : 'M') + X(pd[i]).toFixed(1) + ',' + Y(zs[i]).toFixed(1);
    var area = camino + 'L' + X(L).toFixed(1) + ',' + (alto - aba) + 'L' + X(0).toFixed(1) + ',' + (alto - aba) + 'Z';
    var h = '<defs><linearGradient id="sombra-perfil" x2="0" y2="1"><stop offset="0" stop-color="#53aa75" stop-opacity=".48"/><stop offset="1" stop-color="#53aa75" stop-opacity=".055"/></linearGradient></defs>';
    // Líneas guía de elevación
    var paso = escalaBonita(z1 - z0, alto < 110 ? 2.8 : 3.5);
    for (var zt = Math.ceil(z0 / paso) * paso; zt <= z1; zt += paso) {
      h += '<line class="p-guia" x1="' + izq + '" x2="' + (ancho - der) + '" y1="' + Y(zt).toFixed(1) + '" y2="' + Y(zt).toFixed(1) + '"/>' +
        '<text class="p-eje" x="' + (izq - 4) + '" y="' + (Y(zt) + 3.5).toFixed(1) + '" text-anchor="end">' + miles(zt) + '</text>';
    }
    var pasoX = escalaBonita(L, Math.max(2, Math.floor((ancho - izq - der) / 70)));
    // Marcas de distancia: se omite la que no cabe entera entre la anterior y la del final (el ancho se estima por el
    // largo del texto, que cambia con el idioma: «1,00 km», «1.00 کیلومتر»)
    var anchoEtq = function (t) { return t.length * 6.8; }; // ejes de 12 px (1.21.0)
    var etqFin = N.fmtDist(L), limiteFin = X(L) - anchoEtq(etqFin) - 6, finAnterior = -Infinity;
    for (var xt = 0; xt < L; xt += pasoX) {
      var etq = N.fmtDist(xt), w = anchoEtq(etq), x0 = xt ? X(xt) - w / 2 : X(xt);
      if (xt && (x0 + w > limiteFin || x0 < finAnterior + 6)) continue;
      finAnterior = x0 + w;
      h += '<text class="p-eje" x="' + X(xt).toFixed(1) + '" y="' + (alto - 5) + '" text-anchor="' +
        (xt ? 'middle' : 'start') + '">' + etq + '</text>';
    }
    h += '<text class="p-eje" x="' + X(L).toFixed(1) + '" y="' + (alto - 5) + '" text-anchor="end">' + etqFin + '</text>';
    h += '<path class="p-area" d="' + area + '"/><path class="p-linea" d="' + camino + '"/>';
    var cola = '<g id="p-cursor" style="display:none"><line class="p-cur-l" y1="' + arr + '" y2="' + (alto - aba) + '"/><circle class="p-cur" r="4"/>' +
      '<rect class="p-cur-fondo" rx="4" height="18"/><text class="p-cur-t" y="0"></text></g>' +
      '<rect class="p-toque" x="' + izq + '" y="0" width="' + (ancho - izq - der) + '" height="' + alto + '"/>';
    return { d: d, ancho: ancho, alto: alto, cabeza: h, cola: cola, variable: null,
      X: X, Y: Y, izq: izq, der: der, arr: arr, aba: aba, L: L };
  }
  /** Redibuja el perfil. completo: arma de nuevo también la parte fija (para pruebas y diagnóstico). */
  function dibujarPerfil(completo) {
    var s = estado.activo, d = s.datos;
    if (ajustes.hojaCompacta) return;
    var ancho = perfilSVG.clientWidth || 320, alto = perfilSVG.clientHeight || 120;
    var vb = '0 0 ' + ancho + ' ' + alto;
    if (perfilSVG.getAttribute('viewBox') !== vb) perfilSVG.setAttribute('viewBox', vb);
    if (!d.conPerfil) {
      perfilFijo = null;
      perfilSVG.innerHTML = '<text x="' + ancho / 2 + '" y="' + alto / 2 + '" text-anchor="middle" class="p-vacio">' + esc(T('Sin perfil: el trazado sale del modelo de elevación')) + '</text>';
      return;
    }
    var F = perfilFijo;
    if (completo === true || !F || F.d !== d || F.ancho !== ancho || F.alto !== alto) F = perfilFijo = armarPerfilFijo(d, ancho, alto);
    var X = F.X, Y = F.Y, izq = F.izq, der = F.der, arr = F.arr, aba = F.aba, L = F.L;
    var h = '';
    var pr = estado.proy, pos = estado.posicion;
    // Punto de la ubicación en el perfil (si se dibuja), para que el nombre del desvío no lo tape
    var sMarca = ubicacionValida() || (pos && !estado.vencida && pr && pr.dist <= PERFIL_LEJOS) ? pr.s : null;
    var marca = sMarca === null ? null : { x: X(sMarca), y: Y(N.elevacionEn(d, sMarca)) };
    // Desvíos de ida y vuelta: tramo sombreado y línea punteada en la punta, con su nombre
    // Puntos de referencia con letra sobre este sendero (B: final de Barajas en Ojo de Agua)
    // y en el extremo del sendero que termina (o empieza) en ese punto (B: final de Barajas)
    (estado.referencias || []).forEach(function (r) {
      if (r.sobre !== s && r.de !== s) return;
      var sr = r.sobre === s ? r.s : (r.extremo === 'inicio' ? 0 : L);
      var xr = X(sr), yr = Y(N.elevacionEn(d, sr)), xtr = Math.min(Math.max(xr, izq + 5), ancho - der - 4);
      var tapaR = marca && Math.abs(marca.x - xr) < 14 && marca.y < arr + 22;
      var yt = tapaR ? alto - aba - 4 : arr + 11;
      h += '<line class="p-ref" x1="' + xr.toFixed(1) + '" x2="' + xr.toFixed(1) + '" y1="' + (yt + 3) + '" y2="' + (alto - aba) + '"/>' +
        '<circle class="p-ref-c" cx="' + xr.toFixed(1) + '" cy="' + yr.toFixed(1) + '" r="3"/>' +
        '<text class="p-ref-t" x="' + xtr.toFixed(1) + '" y="' + yt + '" text-anchor="middle">' + esc(r.letra) + '</text>';
    });
    s.desvios.forEach(function (v) {
      var xa = X(v.a), xb = X(v.b), xp = X(v.punta), yp = Y(N.elevacionEn(d, v.punta));
      var etq = T(v.nombre), anchoEtq = anchoTexto11(etq);
      var xe = Math.min(Math.max(xp - anchoEtq / 2, izq), ancho - der - anchoEtq);
      // Nombre sobre la curva; si no cabe o tapa la ubicación, debajo de la curva o en el borde libre del gráfico
      var yMin = arr + 9, yMax = alto - aba - 3;
      var opciones = [yp - 8, yp + 17, yMax, yMin].filter(function (y) { return y >= yMin && y <= yMax; });
      var tapa = function (y) {
        return marca && marca.x > xe - 8 && marca.x < xe + anchoEtq + 8 && marca.y > y - 9 - 8 && marca.y < y + 2 + 8;
      };
      var ye = opciones.filter(function (y) { return !tapa(y); })[0];
      if (ye === undefined) ye = opciones.length ? opciones[0] : yMin;
      h += '<rect class="p-desvio" x="' + xa.toFixed(1) + '" y="' + arr + '" width="' + Math.max(1, xb - xa).toFixed(1) + '" height="' + (alto - arr - aba) + '"/>' +
        '<line class="p-hito" x1="' + xp.toFixed(1) + '" x2="' + xp.toFixed(1) + '" y1="' + (yp - 4).toFixed(1) + '" y2="' + (alto - aba) + '"/>' +
        '<text class="p-hito-t" x="' + xe.toFixed(1) + '" y="' + ye.toFixed(1) + '">' + esc(etq) + '</text>';
    });
    if (ubicacionValida()) {
      var zp = N.elevacionEn(d, pr.s);
      h += '<line class="p-yo-l" x1="' + X(pr.s).toFixed(1) + '" x2="' + X(pr.s).toFixed(1) + '" y1="' + arr + '" y2="' + (alto - aba) + '"/>' +
        '<circle class="p-yo" cx="' + X(pr.s).toFixed(1) + '" cy="' + Y(zp).toFixed(1) + '" r="6"/>';
    } else if (pos && !estado.vencida && pr && pr.dist <= PERFIL_LEJOS) {
      // Fuera del sendero o con GPS impreciso: se marca el punto del sendero más cercano, hueco y con la razón
      var zq = N.elevacionEn(d, pr.s), xq = X(pr.s), yq = Y(zq);
      var dudosa = pos.precision > PRECISION_BAJA;
      var clase = dudosa ? 'dudosa' : 'fuera';
      var etq = dudosa ? I.aislar('GPS ±' + N.fmtMetros(miles(pos.precision))) : T('Estás a {d} m', { d: miles(pr.dist) });
      var anchoEtq = anchoTexto11(etq);
      var xe = Math.min(Math.max(xq - anchoEtq / 2, izq), ancho - der - anchoEtq);
      var ye = yq - 11 < arr + 8 ? yq + 19 : yq - 11;
      h += '<line class="p-yo-l ' + clase + '" x1="' + xq.toFixed(1) + '" x2="' + xq.toFixed(1) + '" y1="' + arr + '" y2="' + (alto - aba) + '"/>' +
        '<circle class="p-yo ' + clase + '" cx="' + xq.toFixed(1) + '" cy="' + yq.toFixed(1) + '" r="6"/>' +
        '<text class="p-yo-t ' + clase + '" x="' + xe.toFixed(1) + '" y="' + ye.toFixed(1) + '">' + esc(etq) + '</text>';
    }
    var cursorG = perfilSVG._fijo === F && F.variable !== null && perfilSVG.querySelector('#p-cursor');
    var linea = cursorG && perfilSVG.querySelector('path.p-linea');
    if (!cursorG || !linea || linea.parentNode !== perfilSVG) {
      // Sendero o tamaño nuevo (o el SVG lo cambió otra cosa): se arma entero, como antes de 1.23.0
      perfilSVG.innerHTML = F.cabeza + h + F.cola;
      perfilSVG._fijo = F;
      perfilSVG._escala = { X: X, Y: Y, izq: izq, der: der, ancho: ancho, L: L, arr: arr };
      F.variable = h;
      if (cursorX !== null && cursorX !== undefined) cursorPerfil({clientX:cursorX});
      return;
    }
    if (h === F.variable) return; // nada cambió (por ejemplo, quieto en el mismo punto)
    // Se quitan los elementos entre la línea del perfil y el cursor, y se ponen los nuevos en el mismo lugar
    while (linea.nextSibling && linea.nextSibling !== cursorG) perfilSVG.removeChild(linea.nextSibling);
    if (!plantillaPerfil) plantillaPerfil = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    plantillaPerfil.innerHTML = h;
    while (plantillaPerfil.firstChild) perfilSVG.insertBefore(plantillaPerfil.firstChild, cursorG);
    F.variable = h;
  }

  function escalaBonita(rango, n) {
    var bruto = rango / n, pot = Math.pow(10, Math.floor(Math.log10(bruto))), r = bruto / pot;
    return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * pot;
  }

  var cursorX = null, esperaCursor;
  function cursorPerfil(ev) {
    cursorX = ev.clientX;
    var e = perfilSVG._escala, s = estado.activo;
    if (!e || !s || !s.datos.conPerfil) return;
    var caja = perfilSVG.getBoundingClientRect();
    var x = (ev.clientX - caja.left) * (e.ancho / caja.width);
    var m = Math.max(0, Math.min(e.L, (x - e.izq) / (e.ancho - e.izq - e.der) * e.L));
    var z = N.elevacionEn(s.datos, m);
    var g = perfilSVG.querySelector('#p-cursor');
    if (!g) return;
    g.style.display = '';
    var cx = e.X(m), cy = e.Y(z);
    var l = g.querySelector('line'); l.setAttribute('x1', cx); l.setAttribute('x2', cx);
    var c = g.querySelector('circle'); c.setAttribute('cx', cx); c.setAttribute('cy', cy);
    var t = g.querySelector('text');
    t.textContent = N.fmtDist(m) + ' · ' + N.fmtMetros(miles(z));
    var w = t.textContent.length * 6.4 + 10;
    var tx = Math.min(Math.max(cx - w / 2, e.izq), e.ancho - e.der - w);
    var r = g.querySelector('rect'); r.setAttribute('x', tx); r.setAttribute('y', 0); r.setAttribute('width', w);
    t.setAttribute('x', tx + 5); t.setAttribute('y', 13);
    var f = N.indicePerfil(s.datos, m), i = Math.floor(f), k = f - i, P = s.datos.perfil;
    var lon = i >= P.lon.length - 1 ? P.lon[P.lon.length - 1] : P.lon[i] * (1 - k) + P.lon[i + 1] * k;
    var lat = i >= P.lat.length - 1 ? P.lat[P.lat.length - 1] : P.lat[i] * (1 - k) + P.lat[i + 1] * k;
    marcadorCursor.setLatLng([lat, lon]);
    if (!mapa.hasLayer(marcadorCursor)) marcadorCursor.addTo(mapa);
  }
  function salirPerfil() {
    clearTimeout(esperaCursor); cursorX = null; ultimoMovimiento = null;
    var g = perfilSVG.querySelector('#p-cursor'); if (g) g.style.display = 'none';
    if (mapa.hasLayer(marcadorCursor)) mapa.removeLayer(marcadorCursor);
  }
  perfilSVG.addEventListener('pointerdown', function (ev) { clearTimeout(esperaCursor); perfilSVG.setPointerCapture(ev.pointerId); cursorPerfil(ev); });
  // Al arrastrar el dedo, el cursor se mueve una vez por fotograma con la última posición (1.23.0): el teléfono manda
  // varios movimientos por fotograma y cada uno medía el SVG
  var marcoCursor = null, ultimoMovimiento = null;
  perfilSVG.addEventListener('pointermove', function (ev) {
    if (!(ev.pointerType === 'mouse' || ev.buttons)) return;
    ultimoMovimiento = { clientX: ev.clientX };
    if (marcoCursor !== null) return;
    var pedir = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
    marcoCursor = pedir(function () {
      marcoCursor = null;
      // Si el cursor se quitó mientras tanto (salirPerfil), no se vuelve a mostrar
      if (ultimoMovimiento) cursorPerfil(ultimoMovimiento);
      ultimoMovimiento = null;
    });
  });
  perfilSVG.addEventListener('pointerup', function (ev) { if (ev.pointerType !== 'mouse') esperaCursor = setTimeout(salirPerfil, 2200); });
  perfilSVG.addEventListener('pointercancel', salirPerfil);
  perfilSVG.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') salirPerfil(); });
  window.addEventListener('resize', function () { if (estado.activo) dibujarPerfil(); });

  // ── Toque en el sendero: datos del punto tocado ─────────────────────────
  // Solo los senderos abren una ventana; un toque en otra parte del mapa no muestra nada (y cierra la que hubiera).
  function fmtTiempoPunto(v) {
    if (v.tiempo === null) return '';
    return v.distancia < 0.5 ? '' : (v.tiempo < 30 ? ' · ' + N.fmtTiempo(0) : ' · ≈ ' + N.fmtTiempo(v.tiempo));
  }
  function textoPunto(s, lon, lat) {
    var d = s.datos, pr = N.proyectar(d, lon, lat);
    var factor = ajustes.ritmo || (ubicacionValida() ? ritmoMedido.valor().factor : 1);
    var v = N.haciaExtremos(d, pr.s, factor, N.omitirDesvios(desviosVigentes(s), pr.s));
    var refI = referenciaDeExtremo(s, 'inicio'), refF = referenciaDeExtremo(s, 'fin');
    var desvio = s.desvios.filter(function (x) { return pr.s > x.a && pr.s < x.b; })[0];
    var linea = function (etq, x) {
      return '<div class="pt-fila"><span>' + etq + '</span><b>' + N.fmtDist(x.distancia) + fmtTiempoPunto(x) + '</b></div>';
    };
    var html = '<div class="pt-titulo">' + esc(s.nombre) + (desvio ? ' · ' + esc(T(desvio.nombre)) : '') + '</div>' +
      linea(esc(T('Al inicio ({x})', { x: refI ? refI.letra : 'I' })), v.inicio) +
      linea(esc(T('Al final ({x})', { x: refF ? refF.letra : 'F' })), v.fin);
    if (d.conPerfil) html += '<div class="pt-fila"><span>' + esc(T('Altitud')) + '</span><b>≈ ' + miles(N.elevacionEn(d, pr.s)) + ' m</b></div>';
    var p = puntoEnS(d, pr.s);
    return { html: html, lat: p[1], lon: p[0], s: pr.s, valores: v };
  }
  function abrirPunto(s, latlng) {
    var t = textoPunto(s, latlng.lng, latlng.lat);
    estado.ultimoPunto = { sendero: s.id, s: t.s, valores: t.valores };
    L.popup({ maxWidth: 240, className: 'popup-punto', autoPanPadding: [16, 80] }).setLatLng([t.lat, t.lon]).setContent(t.html).openOn(mapa);
  }
  mapa.on('dragstart', function () { ponerSeguimiento(false); vista = 'libre'; });
  mapa.on('zoomstart', function (ev) { if (ev.pinch || ev.originalEvent) vista = 'libre'; });

  // ── Botones y paneles ───────────────────────────────────────────────────
  function ponerSeguimiento(v) {
    estado.siguiendo = v;
    vista = v ? 'gps' : 'libre';
    $('#b-ubicacion').classList.toggle('activo', v);
    $('#b-ubicacion').setAttribute('aria-pressed', String(v));
    $('#gps-boton').textContent = T(v ? 'Siguiendo tu ubicación' : (estado.simulacion ? 'Centrar' : 'Mi ubicación'));
  }
  $('#b-ubicacion').addEventListener('click', function () {
    if (estado.siguiendo) { ponerSeguimiento(false); vista = 'activo'; encuadrarActivo(); return; }
    iniciarGPS();
    if (!estado.simulacion && estado.vigilancia === null) return;
    if (estado.posicion && !estado.vencida) {
      var pos = estado.posicion;
      if (!estado.dem.contiene(pos.lon, pos.lat) && estado.activo.oficial) {
        aviso(T('Tu posición queda fuera del mapa local del parque.'));
        return;
      }
      if (pos.precision <= PRECISION_BAJA) centrarEn(estado.marca || [pos.lat, pos.lon], Math.max(mapa.getZoom(), 16), true);
    }
    ponerSeguimiento(true);
  });
  $('#b-detener').addEventListener('click', function () {
    detenerGPS(); cerrarPaneles(); vista = 'activo'; reencuadrar();
  });
  $('#b-encuadrar').addEventListener('click', function () {
    if (estado.activo) { ponerSeguimiento(false); vista = 'activo'; encuadrarActivo(); }
  });
  $('#b-mas').addEventListener('click', function () { if (!estado.siguiendo) vista = 'libre'; mapa.zoomIn(); });
  $('#b-menos').addEventListener('click', function () { if (!estado.siguiendo) vista = 'libre'; mapa.zoomOut(); });

  var focoAnterior;

  function abrirPanel(id) {
    cerrarPaneles();
    focoAnterior = document.activeElement;
    var p = $(id); p.hidden = false; p.scrollTop = 0;
    $('#velo').hidden = false;
    $('#velo').classList.toggle('alto', id === '#p-idioma'); // el panel de idioma se abre también sobre la bienvenida
    // En SOS el foco va directo al 9-1-1; en las demás ventanas, al primer control (Cerrar)
    var foco = id === '#p-emergencia' ? $('#e-911') : p.querySelector('button, input, [tabindex]'); if (foco) foco.focus();
  }
  function cerrarPaneles() {
    document.querySelectorAll('.panel').forEach(function (p) { p.hidden = true; });
    $('#velo').hidden = true;
    $('#velo').classList.remove('alto');
    if (focoAnterior && focoAnterior.isConnected) focoAnterior.focus();
    focoAnterior = null;
  }
  $('#velo').addEventListener('click', cerrarPaneles);
  document.querySelectorAll('.panel .cerrar').forEach(function (b) { b.addEventListener('click', cerrarPaneles); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') cerrarPaneles(); });
  /** La ventana que está encima: el panel de idioma (también sobre la bienvenida), la pantalla de idioma, la bienvenida
   * o el panel abierto */
  function ventanaArriba() {
    if (!$('#p-idioma').hidden) return $('#p-idioma');
    if (!$('#pantalla-idioma').hidden) return $('#pantalla-idioma');
    if (!$('#bienvenida').hidden) return $('#bienvenida');
    return document.querySelector('.panel:not([hidden])');
  }
  function enfocables(v) {
    return Array.prototype.filter.call(v.querySelectorAll('a[href], button, input, select, textarea, [tabindex]'), function (el) {
      return !el.disabled && el.getAttribute('tabindex') !== '-1' && !el.closest('[hidden]') &&
        getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
    });
  }
  document.addEventListener('keydown', function (ev) {
    if (ev.key !== 'Tab') return;
    var v = ventanaArriba(); if (!v) return;
    var e = enfocables(v); if (!e.length) return;
    var a = document.activeElement, i = e.indexOf(a);
    if (!v.contains(a) || i === -1) { ev.preventDefault(); (ev.shiftKey ? e[e.length - 1] : e[0]).focus(); }
    else if (ev.shiftKey && i === 0) { ev.preventDefault(); e[e.length - 1].focus(); }
    else if (!ev.shiftKey && i === e.length - 1) { ev.preventDefault(); e[0].focus(); }
  });
  $('#m-version').textContent = 'v' + VERSION;
  // ── Cambio de parque ────────────────────────────────────────────────────
  var otroParque = parque === 'quetzales' ? 'tapanti' : 'quetzales';
  $('#b-parque-txt').textContent = T(PARQUES[parque].nombre);
  document.title = T('Senderos') + ' · ' + T(PARQUES[parque].nombre);
  $('#b-otro-parque-txt').textContent = T('Ver {p}', { p: T(PARQUES[otroParque].nombre) });
  $('#b-otro-parque').addEventListener('click', function () { cambiarParque(otroParque); });
  document.querySelectorAll('input[name="parque"]').forEach(function (i) {
    i.checked = i.value === parque;
    i.addEventListener('change', function () { if (i.checked) cambiarParque(i.value); });
  });
  $('#b-menu').addEventListener('click', function () { pintarSinConexion('#m-sin-conexion'); abrirPanel('#p-menu'); });

  // ── Emergencia: llamar al 9-1-1 y la ubicación para dictar (funciona sin conexión) ──
  /**
   * Ubicación para dictar o enviar. tr: T (idioma elegido) o I.ES (español). En otro idioma se agrega también la
   * versión en español, que es la que entiende el 9-1-1 de Costa Rica.
   */
  function textoUbicacionEn(tr, pos) {
    var s = estado.activo, pr = estado.proy, en = N.CRTM05.adelante(pos.lon, pos.lat);
    var mil = function (n) { return tr === T ? miles(n) : Math.round(n).toLocaleString('es-CR'); };
    // En la simulación (?simular=, solo para pruebas) la posición es ficticia: el texto lo dice al principio,
    // en los dos idiomas, para que nunca se comparta como una ubicación real
    var lineas = estado.simulacion ? [tr('SIMULACIÓN: posición ficticia de prueba, no es una ubicación real.')] : [];
    lineas.push(s ? tr('{p}, sendero {s}.', { p: tr(PARQUES[parque].nombre), s: s.nombre }) : tr(PARQUES[parque].nombre) + '.');
    var f = estado.salidaRapida;
    var dist = function (m) { return tr === T ? N.fmtDist(m) : (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(2).replace('.', ',') + ' km'); };
    var tiempo = function (sg) { var mn = Math.round(sg / 60); return tr === T ? N.fmtTiempo(sg) : mn < 1 ? '< 1 min' : mn < 60 ? mn + ' min' : Math.floor(mn / 60) + ' h ' + (mn % 60 < 10 ? '0' : '') + mn % 60 + ' min'; };
    if (ubicacionValida() && f) {
      lineas.push(textoEtiqueta(f.etiqueta, tr) + ': ' + dist(f.valor.distancia) +
        (f.valor.tiempo === null ? '' : ' (≈ ' + tiempo(f.valor.tiempo) + ')') + '.');
    } else if (s && pr && pr.dist <= PERFIL_LEJOS) {
      lineas.push(tr('A {d} m del sendero {s} en línea recta.', { d: mil(pr.dist), s: s.nombre }));
    }
    var hora = new Date(pos.hora).toLocaleTimeString(tr === T ? I.locale() : 'es-CR', { hour: '2-digit', minute: '2-digit' });
    lineas.push(tr('Coordenadas: {lat}, {lon} (WGS84, GPS ±{p} m, {h}).', { lat: pos.lat.toFixed(6), lon: pos.lon.toFixed(6), p: mil(pos.precision), h: hora }));
    lineas.push('CRTM05: ' + mil(en[0]) + ' E, ' + mil(en[1]) + ' N.');
    return lineas.join('\n');
  }
  function textoUbicacion() {
    var pos = estado.vencida ? null : estado.posicion;
    if (!pos) return null;
    var t = textoUbicacionEn(T, pos);
    if (IDIOMA !== 'es') t += '\n\n' + T('En español, para el 9-1-1:') + '\n' + textoUbicacionEn(I.ES, pos);
    return t;
  }
  function pintarEmergencia() {
    var t = textoUbicacion();
    $('#e-ubicacion').textContent = t || T(estado.vigilancia === null ?
      'Sin ubicación: el GPS está apagado. Tocá «Obtener mi ubicación».' :
      'Esperando una lectura del GPS. Si tarda, salí a un lugar más abierto del sendero.');
    $('#e-gps').hidden = estado.vigilancia !== null || !!estado.simulacion;
    $('#e-copiar').disabled = $('#e-enviar').disabled = !t;
    // Flecha a la salida: se muestra al abrir SOS y sigue en el mapa al cerrar esta ventana
    var f = estado.flecha, visible = ajustes.flechaSiempre || estado.flechaSOS;
    $('#e-flecha').textContent = !visible ? T('La flecha está oculta.') :
      f ? T('En el mapa, las flechas sobre el sendero señalan hacia dónde caminar para llegar antes a la salida ({etq}). Siguen visibles al cerrar esta ventana.',
        { etq: minus(f.etiqueta) }) :
      T('Las flechas aparecen sobre el sendero cuando el GPS te ubica en él con buena precisión.');
    $('#e-flecha-b').textContent = T(visible ? 'Ocultar la flecha' : 'Mostrar la flecha');
    $('#e-flecha-b').hidden = !!ajustes.flechaSiempre;
    // «Ver la flecha en el mapa» solo cuando la flecha está dibujada; «Detener GPS», como en Opciones, con el GPS activo
    $('#e-ver-flecha').hidden = !(visible && f);
    $('#e-detener').hidden = estado.vigilancia === null;
  }
  $('#e-traduccion').hidden = IDIOMA === 'es';
  $('#i-solo-es').hidden = IDIOMA === 'es';
  $('#b-emergencia').addEventListener('click', function () {
    estado.flechaSOS = true;
    pintarFlecha(ultimaFlecha);
    pintarEmergencia(); abrirPanel('#p-emergencia');
  });
  $('#e-flecha-b').addEventListener('click', function () {
    estado.flechaSOS = !(ajustes.flechaSiempre || estado.flechaSOS);
    pintarFlecha(ultimaFlecha);
    pintarEmergencia();
  });
  $('#e-gps').addEventListener('click', function () { iniciarGPS(); pintarEmergencia(); });
  // Detener GPS desde SOS (para ahorrar batería cuando ya se dio la ubicación): la ventana sigue abierta y el foco pasa
  // a «Obtener mi ubicación», por si hay que volver a encenderlo
  $('#e-detener').addEventListener('click', function () {
    detenerGPS(); vista = 'activo'; reencuadrar(); pintarEmergencia();
    var b = $('#e-gps'); if (!b.hidden) b.focus(); else $('#e-ubicacion').focus();
  });
  // Ver la flecha: cierra SOS y centra el mapa en tu punto, con la flecha delante, siguiendo la ubicación
  $('#e-ver-flecha').addEventListener('click', function () {
    cerrarPaneles();
    var pos = estado.posicion;
    if (pos && !estado.vencida) centrarEn(estado.marca || [pos.lat, pos.lon], Math.max(mapa.getZoom(), 17), true);
    ponerSeguimiento(true);
  });
  $('#e-copiar').addEventListener('click', function () {
    var t = textoUbicacion(); if (!t) return;
    var listo = function () { aviso(T('Ubicación copiada'), 2500); };
    var aMano = function () { // sin portapapeles: se selecciona el texto para copiarlo a mano
      var r = document.createRange(); r.selectNodeContents($('#e-ubicacion'));
      var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
      aviso(T('Mantené el dedo sobre el texto seleccionado para copiarlo'), 4000);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(listo, aMano); else aMano();
  });
  $('#e-enviar').addEventListener('click', function () {
    var t = textoUbicacion(); if (!t) return;
    if (navigator.share) navigator.share({ title: T('Mi ubicación'), text: t }).catch(function () { /* cancelado */ });
    else location.href = 'sms:?&body=' + encodeURIComponent(t);
  });
  $('#b-sendero').addEventListener('click', function () { pintarSelector(); abrirPanel('#p-senderos'); });
  $('#b-capas').addEventListener('click', function () { pintarSinConexion('#c-sin-conexion'); abrirPanel('#p-capas'); });
  $('#ley-b').hidden = !(PARQUES[parque].referencias || []).some(function (r) { return r.letra === 'B'; });
  $('#ley-privado').hidden = !(PARQUES[parque].privados || []).length;
  $('#b-leyenda').addEventListener('click', function () { abrirPanel('#p-leyenda'); });
  $('#b-leyenda-mapa').addEventListener('click', function () { abrirPanel('#p-leyenda'); });
  $('#b-info').addEventListener('click', function () { pintarInfo(); pintarSinConexion('#i-sin-conexion'); abrirPanel('#p-info'); });

  // La lista se reescribe solo si cambió su contenido (1.23.0): al elegir un sendero a mano se pintaba dos veces igual
  var ultimaLista = null;
  function pintarSelector() {
    var s = estado.activo;
    var txt = s ? (s.tipo === 'ramal' ? (s.props.nombre_corto || s.nombre) : s.nombre) : T('Elegir sendero');
    if ($('#b-sendero-txt').textContent !== txt) $('#b-sendero-txt').textContent = txt;
    var etq = T(PARQUES[parque].nombre) + '. ' + T('Elegir parque y sendero.') + ' ' + (s ? s.nombre : '') +
      (ajustes.seleccion === 'auto' ? '. ' + T('Selección automática') : '');
    if ($('#b-sendero').getAttribute('aria-label') !== etq) $('#b-sendero').setAttribute('aria-label', etq);
    var lista = $('#lista-senderos');
    var h = '<li><button data-id="auto" class="' + (ajustes.seleccion === 'auto' ? 'sel' : '') + '"><b>' + esc(T('Automático')) + '</b><small>' +
      esc(T('El sendero más cercano a tu ubicación')) + '</small></button></li>';
    estado.senderos.forEach(function (x) {
      var e = x.datos.estad;
      h += '<li><button data-id="' + esc(x.id) + '" class="' + (ajustes.seleccion === x.id ? 'sel' : '') + '"><b>' + esc(x.nombre) +
        (x.oficial ? '' : ' <span class="etq">' + esc(T('importado')) + '</span>') + '</b><small>' + N.fmtDist(x.datos.longitud) +
        (e ? ' · ↑ ' + miles(e.sube) + ' m · ↓ ' + miles(e.baja) + ' m · ' + esc(T('ida ≈ {t}', { t: N.fmtTiempo(e.tiempoIda / (ajustes.ritmo || 1)) })) : '') + '</small>' +
        (x.tipo === 'ramal' ? '<small class="ramal">' + esc(T('Solo desde el cruce con {s}', { s: nombrePadre(x) })) + '</small>' : '') +
        (notaDesvio(x) ? '<small class="ramal">' + esc(notaDesvio(x)) + '</small>' : '') + '</button></li>';
    });
    if (h !== ultimaLista || !lista.firstChild) { lista.innerHTML = h; ultimaLista = h; }
  }
  /** «Incluye ida y vuelta al mirador (119 m)» para los senderos con un desvío incorporado */
  function notaDesvio(x) {
    var v = x.desvios || [];
    if (!v.length) return '';
    var extra = v.reduce(function (t, k) { return t + k.b - k.a; }, 0);
    var dest = T('al ' + v[0].nombre.charAt(0).toLowerCase() + v[0].nombre.slice(1));
    return T(v.every(function (k) { return k.soloIda; }) ? 'Incluye ida y vuelta {dest} ({d}), solo a la ida' : 'Incluye ida y vuelta {dest} ({d})',
      { dest: dest, d: N.fmtDist(extra) });
  }
  function nombrePadre(x) {
    var p = x.props && x.props.padre && buscar(x.props.padre);
    return p ? p.nombre : T('su sendero');
  }
  $('#lista-senderos').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-id]'); if (b) elegir(b.getAttribute('data-id'));
  });

  document.querySelectorAll('input[name="base"]').forEach(function (i) {
    i.addEventListener('change', function () { if (i.checked) ponerBase(i.value); });
  });
  $('#chk-adherir').checked = ajustes.adherir;
  $('#chk-adherir').addEventListener('change', function (ev) {
    ajustes.adherir = ev.target.checked; guardarAjustes();
    if (estado.posicion && !estado.vencida) {
      pintarMarca();
      if (estado.siguiendo && estado.marca) centrarEn(estado.marca, undefined, true);
    }
  });
  $('#chk-flecha').checked = ajustes.flechaSiempre;
  $('#chk-flecha').addEventListener('change', function (ev) {
    ajustes.flechaSiempre = ev.target.checked; guardarAjustes(); pintarHoja();
    if (!$('#p-emergencia').hidden) pintarEmergencia();
  });
  $('#chk-pantalla').checked = ajustes.pantalla;
  $('#chk-pantalla').addEventListener('change', function (ev) {
    ajustes.pantalla = ev.target.checked; guardarAjustes(); pantallaEncendida();
  });
  pintarPantalla();
  $('#chk-curvas').checked = ajustes.curvas;
  $('#chk-vias').checked = ajustes.vias;
  $('#o-vias').hidden = !PARQUES[parque].vias;
  $('#chk-vias').addEventListener('change', function (ev) {
    ajustes.vias = ev.target.checked; guardarAjustes();
    if (capaVias) { if (ajustes.vias) capaVias.addTo(mapa); else mapa.removeLayer(capaVias); }
    else if (ajustes.vias) cargarVias(); // primera vez que se muestra (1.23.0)
  });
  $('#chk-limites').checked = ajustes.limites;
  $('#chk-curvas').addEventListener('change', function (ev) {
    ajustes.curvas = ev.target.checked; guardarAjustes();
    if (capaCurvas) { if (ajustes.curvas) capaCurvas.addTo(mapa); else mapa.removeLayer(capaCurvas); }
    else if (ajustes.curvas) cargarCurvas(); // primera vez que se muestra (1.23.0)
  });
  $('#chk-limites').addEventListener('change', function (ev) {
    ajustes.limites = ev.target.checked; guardarAjustes();
    if (capaLimites) { if (ajustes.limites) capaLimites.addTo(mapa); else mapa.removeLayer(capaLimites); }
    else if (ajustes.limites) cargarLimites(); // primera vez que se muestra (1.23.0)
  });

  // Ritmo
  function pintarRitmo() { $('#ritmo-nota').textContent = RITMOS[String(ajustes.ritmo)] ? T(RITMOS[String(ajustes.ritmo)]) : ''; }
  document.querySelectorAll('input[name="ritmo"]').forEach(function (i) {
    i.checked = Math.abs(parseFloat(i.value) - ajustes.ritmo) < 1e-6;
    i.addEventListener('change', function () {
      if (!i.checked) return;
      ajustes.ritmo = parseFloat(i.value); guardarAjustes(); pintarRitmo(); pintarHoja(); pintarSelector();
    });
  });
  pintarRitmo();

  // Vista compacta de 1.2 y perfil al alcance de un toque.
  function compactarHoja(compacta) {
    salirPerfil();
    $('#hoja').classList.toggle('compacta', compacta);
    $('#h-mas').setAttribute('aria-expanded', String(!compacta));
    $('#hoja').scrollTop = 0;
    ajustarAltoHoja();
    if (estado.activo) actualizarRotulos();
    if (!compacta && estado.activo) dibujarPerfil();
  }
  $('#h-mas').addEventListener('click', function () {
    ajustes.hojaCompacta = !ajustes.hojaCompacta;
    guardarAjustes(); compactarHoja(ajustes.hojaCompacta);
  });
  compactarHoja(!!ajustes.hojaCompacta);


  // ── Importar trazados ───────────────────────────────────────────────────
  $('#b-importar').addEventListener('click', function () { cerrarPaneles(); $('#archivo').click(); });
  $('#archivo').addEventListener('change', function (ev) {
    var f = ev.target.files && ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    window.Importar.leerArchivo(f).then(function (r) {
      var guardados = leerJSON(CLAVE_IMPORTADOS) || [];
      var nuevos = [];
      r.lineas.forEach(function (l, k) {
        var def = { id: 'imp-' + Date.now().toString(36) + '-' + k, nombre: l.nombre, tipo: 'importado', oficial: false,
          coords: l.coords.map(function (c) { return c.map(function (v, j) { return j < 2 ? Math.round(v * 1e7) / 1e7 : Math.round(v * 10) / 10; }); }),
          conElevacion: l.conElevacion, usarElevacionArchivo: l.conElevacion,
          // Los rótulos se guardan en español y se traducen al mostrarlos
          props: { rotulo_inicio: 'Inicio del trazado', rotulo_fin: 'Final del trazado', archivo: f.name, importado: new Date().toISOString() } };
        nuevos.push(agregarSendero(def));
        guardados.push(def);
      });
      try { localStorage.setItem(CLAVE_IMPORTADOS, JSON.stringify(guardados)); }
      catch (e) { aviso(T('El trazado se muestra, pero no se pudo guardar en el teléfono (almacenamiento lleno).')); }
      elegir(nuevos[0].id);
      var fuera = nuevos.filter(function (s) { return !s.datos.conPerfil; }).length;
      var pImp = parqueDeTrazado(nuevos[0].def.coords);
      aviso(T(nuevos.length === 1 ? 'Cargué {n} trazado de {f}.' : 'Cargué {n} trazados de {f}.', { n: nuevos.length, f: f.name }) +
        (pImp && pImp !== parque ? ' ' + T('Queda en el {p} y se mostrará con sus senderos.', { p: T(PARQUES[pImp].nombre) }) : '') +
        (r.avisos.length ? ' ' + r.avisos.map(function (x) { return T(x); }).join(' ') : '') +
        (fuera ? ' ' + T('{n} sin perfil porque salen del modelo de elevación y no traen elevación propia.', { n: fuera }) : ''));
    }).catch(function (e) { aviso(T('No pude leer el archivo: {m}', { m: T(e.message) })); });
  });
  $('#chk-elev-archivo').addEventListener('change', function (ev) {
    var s = estado.activo; if (!s || s.oficial) return;
    s.def.usarElevacionArchivo = ev.target.checked;
    reemplazarImportado(s);
  });
  $('#h-borrar').addEventListener('click', function () {
    var s = estado.activo; if (!s || s.oficial) return;
    if (!window.confirm(T('¿Quitar «{s}» del visor? Solo se borra de este teléfono.', { s: s.nombre }))) return;
    mapa.removeLayer(s.capa); mapa.removeLayer(s.toque); mapa.removeLayer(s.rotulo);
    estado.senderos = estado.senderos.filter(function (x) { return x !== s; });
    var g = (leerJSON(CLAVE_IMPORTADOS) || []).filter(function (d) { return d.id !== s.id; });
    try { localStorage.setItem(CLAVE_IMPORTADOS, JSON.stringify(g)); } catch (e) { aviso(T('No pude guardar el cambio en el teléfono.')); }
    if (ajustes.seleccion === s.id) ajustes.seleccion = 'auto';
    guardarAjustes();
    activar(estado.senderos[0], false);
    actualizarPosicionEnSendero(true);
    cerrarPaneles(); vista = 'todos'; reencuadrar();
  });
  function reemplazarImportado(s) {
    mapa.removeLayer(s.capa); mapa.removeLayer(s.toque); mapa.removeLayer(s.rotulo);
    estado.senderos = estado.senderos.filter(function (x) { return x !== s; });
    var nuevo = agregarSendero(s.def);
    var g = (leerJSON(CLAVE_IMPORTADOS) || []).map(function (d) { return d.id === s.id ? s.def : d; });
    try { localStorage.setItem(CLAVE_IMPORTADOS, JSON.stringify(g)); } catch (e) { /* ignorar */ }
    activar(nuevo, false);
    actualizarPosicionEnSendero(false);
  }

  var temporizadorAviso = null;
  function aviso(t, duracion) {
    var el = $('#aviso'); el.textContent = t; el.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(function () { el.hidden = true; }, duracion || 7000);
  }
  $('#aviso').addEventListener('click', function () { $('#aviso').hidden = true; });

  // ── Avisos según la hora (1.20.0) ───────────────────────────────────────
  // Con el horario oficial de cada parque (PARQUES.<p>.horas) y la hora de Costa Rica (UTC−6, sin horario de verano),
  // calculada con el reloj del teléfono, sea cual sea su zona horaria. Cada aviso sale una sola vez por sesión:
  // - Fuera de un sendero (sin ubicación válida sobre él), solo donde hay último ingreso: desde 30 min antes, cuánto
  //   falta para el último ingreso; después y hasta el cierre, que ya pasó esa hora.
  // - Sobre un sendero, con el tiempo a la salida más rápida a tu ritmo: si llegarías a la salida a 30 min o menos del
  //   cierre, la hora del cierre y el tiempo a la salida; si llegarías después del cierre, que es así; y después del
  //   cierre (hasta la medianoche), que el parque ya cerró y cuánto falta a la salida.
  // No sale con la bienvenida o la pantalla de idioma abiertas: se vuelve a revisar al minuto.
  // 1.21.0: los tres avisos sobre el sendero van en una franja fija (#aviso-hora) que se actualiza mientras dure la
  // situación. «Cerrar» la oculta hasta que la situación empeore (cierre cerca → llegarías tarde → ya cerró) o
  // termine y vuelva a empezar. Sin una ubicación válida queda la última franja si ya es la media hora antes del
  // cierre o más tarde. Los avisos fuera del sendero (último ingreso) siguen como aviso breve, una vez cada uno.
  var AVISO_HORA_MARGEN = 30, avisosHora = {}, NIVEL_HORA = { cierre: 1, tarde: 2, cerrado: 3 }, franjaHora = { nivel: 0, cerrada: 0 };
  function pintarFranjaHora(k, texto) {
    var el = $('#aviso-hora');
    if (!k) { el.hidden = true; franjaHora.nivel = 0; franjaHora.cerrada = 0; return; }
    franjaHora.nivel = NIVEL_HORA[k];
    if (franjaHora.nivel <= franjaHora.cerrada) { el.hidden = true; return; }
    if ($('#ah-texto').textContent !== texto) $('#ah-texto').textContent = texto;
    el.classList.toggle('grave', k !== 'cierre');
    el.hidden = false;
  }
  $('#ah-cerrar').addEventListener('click', function () { franjaHora.cerrada = franjaHora.nivel; $('#aviso-hora').hidden = true; });
  function minutosCR(t) { return Math.floor(((t / 60000 - 360) % 1440 + 1440) % 1440); }
  function aMinutos(hhmm) { var p = hhmm.split(':'); return +p[0] * 60 + +p[1]; }
  function fmtHora(min) {
    return new Date(Date.UTC(2000, 0, 1, Math.floor(min / 60), min % 60)).toLocaleTimeString(I.locale(), { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  }
  function revisarHorario() {
    var H = PARQUES[parque] && PARQUES[parque].horas;
    if (!H || !$('#bienvenida').hidden || !$('#pantalla-idioma').hidden) return;
    var ahora = minutosCR(Date.now()), cierra = aMinutos(H.cierra), f = estado.salidaRapida;
    var una = function (k, texto) { if (avisosHora[k]) return; avisosHora[k] = true; aviso(texto, 15000); };
    if (ubicacionValida() && f && f.valor) {
      var hasta = f.valor.tiempo === null ? null : f.valor.tiempo / 60;
      var t = f.valor.tiempo === null ? N.fmtDist(f.valor.distancia) : N.fmtTiempo(f.valor.tiempo), vh = { h: fmtHora(cierra), t: t };
      if (ahora >= cierra) pintarFranjaHora('cerrado', T('El parque ya cerró ({h}). La salida está a ≈ {t}.', vh));
      else if (hasta !== null && ahora + hasta > cierra) pintarFranjaHora('tarde', T('A tu ritmo llegarías a la salida después del cierre ({h}). La salida está a ≈ {t}.', vh));
      else if (hasta !== null && ahora + hasta >= cierra - AVISO_HORA_MARGEN) pintarFranjaHora('cierre', T('A las {h} cierra el parque. A tu ritmo, la salida está a ≈ {t}.', vh));
      else pintarFranjaHora(null);
      return;
    }
    if (franjaHora.nivel && !(ahora >= cierra - AVISO_HORA_MARGEN && ahora >= 360)) pintarFranjaHora(null);
    if (!H.ultimoIngreso) return;
    var ingreso = aMinutos(H.ultimoIngreso);
    if (ahora >= ingreso - AVISO_HORA_MARGEN && ahora < ingreso)
      una('ingreso', T('El último ingreso al parque es a las {h}: faltan {t}.', { t: N.fmtTiempo((ingreso - ahora) * 60), h: fmtHora(ingreso) }));
    else if (ahora >= ingreso && ahora < cierra)
      una('ingresoPaso', T('Ya pasó la hora del último ingreso al parque ({h}).', { h: fmtHora(ingreso) }));
  }
  setInterval(revisarHorario, 60000);

  // ── Información ─────────────────────────────────────────────────────────
  function pintarInfo() {
    var m = estado.meta || {};
    $('#i-version').textContent = 'Versión ' + VERSION + (m.construido ? ' · datos generados ' + new Date(m.construido).toLocaleDateString('es-CR', { timeZone: 'America/Costa_Rica' }) : '');
    var P = PARQUES[parque];
    $('#i-trazados').textContent = P.nombre + '. ' + P.trazados;
    $('#i-inicio').textContent = P.inicio;
    if (m.limites && m.limites.fuente) $('#i-limites').textContent = m.limites.fuente;
    var tabla = '', sep = 0;
    estado.senderos.filter(function (s) { return s.oficial; }).forEach(function (s) {
      var e = s.datos.estad, ant = s.props.longitud_anterior_m, sin = s.props.longitud_sin_desvio_m;
      sep = Math.max(sep, s.props.separacion_max_vertices_m || 0);
      // Con un desvío de ida y vuelta incorporado, la longitud anterior se compara con el tramo sin él
      var cmp = sin > 0 ? sin : s.datos.longitud;
      tabla += '<li><b>' + esc(s.nombre) + '</b>: ' + N.fmtDist(s.datos.longitud) +
        (sin > 0 ? ' con la ida y vuelta del desvío (' + N.fmtDist(sin) + ' sin él' +
          (ant && Math.abs(ant - cmp) >= 1 ? '; antes ' + N.fmtDist(ant) : '') + ')' :
          (ant && Math.abs(ant - cmp) >= 1 ? ' (antes ' + N.fmtDist(ant) + ')' : '')) + ', ' + s.props.vertices +
        ' vértices (separación máxima ' + miles(s.props.separacion_max_vertices_m) + ' m)' +
        (e ? ', ' + miles(e.zInicio) + ' → ' + miles(e.zFin) + ' m, ↑' + miles(e.sube) + ' ↓' + miles(e.baja) + ' m' : '') + '.</li>';
    });
    $('#i-senderos').innerHTML = tabla;
    $('#i-sep').textContent = miles(sep);
  }

  // ── Estado de lo guardado para usar sin conexión ────────────────────────
  // La prueba de precarga contrasta esta lista y la versión con sw.js.
  var CLAVES_OFFLINE = [
    './', 'index.html', 'manifest.webmanifest', 'css/estilos.css',
    'js/nucleo.js', 'js/importar.js', 'js/idiomas.js',
    'js/i18n/en.js', 'js/i18n/fr.js', 'js/i18n/de.js', 'js/i18n/it.js', 'js/i18n/pt.js', 'js/i18n/ru.js', 'js/i18n/he.js', 'js/i18n/ar.js', 'js/i18n/fa.js', 'js/i18n/ja.js', 'js/i18n/zh.js', 'js/app.js', '../vendor/leaflet/leaflet.js',
    '../vendor/leaflet/leaflet.css',
    '../data/quetzales/senderos.geojson', '../data/quetzales/dem.json', '../data/quetzales/dem-r.bin', '../data/quetzales/relieve.json',
    '../data/quetzales/relieve.jpg', '../data/quetzales/curvas.json', '../data/quetzales/limites.geojson', '../data/quetzales/vias.geojson', '../data/quetzales/meta.json',
    '../data/tapanti/senderos.geojson', '../data/tapanti/dem.json', '../data/tapanti/dem-r.bin', '../data/tapanti/relieve.json',
    '../data/tapanti/relieve.jpg', '../data/tapanti/curvas.json', '../data/tapanti/limites.geojson', '../data/tapanti/meta.json',
    '../icons/icono-180.png', '../icons/icono-192.png', '../icons/icono-512.png', '../icons/icono-maskable-512.png'
  ];
  function pintarSinConexion(sel) {
    var el = $(sel); if (!el) return;
    if (!('caches' in window) || !('serviceWorker' in navigator)) {
      el.textContent = T('Este navegador no permite guardar el visor para usarlo sin conexión.'); el.className = 'offline mal'; return;
    }
    el.textContent = T('Revisando lo guardado…'); el.className = 'offline';
    var base = new URL('./', location.href).href;
    caches.keys().then(function (ks) {
      var app = ks.filter(function (k) { return k === 'pnlqr-app-' + VERSION; })[0];
      var tes = ks.filter(function (k) { return k.indexOf('pnlqr-teselas-') === 0; })[0];
      return Promise.all([
        // La copia vale solo con su registro de huellas, que el service worker escribe al final (1.23.0): una descarga
        // interrumpida puede tener casi todos los archivos y aun así no estar completa
        app ? caches.open(app).then(function (c) {
          return c.match('huellas-guardadas.json').then(function (reg) { return reg ? c.keys() : []; });
        }) : [],
        // Opciones no muestra cuántas piezas del mapa hay: ahí no se enumeran (1.23.0)
        tes && sel !== '#m-sin-conexion' ? caches.open(tes).then(function (c) { return c.keys(); }) : [],
        navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : null
      ]);
    }).then(function (r) {
      var guardados = new Set(r[0].map(function (request) { return request.url; }));
      var completos = CLAVES_OFFLINE.every(function (u) { return guardados.has(new URL(u, base).href); });
      var teselas = r[1].length;
      var txt = T(completos ? 'Listo sin conexión · Senderos, perfiles y relieve guardados.' :
        'Mapa sin guardar. Abrí el visor con conexión y esperá a que se complete la descarga.');
      if (sel !== '#m-sin-conexion') {
        txt += ' ' + T('Piezas de OpenStreetMap o de la imagen satelital guardadas en el teléfono: {n}.', { n: miles(teselas) });
        if (r[2] === false) txt += ' ' + T('El navegador podría borrar estos archivos si necesita espacio.');
      }
      el.textContent = txt; el.className = 'offline ' + (completos ? 'bien' : 'mal');
    }).catch(function () { el.textContent = T('No pude revisar lo guardado en este navegador.'); el.className = 'offline mal'; });
  }
  // Pedir almacenamiento persistente solo si el visor está instalado (no muestra preguntas en ese caso)
  var instalado = (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  $('#m-instalar').hidden = instalado;
  if (navigator.storage && navigator.storage.persist && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
    navigator.storage.persisted().then(function (ya) { if (!ya) navigator.storage.persist(); }).catch(function () {});
  }

  // ── Bienvenida: mensaje, horario, recomendaciones y prohibiciones oficiales del parque ──
  // Se muestra cada vez que se abre el visor (también al cambiar de parque); se vuelve a abrir desde Opciones. «Ir a los
  // senderos» pregunta antes si se conocen los deberes y responsabilidades de ingreso: «Los leí y estoy de acuerdo» va al mapa y
  // «Leerlos» al primer paso de la bienvenida. El SOS de su cabecera abre la ventana de emergencia. No se
  // muestra en simulación, con ?sinbienvenida ni al recargar para aplicar una versión nueva (una vez). Todo el texto viaja
  // con la app: funciona sin señal.
  var BV_COMPRA = 'https://serviciosenlinea.sinac.go.cr/';
  var bv = { paso: 0, pasos: [] };
  // Texto de aceptación (en español, clave de traducción); forma parte de la firma de las normas aceptadas
  var ACEPTA = 'Al continuar, confirmás que leíste la información de la visita y las normas del {p}, y que estás de acuerdo en cumplirlas.';
  function pasosBienvenida() {
    var B = PARQUES[parque].bienvenida, lista = function (a) { return '<ul>' + a.map(function (t) { return '<li>' + esc(T(t)) + '</li>'; }).join('') + '</ul>'; };
    var nombre = T(B.nombreLargo);
    var fuente = '<p class="bv-fuente">' + esc(T('Fuente: página oficial del {p} en el sitio del SINAC, consultada el 22 de diciembre de 2026.', { p: nombre })) + ' ' +
      esc(T('Si algo cambió, vale lo que diga la administración del parque.')) + ' <a href="' + esc(B.fuente) + '" target="_blank" rel="noopener">' + esc(T('Ver la página')) + '</a></p>';
    // En otro idioma, cada paso dice que es una traducción y que, si hay diferencias, vale el texto en español
    var traduccion = IDIOMA === 'es' ? '' : '<p class="bv-traduccion">' + esc(T('Traducción del texto oficial en español. Si hay diferencias, vale el texto en español.')) + '</p>';
    // Tres pasos según el momento de la visita (1.19.0): «Tu visita» (horario, entradas y recomendaciones, del SINAC),
    // «En el sendero» (advertencias del SINAC y datos del personal del parque, marcados como tales, y SOS) y «Normas del
    // parque» (lo que no se permite, del SINAC, y la aceptación). Un paso sin texto del SINAC no lleva la línea de fuente.
    var personal = (B.avisosParque || []).slice();
    if (parque === 'quetzales' && (PARQUES[parque].privados || []).length)
      personal.push('Al pasar 25 m del final de Ojo de Agua aparece el aviso «Propiedad privada»: desde ahí el camino es privado. Regresá al sendero.');
    return [
      '<h1 id="bv-titulo">' + esc(T('Bienvenido al {p}', { p: nombre })) + '</h1>' + traduccion +
        '<p>' + esc(T('Este visor muestra los senderos del parque, tu ubicación, el perfil altitudinal y la distancia y el tiempo hasta el inicio o el final de cada sendero. Una vez abierto con señal, funciona sin conexión.')) + '</p>' +
        '<h2 class="bv-sub">' + esc(T('Tu visita')) + '</h2>' +
        '<div class="bv-dato"><b>' + esc(T('Horario')) + '</b>' + esc(T(B.horario)) + '</div>' +
        '<div class="bv-dato"><b>' + esc(T('Entradas')) + '</b>' + esc(T(B.entradas)) + ' <a href="' + BV_COMPRA + '" target="_blank" rel="noopener">serviciosenlinea.sinac.go.cr</a></div>' +
        '<div class="bv-dato"><b>' + esc(T('Recomendaciones')) + '</b>' + lista(B.recomendaciones) + '</div>' + fuente,
      '<h2 id="bv-titulo">' + esc(T('En el sendero')) + '</h2>' +
        B.avisos.map(function (t) { return '<p class="bv-aviso">' + esc(T(t)) + '</p>'; }).join('') +
        (B.avisos.length ? fuente : '') +
        personal.map(function (t) {
          return '<p class="bv-aviso"><small class="bv-origen">' + esc(T('Información del personal del parque')) + '</small>' + esc(T(t)) + '</p>';
        }).join('') +
        '<p>' + esc(T('En caso de emergencia, el botón rojo SOS de arriba te ayuda a llamar al 9-1-1 y a dar tu ubicación.')) + '</p>',
      '<h2 id="bv-titulo">' + esc(T('Normas del parque')) + '</h2>' + traduccion +
        '<h3 class="bv-sub3">' + esc(T('En el parque no se permite')) + '</h3>' + lista(B.prohibiciones) +
        (B.cierre ? '<p>' + esc(T(B.cierre)) + '</p>' : '') +
        '<p class="bv-acepta">' + esc(T(ACEPTA, { p: nombre })) + '</p>' + fuente
    ];
  }
  function pintarBienvenida() {
    var n = bv.pasos.length;
    $('#bienvenida').classList.remove('pregunta');
    $('#bv-saltar').hidden = false;
    $('#bv-cuerpo').innerHTML = bv.pasos[bv.paso];
    $('#bv-cuerpo').scrollTop = 0;
    $('#bv-parque').textContent = T('Paso {n} de {t}', { n: bv.paso + 1, t: n });
    $('#bv-atras').disabled = bv.paso === 0;
    $('#bv-siguiente').textContent = T(bv.paso === n - 1 ? 'Los leí y estoy de acuerdo' : 'Siguiente');
    $('#bv-puntos').innerHTML = bv.pasos.map(function (x, k) { return '<i' + (k === bv.paso ? ' class="act"' : '') + '></i>'; }).join('');
  }
  /** Antes de ir directo a los senderos: ¿conocés los deberes y responsabilidades de ingreso? */
  function preguntarDeberes() {
    $('#bienvenida').classList.add('pregunta');
    $('#bv-saltar').hidden = true;
    $('#bv-parque').textContent = T(PARQUES[parque].nombre);
    $('#bv-cuerpo').innerHTML = '<h2 id="bv-titulo">' + esc(T('¿Conocés los deberes y responsabilidades para ingresar al parque?')) + '</h2>' +
      (IDIOMA === 'es' ? '' : '<p class="bv-traduccion">' + esc(T('Esta es una traducción. Si hay diferencias, vale el texto en español.')) + '</p>') +
      '<p>' + esc(T('Son el horario, las recomendaciones, las advertencias del sendero y las normas del {p}.', { p: T(PARQUES[parque].bienvenida.nombreLargo) })) + '</p>' +
      '<p class="bv-acepta">' + esc(T(ACEPTA, { p: T(PARQUES[parque].bienvenida.nombreLargo) })) + '</p>';
    $('#bv-cuerpo').scrollTop = 0;
    $('#bv-si').focus();
  }
  function abrirBienvenida() {
    cerrarPaneles();
    bv.pasos = pasosBienvenida(); bv.paso = 0;
    bv.foco = document.activeElement;
    $('#bienvenida').hidden = false;
    pintarBienvenida();
    $('#bv-cuerpo').focus();
  }
  function cerrarBienvenida() {
    $('#bienvenida').hidden = true;
    if (bv.foco && bv.foco.isConnected) bv.foco.focus();
    bv.foco = null;
    revisarHorario();
  }
  $('#bv-siguiente').addEventListener('click', function () {
    if (bv.paso < bv.pasos.length - 1) { bv.paso++; pintarBienvenida(); $('#bv-cuerpo').focus(); } else aceptarNormas();
  });
  $('#bv-atras').addEventListener('click', function () { if (bv.paso > 0) { bv.paso--; pintarBienvenida(); $('#bv-cuerpo').focus(); } });
  $('#bv-saltar').addEventListener('click', preguntarDeberes);
  $('#bv-si').addEventListener('click', aceptarNormas);
  // Aceptación de las normas: se guarda en este navegador, por parque, con una firma del texto oficial en español de
  // la bienvenida. Si ese texto cambia en una versión nueva, la firma cambia y se vuelve a pedir la aceptación.
  function firmaNormas(p) {
    var s = JSON.stringify(PARQUES[p].bienvenida) + ACEPTA, h = 5381;
    for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36);
  }
  function normasAceptadas() {
    var a = (leerJSON(CLAVE_AJUSTES) || {}).aceptado;
    return !!a && a[parque] === firmaNormas(parque);
  }
  function aceptarNormas() {
    // Se guarda aunque sea una simulación (que no guarda los demás ajustes), igual que el idioma
    try {
      var g = leerJSON(CLAVE_AJUSTES) || {};
      g.aceptado = Object.assign({}, g.aceptado); g.aceptado[parque] = firmaNormas(parque);
      // Idioma tomado del teléfono y todavía sin guardar (1.21.0): queda guardado al aceptar, porque ya se usó
      if (!('idioma' in g) && I.detectado && I.detectado() === IDIOMA) { g.idioma = IDIOMA; ajustes.idioma = IDIOMA; }
      ajustes.aceptado = g.aceptado;
      localStorage.setItem(CLAVE_AJUSTES, JSON.stringify(g));
    } catch (e) { /* sin almacenamiento: se volverá a pedir la próxima vez */ }
    cerrarBienvenida();
  }
  $('#bv-leer').addEventListener('click', function () { bv.paso = 0; pintarBienvenida(); $('#bv-cuerpo').focus(); });
  $('#bv-sos').addEventListener('click', function () { cerrarBienvenida(); $('#b-emergencia').click(); });
  // Escape no se salta la pregunta: la muestra
  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape' && !$('#bienvenida').hidden && !$('#bienvenida').classList.contains('pregunta')) preguntarDeberes();
  });
  $('#b-bienvenida').addEventListener('click', abrirBienvenida);

  // ── Idioma ──────────────────────────────────────────────────────────────
  // Primer botón de Opciones y botón del globo en la bienvenida. El español es el de origen y va siempre primero.
  // Al elegir otro idioma se guarda y se vuelve a abrir el visor en ese idioma (sin repetir la bienvenida si se cambió
  // desde Opciones). Todos los idiomas quedan guardados para usar sin conexión.
  $('#b-idioma-actual').textContent = I.datos().nombre;
  $('#bv-idioma-cod').textContent = IDIOMA.toUpperCase();
  // Con el idioma tomado del teléfono (todavía sin guardar), el globo de la bienvenida se destaca para que se vea
  // dónde cambiarlo (1.21.0)
  function marcarGloboIdioma() {
    $('#bv-idioma').classList.toggle('resaltado', !('idioma' in (leerJSON(CLAVE_AJUSTES) || {})) && !!(I.detectado && I.detectado()));
  }
  marcarGloboIdioma();
  function htmlIdiomas() {
    return I.LISTA.map(function (x) {
      return '<li><button data-idioma="' + x.c + '" lang="' + x.lang + '" dir="' + x.dir + '" class="' + (x.c === IDIOMA ? 'sel' : '') + '"' +
        (x.c === IDIOMA ? ' aria-current="true"' : '') + '><b>' + esc(x.nombre) + '</b>' +
        (x.c === 'es' ? '<small lang="' + I.datos().lang + '" dir="' + I.datos().dir + '">' + esc(T('Idioma original')) + '</small>' : '') + '</button></li>';
    }).join('');
  }
  function pintarIdiomas() { $('#lista-idiomas').innerHTML = htmlIdiomas(); }
  function abrirIdiomas() { pintarIdiomas(); abrirPanel('#p-idioma'); }
  $('#b-idioma').addEventListener('click', abrirIdiomas);
  $('#bv-idioma').addEventListener('click', abrirIdiomas);
  // Pantalla de idioma: lo primero al abrir el visor, antes de la bienvenida, con el último idioma elegido marcado.
  // Desde 1.21.0 sale solo si el idioma del teléfono no está entre los 12 (si está, se abre directo la bienvenida).
  // Tocar el marcado sigue a la bienvenida; tocar otro vuelve a abrir el visor en ese idioma, directo en la
  // bienvenida. El botón SOS está disponible también aquí. Mientras quede lista más abajo, un degradado al pie lo indica.
  function abrirPantallaIdioma() {
    cerrarPaneles();
    $('#pi-lista').innerHTML = htmlIdiomas();
    $('#pantalla-idioma').hidden = false;
    var sel = $('#pi-lista button.sel'); if (sel) sel.focus();
    marcarSigueIdioma();
  }
  function marcarSigueIdioma() {
    var c = $('#pantalla-idioma .bv-cuerpo');
    $('#pantalla-idioma').classList.toggle('sigue', c.scrollHeight - c.scrollTop - c.clientHeight > 8);
  }
  $('#pantalla-idioma .bv-cuerpo').addEventListener('scroll', marcarSigueIdioma, { passive: true });
  window.addEventListener('resize', function () { if (!$('#pantalla-idioma').hidden) marcarSigueIdioma(); });
  function cerrarPantallaIdioma() { $('#pantalla-idioma').hidden = true; setTimeout(revisarHorario, 0); }
  $('#pi-sos').addEventListener('click', function () { cerrarPantallaIdioma(); $('#b-emergencia').click(); });
  $('#pi-lista').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-idioma]'); if (!b) return;
    var c = b.getAttribute('data-idioma');
    if (c === IDIOMA) {
      guardarIdioma(c); cerrarPantallaIdioma();
      if (!normasAceptadas()) abrirBienvenida();
      return;
    }
    cambiarIdioma(c, true);
  });
  $('#lista-idiomas').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-idioma]'); if (!b) return;
    var c = b.getAttribute('data-idioma');
    if (c === IDIOMA) { guardarIdioma(c); marcarGloboIdioma(); cerrarPaneles(); return; }
    cambiarIdioma(c, !$('#bienvenida').hidden);
  });
  /** Guarda el idioma y vuelve a abrir el visor en él (?idioma=). Desde la bienvenida o la pantalla de idioma se abre
   *  en la bienvenida; desde Opciones, directo en el mapa. */
  /** Guarda el idioma elegido en este navegador; desde entonces la pantalla de idioma no sale al abrir.
   *  Se guarda aunque sea una simulación (que no guarda los demás ajustes). */
  function guardarIdioma(c) {
    try {
      var g = leerJSON(CLAVE_AJUSTES) || {}; g.idioma = c; ajustes.idioma = c;
      localStorage.setItem(CLAVE_AJUSTES, JSON.stringify(g));
    } catch (e) { /* sin almacenamiento: el idioma vale solo para esta vez, por la dirección */ }
  }
  function cambiarIdioma(c, desdeBienvenida) {
    guardarIdioma(c);
    try { if (!desdeBienvenida) sessionStorage.setItem('pnlqr-recarga-version', '1'); } catch (e) { /* sin almacenamiento */ }
    var q = new URLSearchParams(location.search); q.set('idioma', c);
    location.replace(location.pathname + '?' + q.toString());
  }
  // La opción «No mostrar al abrir» (hasta 1.11) ya no existe: ahora la bienvenida deja de salir al aceptar las normas
  if ('bienvenidaOculta' in ajustes) { delete ajustes.bienvenidaOculta; guardarAjustes(); }
  (function () {
    var q = new URLSearchParams(location.search), trasActualizar = null;
    try { trasActualizar = sessionStorage.getItem('pnlqr-recarga-version'); sessionStorage.removeItem('pnlqr-recarga-version'); } catch (e) { /* sin almacenamiento */ }
    // Al abrir: la pantalla de idioma solo si este navegador todavía no guardó un idioma (con ?idioma= ya está
    // elegido) y el idioma del teléfono no está entre los 12 (1.21.0: si está, se abre directo la bienvenida en ese
    // idioma, con el globo destacado para cambiarlo), y la bienvenida solo si todavía no se aceptaron las normas de
    // este parque en su texto actual. Las dos se pueden volver a abrir desde Opciones.
    if (!trasActualizar && !q.has('simular') && !q.has('sinbienvenida')) {
      var elegido = q.has('idioma') || 'idioma' in (leerJSON(CLAVE_AJUSTES) || {}) || !!(I.detectado && I.detectado());
      if (!elegido) abrirPantallaIdioma();
      else if (!normasAceptadas()) abrirBienvenida();
    }
  })();

  // ── Simulación para pruebas: ?simular=<id del sendero>[&velocidad=1.2] ──
  function iniciarSimulacionSiSePide() {
    var q = new URLSearchParams(location.search);
    var id = q.get('simular');
    if (!id) return;
    var clave = function (t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
    var s = buscar(id) || estado.senderos.filter(function (x) { return clave(x.id) === clave(id) || clave(x.nombre) === clave(id); })[0] || estado.senderos[0];
    var v = Math.max(0.1, Math.min(100, parseFloat(q.get('velocidad')) || 1.2));
    var desde = Math.max(0, Math.min(s.datos.longitud, parseFloat(q.get('desde')) || 0));
    var desvio = Math.min(10000, Math.max(-10000, parseFloat(q.get('desvio')) || 0));
    // rampa (s): el desvío crece y vuelve a cero en ciclos de 2 × rampa, para probar la salida del sendero y el regreso
    var rampa = Math.max(0, Math.min(3600, parseFloat(q.get('rampa')) || 0));
    // pasado (m): en lugar de recorrer el sendero, se queda en su final y se aleja de él en la dirección de sus últimos
    // 10 m (con rampa, en ciclos como el desvío), para probar el aviso de lo que hay más allá del final
    var pasado = Math.min(1000, Math.max(0, parseFloat(q.get('pasado')) || 0));
    estado.simulacion = { s: s, inicio: Date.now(), v: v, seleccionPrevia: ajustes.seleccion };
    ajustes.ritmo = 0; ajustes.hojaCompacta = false; compactarHoja(false);
    document.querySelector('input[name=ritmo][value="0"]').checked = true; pintarRitmo();
    ajustes.seleccion = s.id; // se sigue el sendero simulado aunque otro quede más cerca en los empalmes
    activar(s, true);
    document.body.classList.add('simulando');
    $('#simulacion').hidden = false;
    $('#simulacion').textContent = T('Simulación · Salir ×');
    $('#simulacion').href = './?parque=' + parque;
    $('#gps-boton').textContent = T('Centrar');
    $('#simulacion').title = T('Posición ficticia que recorre el sendero ida y vuelta; el GPS real no se usa.');
    function paso() {
      var t = (Date.now() - estado.simulacion.inicio) / 1000;
      var L = s.datos.longitud, ciclo = 2 * L;
      if (pasado) {
        var a = puntoEnS(s.datos, L - 10), b = puntoEnS(s.datos, L), mk0 = N.marcoLocal(b[0], b[1]);
        var ex = (b[0] - a[0]) * mk0.kx, ey = (b[1] - a[1]) * mk0.ky, en = Math.hypot(ex, ey) || 1;
        var mas = rampa ? pasado * (0.5 - 0.5 * Math.cos(Math.PI * t / rampa)) : pasado;
        nuevaPosicion({ timestamp: Date.now(), coords: { latitude: b[1] + ey / en * mas / mk0.ky, longitude: b[0] + ex / en * mas / mk0.kx,
          accuracy: 8, altitude: null, altitudeAccuracy: null, heading: null, speed: v } });
        return;
      }
      var m = (desde + t * v) % ciclo; if (m > L) m = ciclo - m;
      var f = N.indicePerfil(s.datos, m), i = Math.floor(f), k = f - i, P = s.datos.perfil;
      var lon = i >= P.lon.length - 1 ? P.lon[i] : P.lon[i] * (1 - k) + P.lon[i + 1] * k;
      var lat = i >= P.lat.length - 1 ? P.lat[i] : P.lat[i] * (1 - k) + P.lat[i + 1] * k;
      if (desvio) {
        // Desplazamiento perpendicular al trazado (a la izquierda en el sentido del perfil si desvio > 0)
        var j = Math.min(i, P.lon.length - 2), mk = N.marcoLocal(lon, lat);
        var dx = (P.lon[j + 1] - P.lon[j]) * mk.kx, dy = (P.lat[j + 1] - P.lat[j]) * mk.ky, n = Math.hypot(dx, dy) || 1;
        var cuanto = rampa ? desvio * (0.5 - 0.5 * Math.cos(Math.PI * t / rampa)) : desvio;
        lon += -dy / n * cuanto / mk.kx; lat += dx / n * cuanto / mk.ky;
      }
      nuevaPosicion({ timestamp: Date.now(), coords: { latitude: lat, longitude: lon, accuracy: 8, altitude: null,
        altitudeAccuracy: null, heading: null, speed: v } });
    }
    paso();
    setInterval(paso, 1000);
  }

  // ── Service worker y actualizaciones ────────────────────────────────────
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      function ofrecer(w) {
        var b = $('#actualizar'); b.hidden = false;
        b.onclick = function () { w.postMessage('activar'); };
      }
      function observar(w) {
        if (!w) return;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) ofrecer(w);
          if (w.state === 'installed' && !navigator.serviceWorker.controller && !estado.simulacion) {
            aviso(T('Mapa guardado · Listo sin conexión'), 3000);
            // También en la pantalla de idioma o la bienvenida, si mostraban el avance (1.23.0)
            ['#pi-descarga', '#bv-descarga'].forEach(function (s) { if (!$(s).hidden) $(s).textContent = T('Mapa guardado · Listo sin conexión'); });
          }
          if (w.state === 'redundant' && !navigator.serviceWorker.controller && !estado.simulacion) {
            // La primera instalación falló (sin señal, sin espacio): ya no se muestra el avance como si siguiera (1.23.0)
            var sinGuardar = T('Mapa sin guardar. Abrí el visor con conexión y esperá a que se complete la descarga.');
            clearTimeout(finAvance);
            ['#pi-descarga', '#bv-descarga'].forEach(function (s) { if (!$(s).hidden) $(s).textContent = sinGuardar; });
            if (avanceEnAviso && !$('#aviso').hidden) aviso(sinGuardar, 7000);
          }
          if (w.state === 'installed' || w.state === 'redundant') {
            ['#m-sin-conexion', '#i-sin-conexion', '#c-sin-conexion'].forEach(function (sel) {
              if (!$(sel).closest('.panel').hidden) pintarSinConexion(sel);
            });
          }
        });
      }
      if (reg.waiting && navigator.serviceWorker.controller) ofrecer(reg.waiting);
      observar(reg.installing);
      reg.addEventListener('updatefound', function () { observar(reg.installing); });
    }).catch(function (e) { console.warn('Service worker no registrado', e); });
    // Avance de la primera instalación (1.21.0): «Guardando… 18 de 47» en la pantalla de idioma y en la bienvenida, o en
    // un aviso si ya se ve el mapa. Las actualizaciones bajan solo lo que cambió y no lo muestran.
    var finAvance = null, avanceEnAviso = false;
    navigator.serviceWorker.addEventListener('message', function (ev) {
      var a = ev.data && ev.data.avance;
      if (!a || a.version !== VERSION || navigator.serviceWorker.controller) return;
      // «Listo» solo cuando el service worker confirma que escribió y releyó el registro de la copia (1.23.0); antes
      // bastaba con que estuvieran los archivos, y si el registro no llegaba a escribirse el aviso era falso
      var listo = a.completo === true;
      var txt = listo ? T('Mapa guardado · Listo sin conexión') :
        T('Guardando el visor para usarlo sin conexión: {n} de {t} archivos.', { n: a.hechos, t: a.total });
      ['#pi-descarga', '#bv-descarga'].forEach(function (s) { $(s).textContent = txt; $(s).hidden = false; });
      if ($('#pantalla-idioma').hidden && $('#bienvenida').hidden && !estado.simulacion && !listo) { aviso(txt, 20000); avanceEnAviso = true; }
      clearTimeout(finAvance);
      if (listo) finAvance = setTimeout(function () { ['#pi-descarga', '#bv-descarga'].forEach(function (s) { $(s).hidden = true; }); }, 6000);
    });
    // Solo se recarga al pasar de una versión a otra; la primera instalación (clients.claim) no recarga
    var habiaControlador = !!navigator.serviceWorker.controller, recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!habiaControlador) { habiaControlador = true; return; }
      if (recargando) return; recargando = true;
      // Al aplicar una versión nueva (quizá a media caminata) no se repite la bienvenida
      try { sessionStorage.setItem('pnlqr-recarga-version', '1'); } catch (e) { /* sin almacenamiento */ }
      location.reload();
    });
  }
  window.addEventListener('online', function () { $('#sin-red').hidden = true; });
  window.addEventListener('offline', function () { $('#sin-red').hidden = false; });
  $('#sin-red').hidden = navigator.onLine;

  // Exponer para depuración
  window.VisorPNLQ = { estado: estado, mapa: mapa, ajustes: ajustes, parque: parque, PARQUES: PARQUES, revisarHorario: revisarHorario,
    // Para pruebas (1.23.0): arma el perfil entero, sin reutilizar la parte fija
    perfilCompleto: function () { if (estado.activo) dibujarPerfil(true); } };
});
