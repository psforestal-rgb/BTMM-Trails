#!/usr/bin/env python3
"""Construye los datos del visor de senderos del PN Los Quetzales.

Entradas (rutas como argumentos, nada se descarga aquí):
  --senderos   JSON con los trazados en CRTM05 (EPSG:5367), formato TRAIL_DATA de
               BTMM-Senderos: {nombre: {pts:[{x,y}], dist:[...], total_m, jun_idx?}}
  --asp        GeoJSON de Áreas Silvestres Protegidas del SINAC (v2023, EPSG:4326)
  --dem        Teselas Copernicus GLO-30 (GeoTIFF COG, PixelIsPoint, 1"), p. ej.
               Copernicus_DSM_COG_10_N09_00_W084_00_DEM.tif
  --salida     Carpeta data/ del visor

Salidas en data/:
  senderos.geojson   trazados en WGS84, orientados de inicio (entrada) a fin
  limites.geojson    ASP del SINAC recortadas a la extensión del modelo
  dem.bin, dem.json  recorte del DEM (Uint16, decímetros) para perfiles en el teléfono
  relieve.jpg/.json  sombreado con tinte hipsométrico, remuestreado a Web Mercator
  curvas.geojson     curvas de nivel cada 20 m (maestras cada 100 m)
  meta.json          fuentes, fechas y parámetros de construcción

Requiere: numpy, pyproj, tifffile (+imagecodecs), shapely, matplotlib, Pillow.
"""
import argparse
import datetime as dt
import json
import math
import os

import numpy as np
import tifffile
from PIL import Image
from pyproj import Transformer
from shapely.geometry import box, mapping, shape

# Punto de acceso común a los senderos (centroide de las entradas marcadas), tomado
# de BTMM-Senderos (ENTRANCE_REF, CRTM05). El extremo de cada trazado más cercano a
# este punto es su «inicio»; el otro extremo es su «fin».
ACCESO_CRTM05 = (520010.0, 1063047.0)

# Ramales: se orientan desde el empalme con el sendero principal hasta su final.
RAMALES = {
    "Barajas_mirador": {"nombre": "Barajas · desvío al mirador", "padre": "Barajas",
                         "inicio": "Empalme con Barajas", "fin": "Mirador"},
}

# Extensión del recorte (grados): PN Los Quetzales (SINAC v2023) más ~1 km.
EXT = {"oeste": -83.882, "este": -83.780, "sur": 9.520, "norte": 9.650}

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
    td = json.load(open(ruta, encoding="utf-8"))
    feats = []
    for clave, t in td.items():
        pts = [(p["x"], p["y"]) for p in t["pts"]]
        ramal = RAMALES.get(clave)
        if not ramal:
            da = math.dist(pts[0], ACCESO_CRTM05)
            db = math.dist(pts[-1], ACCESO_CRTM05)
            if db < da:
                pts.reverse()
        # Los ramales ya vienen del empalme hacia el final (verificado: el primer
        # vértice del mirador coincide con el vértice jun_idx de Barajas).
        tramos = [math.dist(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
        coords = []
        for x, y in pts:
            lon, lat = a_wgs.transform(x, y)
            coords.append([round(lon, 7), round(lat, 7)])
        props = {
            "id": clave,
            "nombre": ramal["nombre"] if ramal else clave,
            "tipo": "ramal" if ramal else "sendero",
            "padre": ramal["padre"] if ramal else None,
            "rotulo_inicio": ramal["inicio"] if ramal else "Inicio (acceso)",
            "rotulo_fin": ramal["fin"] if ramal else "Final",
            "longitud_m": round(sum(tramos), 1),
            "longitud_catalogo_m": t.get("total_m"),
            "vertices": len(pts),
            "separacion_max_vertices_m": round(max(tramos), 1),
            "fuente": "Catálogo de senderos de la app Mantenimiento de Senderos PNLQ "
                      "(repositorio psforestal-rgb/BTMM-Senderos, CRTM05). "
                      "Origen del levantamiento no documentado en ese repositorio.",
        }
        feats.append({"type": "Feature", "properties": props,
                      "geometry": {"type": "LineString", "coordinates": coords}})
    orden = {"Ojo de Agua": 0, "Barajas": 1, "Barajas_mirador": 2, "Zeledonia": 3}
    feats.sort(key=lambda f: orden.get(f["properties"]["id"], 99))
    return {"type": "FeatureCollection", "features": feats}


def construir_limites(ruta):
    asp = json.load(open(ruta, encoding="utf-8"))
    marco = box(EXT["oeste"], EXT["sur"], EXT["este"], EXT["norte"])
    feats = []
    for f in asp["features"]:
        g = shape(f["geometry"])
        if not g.intersects(marco):
            continue
        rec = g.intersection(marco)
        if rec.is_empty:
            continue
        p = f["properties"]
        feats.append({"type": "Feature", "geometry": mapping(rec), "properties": {
            "codigo": p.get("codigo"), "nombre": f"{p.get('cat_manejo')} {p.get('nombre_asp')}",
            "version": p.get("version"), "area_hecta": p.get("area_hecta"),
            "es_pnlq": p.get("codigo") == "P28"}})
    # redondeo a 7 decimales (~1 cm)
    def red(c):
        if isinstance(c[0], (int, float)):
            return [round(c[0], 7), round(c[1], 7)]
        return [red(x) for x in c]
    for f in feats:
        f["geometry"] = {"type": f["geometry"]["type"], "coordinates": red(f["geometry"]["coordinates"])}
    return {"type": "FeatureCollection", "features": feats}


def guardar_dem(sub, lon0, lat0, dlon, dlat, salida):
    dec = np.round(sub * 10.0)
    if np.any(~np.isfinite(sub)) or dec.min() < 1 or dec.max() > 65535:
        raise SystemExit("DEM fuera de rango para Uint16 en decímetros")
    dec.astype("<u2").tofile(os.path.join(salida, "dem.bin"))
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
    json.dump({"type": "FeatureCollection", "features": feats},
              open(os.path.join(salida, "curvas.geojson"), "w", encoding="utf-8"), separators=(",", ":"))
    return len(feats)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--senderos", required=True)
    ap.add_argument("--asp", required=True)
    ap.add_argument("--dem", required=True)
    ap.add_argument("--salida", required=True)
    a = ap.parse_args()
    os.makedirs(a.salida, exist_ok=True)
    a_wgs = Transformer.from_crs(5367, 4326, always_xy=True)

    sen = construir_senderos(a.senderos, a_wgs)
    json.dump(sen, open(os.path.join(a.salida, "senderos.geojson"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))
    lim = construir_limites(a.asp)
    json.dump(lim, open(os.path.join(a.salida, "limites.geojson"), "w", encoding="utf-8"),
              ensure_ascii=False, separators=(",", ":"))

    datos, lon0, lat0, dlon, dlat = leer_dem(a.dem)
    sub, slon0, slat0 = recortar(datos, lon0, lat0, dlon, dlat)
    mdem = guardar_dem(sub, slon0, slat0, dlon, dlat, a.salida)
    rel = construir_relieve(sub, slon0, slat0, dlon, dlat, a.salida)
    ncurvas = construir_curvas(sub, slon0, slat0, dlon, dlat, a.salida)

    meta = {
        "construido": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "senderos": {"archivo": os.path.basename(a.senderos), "crs_origen": "EPSG:5367 (CR05/CRTM05)",
                     "acceso_crtm05": ACCESO_CRTM05},
        "limites": {"fuente": "SINAC, Áreas Silvestres Protegidas v2023 (agosto 2023); PNLQ código P28, "
                              "versión de geometría 2019-11-19-001"},
        "dem": {"fuente": "Copernicus GLO-30 DSM (ESA / Airbus), 1 segundo de arco, altura sobre EGM2008",
                "tesela": os.path.basename(a.dem), "recorte": EXT,
                "filas": mdem["filas"], "columnas": mdem["columnas"]},
        "curvas": {"intervalo_m": INTERVALO_CURVAS, "maestras_m": INTERVALO_MAESTRAS, "niveles": ncurvas,
                   "suavizado": "gaussiano binomial 5×5 (σ≈1 píxel)"},
        "relieve": rel,
    }
    json.dump(meta, open(os.path.join(a.salida, "meta.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(json.dumps(meta, ensure_ascii=False, indent=1))


if __name__ == "__main__":
    main()
