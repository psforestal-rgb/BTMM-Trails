#!/usr/bin/env python3
"""Depura los trazados de los senderos y los deja listos para construir_datos.py.

PN Tapantí: shapefile de líneas entregado para este visor (5 archivos «S. *.shp», CRTM05). Cada
archivo trae el recorrido grabado con un GPS Garmin, partido en cientos de tramos, con
paradas (el GPS siguió grabando sin moverse) y tramos caminados dos veces (ida y vuelta).
Se encadenan los tramos, se quitan paradas, idas y vueltas de pocos metros y rizos, las
pasadas repetidas se promedian en una sola línea central y al final se suaviza poco
(sigma 2 a 2,5 m) para no perder las curvas cerradas.

PN Los Quetzales: se parte de los trazados del catálogo de BTMM-Senderos y se corrigen
con los recorridos del GPSMAP 65s (GPX unificado entregado para este visor): donde hay recorridos
del GPS a lo largo del sendero, la línea se mueve a la mediana de las pasadas; donde no
los hay, se conserva el trazado del catálogo tal cual. Zeledonia, que esos recorridos no
cubren, se redibuja con los waypoints marcados a mano a lo largo del sendero (--zeledonia, GPX de
waypoints del GPSMAP 65s del 17 dic. 2026): los waypoints de la ida, en orden de hora, son los
vértices, sin suavizar, para no perder las vueltas cerradas. Con --zeledonia-alt (el track de esa
misma caminata) se guardan además las lecturas del altímetro barométrico del track y de los
waypoints proyectadas sobre el trazado nuevo (distancia desde el inicio, altura y pasada de ida o de
vuelta, sin coordenadas); construir_datos.py las usa para ajustar la forma del perfil.

Uso:
  python3 tools/depurar_trazados.py --tapanti DIR_SHP --quetzales fuentes/quetzales/catalogo_crtm05_btmm-senderos.json \
      --gpx GPSMAP65s_unificado.gpx [--zeledonia Waypoints_17-DIC-26.gpx [--zeledonia-alt Track_2026-12-17_133405.gpx]] \
      --salida fuentes [--figuras DIR]

Salidas: fuentes/tapanti/senderos.json y fuentes/quetzales/senderos.json (CRTM05, con la
procedencia de cada sendero y qué tramos cambiaron). Los archivos de entrada (GPX y
shapefile) no se publican: contienen otros recorridos y puntos de trabajo de campo.
Requiere numpy, shapely, pyproj y pyshp.
"""
import argparse
import json
import math
import os
import sys
import xml.etree.ElementTree as ET

import numpy as np
from pyproj import Transformer
from shapely.geometry import LineString, Point

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import trazados as tz  # noqa: E402

SIGMA_PROMEDIADO = 2.0   # m, suavizado final donde hubo varias pasadas
SIGMA_UNA_PASADA = 2.5   # m, suavizado final donde hubo una sola pasada
TOL_SIMPLIFICAR = 0.5    # m, Douglas-Peucker final (solo quita vértices alineados)
EMPALME_MAX = 15.0       # m, distancia máxima para pegar un extremo a otro sendero
WPT_TOL = 15.0           # m, distancia máxima de un waypoint al trazado anterior para tomarlo
WPT_COBERTURA = 0.9      # fracción mínima del trazado anterior que deben cubrir los waypoints
ALT_TOL = 12.0           # m, distancia máxima de una lectura del altímetro al trazado para usarla
INICIO_TOL = 5.0         # m, distancia máxima del inicio del catálogo a la línea corregida para cortar ahí
# Senderos cuyo inicio queda en el del catálogo, que está sobre el camino a Providencia: las pasadas
# del GPS que se quedan en la orilla del camino antes de entrar alargan la línea corregida por ese lado.
INICIO_EN_CATALOGO = ("Ojo de Agua",)


# ── utilidades ──────────────────────────────────────────────────────────────
def limpiar(p):
    """Paradas, idas y vueltas cortas y rizos."""
    p = tz.colapsar_paradas(p, radio=6.0, minimo=4)
    p = tz.quitar_lazos(p, recto=3.0, camino=20.0)
    return tz.quitar_cruces(p, max_lazo=60.0)


def unir(*lineas, salto=15.0):
    out = np.asarray(lineas[0], float)
    for l in lineas[1:]:
        l = np.asarray(l, float)
        d = math.dist(out[-1], l[0])
        if d > salto:
            raise SystemExit(f"Hueco de {d:.0f} m al unir tramos (máximo {salto:.0f} m)")
        out = np.vstack([out, l[1:] if d < 0.01 else l])
    return out


def empalmar(linea, destino, extremo):
    """Lleva el extremo ('inicio' o 'fin') de `linea` al punto más cercano de `destino`."""
    linea = np.asarray(linea, float)
    i = 0 if extremo == "inicio" else -1
    s, q, d = tz.proyectar(destino, linea[i])
    if d > EMPALME_MAX:
        raise SystemExit(f"El extremo queda a {d:.1f} m del sendero al que debería empalmar")
    linea = linea.copy()
    linea[i] = q
    return linea, round(d, 1)


def recortar_al_inicio(linea, inicio):
    """Corta `linea` en la proyección de `inicio` y quita lo que queda antes, del lado más cercano a
    `inicio`. Devuelve la línea (en su orientación original) y los metros quitados."""
    linea = np.asarray(linea, float)
    invertida = math.dist(linea[-1], inicio) < math.dist(linea[0], inicio)
    if invertida:
        linea = linea[::-1]
    s, q, d = tz.proyectar(linea, inicio)
    if d > INICIO_TOL:
        raise SystemExit(f"El inicio del catálogo queda a {d:.1f} m de la línea corregida")
    nueva = tz.cortar(linea, s, tz.longitud(linea))
    return (nueva[::-1] if invertida else nueva), round(float(s), 1)


def incrustar_ida_y_vuelta(linea, ramal):
    """Inserta en `linea` el `ramal` (que empieza sobre ella) de ida y de vuelta.

    El ramal se recorre hasta su final y se regresa por los mismos vértices en orden inverso, de
    modo que la vuelta coincide exactamente con la ida. Devuelve la línea nueva y el hito de la
    punta del ramal (x, y en CRTM05 y su distancia desde el inicio, s_m)."""
    linea = np.asarray(linea, float)
    ramal = np.asarray(ramal, float)
    q = ramal[0]
    mejor = None
    for i in range(len(linea) - 1):
        a, b = linea[i], linea[i + 1]
        v = b - a
        l2 = float(v @ v)
        t = 0.0 if l2 == 0 else min(1.0, max(0.0, float((q - a) @ v) / l2))
        d = float(np.hypot(*(a + t * v - q)))
        if mejor is None or d < mejor[0]:
            mejor = (d, i, t)
    d, i, t = mejor
    if d > 0.05:
        raise SystemExit(f"El ramal empieza a {d:.2f} m de la línea: hay que empalmarlo antes")
    antes = linea[:i + 1]
    despues = linea[i + 1:]
    # el empalme como vértice propio (salvo que coincida con un vértice existente)
    if math.dist(antes[-1], q) < 0.01:
        antes = antes[:-1]
    if math.dist(despues[0], q) < 0.01:
        despues = despues[1:]
    ida = ramal                    # empalme → punta
    vuelta = ramal[-2::-1]         # punta → empalme, mismos vértices
    nueva = np.vstack([antes, ida, vuelta, despues])
    s_punta = tz.longitud(np.vstack([antes, ida]))
    punta = ramal[-1]
    return nueva, {"x": round(float(punta[0]), 2), "y": round(float(punta[1]), 2),
                   "s_m": round(float(s_punta), 1), "ida_m": round(tz.longitud(ramal), 1), "vuelta": True,
                   "empalme": [round(float(q[0]), 2), round(float(q[1]), 2)]}


def unificar_tramo_doble(linea, p_ini, p_fin, sigma, tol=3.0):
    """Une en una sola línea un tramo intermedio que la grabación pisó dos veces en sentido contrario.

    `linea` pasa por `p_ini` y luego por `p_fin` (la ida del tramo), sigue por otro camino y vuelve
    a pasar por `p_fin` y luego por `p_ini` (la vuelta). Los dos puntos son vértices que ambas
    pasadas comparten en el archivo original. Las dos pasadas del tramo se promedian en una sola
    línea central; la ida usa esa línea y la vuelta los mismos vértices en orden inverso, así la
    vuelta coincide exactamente con la ida y la línea no se cruza. Lo que queda antes, entre y
    después del tramo se suaviza por separado con los extremos fijos en los del tramo.
    Devuelve la línea nueva y un resumen (largo del tramo, separación máxima entre pasadas)."""
    linea = np.asarray(linea, float)
    d_ini = np.hypot(*(linea - np.asarray(p_ini, float)).T)
    d_fin = np.hypot(*(linea - np.asarray(p_fin, float)).T)

    def visitas(d):
        """Una visita por cada grupo de vértices seguidos a `tol` m o menos: el más cercano."""
        grupos, g = [], []
        for i in np.flatnonzero(d <= tol):
            if g and i - g[-1] > 2:
                grupos.append(g)
                g = []
            g.append(int(i))
        if g:
            grupos.append(g)
        return [min(g, key=lambda k: d[k]) for g in grupos]

    vi, vf = visitas(d_ini), visitas(d_fin)
    if len(vi) != 2 or len(vf) != 2:
        raise SystemExit(f"Tramo doble: se esperaban dos pasadas por cada extremo, hay {len(vi)} y {len(vf)}")
    i1, i4 = vi
    i2, i3 = vf
    if not i1 < i2 < i3 < i4:
        raise SystemExit("Tramo doble: las pasadas no van ida (inicio → fin) y vuelta (fin → inicio)")
    ida = linea[i1:i2 + 1]
    vuelta = linea[i3:i4 + 1][::-1]          # en el sentido de la ida
    sep = max(max(LineString(vuelta).distance(Point(p)) for p in ida),
              max(LineString(ida).distance(Point(p)) for p in vuelta))
    ref = tz.suavizar(np.vstack([ida[:1], vuelta[1:-1], ida[-1:]]), sigma=3.0)
    tramo, _ = tz.curva_media(ref, [ida, vuelta], anchos=(12, 9, 7), paso=2.0, cos_min=0.7)
    tramo = np.asarray(tramo, float).copy()
    tramo[0], tramo[-1] = linea[i1], linea[i2]   # los vértices compartidos quedan como empalmes
    tramo = terminar(tramo, SIGMA_PROMEDIADO)
    antes = terminar(linea[:i1 + 1], sigma)
    medio = terminar(linea[i2:i3 + 1], sigma)
    despues = terminar(linea[i4:], sigma)
    antes[-1], medio[0], medio[-1], despues[0] = tramo[0], tramo[-1], tramo[-1], tramo[0]
    nueva = np.vstack([antes, tramo[1:], medio[1:], tramo[-2::-1], despues[1:]])
    s0 = tz.longitud(antes)
    return nueva, {"longitud_m": round(tz.longitud(tramo), 1), "separacion_max_pasadas_m": round(float(sep), 1),
                   "ida_s_m": [round(s0, 1), round(s0 + tz.longitud(tramo), 1)]}


def terminar(p, sigma):
    p = tz.suavizar(p, sigma=sigma, paso=1.0, fijar_extremos=True)
    p = tz.quitar_cruces(p, max_lazo=60.0)
    return tz.douglas_peucker(p, TOL_SIMPLIFICAR)


def buscar(pasadas, inicio, tol=3.0):
    """La pasada que empieza en `inicio` (para elegir tramos por su posición, no por su orden)."""
    cand = [p for p in pasadas if math.dist(p[0], inicio) <= tol]
    if len(cand) != 1:
        raise SystemExit(f"Se esperaba una pasada que empezara en {inicio}, hay {len(cand)}")
    return cand[0]


def leer_shp(ruta):
    import shapefile
    r = shapefile.Reader(ruta)
    if r.shapeType not in (shapefile.POLYLINE, shapefile.POLYLINEZ, shapefile.POLYLINEM):
        raise SystemExit(f"{ruta}: se esperaban líneas")
    prj = os.path.splitext(ruta)[0] + ".prj"
    if not os.path.exists(prj) or "CRTM05" not in open(prj, encoding="latin-1").read():
        raise SystemExit(f"{ruta}: se esperaba CRTM05")
    piezas = []
    for s in r.shapes():
        for k, a in enumerate(s.parts):
            b = s.parts[k + 1] if k + 1 < len(s.parts) else len(s.points)
            if b - a >= 1:
                piezas.append(np.array(s.points[a:b], float))
    return piezas


# Textos cortos de los ramales para la interfaz (botón del encabezado, aviso de salida y
# tarjeta del extremo final).
RAMAL_TEXTOS = {
    "Mirador_Catarata": {"nombre_corto": "Mirador de la Catarata", "en_frase": "del ramal al mirador de la catarata",
                         "etq_fin": "Al mirador"},
}


def ficha(id_, nombre, tipo, padre, ini, fin, pts, **extra):
    pts = np.asarray(pts, float)
    tr = np.hypot(*np.diff(pts, axis=0).T)
    d = {"id": id_, "nombre": nombre, "tipo": tipo, "padre": padre,
         "rotulo_inicio": ini, "rotulo_fin": fin,
         "longitud_m": round(float(tr.sum()), 1), "vertices": int(len(pts)),
         "separacion_max_vertices_m": round(float(tr.max()), 1)}
    d.update(RAMAL_TEXTOS.get(id_, {}))
    d.update(extra)
    d["pts"] = [[round(float(x), 2), round(float(y), 2)] for x, y in pts]
    return d


# ── PN Tapantí ──────────────────────────────────────────────────────────────
def tapanti(carpeta):
    fuente = ("Shapefile «senderos» entregado para este visor (dic. 2026): recorridos de GPS Garmin "
              "grabados el 17 ago. 2022, CRTM05.")
    pz = lambda n: leer_shp(os.path.join(carpeta, n + ".shp"))

    # Principal: 5 pasadas. Norte (acceso) → empalme Árboles Caídos → sur (mirador).
    crudas = tz.encadenar(pz("S. Principal 2"), salto=15.0)
    pas = [limpiar(p) for p in crudas]
    p_norte = buscar(pas, (523657.5, 1079264.3), tol=5)
    p_centro = buscar(pas, (523739.4, 1079068.4), tol=5)
    p_sur_ida = [p for p in pas if math.dist(p[0], (523822, 1078332)) < 5 and tz.longitud(p) > 1000][0]
    ref = unir(p_norte, p_centro, p_sur_ida, salto=35.0)
    ref = tz.suavizar(ref, sigma=4.0)
    principal, votos = tz.curva_media(ref, pas, anchos=(20, 14, 10, 8), paso=2.0, cos_min=0.7)
    principal = tz.quitar_cruces(principal, 60)
    # Mirador de la Catarata: ramal de ~25 m al final del Principal
    mir = [limpiar(p) for p in tz.encadenar(pz("S. Mirador de la Catarata"), salto=15.0)]
    mir = max(mir, key=tz.longitud)
    s_mir, q_mir, d_mir = tz.proyectar(principal, mir[0])
    if d_mir > EMPALME_MAX:
        raise SystemExit("El mirador no toca el Principal")
    principal = tz.cortar(principal, 0, s_mir)
    principal = terminar(principal, SIGMA_PROMEDIADO)
    mirador = np.vstack([principal[-1:], mir[1:]])
    mirador = tz.douglas_peucker(tz.suavizar(mirador, 1.0), 0.3)

    # Árboles Caídos: una pasada, de Principal a Principal (empieza en el empalme norte)
    arb = [limpiar(p) for p in tz.encadenar(pz("S. Arboles Caidos"), salto=15.0)]
    if len(arb) != 1:
        raise SystemExit("Árboles Caídos: se esperaba un recorrido continuo")
    arb = arb[0][::-1]  # el archivo va de sur a norte; el inicio es el empalme más cercano al acceso
    arb = terminar(arb, SIGMA_UNA_PASADA)
    arb, e1 = empalmar(arb, principal, "inicio")
    arb, e2 = empalmar(arb, principal, "fin")

    # Oropéndola: vuelta que sale del Principal y regresa al mismo punto
    oro = tz.encadenar(pz("S. Oropendola"), salto=15.0)
    a = buscar([limpiar(p) for p in oro], (523934.2, 1078073.3), tol=3)
    b = buscar([limpiar(p) for p in oro], (523870.0, 1078090.4), tol=3)
    c = buscar([limpiar(p) for p in oro], (523849.4, 1078096.3), tol=3)
    oro = limpiar(unir(a, b, c, salto=15.0))
    # Dos vueltas unidas por un tramo que se caminó de ida y de vuelta. En el archivo las dos pasadas
    # de ese tramo comparten sus dos extremos y entre ellos se separan hasta ~10 m; suavizadas por
    # separado se cruzaban. Se promedian en una sola línea que se recorre de ida y de vuelta.
    oro, oro_doble = unificar_tramo_doble(oro, (523788.0, 1078089.3), (523743.5, 1078135.8), SIGMA_UNA_PASADA)
    oro, e3 = empalmar(oro, principal, "inicio")
    oro, e4 = empalmar(oro, principal, "fin")

    # Pava-Catarata: una sola grabación con dos idas y vueltas desde el mismo tronco
    pv = [limpiar(p) for p in tz.encadenar(pz("S. Pava-Catarata"), salto=15.0)]
    if len(pv) != 1:
        raise SystemExit("Pava-Catarata: se esperaba un recorrido continuo")
    pv = pv[0]
    i_sur = int(np.argmin(pv[:, 1]))
    tronco_ref = tz.suavizar(pv[: i_sur + 1], sigma=3.0)
    tronco, v_tronco = tz.curva_media(tronco_ref, [pv], anchos=(12, 9, 7), paso=2.0, cos_min=0.7)
    tronco = tz.quitar_cruces(tronco, 60)
    Lt = LineString(tronco)
    dist = np.array([Lt.distance(Point(p)) for p in pv])
    idx = np.arange(len(pv))
    i_oeste = int(idx[i_sur:][np.argmax(dist[i_sur:])])
    i_emp = int(max(i for i in range(i_sur, i_oeste) if dist[i] <= 5.0))
    i_vuelta = int(min(i for i in range(i_oeste, len(pv)) if dist[i] <= 5.0))
    des_ref = tz.suavizar(pv[i_emp: i_oeste + 1], sigma=3.0)
    desvio, v_des = tz.curva_media(des_ref, [pv[i_emp: i_vuelta + 1]], anchos=(10, 8, 6), paso=2.0, cos_min=0.7)
    tronco = terminar(tronco, SIGMA_PROMEDIADO)
    tronco, e5 = empalmar(tronco, principal, "inicio")
    desvio = terminar(desvio, SIGMA_PROMEDIADO)
    desvio, e6 = empalmar(desvio, tronco, "inicio")
    # El desvío es parte de Pava-Catarata: se recorre de ida y de vuelta por la misma línea, así
    # las distancias y tiempos a inicio y fin incluyen esa visita.
    pava, hito_desvio = incrustar_ida_y_vuelta(tronco, desvio)
    hito_desvio["nombre"] = "Final del desvío"
    # El desvío se hace solo a la ida: el regreso al inicio no pasa por él, se haya visitado o no.
    hito_desvio["solo_ida"] = True

    met_prom = ("Tramos encadenados; paradas, idas y vueltas cortas y rizos quitados; pasadas "
                "repetidas promediadas (mediana sobre la normal); suavizado gaussiano σ = 2 m.")
    met_una = ("Tramos encadenados; paradas, idas y vueltas cortas y rizos quitados; una sola "
               "pasada, suavizado gaussiano σ = 2,5 m.")
    crudo = lambda n: round(sum(tz.longitud(p) for p in pz(n)), 1)
    senderos = [
        ficha("Principal", "Principal", "sendero", None, "Inicio (acceso)", "Final (mirador)", principal,
              fuente=fuente, metodo=met_prom, pasadas=len(pas), longitud_cruda_m=crudo("S. Principal 2"),
              archivo_original="S. Principal 2.shp"),
        ficha("Arboles_Caidos", "Árboles Caídos", "sendero", None, "Inicio (empalme norte con Principal)",
              "Final (empalme sur con Principal)", arb, fuente=fuente, metodo=met_una, pasadas=1,
              longitud_cruda_m=crudo("S. Arboles Caidos"), archivo_original="S. Arboles Caidos.shp",
              empalmes_m=[e1, e2]),
        ficha("Oropendola", "Oropéndola", "sendero", None, "Inicio (empalme con Principal)",
              "Final (mismo empalme)", oro, fuente=fuente,
              metodo=met_una + " El tramo que une las dos vueltas se caminó de ida y de vuelta: sus dos "
              "pasadas se promediaron (bandas de 12, 9 y 7 m) en una sola línea, que la vuelta recorre por "
              "los mismos vértices en orden inverso.", pasadas=1,
              longitud_cruda_m=crudo("S. Oropendola"), archivo_original="S. Oropendola.shp", empalmes_m=[e3, e4],
              tramo_doble=oro_doble),
        ficha("Pava_Catarata", "Pava-Catarata", "sendero", None, "Inicio (empalme con Principal)", "Final",
              pava, fuente=fuente + " Incluye el desvío de ida y de vuelta por la misma línea.",
              metodo=met_prom + " Ida y vuelta en la misma grabación; el desvío se separó del tronco y se "
              "promedió con sus dos pasadas.", pasadas=2,
              longitud_cruda_m=crudo("S. Pava-Catarata"), archivo_original="S. Pava-Catarata.shp",
              empalmes_m=[e5, e6], longitud_sin_desvio_m=round(tz.longitud(tronco), 1),
              desvio={"longitud_m": round(tz.longitud(desvio), 1)}, hitos=[hito_desvio]),
        ficha("Mirador_Catarata", "Mirador de la Catarata", "ramal", "Principal", "Empalme con Principal",
              "Mirador", mirador, fuente=fuente, metodo="Tramo corto al final del Principal; sin suavizado apreciable.",
              pasadas=1, longitud_cruda_m=crudo("S. Mirador de la Catarata"),
              archivo_original="S. Mirador de la Catarata.shp", empalmes_m=[round(d_mir, 1)]),
    ]
    return {"parque": "tapanti", "crs": "EPSG:5367", "acceso_crtm05": [round(float(v), 2) for v in principal[0]],
            "senderos": senderos}


# ── PN Los Quetzales ────────────────────────────────────────────────────────
def leer_gpx(ruta):
    a5367 = Transformer.from_crs(4326, 5367, always_xy=True)
    ns = {"g": "http://www.topografix.com/GPX/1/1"}
    r = ET.parse(ruta).getroot()
    segs = []
    for t in r.findall("g:trk", ns):
        for s in t.findall("g:trkseg", ns):
            pts = [(p.findtext("g:time", default="", namespaces=ns),) +
                   a5367.transform(float(p.get("lon")), float(p.get("lat"))) for p in s.findall("g:trkpt", ns)]
            if pts:
                segs.append(pts)
    wps = [(w.findtext("g:time", default="", namespaces=ns),) +
           a5367.transform(float(w.get("lon")), float(w.get("lat"))) for w in r.findall("g:wpt", ns)]
    return segs, wps


def leer_alturas(ruta):
    """(hora, x, y, altura) de cada punto de track y cada waypoint que trae hora y altura."""
    a5367 = Transformer.from_crs(4326, 5367, always_xy=True)
    ns = {"g": "http://www.topografix.com/GPX/1/1"}
    r = ET.parse(ruta).getroot()
    out = []
    for p in r.findall("g:trk/g:trkseg/g:trkpt", ns) + r.findall("g:wpt", ns):
        t = p.findtext("g:time", default="", namespaces=ns)
        e = p.findtext("g:ele", default="", namespaces=ns)
        if not t or not e:
            continue
        x, y = a5367.transform(float(p.get("lon")), float(p.get("lat")))
        out.append((t, x, y, float(e)))
    return out


def lecturas_altimetro(rutas, pts):
    """Lecturas del altímetro de una caminata, proyectadas sobre el trazado final.

    Junta los puntos de track y los waypoints de los GPX dados, ordenados por hora, y toma los que
    quedan a ALT_TOL m o menos del trazado. La ida termina en la lectura que llega más lejos sobre
    el trazado y lo que sigue es la vuelta. Guarda [s, altura, pasada] (pasada 0 = ida, 1 = vuelta),
    sin coordenadas. El nivel absoluto del altímetro barométrico cambia de un día a otro, así que
    construir_datos.py solo usa la forma: resta a cada pasada su diferencia media con el DEM.
    """
    L = LineString(pts)
    lect = sorted({q for r in rutas for q in leer_alturas(r)})
    sel = [(t, L.project(Point(x, y)), e) for t, x, y, e in lect if L.distance(Point(x, y)) <= ALT_TOL]
    if len(sel) < 10:
        raise SystemExit(f"Solo {len(sel)} lecturas del altímetro a {ALT_TOL:.0f} m o menos del trazado")
    fin = max(range(len(sel)), key=lambda i: sel[i][1])
    lecturas = [[round(float(s), 1), round(e, 2), 0 if i <= fin else 1] for i, (t, s, e) in enumerate(sel)]
    return {"fecha": sel[0][0][:10], "equipo": "Garmin GPSMAP 65s, altímetro barométrico",
            "tolerancia_m": ALT_TOL, "descartadas_lejos": len(lect) - len(sel),
            "ida": fin + 1, "vuelta": len(sel) - fin - 1, "lecturas": lecturas}


def linea_de_waypoints(ruta, vieja):
    """Vértices de un sendero desde waypoints marcados a mano a lo largo de él.

    Toma los waypoints a no más de WPT_TOL m del trazado anterior, en orden de hora, hasta el que
    llega más lejos sobre ese trazado (la ida; los que se marcan al volver quedan fuera). Exige que
    avancen en conjunto y cubran al menos WPT_COBERTURA del trazado anterior. No se suaviza ni se
    simplifica, para conservar las vueltas que marcan.
    """
    _, wps = leer_gpx(ruta)
    wps = sorted(w for w in wps if w[0])
    Lv = LineString(vieja)
    sel = [(t, x, y, Lv.project(Point(x, y)), Lv.distance(Point(x, y))) for t, x, y in wps
           if Lv.distance(Point(x, y)) <= WPT_TOL]
    if len(sel) < 10:
        raise SystemExit(f"Solo {len(sel)} waypoints a {WPT_TOL:.0f} m o menos del trazado anterior")
    fin = max(range(len(sel)), key=lambda i: sel[i][3])
    ida = sel[:fin + 1]
    ss = [w[3] for w in ida]
    cobertura = (max(ss) - min(ss)) / Lv.length
    if cobertura < WPT_COBERTURA:
        raise SystemExit(f"Los waypoints cubren el {cobertura:.0%} del trazado anterior (mínimo {WPT_COBERTURA:.0%})")
    retrocesos = sum(1 for a, b in zip(ss, ss[1:]) if b < a - WPT_TOL)
    if retrocesos:
        raise SystemExit(f"Los waypoints retroceden {retrocesos} veces más de {WPT_TOL:.0f} m sobre el trazado anterior")
    pts = np.array([(x, y) for _, x, y, _, _ in ida], float)
    pts = pts[np.r_[True, np.hypot(*np.diff(pts, axis=0).T) > 0.01]]  # waypoints repetidos
    d = [w[4] for w in ida]
    Ln = LineString(pts)
    dv = [Ln.distance(Point(p)) for p in vieja]
    return pts, {"cambio": True, "metodo": "waypoints", "waypoints": int(len(pts)),
                 "fecha": ida[0][0][:10], "descartados_vuelta": len(sel) - len(ida),
                 "cobertura_trazado_anterior": round(float(cobertura), 2),
                 "dist_waypoint_trazado_anterior_mediana_m": round(float(np.median(d)), 1),
                 "dist_waypoint_trazado_anterior_max_m": round(float(max(d)), 1),
                 "dist_vertice_anterior_linea_nueva_max_m": round(float(max(dv)), 1)}


def quetzales(ruta_base, ruta_gpx, ruta_zeledonia=None, ruta_zeledonia_alt=None):
    base = json.load(open(ruta_base, encoding="utf-8"))
    viejos = {k: np.array([(p["x"], p["y"]) for p in v["pts"]], float) for k, v in base.items()}
    lineas = [LineString(v) for v in viejos.values()]
    cerca = lambda x, y: min(L.distance(Point(x, y)) for L in lineas) <= 40.0
    segs, wps = leer_gpx(ruta_gpx)
    pasadas, fechas = [], set()
    for s in segs:
        if not any(cerca(x, y) for _, x, y in s):
            continue
        t0, t1 = s[0][0], s[-1][0]
        # Los waypoints marcados durante la misma caminata son más lecturas del mismo recorrido
        pts = sorted(s + [w for w in wps if t0 and t0 <= w[0] <= t1])
        fecha = t0[:10]
        corrida = []
        for t, x, y in pts + [("", 1e12, 1e12)]:
            if x < 1e11 and cerca(x, y) and (not corrida or math.dist(corrida[-1], (x, y)) <= 60.0):
                corrida.append((x, y))
            else:
                if len(corrida) > 3:
                    q = limpiar(np.array(corrida))
                    if tz.longitud(q) >= 30.0:  # descarta racimos en el parqueo y el acceso
                        pasadas.append(q)
                        if tz.longitud(q) >= 100.0:
                            fechas.add(fecha)
                corrida = [(x, y)] if x < 1e11 and cerca(x, y) else []
    if not pasadas:
        raise SystemExit("El GPX no trae recorridos sobre los senderos de Los Quetzales")

    nuevos, info = {}, {}
    for k in ["Ojo de Agua", "Barajas", "Zeledonia", "Barajas_mirador"]:
        v = viejos[k]
        ancho = (12, 10, 8, 6) if k == "Barajas_mirador" else (30, 22, 16, 12, 8)
        if k == "Barajas_mirador":
            ref, cols = tz.suavizar(v, sigma=1.0), []
        else:
            ref, cols = tz.columna(v, pasadas, otras=[viejos[o] for o in viejos if o != k])
            ref = limpiar(ref)
            ancho = (10, 8, 6)
        c, votos = tz.curva_media(ref, pasadas, anchos=ancho, paso=2.0, cos_min=0.7, largo_max=25.0)
        cobertura = float((votos > 0).mean())
        if cobertura < 0.5:
            nuevos[k] = v
            info[k] = {"cambio": False, "cobertura_gps": round(cobertura, 2)}
            continue
        c = tz.quitar_cruces(c, 60)
        # tramos con votos (en metros sobre la línea nueva)
        s = np.arange(len(votos)) * 2.0
        tramos, a = [], None
        for i, ok in enumerate(votos > 0):
            if ok and a is None:
                a = s[i]
            if (not ok or i == len(votos) - 1) and a is not None:
                tramos.append([round(float(a)), round(float(s[i]))])
                a = None
        Lv = LineString(v)
        desp = [Lv.distance(Point(p)) for p in c]
        nuevos[k] = c
        info[k] = {"cambio": True, "cobertura_gps": round(cobertura, 2), "tramos_gps_m": tramos,
                   "columna": [list(x) for x in cols],
                   "desplazamiento_max_m": round(float(max(desp)), 1),
                   "desplazamiento_p90_m": round(float(np.percentile(desp, 90)), 1),
                   "votos_mediana": int(np.median(votos[votos > 0]))}
    # suavizado final y empalmes
    for k in nuevos:
        if info[k]["cambio"]:
            nuevos[k] = terminar(nuevos[k], SIGMA_PROMEDIADO)
    for k in INICIO_EN_CATALOGO:
        if info[k]["cambio"]:
            nuevos[k], info[k]["recorte_inicio_m"] = recortar_al_inicio(nuevos[k], viejos[k][0])
    if ruta_zeledonia:
        nuevos["Zeledonia"], info["Zeledonia"] = linea_de_waypoints(ruta_zeledonia, viejos["Zeledonia"])
    emp = {}
    nuevos["Barajas"], emp["Barajas_inicio"] = empalmar(nuevos["Barajas"], nuevos["Ojo de Agua"], "inicio")
    nuevos["Barajas"], emp["Barajas_fin"] = empalmar(nuevos["Barajas"], nuevos["Ojo de Agua"], "fin")
    nuevos["Barajas_mirador"], emp["mirador"] = empalmar(nuevos["Barajas_mirador"], nuevos["Barajas"], "inicio")

    fuente_cat = ("Catálogo de senderos de la app Mantenimiento de Senderos PNLQ (repositorio "
                  "psforestal-rgb/BTMM-Senderos, CRTM05). Origen del levantamiento no documentado.")
    fuente_gpx = ("Corregido con los recorridos del GPSMAP 65s entregados para este visor (GPX unificado, "
                  f"caminatas del {min(fechas)} al {max(fechas)}).")
    meta = {"Ojo de Agua": ("Ojo de Agua", "sendero", None, "Inicio (acceso)", "Final"),
            "Barajas": ("Barajas", "sendero", None, "Inicio (acceso)", "Final"),
            "Zeledonia": ("Zeledonia", "sendero", None, "Inicio (acceso)", "Final")}
    senderos = []
    for k in ["Ojo de Agua", "Barajas", "Zeledonia"]:
        nombre, tipo, padre, ini, fin = meta[k]
        pts = nuevos[k]
        # orientar del extremo más cercano al acceso hacia el otro
        acc = (520010.0, 1063047.0)
        if tipo == "sendero" and math.dist(pts[-1], acc) < math.dist(pts[0], acc):
            pts = pts[::-1]
        i = info[k]
        extra = {}
        if i.get("metodo") == "waypoints":
            fuente = (fuente_cat + f" Redibujado con {i['waypoints']} waypoints marcados a lo largo del sendero con un "
                      f"GPSMAP 65s el {i['fecha']}, en orden de recorrido y sin suavizar.")
            if ruta_zeledonia_alt:
                extra["altimetro"] = lecturas_altimetro([ruta_zeledonia, ruta_zeledonia_alt], pts)
        else:
            fuente = fuente_cat + (" " + fuente_gpx if i["cambio"] else " Sin recorridos del GPS sobre este sendero: se conserva tal cual.")
        if k == "Barajas":
            # El desvío al mirador es parte de Barajas: se recorre de ida y de vuelta por la misma
            # línea, así las distancias y tiempos a inicio y fin incluyen la visita al mirador.
            m = info["Barajas_mirador"]
            pts, hito = incrustar_ida_y_vuelta(pts, nuevos["Barajas_mirador"])
            hito["nombre"] = "Mirador"
            extra = {"longitud_sin_mirador_m": round(tz.longitud(nuevos["Barajas"]), 1),
                     "mirador": {"longitud_m": round(tz.longitud(nuevos["Barajas_mirador"]), 1),
                                 "longitud_catalogo_m": base["Barajas_mirador"].get("total_m"),
                                 "longitud_anterior_m": round(tz.longitud(viejos["Barajas_mirador"]), 1),
                                 "gps": m},
                     "hitos": [hito]}
            fuente += (" Incluye el desvío al mirador de ida y de vuelta (trazado del mismo catálogo, "
                       "sin recorridos del GPS: se conserva tal cual).")
        senderos.append(ficha(
            k, nombre, tipo, padre, ini, fin, pts, fuente=fuente,
            longitud_catalogo_m=base[k].get("total_m"), longitud_anterior_m=round(tz.longitud(viejos[k]), 1),
            gps=i, **extra))
    return {"parque": "quetzales", "crs": "EPSG:5367", "acceso_crtm05": [520010.0, 1063047.0],
            "pasadas_gps": len(pasadas), "fechas_gps": sorted(fechas), "empalmes_m": emp, "senderos": senderos}


def figuras(res, pasadas_crudas, carpeta, nombre):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, ax = plt.subplots(figsize=(14, 18))
    for p in pasadas_crudas:
        ax.plot(*np.asarray(p).T, "-", color="0.75", lw=0.6)
    for s in res["senderos"]:
        ax.plot(*np.array(s["pts"]).T, "-", lw=1.4, label=s["nombre"])
    ax.set_aspect("equal"); ax.legend(); ax.grid(alpha=.3)
    plt.savefig(os.path.join(carpeta, nombre), dpi=90, bbox_inches="tight")
    plt.close(fig)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--tapanti", help="carpeta con los shapefiles «S. *.shp» de Tapantí")
    ap.add_argument("--quetzales", help="TRAIL_DATA de BTMM-Senderos (CRTM05)")
    ap.add_argument("--gpx", help="GPX del GPSMAP 65s")
    ap.add_argument("--zeledonia", help="GPX con los waypoints marcados a lo largo de Zeledonia")
    ap.add_argument("--zeledonia-alt", help="GPX del track de la misma caminata, para la forma del perfil")
    ap.add_argument("--salida", required=True)
    ap.add_argument("--figuras")
    a = ap.parse_args()
    if a.tapanti:
        r = tapanti(a.tapanti)
        os.makedirs(os.path.join(a.salida, "tapanti"), exist_ok=True)
        json.dump(r, open(os.path.join(a.salida, "tapanti", "senderos.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        if a.figuras:
            figuras(r, [p for n in os.listdir(a.tapanti) if n.endswith(".shp")
                        for p in leer_shp(os.path.join(a.tapanti, n))], a.figuras, "tapanti.png")
        for s in r["senderos"]:
            print("Tapantí", s["nombre"], s["longitud_m"], "m", s["vertices"], "vértices")
    if a.quetzales and a.gpx:
        r = quetzales(a.quetzales, a.gpx, a.zeledonia, a.zeledonia_alt)
        os.makedirs(os.path.join(a.salida, "quetzales"), exist_ok=True)
        json.dump(r, open(os.path.join(a.salida, "quetzales", "senderos.json"), "w", encoding="utf-8"),
                  ensure_ascii=False, indent=1)
        if a.figuras:
            segs, _ = leer_gpx(a.gpx)
            figuras(r, [np.array([(x, y) for _, x, y in s]) for s in segs], a.figuras, "quetzales.png")
        for s in r["senderos"]:
            print("Quetzales", s["nombre"], s["longitud_anterior_m"], "→", s["longitud_m"], "m", s["gps"])
        print("empalmes", r["empalmes_m"], "pasadas", r["pasadas_gps"], r["fechas_gps"])


if __name__ == "__main__":
    main()
