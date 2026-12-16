/* Visor de senderos del PN Los Quetzales — interfaz. Depende de Leaflet, Nucleo e Importar. */
(function () {
  'use strict';
  var N = window.Nucleo;
  var VERSION = '1.2.0';
  var CLAVE_AJUSTES = 'pnlq-visor-ajustes';
  var CLAVE_IMPORTADOS = 'pnlq-visor-importados';
  var SOBRE_SENDERO_MIN = 25; // m: tolerancia mínima para considerar que se está sobre el sendero
  var LEJOS_DEL_SENDERO = 1500; // m: más allá no se calcula hacia los extremos en modo automático
  var PRECISION_BAJA = 30; // m: por encima se avisa que la ubicación es poco precisa
  var ANCHO_LATERAL = 760; // px: desde este ancho la hoja va a un costado (igual que en estilos.css)

  var $ = function (s) { return document.querySelector(s); };
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function miles(n) { return Math.round(n).toLocaleString('es-CR'); }

  // ── Estado ──────────────────────────────────────────────────────────────
  var ajustes = Object.assign({ base: 'relieve', curvas: true, limites: true, ritmo: 1, seleccion: 'auto', hojaCompacta: true },
    leerJSON(CLAVE_AJUSTES) || {});
  // Ritmos vigentes desde 1.2.0: rápida (× 1,2), normal (Tobler) y lenta (× 0,6). Los factores de versiones anteriores pasan a normal.
  var RITMOS = { '1.2': 'Rápida: 6 km/h en llano', '1': 'Normal: 5 km/h en llano (Tobler)', '0.6': 'Lenta: 3 km/h en llano' };
  if (!RITMOS[String(ajustes.ritmo)]) ajustes.ritmo = 1;
  delete ajustes.hojaPlegada; // ajuste de 1.1.x, reemplazado por hojaCompacta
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
    descartadas: 0
  };

  function leerJSON(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function guardarAjustes() {
    // En simulación la selección del sendero simulado no se guarda: se conserva la que había
    var copia = Object.assign({}, ajustes);
    if (estado.simulacion && ajustes.seleccion === estado.simulacion.s.id) copia.seleccion = estado.simulacion.seleccionPrevia;
    try { localStorage.setItem(CLAVE_AJUSTES, JSON.stringify(copia)); } catch (e) { /* sin almacenamiento */ }
  }

  // ── Mapa ────────────────────────────────────────────────────────────────
  var mapa = L.map('mapa', { zoomControl: false, attributionControl: true, minZoom: 11, maxZoom: 19, preferCanvas: false,
    tap: false, zoomSnap: 0.5 });
  // Vista provisional sobre el parque mientras cargan los datos (el mapa necesita una vista para dibujar capas)
  mapa.setView([9.56, -83.81], 13);
  mapa.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener">Leaflet</a>');
  L.control.scale({ imperial: false, position: 'bottomleft' }).addTo(mapa);
  var lienzo = L.canvas({ padding: 0.3 });

  mapa.createPane('relieve'); mapa.getPane('relieve').style.zIndex = 150;
  mapa.createPane('curvas'); mapa.getPane('curvas').style.zIndex = 380;
  mapa.createPane('senderos'); mapa.getPane('senderos').style.zIndex = 420;
  mapa.createPane('posicion'); mapa.getPane('posicion').style.zIndex = 640;

  var bases = {
    relieve: null, // se crea al cargar relieve.json
    osm: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, crossOrigin: 'anonymous',
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">colaboradores de OpenStreetMap</a>'
    }),
    esri: L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19, maxNativeZoom: 18, crossOrigin: 'anonymous',
      attribution: 'Imagen © Esri, Maxar, Earthstar Geographics y la comunidad de usuarios SIG'
    })
  };
  var capaCurvas = null, capaLimites = null, capaExtremos = L.layerGroup().addTo(mapa);
  var marcadorCursor = L.circleMarker([0, 0], { pane: 'posicion', radius: 7, color: '#fff', weight: 2, fillColor: '#7a3cff', fillOpacity: 1, interactive: false });

  // ── Área visible del mapa (descontando la hoja, la barra y la botonera) ──
  function esAncho() { return window.innerWidth >= ANCHO_LATERAL; }
  function margenes() {
    var hoja = $('#hoja'), barra = document.querySelector('.barra');
    var arriba = barra ? barra.getBoundingClientRect().bottom + 8 : 60;
    if (esAncho()) return { izq: hoja.getBoundingClientRect().right + 10, arr: 20, der: 66, aba: 30 };
    return { izq: 12, arr: arriba, der: 66, aba: hoja.offsetHeight + 12 };
  }
  /** fitBounds dejando el sendero en la parte del mapa que no tapa la hoja */
  function encuadrar(limites, maxZoom) {
    var m = margenes();
    mapa.fitBounds(limites, { paddingTopLeft: [m.izq, m.arr], paddingBottomRight: [m.der, m.aba], maxZoom: maxZoom || 17 });
  }
  /** Centra un punto en el área visible (sobre la hoja), no en el centro de la pantalla */
  function centrarEn(ll, zoom, animar) {
    zoom = zoom === undefined ? mapa.getZoom() : zoom;
    var m = margenes(), t = mapa.getSize();
    var dx = (m.izq + (t.x - m.der)) / 2 - t.x / 2, dy = (m.arr + (t.y - m.aba)) / 2 - t.y / 2;
    var centro = mapa.unproject(mapa.project(L.latLng(ll), zoom).subtract([dx, dy]), zoom);
    mapa.setView(centro, zoom, { animate: !!animar });
  }
  function ajustarAltoHoja() {
    var alto = esAncho() ? 0 : $('#hoja').offsetHeight;
    document.documentElement.style.setProperty('--hoja-alto', alto + 'px');
  }
  if (window.ResizeObserver) new ResizeObserver(ajustarAltoHoja).observe($('#hoja'));
  window.addEventListener('resize', ajustarAltoHoja);
  ajustarAltoHoja();

  // ── Carga de datos ──────────────────────────────────────────────────────
  function obtener(url, tipo) {
    return fetch(url).then(function (r) {
      if (!r.ok) throw new Error('No se pudo cargar ' + url + ' (' + r.status + ')');
      return tipo === 'bin' ? r.arrayBuffer() : r.json();
    });
  }

  Promise.all([
    obtener('data/senderos.geojson'), obtener('data/dem.json'), obtener('data/dem.bin', 'bin'),
    obtener('data/relieve.json'), obtener('data/meta.json')
  ]).then(function (r) {
    estado.dem = N.crearDEM(new Uint16Array(r[2]), r[1]);
    estado.meta = r[4];
    var rel = r[3];
    bases.relieve = L.imageOverlay('data/relieve.jpg', [[rel.sur, rel.oeste], [rel.norte, rel.este]],
      { pane: 'relieve', attribution: 'Relieve: Copernicus GLO-30 (© DLR, © Airbus, ESA)', interactive: false });
    ponerBase(ajustes.base);
    r[0].features.forEach(function (f) {
      agregarSendero({ id: f.properties.id, nombre: f.properties.nombre, tipo: f.properties.tipo, oficial: true,
        props: f.properties, coords: f.geometry.coordinates });
    });
    (leerJSON(CLAVE_IMPORTADOS) || []).forEach(function (imp) {
      try { agregarSendero(imp); } catch (e) { console.warn('Trazado importado inválido', e); }
    });
    var grupo = L.featureGroup(estado.senderos.filter(function (s) { return s.oficial; }).map(function (s) { return s.capa; }));
    if (ajustes.seleccion !== 'auto' && buscar(ajustes.seleccion)) activar(buscar(ajustes.seleccion), false);
    else activar(estado.senderos[0], false);
    // Se encuadra después de llenar la hoja, para conocer su alto real
    encuadrar(grupo.getBounds(), 16);
    cargarCapasSecundarias();
    iniciarSimulacionSiSePide();
    reanudarGPSsiHayPermiso();
    actualizarRotulos();
    $('#cargando').hidden = true;
  }).catch(function (e) {
    console.error(e);
    $('#cargando').textContent = 'No se pudieron cargar los datos del visor: ' + e.message +
      '. Si es la primera vez que la abrís, necesitás conexión una vez.';
  });

  function cargarCapasSecundarias() {
    obtener('data/limites.geojson').then(function (g) {
      capaLimites = L.geoJSON(g, {
        renderer: lienzo, interactive: false,
        style: function (f) {
          return f.properties.es_pnlq ? { color: '#0b5d1e', weight: 3, opacity: 0.9, fill: false, dashArray: null }
            : { color: '#5a6b2c', weight: 1.5, opacity: 0.7, fill: false, dashArray: '6 5' };
        }
      });
      if (ajustes.limites) capaLimites.addTo(mapa);
    }).catch(function (e) { console.warn(e); });
    obtener('data/curvas.geojson').then(function (g) {
      capaCurvas = L.geoJSON(g, {
        pane: 'curvas', renderer: L.canvas({ pane: 'curvas', padding: 0.3 }), interactive: false,
        style: function (f) {
          return f.properties.maestra ? { color: '#6b4a2b', weight: 1.3, opacity: 0.75 } : { color: '#8a6a4a', weight: 0.6, opacity: 0.55 };
        }
      });
      if (ajustes.curvas) capaCurvas.addTo(mapa);
    }).catch(function (e) { console.warn(e); });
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
    var datos = N.prepararSendero(def.coords, estado.dem, { elevacionesPropias: usarZ });
    var s = { id: def.id, nombre: def.nombre, tipo: def.tipo || 'sendero', oficial: !!def.oficial, props: def.props || {},
      def: def, datos: datos, usaElevArchivo: usarZ };
    var lls = datos.coords.map(function (c) { return [c[1], c[0]]; });
    s.capa = L.polyline(lls, Object.assign(estiloSendero(s, false), { interactive: false }));
    // Franja invisible y ancha para poder tocar el sendero con el dedo
    s.toque = L.polyline(lls, { pane: 'senderos', color: '#000', opacity: 0, weight: 22, interactive: true });
    s.toque.on('click', function (ev) { L.DomEvent.stopPropagation(ev); elegir(s.id); });
    s.capa.addTo(mapa); s.toque.addTo(mapa);
    var medio = puntoMedio(datos.coords);
    s.rotulo = L.marker([medio[1], medio[0]], { interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'rotulo-sendero ' + (s.oficial ? (s.tipo === 'ramal' ? 'ramal' : 'oficial') : 'importado'),
        html: '<span>' + esc(nombreCorto(s)) + '</span>', iconSize: null }) });
    s.zoomRotulo = datos.longitud < 300 ? 17 : 14;
    estado.senderos.push(s);
    return s;
  }

  function estiloSendero(s, activo) {
    var color = s.oficial ? (s.tipo === 'ramal' ? '#d9730d' : '#c2185b') : '#1565c0';
    return { pane: 'senderos', color: color, weight: activo ? 6 : 3, opacity: activo ? 1 : 0.6,
      dashArray: s.oficial ? null : '8 6', lineCap: 'round', lineJoin: 'round' };
  }
  // Borde blanco bajo el sendero activo: se distingue de los demás y se lee sobre la imagen satelital
  var bordeActivo = L.polyline([], { pane: 'senderos', color: '#fff', weight: 10, opacity: 0.95, interactive: false,
    lineCap: 'round', lineJoin: 'round' });

  /** Punto a mitad de la longitud del trazado */
  function puntoMedio(c) {
    var total = 0, i, tramos = [];
    for (i = 1; i < c.length; i++) { tramos.push(N.distancia(c[i - 1], c[i])); total += tramos[i - 1]; }
    var falta = total / 2;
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
    // «Barajas · desvío al mirador» → «Desvío al mirador»: el sendero principal ya lleva su rótulo
    var partes = String(s.nombre).split(' · ');
    var t = partes.length > 1 ? partes[partes.length - 1] : s.nombre;
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  /** Rótulos con el nombre de cada sendero: solo con suficiente acercamiento para no tapar el mapa */
  function actualizarRotulos() {
    var z = mapa.getZoom();
    estado.senderos.forEach(function (s) {
      var ver = z >= s.zoomRotulo;
      if (ver && !mapa.hasLayer(s.rotulo)) s.rotulo.addTo(mapa);
      if (!ver && mapa.hasLayer(s.rotulo)) mapa.removeLayer(s.rotulo);
      var el = s.rotulo.getElement(); if (el) el.classList.toggle('activo', s === estado.activo);
    });
  }
  mapa.on('zoomend', actualizarRotulos);

  function elegir(id) {
    ajustes.seleccion = id; guardarAjustes();
    var s = id === 'auto' ? null : buscar(id);
    if (s) activar(s, true);
    else { actualizarPosicionEnSendero(true); if (!estado.posicion) activar(estado.activo || estado.senderos[0], false); }
    cerrarPaneles();
    pintarSelector();
  }

  function activar(s, conEncuadre) {
    if (!s) return;
    estado.senderos.forEach(function (x) { x.capa.setStyle(estiloSendero(x, x === s)); });
    bordeActivo.setLatLngs(s.capa.getLatLngs());
    if (!mapa.hasLayer(bordeActivo)) bordeActivo.addTo(mapa);
    bordeActivo.bringToFront();
    s.capa.bringToFront();
    if (estado.activo !== s) estado.historial = [];
    estado.activo = s;
    capaExtremos.clearLayers();
    var c = s.datos.coords;
    var ini = c[0], fin = c[c.length - 1];
    L.marker([ini[1], ini[0]], { pane: 'posicion', icon: iconoExtremo('I', '#2e7d32'), title: rotuloInicio(s), keyboard: false })
      .addTo(capaExtremos);
    L.marker([fin[1], fin[0]], { pane: 'posicion', icon: iconoExtremo('F', '#b71c1c'), title: rotuloFin(s), keyboard: false })
      .addTo(capaExtremos);
    if (conEncuadre) encuadrarActivo();
    estado.proy = estado.posicion ? N.proyectar(s.datos, estado.posicion.lon, estado.posicion.lat) : null;
    pintarHoja();
    pintarSelector();
    actualizarRotulos();
  }
  function encuadrarActivo() { if (estado.activo) encuadrar(estado.activo.capa.getBounds(), 17); }

  function iconoExtremo(letra, color) {
    return L.divIcon({ className: 'extremo', html: '<span style="background:' + color + '">' + letra + '</span>', iconSize: [26, 26], iconAnchor: [13, 13] });
  }
  function rotuloInicio(s) { return s.props.rotulo_inicio || 'Inicio'; }
  function rotuloFin(s) { return s.props.rotulo_fin || 'Final'; }
  // Todos los rótulos empiezan con un sustantivo masculino (inicio, final, empalme, mirador)
  function hacia(r) { return 'Al ' + r.charAt(0).toLowerCase() + r.slice(1); }

  // ── Posición (GPS) ──────────────────────────────────────────────────────
  var capaPos = L.layerGroup().addTo(mapa);
  var circuloPrec = L.circle([0, 0], { pane: 'posicion', radius: 1, color: '#1a73e8', weight: 1, fillColor: '#1a73e8', fillOpacity: 0.12, interactive: false });
  // zIndexOffset: el punto azul queda siempre sobre las marcas I y F (Leaflet ordena los marcadores por latitud)
  var puntoPos = L.marker([0, 0], { pane: 'posicion', interactive: false, keyboard: false, zIndexOffset: 1000,
    icon: L.divIcon({ className: 'yo', html: '<span class="yo-rumbo"></span><span class="yo-punto"></span>', iconSize: [44, 44], iconAnchor: [22, 22] }) });

  function iniciarGPS() {
    if (estado.simulacion) return;
    if (!('geolocation' in navigator)) { avisoGPS('Este navegador no permite obtener la ubicación.', 'error'); return; }
    if (!window.isSecureContext) { avisoGPS('La ubicación solo funciona en una página segura (https).', 'error'); return; }
    if (estado.vigilancia !== null) return;
    avisoGPS('Buscando señal GPS…', 'espera');
    estado.vigilancia = navigator.geolocation.watchPosition(nuevaPosicion, errorGPS,
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }

  function reanudarGPSsiHayPermiso() {
    if (estado.simulacion || !navigator.permissions || !navigator.permissions.query) return;
    navigator.permissions.query({ name: 'geolocation' }).then(function (p) {
      if (p.state === 'granted') iniciarGPS();
    }).catch(function () { /* sin API de permisos */ });
  }

  function errorGPS(e) {
    var m = { 1: 'Permiso de ubicación denegado. Activalo en los ajustes del navegador para este sitio.',
      2: 'No hay ubicación disponible. Revisá que el GPS del teléfono esté encendido.',
      3: 'El GPS tarda en responder. Seguiré intentando; bajo dosel puede tardar varios minutos.' }[e.code] || e.message;
    avisoGPS(m, e.code === 3 ? 'espera' : 'error');
    if (e.code === 1 && estado.vigilancia !== null) { navigator.geolocation.clearWatch(estado.vigilancia); estado.vigilancia = null; }
  }

  function nuevaPosicion(p) {
    var c = p.coords;
    var f = estado.filtro.actualizar(c.longitude, c.latitude, c.accuracy, p.timestamp || Date.now(), c.speed);
    if (f.descartada) {
      // Lectura mucho peor que la estimación reciente (típico de la ubicación por red): no mueve el punto
      estado.descartadas++;
      avisoGPS('Ignoré una lectura imprecisa (±' + miles(c.accuracy) + ' m); se mantiene la última buena.', 'espera');
      return;
    }
    estado.posicion = { lon: f.lon, lat: f.lat, precision: c.accuracy, sigma: f.sigma, altitud: c.altitude,
      precAlt: c.altitudeAccuracy, rumbo: c.heading, velocidad: c.speed, hora: p.timestamp,
      crudo: [c.longitude, c.latitude] };
    if ((c.accuracy || 0) > PRECISION_BAJA) {
      avisoGPS('Precisión baja (±' + miles(c.accuracy) + ' m). Bajo dosel mejora si esperás quieto unos segundos o en un claro.', 'espera');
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
    if (estado.siguiendo) centrarEn(ll, undefined, true);
    actualizarPosicionEnSendero(false);
  }

  /** Elige el sendero en modo automático y recalcula la proyección. */
  function actualizarPosicionEnSendero(forzar) {
    var pos = estado.posicion;
    if (!pos) { pintarHoja(); return; }
    if (ajustes.seleccion === 'auto') {
      var mejor = null, actual = null;
      estado.senderos.forEach(function (s) {
        var pr = N.proyectar(s.datos, pos.lon, pos.lat);
        if (!mejor || pr.dist < mejor.pr.dist) mejor = { s: s, pr: pr };
        if (s === estado.activo) actual = { s: s, pr: pr };
      });
      // Histéresis de 10 m para no saltar entre senderos que corren juntos
      var elegido = (!forzar && actual && mejor.s !== actual.s && actual.pr.dist - mejor.pr.dist < 10) ? actual : mejor;
      if (elegido.s !== estado.activo) activar(elegido.s, false);
      estado.proy = elegido.pr;
    } else if (estado.activo) {
      estado.proy = N.proyectar(estado.activo.datos, pos.lon, pos.lat);
    }
    // Historial del avance (solo cerca del sendero) para deducir hacia qué extremo se camina
    var tol = Math.max(SOBRE_SENDERO_MIN, pos.precision || 0) * 2;
    if (estado.proy && estado.proy.dist <= tol) {
      var ahora = pos.hora || Date.now();
      estado.historial.push({ t: ahora, s: estado.proy.s });
      while (estado.historial.length && estado.historial[0].t < ahora - 60000) estado.historial.shift();
    } else estado.historial = [];
    pintarHoja();
  }

  function avisoGPS(texto, tipo) {
    var el = $('#gps-estado');
    el.textContent = texto || ''; el.className = 'gps-estado ' + (tipo || '');
    el.hidden = !texto;
  }

  /** 'inicio', 'fin' o null: hacia dónde avanzó en los últimos 30 s (al menos 15 m, o 8 m en ramales cortos) */
  function sentidoActual() {
    var s = estado.activo; if (!s || !estado.historial.length) return null;
    var ultimo = estado.historial[estado.historial.length - 1];
    return N.sentidoMarcha(estado.historial, ultimo.t, 30, s.datos.longitud < 300 ? 8 : 15);
  }

  // ── Hoja inferior ───────────────────────────────────────────────────────
  function pintarHoja() {
    var s = estado.activo;
    if (!s) return;
    var d = s.datos, e = d.estad;
    $('#h-nombre').textContent = s.nombre;
    $('#h-tipo').textContent = s.oficial ? (s.tipo === 'ramal' ? 'Ramal' : 'Sendero') : 'Trazado importado';
    var linea = N.fmtDist(d.longitud);
    if (e) linea += ' · de I a F sube ' + miles(e.sube) + ' m, baja ' + miles(e.baja) + ' m · ' + miles(e.zMin) + '–' + miles(e.zMax) + ' m' + (s.usaElevArchivo ? ' (archivo)' : ' (modelo)');
    else linea += ' · sin perfil de elevación (fuera del modelo)';
    $('#h-resumen').textContent = linea;
    $('#h-etq-inicio').textContent = hacia(rotuloInicio(s));
    $('#h-etq-fin').textContent = hacia(rotuloFin(s));

    var pos = estado.posicion, pr = estado.proy;
    var lugar = $('#h-lugar');
    var valores, sentido = null;
    if (pos && pr) {
      var tol = Math.max(SOBRE_SENDERO_MIN, pos.precision || 0);
      var sobre = pr.dist <= tol;
      var lejosAuto = ajustes.seleccion === 'auto' && pr.dist > LEJOS_DEL_SENDERO;
      if (lejosAuto) {
        lugar.innerHTML = 'Estás a ' + esc(N.fmtDist(pr.dist)) + ' del sendero más cercano. Elegí un sendero para ver distancias y tiempos.';
        lugar.className = 'lugar lejos';
        valores = null;
      } else {
        lugar.innerHTML = (sobre ? '<b>Sobre el sendero</b>' : '<b>A ' + esc(N.fmtDist(pr.dist)) + ' del sendero</b> (se mide desde el punto más cercano)') +
          ' · GPS ±' + miles(pos.precision || 0) + ' m';
        sentido = sentidoActual();
        lugar.className = 'lugar ' + (sobre ? 'sobre' : 'fuera');
        valores = N.haciaExtremos(d, pr.s, ajustes.ritmo);
      }
    } else {
      lugar.innerHTML = estado.vigilancia === null && !estado.simulacion
        ? 'Tocá <b>Mi ubicación</b> para medir desde donde estás. Abajo: recorrido completo.'
        : 'Esperando la ubicación… Abajo: el recorrido completo.';
      lugar.className = 'lugar';
      valores = null;
    }
    if (!valores) {
      // Sin posición: recorrido completo en cada sentido
      valores = { inicio: { distancia: d.longitud, tiempo: e ? e.tiempoVuelta / ajustes.ritmo : null, sube: e ? e.baja : null, baja: e ? e.sube : null },
        fin: { distancia: d.longitud, tiempo: e ? e.tiempoIda / ajustes.ritmo : null, sube: e ? e.sube : null, baja: e ? e.baja : null },
        completo: true };
    }
    pintarTarjeta('#h-inicio', valores.inicio, valores.completo ? 'Recorrido completo desde el final' : null);
    pintarTarjeta('#h-fin', valores.fin, valores.completo ? 'Recorrido completo desde el inicio' : null);
    var destino = valores.completo ? null : sentido;
    ['inicio', 'fin'].forEach(function (k) {
      var t = $('#h-' + k);
      t.classList.toggle('destino', destino === k);
      if (destino === k) t.querySelector('.t-nota').textContent = 'Vas hacia acá';
    });

    var extra = [];
    if (pos) {
      var zDem = estado.dem.elevacion(pos.lon, pos.lat);
      if (zDem !== null) extra.push('Elevación del modelo aquí: ' + miles(zDem) + ' m');
      if (pos.altitud !== null && isFinite(pos.altitud)) extra.push('GPS: ' + miles(pos.altitud) + ' m' + (pos.precAlt ? ' ±' + miles(pos.precAlt) : ''));
      var en = N.CRTM05.adelante(pos.lon, pos.lat);
      extra.push('CRTM05: ' + miles(en[0]) + ' E, ' + miles(en[1]) + ' N');
    }
    if (!s.oficial) extra.push(s.usaElevArchivo ? 'Elevación: del archivo' : 'Elevación: modelo Copernicus');
    $('#h-extra').textContent = extra.join(' · ');
    $('#h-elev-archivo').hidden = s.oficial || !s.def.conElevacion;
    $('#chk-elev-archivo').checked = !!s.usaElevArchivo;
    $('#h-borrar').hidden = s.oficial;
    dibujarPerfil();
  }

  function pintarTarjeta(sel, v, nota) {
    var el = $(sel);
    el.querySelector('.t-dist').textContent = N.fmtDist(v.distancia);
    // Con caminata rápida o lenta se nombra junto al tiempo, porque en la hoja compacta el selector no se ve
    var nombreRitmo = ajustes.ritmo === 1.2 ? ' (rápida)' : ajustes.ritmo === 0.6 ? ' (lenta)' : '';
    el.querySelector('.t-tiempo').textContent = v.tiempo === null ? 'tiempo: sin perfil' : '≈ ' + N.fmtTiempo(v.tiempo) + nombreRitmo;
    el.querySelector('.t-desn').textContent = v.sube === null ? '' : 'sube ' + miles(v.sube) + ' m · baja ' + miles(v.baja) + ' m';
    el.querySelector('.t-nota').textContent = nota || '';
  }

  // ── Perfil altitudinal (SVG) ────────────────────────────────────────────
  var perfilSVG = $('#perfil');
  function dibujarPerfil() {
    var s = estado.activo, d = s.datos;
    var ancho = perfilSVG.clientWidth || 320, alto = perfilSVG.clientHeight || 120;
    perfilSVG.setAttribute('viewBox', '0 0 ' + ancho + ' ' + alto);
    if (!d.conPerfil) {
      perfilSVG.innerHTML = '<text x="' + ancho / 2 + '" y="' + alto / 2 + '" text-anchor="middle" class="p-vacio">Sin perfil: el trazado sale del modelo de elevación</text>';
      return;
    }
    var izq = 40, der = 8, arr = 10, aba = 22;
    var pd = d.perfil.d, zs = d.perfil.zs, L = d.longitud;
    var zmin = d.estad.zMin, zmax = d.estad.zMax;
    var rango = Math.max(zmax - zmin, 20), medio = (zmax + zmin) / 2;
    var z0 = medio - rango * 0.6, z1 = medio + rango * 0.6;
    var X = function (m) { return izq + (ancho - izq - der) * (L > 0 ? m / L : 0); };
    var Y = function (z) { return arr + (alto - arr - aba) * (1 - (z - z0) / (z1 - z0)); };
    var camino = '';
    for (var i = 0; i < pd.length; i++) camino += (i ? 'L' : 'M') + X(pd[i]).toFixed(1) + ',' + Y(zs[i]).toFixed(1);
    var area = camino + 'L' + X(L).toFixed(1) + ',' + (alto - aba) + 'L' + X(0).toFixed(1) + ',' + (alto - aba) + 'Z';
    var h = '';
    // Líneas guía de elevación
    var paso = escalaBonita(z1 - z0, 4);
    for (var zt = Math.ceil(z0 / paso) * paso; zt <= z1; zt += paso) {
      h += '<line class="p-guia" x1="' + izq + '" x2="' + (ancho - der) + '" y1="' + Y(zt).toFixed(1) + '" y2="' + Y(zt).toFixed(1) + '"/>' +
        '<text class="p-eje" x="' + (izq - 4) + '" y="' + (Y(zt) + 3.5).toFixed(1) + '" text-anchor="end">' + miles(zt) + '</text>';
    }
    var pasoX = escalaBonita(L, 4);
    for (var xt = 0; xt <= L + 1e-6; xt += pasoX) {
      h += '<text class="p-eje" x="' + X(xt).toFixed(1) + '" y="' + (alto - 6) + '" text-anchor="middle">' + (xt >= 1000 ? (xt / 1000).toLocaleString('es-CR') + ' km' : miles(xt)) + '</text>';
    }
    h += '<path class="p-area" d="' + area + '"/><path class="p-linea" d="' + camino + '"/>';
    h += '<text class="p-ext ini" x="' + (izq + 2) + '" y="' + (arr + 9) + '">I</text>';
    h += '<text class="p-ext fin" x="' + (ancho - der - 2) + '" y="' + (arr + 9) + '" text-anchor="end">F</text>';
    var pr = estado.proy;
    if (estado.posicion && pr && !(ajustes.seleccion === 'auto' && pr.dist > LEJOS_DEL_SENDERO)) {
      var zp = N.elevacionEn(d, pr.s);
      h += '<line class="p-yo-l" x1="' + X(pr.s).toFixed(1) + '" x2="' + X(pr.s).toFixed(1) + '" y1="' + arr + '" y2="' + (alto - aba) + '"/>' +
        '<circle class="p-yo" cx="' + X(pr.s).toFixed(1) + '" cy="' + Y(zp).toFixed(1) + '" r="5"/>';
    }
    h += '<g id="p-cursor" style="display:none"><line class="p-cur-l" y1="' + arr + '" y2="' + (alto - aba) + '"/><circle class="p-cur" r="4"/>' +
      '<rect class="p-cur-fondo" rx="4" height="18"/><text class="p-cur-t" y="0"></text></g>';
    h += '<rect class="p-toque" x="' + izq + '" y="0" width="' + (ancho - izq - der) + '" height="' + alto + '"/>';
    perfilSVG.innerHTML = h;
    perfilSVG._escala = { X: X, Y: Y, izq: izq, der: der, ancho: ancho, L: L, arr: arr };
  }

  function escalaBonita(rango, n) {
    var bruto = rango / n, pot = Math.pow(10, Math.floor(Math.log10(bruto))), r = bruto / pot;
    return (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * pot;
  }

  function cursorPerfil(ev) {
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
    t.textContent = N.fmtDist(m) + ' · ' + miles(z) + ' m';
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
    var g = perfilSVG.querySelector('#p-cursor'); if (g) g.style.display = 'none';
    if (mapa.hasLayer(marcadorCursor)) mapa.removeLayer(marcadorCursor);
  }
  perfilSVG.addEventListener('pointerdown', function (ev) { perfilSVG.setPointerCapture(ev.pointerId); cursorPerfil(ev); });
  perfilSVG.addEventListener('pointermove', function (ev) { if (ev.pointerType === 'mouse' || ev.buttons) cursorPerfil(ev); });
  perfilSVG.addEventListener('pointerup', function (ev) { if (ev.pointerType !== 'mouse') setTimeout(salirPerfil, 1500); });
  perfilSVG.addEventListener('pointerleave', function (ev) { if (ev.pointerType === 'mouse') salirPerfil(); });
  window.addEventListener('resize', function () { if (estado.activo) dibujarPerfil(); });

  // ── Toque en el mapa: elevación y coordenadas ───────────────────────────
  mapa.on('click', function (ev) {
    var lon = ev.latlng.lng, lat = ev.latlng.lat;
    var z = estado.dem ? estado.dem.elevacion(lon, lat) : null;
    var en = N.CRTM05.adelante(lon, lat);
    var html = (z === null ? '<b>Fuera del modelo de elevación</b>' : '<b>' + miles(z) + ' m s.n.m.</b> <small>(modelo; bajo bosque incluye parte del dosel)</small>') + '<br>' +
      lat.toFixed(6) + ', ' + lon.toFixed(6) + '<br>CRTM05: ' + miles(en[0]) + ' E, ' + miles(en[1]) + ' N';
    if (estado.posicion) html += '<br>A ' + N.fmtDist(N.distancia([estado.posicion.lon, estado.posicion.lat], [lon, lat])) + ' en línea recta de vos';
    L.popup({ maxWidth: 260 }).setLatLng(ev.latlng).setContent(html).openOn(mapa);
  });
  mapa.on('dragstart', function () { if (estado.siguiendo) ponerSeguimiento(false); });

  // ── Botones y paneles ───────────────────────────────────────────────────
  function ponerSeguimiento(v) {
    estado.siguiendo = v;
    $('#b-ubicacion').classList.toggle('activo', v);
    $('#b-ubicacion').setAttribute('aria-pressed', v ? 'true' : 'false');
  }
  $('#b-ubicacion').addEventListener('click', function () {
    iniciarGPS();
    if (estado.posicion) {
      ponerSeguimiento(!estado.siguiendo || !mapa.getBounds().contains([estado.posicion.lat, estado.posicion.lon]));
      if (estado.siguiendo) centrarEn([estado.posicion.lat, estado.posicion.lon], Math.max(mapa.getZoom(), 16), true);
    } else ponerSeguimiento(true);
  });
  $('#b-encuadrar').addEventListener('click', function () {
    if (estado.activo) { ponerSeguimiento(false); encuadrarActivo(); }
  });
  $('#b-mas').addEventListener('click', function () { mapa.zoomIn(); });
  $('#b-menos').addEventListener('click', function () { mapa.zoomOut(); });

  function abrirPanel(id) {
    cerrarPaneles();
    var p = $(id); p.hidden = false;
    $('#velo').hidden = false;
    var foco = p.querySelector('button, input, [tabindex]'); if (foco) foco.focus();
  }
  function cerrarPaneles() {
    document.querySelectorAll('.panel').forEach(function (p) { p.hidden = true; });
    $('#velo').hidden = true;
  }
  $('#velo').addEventListener('click', cerrarPaneles);
  document.querySelectorAll('.panel .cerrar').forEach(function (b) { b.addEventListener('click', cerrarPaneles); });
  document.addEventListener('keydown', function (ev) { if (ev.key === 'Escape') cerrarPaneles(); });
  $('#b-sendero').addEventListener('click', function () { pintarSelector(); abrirPanel('#p-senderos'); });
  $('#b-capas').addEventListener('click', function () { pintarSinConexion('#c-sin-conexion'); abrirPanel('#p-capas'); });
  $('#b-info').addEventListener('click', function () { pintarInfo(); pintarSinConexion('#i-sin-conexion'); abrirPanel('#p-info'); });

  function pintarSelector() {
    var s = estado.activo;
    $('#b-sendero-txt').textContent = ajustes.seleccion === 'auto' ? 'Automático: ' + (s ? s.nombre : '—') : (s ? s.nombre : 'Elegir sendero');
    var lista = $('#lista-senderos');
    var h = '<li><button data-id="auto" class="' + (ajustes.seleccion === 'auto' ? 'sel' : '') + '"><b>Automático</b><small>El sendero más cercano a tu ubicación</small></button></li>';
    estado.senderos.forEach(function (x) {
      var e = x.datos.estad;
      h += '<li><button data-id="' + esc(x.id) + '" class="' + (ajustes.seleccion === x.id ? 'sel' : '') + '"><b>' + esc(x.nombre) +
        (x.oficial ? '' : ' <span class="etq">importado</span>') + '</b><small>' + N.fmtDist(x.datos.longitud) +
        (e ? ' · sube ' + miles(e.sube) + ' m, baja ' + miles(e.baja) + ' m · de I a F ≈ ' + N.fmtTiempo(e.tiempoIda / ajustes.ritmo) : '') + '</small></button></li>';
    });
    lista.innerHTML = h;
  }
  $('#lista-senderos').addEventListener('click', function (ev) {
    var b = ev.target.closest('button[data-id]'); if (b) elegir(b.getAttribute('data-id'));
  });

  document.querySelectorAll('input[name="base"]').forEach(function (i) {
    i.addEventListener('change', function () { if (i.checked) ponerBase(i.value); });
  });
  $('#chk-curvas').checked = ajustes.curvas;
  $('#chk-limites').checked = ajustes.limites;
  $('#chk-curvas').addEventListener('change', function (ev) {
    ajustes.curvas = ev.target.checked; guardarAjustes();
    if (capaCurvas) { if (ajustes.curvas) capaCurvas.addTo(mapa); else mapa.removeLayer(capaCurvas); }
  });
  $('#chk-limites').addEventListener('change', function (ev) {
    ajustes.limites = ev.target.checked; guardarAjustes();
    if (capaLimites) { if (ajustes.limites) capaLimites.addTo(mapa); else mapa.removeLayer(capaLimites); }
  });

  // Ritmo
  function pintarRitmo() { $('#ritmo-nota').textContent = RITMOS[String(ajustes.ritmo)] || ''; }
  document.querySelectorAll('input[name="ritmo"]').forEach(function (i) {
    i.checked = Math.abs(parseFloat(i.value) - ajustes.ritmo) < 1e-6;
    i.addEventListener('change', function () {
      if (!i.checked) return;
      ajustes.ritmo = parseFloat(i.value); guardarAjustes(); pintarRitmo(); pintarHoja(); pintarSelector();
    });
  });
  pintarRitmo();

  // Hoja inferior: compacta por defecto (lo esencial: distancias y tiempos); se abre para el perfil y los detalles
  function compactarHoja(compacta) {
    $('#hoja').classList.toggle('compacta', compacta);
    ['#h-asa', '#h-mas'].forEach(function (b) { $(b).setAttribute('aria-expanded', compacta ? 'false' : 'true'); });
    $('#h-mas').textContent = compacta ? 'Perfil ▴' : 'Menos ▾';
    if (!compacta) $('#hoja').scrollTop = 0;
    ajustarAltoHoja();
    if (!compacta && estado.activo) dibujarPerfil();
  }
  function alternarHoja() {
    ajustes.hojaCompacta = !$('#hoja').classList.contains('compacta'); guardarAjustes();
    compactarHoja(ajustes.hojaCompacta);
  }
  $('#h-asa').addEventListener('click', alternarHoja);
  $('#h-mas').addEventListener('click', alternarHoja);
  compactarHoja(ajustes.hojaCompacta !== false);

  // ── Importar trazados ───────────────────────────────────────────────────
  $('#b-importar').addEventListener('click', function () { $('#archivo').click(); });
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
          props: { rotulo_inicio: 'Inicio del trazado', rotulo_fin: 'Final del trazado', archivo: f.name, importado: new Date().toISOString() } };
        nuevos.push(agregarSendero(def));
        guardados.push(def);
      });
      try { localStorage.setItem(CLAVE_IMPORTADOS, JSON.stringify(guardados)); }
      catch (e) { aviso('El trazado se muestra, pero no se pudo guardar en el teléfono (almacenamiento lleno).'); }
      elegir(nuevos[0].id);
      var fuera = nuevos.filter(function (s) { return !s.datos.conPerfil; }).length;
      aviso('Cargué ' + nuevos.length + (nuevos.length === 1 ? ' trazado' : ' trazados') + ' de ' + f.name + '.' +
        (r.avisos.length ? ' ' + r.avisos.join(' ') : '') +
        (fuera ? ' ' + fuera + ' sin perfil porque salen del modelo de elevación y no traen elevación propia.' : ''));
    }).catch(function (e) { aviso('No pude leer el archivo: ' + e.message); });
  });
  $('#chk-elev-archivo').addEventListener('change', function (ev) {
    var s = estado.activo; if (!s || s.oficial) return;
    s.def.usarElevacionArchivo = ev.target.checked;
    reemplazarImportado(s);
  });
  $('#h-borrar').addEventListener('click', function () {
    var s = estado.activo; if (!s || s.oficial) return;
    if (!window.confirm('¿Quitar «' + s.nombre + '» del visor? Solo se borra de este teléfono.')) return;
    mapa.removeLayer(s.capa); mapa.removeLayer(s.toque);
    estado.senderos = estado.senderos.filter(function (x) { return x !== s; });
    var g = (leerJSON(CLAVE_IMPORTADOS) || []).filter(function (d) { return d.id !== s.id; });
    localStorage.setItem(CLAVE_IMPORTADOS, JSON.stringify(g));
    if (ajustes.seleccion === s.id) ajustes.seleccion = 'auto';
    guardarAjustes();
    activar(estado.senderos[0], false);
    actualizarPosicionEnSendero(true);
  });
  function reemplazarImportado(s) {
    mapa.removeLayer(s.capa); mapa.removeLayer(s.toque);
    estado.senderos = estado.senderos.filter(function (x) { return x !== s; });
    var nuevo = agregarSendero(s.def);
    var g = (leerJSON(CLAVE_IMPORTADOS) || []).map(function (d) { return d.id === s.id ? s.def : d; });
    try { localStorage.setItem(CLAVE_IMPORTADOS, JSON.stringify(g)); } catch (e) { /* ignorar */ }
    activar(nuevo, false);
    actualizarPosicionEnSendero(false);
  }

  var temporizadorAviso = null;
  function aviso(t) {
    var el = $('#aviso'); el.textContent = t; el.hidden = false;
    clearTimeout(temporizadorAviso);
    temporizadorAviso = setTimeout(function () { el.hidden = true; }, 7000);
  }
  $('#aviso').addEventListener('click', function () { $('#aviso').hidden = true; });

  // ── Información ─────────────────────────────────────────────────────────
  function pintarInfo() {
    var m = estado.meta || {};
    $('#i-version').textContent = 'Versión ' + VERSION + (m.construido ? ' · datos generados ' + m.construido.slice(0, 10) : '');
    var tabla = '';
    estado.senderos.filter(function (s) { return s.oficial; }).forEach(function (s) {
      var e = s.datos.estad;
      tabla += '<li><b>' + esc(s.nombre) + '</b>: ' + N.fmtDist(s.datos.longitud) + ', ' + s.props.vertices +
        ' vértices (separación máxima ' + miles(s.props.separacion_max_vertices_m) + ' m)' +
        (e ? ', ' + miles(e.zInicio) + ' → ' + miles(e.zFin) + ' m, ↑' + miles(e.sube) + ' ↓' + miles(e.baja) + ' m' : '') + '.</li>';
    });
    $('#i-senderos').innerHTML = tabla;
  }

  // ── Estado de lo guardado para usar sin conexión ────────────────────────
  var CLAVES_OFFLINE = ['index.html', 'js/app.js', 'data/senderos.geojson', 'data/dem.bin', 'data/relieve.jpg', 'data/curvas.geojson'];
  function pintarSinConexion(sel) {
    var el = $(sel); if (!el) return;
    if (!('caches' in window) || !('serviceWorker' in navigator)) {
      el.textContent = 'Este navegador no permite guardar el visor para usarlo sin conexión.'; el.className = 'offline mal'; return;
    }
    el.textContent = 'Revisando lo guardado…'; el.className = 'offline';
    var base = new URL('./', location.href).href;
    caches.keys().then(function (ks) {
      var app = ks.filter(function (k) { return k === 'pnlq-app-' + VERSION; })[0];
      var tes = ks.filter(function (k) { return k.indexOf('pnlq-teselas-') === 0; })[0];
      return Promise.all([
        app ? caches.open(app).then(function (c) { return Promise.all(CLAVES_OFFLINE.map(function (u) { return c.match(base + u); })); }) : [],
        tes ? caches.open(tes).then(function (c) { return c.keys(); }) : [],
        navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : null
      ]);
    }).then(function (r) {
      var completos = r[0].length === CLAVES_OFFLINE.length && r[0].every(Boolean);
      var teselas = r[1].length;
      var txt = completos
        ? 'Listo para usar sin conexión: visor, senderos, perfiles, relieve, curvas y límites guardados en este teléfono.'
        : 'Todavía no está todo guardado. Abrilo con conexión y esperá el aviso «quedaron guardados».';
      txt += ' Mapas de OpenStreetMap o satelital guardados: ' + miles(teselas) + (teselas === 1 ? ' pieza' : ' piezas') +
        ' (solo las zonas que ya miraste con conexión).';
      if (r[2] === false) txt += ' El navegador podría borrar lo guardado si le falta espacio; instalar el visor en la pantalla de inicio lo evita en la mayoría de los teléfonos.';
      el.textContent = txt; el.className = 'offline ' + (completos ? 'bien' : 'mal');
    }).catch(function () { el.textContent = 'No pude revisar lo guardado en este navegador.'; el.className = 'offline mal'; });
  }
  // Pedir almacenamiento persistente solo si el visor está instalado (no muestra preguntas en ese caso)
  if (navigator.storage && navigator.storage.persist && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
    navigator.storage.persisted().then(function (ya) { if (!ya) navigator.storage.persist(); }).catch(function () {});
  }

  // ── Simulación para pruebas: ?simular=<id del sendero>[&velocidad=1.2] ──
  function iniciarSimulacionSiSePide() {
    var q = new URLSearchParams(location.search);
    var id = q.get('simular');
    if (!id) return;
    var clave = function (t) { return String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''); };
    var s = buscar(id) || estado.senderos.filter(function (x) { return clave(x.id) === clave(id) || clave(x.nombre) === clave(id); })[0] || estado.senderos[0];
    var v = parseFloat(q.get('velocidad')) || 1.2;
    var desvio = parseFloat(q.get('desvio')) || 0;
    estado.simulacion = { s: s, inicio: Date.now(), v: v, seleccionPrevia: ajustes.seleccion };
    ajustes.seleccion = s.id; // se sigue el sendero simulado aunque otro quede más cerca en los empalmes
    activar(s, true);
    document.body.classList.add('simulando');
    $('#simulacion').hidden = false;
    $('#simulacion').textContent = 'Simulación: ' + s.nombre + ' a ' + v + ' m/s';
    $('#simulacion').title = 'Posición ficticia que recorre el sendero ida y vuelta; el GPS real no se usa.';
    function paso() {
      var t = (Date.now() - estado.simulacion.inicio) / 1000;
      var L = s.datos.longitud, ciclo = 2 * L;
      var m = (t * v) % ciclo; if (m > L) m = ciclo - m;
      var f = N.indicePerfil(s.datos, m), i = Math.floor(f), k = f - i, P = s.datos.perfil;
      var lon = i >= P.lon.length - 1 ? P.lon[i] : P.lon[i] * (1 - k) + P.lon[i + 1] * k;
      var lat = i >= P.lat.length - 1 ? P.lat[i] : P.lat[i] * (1 - k) + P.lat[i + 1] * k;
      if (desvio) { var mk = N.marcoLocal(lon, lat); lon += desvio / mk.kx; }
      nuevaPosicion({ timestamp: Date.now(), coords: { latitude: lat, longitude: lon, accuracy: 8, altitude: null,
        altitudeAccuracy: null, heading: null, speed: v } });
    }
    paso();
    setInterval(paso, 1000);
  }

  // ── Service worker y actualizaciones ────────────────────────────────────
  if ('serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('sw.js').then(function (reg) {
      function ofrecer(w) {
        var b = $('#actualizar'); b.hidden = false;
        b.onclick = function () { w.postMessage('activar'); };
      }
      if (reg.waiting && navigator.serviceWorker.controller) ofrecer(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing;
        w.addEventListener('statechange', function () {
          if (w.state === 'installed' && navigator.serviceWorker.controller) ofrecer(w);
          if (w.state === 'installed' && !navigator.serviceWorker.controller) aviso('Listo: el visor y sus datos quedaron guardados para usarlos sin conexión.');
        });
      });
    }).catch(function (e) { console.warn('Service worker no registrado', e); });
    // Solo se recarga al pasar de una versión a otra; la primera instalación (clients.claim) no recarga
    var habiaControlador = !!navigator.serviceWorker.controller, recargando = false;
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (!habiaControlador) { habiaControlador = true; return; }
      if (recargando) return; recargando = true; location.reload();
    });
  }
  window.addEventListener('online', function () { $('#sin-red').hidden = true; });
  window.addEventListener('offline', function () { $('#sin-red').hidden = false; });
  $('#sin-red').hidden = navigator.onLine;

  // Exponer para depuración
  window.VisorPNLQ = { estado: estado, mapa: mapa, ajustes: ajustes };
})();
