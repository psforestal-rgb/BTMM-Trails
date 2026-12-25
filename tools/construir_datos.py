#!/usr/bin/env python3
"""Construye los datos de un parque para el visor de senderos (PN Los Quetzales, PN Tapantí).

Entradas (rutas como argumentos, nada se descarga aquí):
  --parque     quetzales | tapanti (extensión del recorte y código del límite en PARQUES)
  --senderos   fuentes/<parque>/senderos.json, salida de tools/depurar_trazados.py:
               trazados en CRTM05 (EPSG:5367) ya depurados y orientados de inicio a fin
  --asp        GeoJSON de Áreas Silvestres Protegidas del SINAC (v2023, EPSG:4326)
  --dem        Tesela Copernicus GLO-30 (GeoTIFF COG, PixelIsPoint, 1"), p. ej.
               Copernicus_DSM_COG_10_N09_00_W084_00_DEM.tif (cubre los dos parques)
  --salida     Carpeta data/<parque>/ del visor

Salidas en data/<parque>/:
  senderos.geojson   trazados en WGS84, orientados de inicio a fin; con correccion_z donde el
                     sendero trae lecturas de un altímetro (forma del perfil, ver correccion_altimetro)
  limites.geojson    bordes de las ASP del SINAC recortados a la extensión; es_parque marca
                     el del parque
  dem.bin, dem.json  recorte del DEM (Uint16, decímetros) para perfiles en el teléfono
  dem-r.bin          el mismo DEM en formato reversible DEMR (1.23.0), el que usa el visor principal
  relieve.jpg/.json  sombreado con tinte hipsométrico, remuestreado a Web Mercator
  curvas.json        curvas de nivel cada 20 m (maestras cada 100 m), formato compacto (tools/compactar_curvas.py)
  meta.json          fuentes, fechas y parámetros de construcción

Requiere: numpy, pyproj, tifffile (+imagecodecs), shapely, matplotlib, Pillow.
"""
import argparse
import datetime as dt
import json
import struct
import math
import os
import sys

import numpy as np
import tifffile
from PIL import Image
from pyproj import Transformer
from shapely.geometry import box, mapping, shape
from shapely.ops import linemerge

# Configuración por parque. La extensión es el recorte del DEM, del relieve, de las curvas
# y de los límites (grados WGS84). En Los Quetzales cubre el parque entero más ~1 km; en
# Tapantí (58 000 ha) cubre solo la zona de los senderos con 2 a 3 km de margen.
PARQUES = {
    "quetzales": {
        "nombre": "PN Los Quetzales",
        "asp": "P28",
        "asp_texto": "PN Los Quetzales, código P28, versión de geometría 2019-11-19-001",
        "ext": {"oeste": -83.882, "este": -83.780, "sur": 9.520, "norte": 9.650},
    },
    "tapanti": {
        "nombre": "PN Tapantí",
        "asp": "P24",
        "asp_texto": "PN Tapantí-Macizo de la Muerte, código P24, versión de geometría 2019-11-19-001",
        "ext": {"oeste": -83.805, "este": -83.755, "sur": 9.715, "norte": 9.780},
    },
}
EXT = None  # se fija en main() según el parque

PASO_CORRECCION = 20.0  # m, tramos en que se promedian las lecturas del altímetro
INTERVALO_CURVAS = 20.0
INTERVALO_MAESTRAS = 100.0


def leer_dem(ruta):
    tif = tifffile.TiffFile(ruta)
    pag = tif.pages[0]
    escala = pag.tags["ModelPixelScaleTag"].value
    amarre = pag.tags["ModelTiepointTag"].value
    geok = pag.tags["GeoKeyDirectoryTag"].value
    # GTRasterTypeGeoKey (1025): 1 = PixelIsArea, 2 = PixelIsPoint
    claves = {geok[i]: geok[i + 3] for i in range(4, len(geok), 4)}
    tipo = claves.get(1025, 1)
    datos = pag.asarray().astype(np.float64)
    dlon, dlat = escala[0], escala[1]
    lon0, lat0 = amarre[3], amarre[4]
    if tipo == 1:  # el amarre es la esquina del píxel: llevarlo al centro
        lon0 += dlon / 2
        lat0 -= dlat / 2
    return datos, lon0, lat0, dlon, dlat


def recortar(datos, lon0, lat0, dlon, dlat):
    c0 = int(math.floor((EXT["oeste"] - lon0) / dlon))
    c1 = int(math.ceil((EXT["este"] - lon0) / dlon))
    f0 = int(math.floor((lat0 - EXT["norte"]) / dlat))
    f1 = int(math.ceil((lat0 - EXT["sur"]) / dlat))
    sub = datos[f0:f1 + 1, c0:c1 + 1]
    return sub, lon0 + c0 * dlon, lat0 - f0 * dlat


def bilineal(z, lon0, lat0, dlon, dlat, lon, lat):
    fx = (lon - lon0) / dlon
    fy = (lat0 - lat) / dlat
    c = np.clip(np.floor(fx).astype(int), 0, z.shape[1] - 2)
    f = np.clip(np.floor(fy).astype(int), 0, z.shape[0] - 2)
    tx = fx - c
    ty = fy - f
    return (z[f, c] * (1 - tx) * (1 - ty) + z[f, c + 1] * tx * (1 - ty)
            + z[f + 1, c] * (1 - tx) * ty + z[f + 1, c + 1] * tx * ty)


def construir_senderos(ruta, a_wgs):
    """Lee fuentes/<parque>/senderos.json (salida de depurar_trazados.py): los trazados ya
    vienen en CRTM05, depurados y orientados de inicio a fin, con sus rótulos y su fuente."""
    fuente = json.load(open(ruta, encoding="utf-8"))
    feats = []
    for t in fuente["senderos"]:
        pts = [tuple(p) for p in t["pts"]]
        tramos = [math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
        coords = []
        for x, y in pts:
            lon, lat = a_wgs.transform(x, y)
            coords.append([round(lon, 7), round(lat, 7)])
        props = {
            "id": t["id"], "nombre": t["nombre"], "tipo": t["tipo"], "padre": t.get("padre"),
            "rotulo_inicio": t["rotulo_inicio"], "rotulo_fin": t["rotulo_fin"],
            "longitud_m": round(sum(tramos), 1),
            "vertices": len(pts),
            "separacion_max_vertices_m": round(max(tramos), 1),
            "fuente": t["fuente"],
        }
        for k in ("nombre_corto", "en_frase", "etq_fin", "metodo", "longitud_catalogo_m",
                  "longitud_anterior_m", "longitud_cruda_m"):
            if t.get(k) is not None:
                props[k] = t[k]
        # Desvíos de ida y vuelta incluidos en el sendero: la punta como hito (para dibujarla y
        # para no avisar de salida del sendero ahí) y el largo sin ellos, como referencia.
        if t.get("hitos"):
            props["hitos"] = []
            for h in t["hitos"]:
                lon, lat = a_wgs.transform(h["x"], h["y"])
                hito = {"nombre": h["nombre"], "lon": round(lon, 7), "lat": round(lat, 7),
                        "s_m": h["s_m"], "vuelta": bool(h.get("vuelta"))}
                if h.get("empalme"):
                    elon, elat = a_wgs.transform(*h["empalme"])
                    hito["empalme"] = [round(elon, 7), round(elat, 7)]
                    hito["ida_m"] = h["ida_m"]
                if h.get("solo_ida"):
                    hito["solo_ida"] = True   # el regreso al inicio no pasa por el desvío
                props["hitos"].append(hito)
        sin = t.get("longitud_sin_mirador_m", t.get("longitud_sin_desvio_m"))
        if sin is not None:
            props["longitud_sin_desvio_m"] = sin
        feats.append({"type": "Feature", "properties": props,
                      "geometry": {"type": "LineString", "coordinates": coords}})
    return {"type": "FeatureCollection", "features": feats}, fuente.get("acceso_crtm05")


def correccion_altimetro(t, a_wgs, sub, slon0, slat0, dlon, dlat):
    """Ajuste de la forma del perfil con las lecturas de un altímetro barométrico.

    Para cada lectura [s, altura, pasada] se interpola el DEM (el mismo recorte en decímetros que
    usa el teléfono) en el punto del trazado a s m del inicio y se toma la diferencia altura − DEM.
    A cada pasada (ida, vuelta) se le resta su diferencia media, porque el nivel absoluto del
    altímetro no es fiable; lo que queda es la forma. Esas diferencias se promedian en tramos de
    PASO_CORRECCION m y cada tramo da un nodo [centro_m, corrección_m]. El visor suma al DEM la
    corrección interpolada linealmente entre nodos (constante antes del primero y después del
    último), antes de suavizar el perfil. El nivel medio del perfil sigue siendo el del DEM.
    """
    alt = t["altimetro"]
    pts = np.asarray(t["pts"], float)
    acc = np.r_[0.0, np.cumsum(np.hypot(*np.diff(pts, axis=0).T))]
    zq = np.round(sub * 10.0) / 10.0
    por_pasada = {}
    for s_, e, pasada in alt["lecturas"]:
        i = int(min(np.searchsorted(acc, s_, side="right") - 1, len(acc) - 2))
        u = (s_ - acc[i]) / (acc[i + 1] - acc[i])
        x, y = pts[i] + u * (pts[i + 1] - pts[i])
        lon, lat = a_wgs.transform(x, y)
        z = float(bilineal(zq, slon0, slat0, dlon, dlat, np.array([lon]), np.array([lat]))[0])
        por_pasada.setdefault(pasada, []).append((s_, e - z))
    tramos, medias = {}, {}
    for pasada, v in sorted(por_pasada.items()):
        m = float(np.mean([r for _, r in v]))
        medias["ida" if pasada == 0 else "vuelta"] = round(m, 1)
        for s_, r in v:
            tramos.setdefault(int(s_ // PASO_CORRECCION), []).append(r - m)
    nodos = [[round((k + 0.5) * PASO_CORRECCION, 1), round(float(np.mean(v)), 2), len(v)]
             for k, v in sorted(tramos.items())]
    return {"nodos": [n[:2] for n in nodos], "lecturas_por_nodo": [n[2] for n in nodos],
            "paso_m": PASO_CORRECCION, "fecha": alt["fecha"], "equipo": alt["equipo"],
            "lecturas_ida": alt["ida"], "lecturas_vuelta": alt["vuelta"],
            "altimetro_menos_dem_medio_m": medias}


def construir_limites(ruta, codigo):
    asp = json.load(open(ruta, encoding="utf-8"))
    marco = box(EXT["oeste"], EXT["sur"], EXT["este"], EXT["norte"])
    feats = []
    for f in asp["features"]:
        g = shape(f["geometry"])
        if not g.intersects(marco):
            continue
        # Solo el borde del área, recortado: así el corte del recorte no se dibuja como límite
        rec = g.boundary.intersection(marco)
        if rec.is_empty:
            continue
        if rec.geom_type not in ("LineString", "MultiLineString"):
            rec = linemerge([x for x in getattr(rec, "geoms", [rec]) if x.geom_type == "LineString"])
        p = f["properties"]
        feats.append({"type": "Feature", "geometry": mapping(rec), "properties": {
            "codigo": p.get("codigo"), "nombre": f"{p.get('cat_manejo')} {p.get('nombre_asp')}",
            "version": p.get("version"), "area_hecta": p.get("area_hecta"),
            "es_parque": p.get("codigo") == codigo}})
    # redondeo a 7 decimales (~1 cm)
    def red(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], 7), round(c[1], 7)]
        return [red(x) for x in c]
    for f in feats:
        f["geometry"] = {"type": f["geometry"]["type"], "coordinates": red(f["geometry"]["coordinates"])}
    return {"type": "FeatureCollection", "features": feats}


def codificar_dem_r(v):
    """Formato «DEMR» v1 (ver decodificarDEM en js/nucleo.js y tools/codificar_dem.js, que deben dar los mismos bytes):
    cabecera «DEMR», versión 1, columnas y filas (uint32 LE); luego, por celda, valor − predicción en zigzag y LEB128.
    Predicción: 0, izquierda (primera fila), arriba (primera columna), o izquierda + arriba − diagonal."""
    nf, nc = v.shape
    a = v.astype(np.int64)
    pr = np.zeros_like(a)
    pr[0, 1:] = a[0, :-1]
    pr[1:, 0] = a[:-1, 0]
    pr[1:, 1:] = a[1:, :-1] + a[:-1, 1:] - a[:-1, :-1]
    r = (a - pr).ravel()
    x = np.where(r >= 0, 2 * r, -2 * r - 1)
    out = bytearray(b"DEMR" + bytes([1]) + struct.pack("<II", nc, nf))
    for n in x.tolist():
        while n >= 128:
            out.append((n & 127) | 128)
            n >>= 7
        out.append(n)
    return bytes(out)


def guardar_dem(sub, lon0, lat0, dlon, dlat, salida):
    dec = np.round(sub * 10.0)
    if np.any(~np.isfinite(sub)) or dec.min() < 1 or dec.max() > 65535:
        raise SystemExit("DEM fuera de rango para Uint16 en decímetros")
    dec.astype("<u2").tofile(os.path.join(salida, "dem.bin"))
    # El mismo modelo en formato reversible (1.23.0), que es el que usa el visor principal
    with open(os.path.join(salida, "dem-r.bin"), "wb") as f:
        f.write(codificar_dem_r(dec.astype("<u2")))
    meta = {"columnas": int(sub.shape[1]), "filas": int(sub.shape[0]),
            "lon0": lon0, "lat0": lat0, "dlon": dlon, "dlat": dlat,
            "registro": "centro de píxel (PixelIsPoint); fila 0 al norte",
            "tipo": "Uint16 little-endian", "escala_m": 0.1,
            "min_m": float(sub.min()), "max_m": float(sub.max())}
    json.dump(meta, open(os.path.join(salida, "dem.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return meta


def merc_y(lat):
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def inv_merc(y):
    return math.degrees(2 * math.atan(math.exp(y)) - math.pi / 2)


def construir_relieve(sub, lon0, lat0, dlon, dlat, salida, factor=4):
    # Pendiente y orientación en metros sobre la malla geográfica
    latm = lat0 - dlat * (sub.shape[0] - 1) / 2
    mx = dlon * 111320.0 * math.cos(math.radians(latm))
    my = dlat * 110574.0
    gy, gx = np.gradient(sub, my, mx)  # gy hacia el sur (filas crecen al sur)
    dzdx = gx
    dzdy = -gy  # hacia el norte
    pend = np.arctan(np.hypot(dzdx, dzdy))
    asp = np.arctan2(-dzdx, dzdy)  # orientación de la normal proyectada
    az = math.radians(315.0)
    alt = math.radians(45.0)
    # vector de luz (este, norte, arriba)
    lx, ly, lz = math.sin(az) * math.cos(alt), math.cos(az) * math.cos(alt), math.sin(alt)
    nx, ny, nz = -dzdx, -dzdy, np.ones_like(sub)
    nn = np.sqrt(nx * nx + ny * ny + nz * nz)
    som = np.clip((nx * lx + ny * ly + nz * lz) / nn, 0, 1)
    del pend, asp
    # Malla de salida en Web Mercator (filas equiespaciadas en y)
    w = (sub.shape[1] - 1) * factor + 1
    h = (sub.shape[0] - 1) * factor + 1
    norte = lat0
    sur = lat0 - dlat * (sub.shape[0] - 1)
    oeste = lon0
    este = lon0 + dlon * (sub.shape[1] - 1)
    yn, ys = merc_y(norte), merc_y(sur)
    lats = np.array([inv_merc(yn + (ys - yn) * i / (h - 1)) for i in range(h)])
    lons = np.linspace(oeste, este, w)
    LON, LAT = np.meshgrid(lons, lats)
    z = bilineal(sub, lon0, lat0, dlon, dlat, LON, LAT)
    s = bilineal(som, lon0, lat0, dlon, dlat, LON, LAT)
    # Tinte hipsométrico suave (verde bosque → ocre → gris páramo)
    paleta = [(1800, (168, 196, 150)), (2300, (190, 210, 160)), (2700, (214, 214, 170)),
              (3000, (222, 205, 168)), (3300, (214, 200, 190)), (3600, (230, 226, 222))]
    zs = np.array([p[0] for p in paleta], float)
    rgb = np.zeros(z.shape + (3,))
    for k in range(3):
        rgb[..., k] = np.interp(z, zs, [p[1][k] for p in paleta])
    luz = 0.55 + 0.6 * s
    img = np.clip(rgb * luz[..., None], 0, 255).astype(np.uint8)
    Image.fromarray(img, "RGB").save(os.path.join(salida, "relieve.jpg"), quality=82, optimize=True, progressive=True)
    # Los límites de la imagen van al borde de los píxeles extremos (medio píxel afuera)
    medio_lon = (este - oeste) / (w - 1) / 2
    medio_y = (ys - yn) / (h - 1) / 2
    limites = {"sur": inv_merc(ys + medio_y), "oeste": oeste - medio_lon,
               "norte": inv_merc(yn - medio_y), "este": este + medio_lon,
               "ancho_px": w, "alto_px": h, "proyeccion": "Web Mercator (EPSG:3857) por filas"}
    json.dump(limites, open(os.path.join(salida, "relieve.json"), "w", encoding="utf-8"), indent=1)
    return limites


def construir_curvas(sub, lon0, lat0, dlon, dlat, salida):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    # Suavizado gaussiano ligero (sigma = 1 píxel ≈ 30 m) para que el dosel del
    # modelo de superficie no genere curvas cerradas espurias.
    k = np.array([1, 4, 6, 4, 1], float)
    k /= k.sum()
    zs = np.apply_along_axis(lambda r: np.convolve(np.pad(r, 2, mode="edge"), k, "valid"), 1, sub)
    zs = np.apply_along_axis(lambda c: np.convolve(np.pad(c, 2, mode="edge"), k, "valid"), 0, zs)
    lons = lon0 + dlon * np.arange(sub.shape[1])
    lats = lat0 - dlat * np.arange(sub.shape[0])
    niveles = np.arange(math.ceil(zs.min() / INTERVALO_CURVAS) * INTERVALO_CURVAS,
                        zs.max(), INTERVALO_CURVAS)
    cs = plt.contour(lons, lats, zs, levels=niveles)
    feats = []
    from shapely.geometry import LineString
    for nivel, segs in zip(cs.levels, cs.allsegs):
        lineas = []
        for seg in segs:
            if len(seg) < 3:
                continue
            ls = LineString(seg).simplify(0.00003)  # ~3 m
            lineas.append([[round(x, 6), round(y, 6)] for x, y in ls.coords])
        if not lineas:
            continue
        feats.append({"type": "Feature", "properties": {
            "elev_m": int(nivel), "maestra": bool(abs(nivel % INTERVALO_MAESTRAS) < 1e-6)},
            "geometry": {"type": "MultiLineString", "coordinates": lineas}})
    plt.close("all")
    # Formato compacto (1.21.0): ver tools/compactar_curvas.py
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    from compactar_curvas import guardar
    guardar({"type": "FeatureCollection", "features": feats}, os.path.join(salida, "curvas.json"))
    return len(feats)


def main():
    global EXT
    ap = argparse.ArgumentParser()
    ap.add_argument("--parque", required=True, choices=sorted(PARQUES))
    ap.add_argument("--senderos", required=True, help="fuentes/<parque>/senderos.json")
    ap.add_argument("--asp", required=True)
    ap.add_argument("--dem", required=True)
    ap.add_argument("--salida", required=True, help="carpeta data/<parque>/ del visor")
    a = ap.parse_args()
    cfg = PARQUES[a.parque]
    EXT = cfg["ext"]
    os.makedirs(a.salida, exist_ok=True)
    a_wgs = Transformer.from_crs(5367, 4326, always_xy=True)

    sen, acceso = construir_senderos(a.senderos, a_wgs)
    for f in sen["features"]:
        for lon, lat in f["geometry"]["coordinates"]:
            if not (EXT["oeste"] < lon < EXT["este"] and EXT["sur"] < lat < EXT["norte"]):
                raise SystemExit(f"{f['properties']['id']} sale de la extensión del recorte")
    lim = construir_limites(a.asp, cfg["asp"])
    if not any(f["properties"]["es_parque"] for f in lim["features"]):
        raise SystemExit(f"El límite {cfg['asp']} no entra en el recorte")
    json.dump(lim, open(os.path.join(a.salida, "limites.geojson"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))

    datos, lon0, lat0, dlon, dlat = leer_dem(a.dem)
    sub, slon0, slat0 = recortar(datos, lon0, lat0, dlon, dlat)
    mdem = guardar_dem(sub, slon0, slat0, dlon, dlat, a.salida)
    fuente = json.load(open(a.senderos, encoding="utf-8"))
    for t, f in zip(fuente["senderos"], sen["features"]):
        assert t["id"] == f["properties"]["id"]
        if t.get("altimetro"):
            f["properties"]["correccion_z"] = correccion_altimetro(t, a_wgs, sub, slon0, slat0, dlon, dlat)
    json.dump(sen, open(os.path.join(a.salida, "senderos.geojson"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    rel = construir_relieve(sub, slon0, slat0, dlon, dlat, a.salida)
    ncurvas = construir_curvas(sub, slon0, slat0, dlon, dlat, a.salida)

    meta = {
        "parque": a.parque,
        "nombre": cfg["nombre"],
        "construido": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "senderos": {"archivo": f"fuentes/{a.parque}/" + os.path.basename(a.senderos),
                     "crs_origen": "EPSG:5367 (CR05/CRTM05)", "acceso_crtm05": acceso},
        "limites": {"fuente": "SINAC, Áreas Silvestres Protegidas v2023 (agosto 2023); " + cfg["asp_texto"]},
        "dem": {"fuente": "Copernicus GLO-30 DSM (ESA / Airbus), 1 segundo de arco, altura sobre EGM2008",
                "tesela": os.path.basename(a.dem), "recorte": EXT,
                "filas": mdem["filas"], "columnas": mdem["columnas"],
                "min_m": mdem["min_m"], "max_m": mdem["max_m"]},
        "curvas": {"intervalo_m": INTERVALO_CURVAS, "maestras_m": INTERVALO_MAESTRAS, "niveles": ncurvas,
                   "suavizado": "gaussiano binomial 5×5 (σ≈1 píxel)"},
        "relieve": rel,
    }
    json.dump(meta, open(os.path.join(a.salida, "meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(meta, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
